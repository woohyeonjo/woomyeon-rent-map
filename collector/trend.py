"""시세 추세: 법정동·면적대·분기별 신규 계약 전세 환산가 분포(1,000만 원 구간별 건수).

화면이 고른 반경 안의 동들의 분포를 더해서 중위값을 낸다 (평균은 비싼 신축 몇 건에 끌려간다).
"""
from __future__ import annotations


def equiv(deposit: int, rent: int, rate_pct: float) -> int:
    return round(deposit + rent * 12 / (rate_pct / 100))


def quarter(ym: str) -> str:
    return f"{ym[:4]}Q{(int(ym[5:7]) - 1) // 3 + 1}"


def quarter_list(first: str, last: str) -> list[str]:
    y, q = int(first[:4]), int(first[5])
    out = []
    while f"{y}Q{q}" <= last:
        out.append(f"{y}Q{q}")
        y, q = (y + 1, 1) if q == 4 else (y, q + 1)
    return out


BUCKET = 1000  # 만원


def build_area_trend(rows: list[dict], rate_pct: float) -> dict:
    """rows: {"area", "ym", "band", "kind", "deposit", "rent"}.

    반환: {"rate", "bucket", "quarters": [...],
           "areas": {area: {band: [[n, 월세건수, 구간, 건수, 구간, 건수, ...] | 0, ...]}}}
    구간 = 전세환산가 // 1000만원.
    """
    acc: dict[str, dict[str, dict[str, list]]] = {}
    for r in rows:
        if r.get("kind") != "new" or not r.get("band"):
            continue
        c = acc.setdefault(r["area"], {}).setdefault(r["band"], {}).setdefault(quarter(r["ym"]), [0, 0, {}])
        c[0] += 1
        c[1] += 1 if r["rent"] > 0 else 0
        b = equiv(r["deposit"], r["rent"], rate_pct) // BUCKET
        c[2][b] = c[2].get(b, 0) + 1
    qs = sorted({q for a in acc.values() for b in a.values() for q in b})
    quarters = quarter_list(qs[0], qs[-1]) if qs else []

    def pack(c):
        if not c:
            return 0
        flat = [c[0], c[1]]
        for b in sorted(c[2]):
            flat += [b, c[2][b]]
        return flat

    areas = {a: {b: [pack(v.get(q)) for q in quarters] for b, v in bands.items()} for a, bands in acc.items()}
    return {"rate": rate_pct, "bucket": BUCKET, "quarters": quarters, "areas": areas}