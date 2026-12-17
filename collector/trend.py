"""시세 추세: 신규 계약 전세 환산가 중위값(3개월 묶음)과 월세 비중."""
from __future__ import annotations

from statistics import median

from .forecast import BANDS, add_months


def equiv(deposit: int, rent: int, rate_pct: float) -> int:
    return round(deposit + rent * 12 / (rate_pct / 100))


def build_trend(deals: list[dict], rate_pct: float) -> dict:
    by: dict[str, dict[str, list[dict]]] = {b: {} for b in BANDS}
    for d in deals:
        if d.get("kind") != "new" or d.get("band") not in by:
            continue
        by[d["band"]].setdefault(d["ym"], []).append(d)

    bands, summary = {}, {}
    for b, months in by.items():
        if not months:
            continue
        first, last = min(months), max(months)
        rows = []
        m = first
        while m <= last:
            pool = [x for k in (add_months(m, -2), add_months(m, -1), m) for x in months.get(k, [])]
            if pool:
                rows.append({
                    "ym": m,
                    "equiv": round(median(equiv(x["deposit"], x["rent"], rate_pct) for x in pool)),
                    "n": len(pool),
                    "rent_share": round(sum(1 for x in pool if x["rent"] > 0) / len(pool), 2),
                })
            m = add_months(m, 1)
        bands[b] = rows
        byym = {r["ym"]: r["equiv"] for r in rows}
        prev = byym.get(add_months(rows[-1]["ym"], -6))
        summary[b] = {"change_6m": round((rows[-1]["equiv"] - prev) / prev, 3) if prev else None}
    return {"rate": rate_pct, "bands": bands, "summary": summary}
