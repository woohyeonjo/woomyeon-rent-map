"""매물 출회 예측: 기존 계약 만기 + 수동 입력 입주 물량."""
from __future__ import annotations

from .settings import LEAD_MONTHS, WEIGHT_DEFAULT, WEIGHT_RR_USED

BANDS = ["59", "74", "84", "90+"]


def add_months(ym: str, n: int) -> str:
    y, m = int(ym[:4]), int(ym[5:7])
    t = y * 12 + (m - 1) + n
    return f"{t // 12:04d}-{t % 12 + 1:02d}"


def build_forecast(deals: list[dict], move_in: list[dict], today: str, lead: int = LEAD_MONTHS) -> dict:
    start = add_months(today[:7], 1)
    months = [add_months(start, i) for i in range(12)]
    idx = {m: i for i, m in enumerate(months)}
    bands = {b: {"expiry": [0.0] * 12, "move_in": [0.0] * 12} for b in BANDS}
    per_complex: dict[str, dict[str, list[float]]] = {}

    for d in deals:
        if d.get("kind") not in ("new", "renew") or not d.get("term_end") or d.get("band") not in bands:
            continue
        i = idx.get(add_months(d["term_end"], -lead))
        if i is None:
            continue
        w = WEIGHT_RR_USED if d.get("rr_used") else WEIGHT_DEFAULT
        bands[d["band"]]["expiry"][i] += w
        per_complex.setdefault(d["cid"], {}).setdefault(d["band"], [0.0] * 12)[i] += w

    for mv in move_in:
        i = idx.get(mv["month"])
        if i is None:
            continue
        for b, share in (mv.get("band_share") or {}).items():
            if b in bands:
                bands[b]["move_in"][i] += mv["units"] * share

    peak = {}
    for b, v in bands.items():
        tot = [e + m for e, m in zip(v["expiry"], v["move_in"])]
        mean = sum(tot) / 12
        if mean > 0:
            j = max(range(12), key=lambda k: tot[k])
            peak[b] = {"month": months[j], "ratio": round(tot[j] / mean, 1)}
        v["expiry"] = [round(x, 1) for x in v["expiry"]]
        v["move_in"] = [round(x, 1) for x in v["move_in"]]

    pc = {c: {b: [round(x, 1) for x in arr] for b, arr in bb.items()} for c, bb in per_complex.items()}
    return {"months": months, "lead": lead, "bands": bands, "complex": pc, "peak": peak}
