"""진입점: 수집 → 가공 → docs/data/*.json.

python -m collector.build [--today YYYY-MM-DD] [--from YYYYMM]

중심점·반경은 화면에서 각자 고르므로, 여기서는 수집 지역 전체를 처리한다.
"""
from __future__ import annotations

import argparse
import datetime as dt
import gzip
import json
import os
import sys
from dataclasses import fields
from pathlib import Path
from typing import Callable

import yaml

from .deals import Deal, area_band
from .filters import market_mask
from .forecast import add_months, build_forecast
from .geo import Geocoder, complex_address, complex_id
from .molit import MolitError, fetch_month
from .settings import (
    BACKFILL_FROM, CONVERSION_RATE_PCT, DISPLAY_MONTHS, LAWD_CODES, MIN_AREA, REFRESH_MONTHS,
)
from .trend import build_area_trend

DEAL_FIELDS = [f.name for f in fields(Deal)]
KIND_CODE = {"new": 0, "renew": 1, "unknown": 2}


def deal_key(d: Deal, cid: str) -> str:
    return f"{cid}|{d.year}-{d.month:02d}-{d.day:02d}|{d.floor}|{d.area}|{d.deposit}|{d.rent}"


def month_list(start: str, today: str) -> list[str]:
    """start 'YYYYMM', today 'YYYY-MM-DD' → ['YYYY-MM', ...]"""
    m, end, out = f"{start[:4]}-{start[4:6]}", today[:7], []
    while m <= end:
        out.append(m)
        m = add_months(m, 1)
    return out


def _atomic(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_bytes(data)
    os.replace(tmp, path)


def _write_json(path: Path, obj) -> None:
    _atomic(path, json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))


def _read_raw(p: Path) -> list[dict]:
    return json.loads(gzip.decompress(p.read_bytes()).decode("utf-8")) if p.exists() else []


