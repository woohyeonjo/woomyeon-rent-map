"""진입점: 수집 → 가공 → docs/data/*.json.

python -m collector.build [--today YYYY-MM-DD] [--from YYYYMM]
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import sys
from pathlib import Path
from typing import Callable

import yaml

from .deals import Deal, area_band
from .filters import drop_public_like
from .forecast import add_months, build_forecast
from .geo import Geocoder, complex_address, complex_id, haversine_km
from .molit import MolitError, fetch_month
from .settings import (
    BACKFILL_FROM, CAMPUS_ADDRESS, DISPLAY_MONTHS, CONVERSION_RATE_PCT, LAWD_CODES, MIN_AREA, RADIUS_KM, REFRESH_MONTHS, WALK_KM,
)
from .trend import build_trend


def deal_key(d: Deal, cid: str) -> str:
    return f"{cid}|{d.year}-{d.month:02d}-{d.day:02d}|{d.floor}|{d.area}|{d.deposit}|{d.rent}"


def month_list(start: str, today: str) -> list[str]:
    """start 'YYYYMM', today 'YYYY-MM-DD' → ['YYYY-MM', ...]"""
    m, end, out = f"{start[:4]}-{start[4:6]}", today[:7], []
    while m <= end:
        out.append(m)
        m = add_months(m, 1)
    return out


def _write_json(path: Path, obj) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    os.replace(tmp, path)


def run(*, root: Path, today: str, fetch: Callable[[str, str], list[Deal]], geocoder: Geocoder,
        backfill: str = BACKFILL_FROM, lawds=LAWD_CODES) -> dict:
    root = Path(root)
    campus = geocoder.locate(CAMPUS_ADDRESS)
    if not campus:
        raise RuntimeError("캠퍼스 좌표를 찾지 못했습니다")

    def keep(d: Deal) -> bool:
        if d.area < MIN_AREA:
            return False
        loc = geocoder.locate(complex_address(d))
        return bool(loc) and haversine_km(campus, loc) <= RADIUS_KM

    months = month_list(backfill, today)
    fresh = set(months[-REFRESH_MONTHS:])
    staged: dict[Path, list[dict]] = {}
    deals: list[Deal] = []
    for lawd in lawds:
        for ym in months:
            p = root / "data" / "raw" / lawd / f"{ym}.json"
            if p.exists() and ym not in fresh:
                deals += [Deal.from_dict(x) for x in json.loads(p.read_text(encoding="utf-8"))]
                continue
            got = [d for d in fetch(lawd, ym.replace("-", "")) if keep(d)]  # 오류면 여기서 예외 → 아무것도 안 씀
            staged[p] = [d.to_dict() for d in got]
            deals += got

    # 여기까지 왔으면 수집 성공. 캐시와 결과를 쓴다.
    for p, rows in staged.items():
        _write_json(p, rows)
    geocoder.save()

    deals = drop_public_like(deals, CONVERSION_RATE_PCT)

    out_dir = root / "docs" / "data"
    prev_path = out_dir / "deals.json"
    prev = json.loads(prev_path.read_text(encoding="utf-8")) if prev_path.exists() else None
    meta_path = out_dir / "meta.json"
    if prev is not None and meta_path.exists() and json.loads(meta_path.read_text(encoding="utf-8")).get("sample"):
        prev = None  # 예시 데이터는 이전 결과로 치지 않는다
    seen = {x["id"]: x["first_seen"] for x in prev} if prev else {}

    rows, complexes, counts = [], {}, {}
    for d in sorted(deals, key=lambda x: (x.year, x.month, x.day)):
        cid = complex_id(d)
        k = deal_key(d, cid)
        counts[k] = counts.get(k, 0) + 1
        if counts[k] > 1:
            k = f"{k}#{counts[k]}"
        lat, lng = geocoder.locate(complex_address(d))
        dist = haversine_km(campus, (lat, lng))
        complexes[cid] = {"name": d.apt, "umd": d.umd, "lat": lat, "lng": lng, "dist_km": round(dist, 2),
                          "walk": dist <= WALK_KM, "maint_per_m2": None}
        rows.append({"id": k, "cid": cid, "ym": f"{d.year}-{d.month:02d}", "day": d.day, "floor": d.floor,
                     "area": d.area, "band": area_band(d.area), "deposit": d.deposit, "rent": d.rent,
                     "kind": d.kind, "rr_used": d.rr_used, "term_end": d.term_end,
                     "first_seen": seen.get(k, today)})

    bootstrap = prev is None
    shown_from = add_months(today[:7], -DISPLAY_MONTHS)
    new_ids = [] if bootstrap else [r["id"] for r in rows if r["ym"] >= shown_from and r["id"] not in seen]
    mv_path = root / "config" / "move_in.yaml"
    move_in = (yaml.safe_load(mv_path.read_text(encoding="utf-8")) or []) if mv_path.exists() else []
    meta = {"updated": today, "campus": list(campus), "radius_km": RADIUS_KM, "walk_km": WALK_KM,
            "new_ids": new_ids, "bootstrap": bootstrap, "count": len(rows)}
    used = {r["cid"] for r in rows if r["ym"] >= shown_from}
    complexes = {k: v for k, v in complexes.items() if k in used}

    _write_json(out_dir / "complexes.json", complexes)
    _write_json(out_dir / "forecast.json", build_forecast(rows, move_in, today))
    _write_json(out_dir / "trend.json", build_trend(rows, CONVERSION_RATE_PCT))
    _write_json(out_dir / "meta.json", meta)
    _write_json(out_dir / "deals.json", [r for r in rows if r["ym"] >= shown_from])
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
    print(f"완료: {meta['count']}건, 새 거래 {len(meta['new_ids'])}건")
    return 0


if __name__ == "__main__":
    sys.exit(main())