def _write_raw(p: Path, rows: list[dict]) -> None:
    body = json.dumps(rows, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    _atomic(p, gzip.compress(body, mtime=0))


def _stamp(got: list[Deal], old: list[dict], today: str, boot: bool) -> list[dict]:
    """거래마다 id와 처음 본 날(seen)을 붙인다. 처음 수집(boot)이면 seen은 빈 값."""
    prev = {r["id"]: r["seen"] for r in old}
    counts: dict[str, int] = {}
    out = []
    for d in got:
        k = deal_key(d, complex_id(d))
        counts[k] = counts.get(k, 0) + 1
        if counts[k] > 1:
            k = f"{k}#{counts[k]}"
        out.append({**d.to_dict(), "id": k, "seen": prev.get(k, "" if boot else today)})
    return out


def run(*, root: Path, today: str, fetch: Callable[[str, str], list[Deal]], geocoder: Geocoder,
        backfill: str = BACKFILL_FROM, lawds=LAWD_CODES) -> dict:
    root = Path(root)
    raw_dir = root / "data" / "raw"
    marker = raw_dir / ".complete"  # 한 번이라도 끝까지 성공했는지
    boot = not marker.exists()
    months = month_list(backfill, today)
    fresh = set(months[-REFRESH_MONTHS:])

    staged: dict[Path, list[dict]] = {}
    raw: list[dict] = []
    for lawd in lawds:
        for ym in months:
            p = raw_dir / lawd / f"{ym}.json.gz"
            if p.exists() and ym not in fresh:
                raw += _read_raw(p)
                continue
            got = [d for d in fetch(lawd, ym.replace("-", "")) if d.area >= MIN_AREA]  # 오류면 예외 → 아무것도 안 씀
            rows = _stamp(got, _read_raw(p), today, boot)
            if ym in fresh:
                staged[p] = rows  # 최근 달은 전부 성공한 뒤에 쓴다
            else:
                _write_raw(p, rows)  # 지난 달은 바뀌지 않으니 바로 저장 → 중간에 끊겨도 이어서 받는다
            raw += rows

    for p, rows in staged.items():
        _write_raw(p, rows)
    marker.parent.mkdir(parents=True, exist_ok=True)
    marker.write_text(today, encoding="utf-8")

    deals = [Deal(**{k: r[k] for k in DEAL_FIELDS}) for r in raw]
    keep = market_mask(deals, CONVERSION_RATE_PCT)

    # 단지 목록(좌표 있는 것만)
    cidx: dict[str, int] = {}
    complexes: list[list] = []
    for d, ok in zip(deals, keep):
        cid = complex_id(d)
        if not ok or cid in cidx:
            continue
        loc = geocoder.locate(complex_address(d))
        if loc:
            cidx[cid] = len(complexes)
            complexes.append([d.apt, d.umd, round(loc[0], 6), round(loc[1], 6), f"{d.lawd}-{d.umd}"])
    geocoder.save()

    shown_from = add_months(today[:7], -DISPLAY_MONTHS)
    fpath = root / "config" / "focus.yaml"
    focus_cfg = (yaml.safe_load(fpath.read_text(encoding="utf-8")) or {}) if fpath.exists() else {}
    focus_umds = set(focus_cfg.get("umds") or [])
    out_deals, fc_rows, tr_rows, focus_deals = [], [], [], []
    for d, r, ok in sorted(zip(deals, raw, keep), key=lambda t: (t[0].year, t[0].month, t[0].day)):
        ci = cidx.get(complex_id(d))
        if not ok or ci is None:
            continue
        ym, band = f"{d.year}-{d.month:02d}", area_band(d.area)
        fc_rows.append({"cid": str(ci), "band": band, "kind": d.kind, "rr_used": d.rr_used, "term_end": d.term_end})
        tr_rows.append({"area": complexes[ci][4], "ym": ym, "band": band, "kind": d.kind,
                        "deposit": d.deposit, "rent": d.rent})
        is_new = 1 if (r["seen"] == today and not boot) else 0
        if d.umd in focus_umds:
            focus_deals.append([ci, ym, d.day, d.floor, d.area, d.deposit, d.rent, KIND_CODE[d.kind],
                                1 if d.rr_used else 0, is_new])
        if ym >= shown_from:
            out_deals.append([ci, ym, d.day, d.floor, d.area, d.deposit, d.rent, KIND_CODE[d.kind], is_new])

    mv_path = root / "config" / "move_in.yaml"
    move_in = (yaml.safe_load(mv_path.read_text(encoding="utf-8")) or []) if mv_path.exists() else []
    fc = build_forecast(fc_rows, [], today)
    fc_months = set(fc["months"])
    forecast = {
        "months": fc["months"],
        "complex": fc["complex"],
        "move_in": [m for m in move_in if m.get("month") in fc_months and "lat" in m and "lng" in m],
    }

    areas: dict[str, list] = {}
    for name, umd, lat, lng, key in complexes:
        a = areas.setdefault(key, [umd, 0.0, 0.0, 0])
        a[1] += lat
        a[2] += lng
        a[3] += 1
    trend = build_area_trend(tr_rows, CONVERSION_RATE_PCT)
    trend["centers"] = {k: [round(v[1] / v[3], 6), round(v[2] / v[3], 6), v[0]] for k, v in areas.items()}

    meta = {"updated": today, "bootstrap": boot, "coverage": list(lawds.values()) if isinstance(lawds, dict)
            else [LAWD_CODES[x] for x in lawds], "count": len(fc_rows),
            "new": sum(x[8] for x in out_deals)}
    out_dir = root / "docs" / "data"
    _write_json(out_dir / "complexes.json", [c[:4] for c in complexes])
    _write_json(out_dir / "forecast.json", forecast)
    _write_json(out_dir / "trend.json", trend)
    _write_json(out_dir / "deals.json", out_deals)
    _write_json(out_dir / "meta.json", meta)
    fci = sorted({x[0] for x in focus_deals})
    defaults = focus_cfg.get("default") or []
    _write_json(out_dir / "focus.json", {
        "rate": CONVERSION_RATE_PCT,
        "complexes": {str(ci): complexes[ci][:2] for ci in fci},
        "default": [str(ci) for n in defaults for ci in fci if complexes[ci][0] == n],
        "deals": focus_deals,
    })
    return meta


def _env(root: Path) -> dict:
    env = dict(os.environ)
    f = root / ".env"
    if f.exists():
        for line in f.read_text(encoding="utf-8").splitlines():
            if "=" in line and not line.startswith("#"):
                k, v = line.split("=", 1)
                env.setdefault(k.strip(), v.strip())
    return env


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--today", default=dt.date.today().isoformat())
    ap.add_argument("--from", dest="backfill", default=BACKFILL_FROM)
    a = ap.parse_args(argv)
    root = Path(__file__).resolve().parent.parent
    env = _env(root)
    key, kakao = env.get("DATA_GO_KR_KEY"), env.get("KAKAO_REST_KEY")
    if not key or not kakao:
        print("DATA_GO_KR_KEY, KAKAO_REST_KEY가 필요합니다", file=sys.stderr)
        return 2
    geo = Geocoder(root / "data" / "geocode.json", kakao)
    try:
        meta = run(root=root, today=a.today, fetch=lambda l, ym: fetch_month(l, ym, key), geocoder=geo,
                   backfill=a.backfill)
    except (MolitError, RuntimeError) as e:
        geo.save()
        print(f"수집 실패, 기존 파일은 그대로 둡니다: {e}", file=sys.stderr)
        return 1
    print(f"완료: {meta['count']}건, 새 거래 {meta['new']}건")
    return 0


if __name__ == "__main__":
    sys.exit(main())
