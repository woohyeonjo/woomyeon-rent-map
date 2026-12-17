"""일반인이 계약할 수 없는 공공임대(장기전세·국민임대 등)로 보이는 거래를 걸러낸다.

- 보증금이 100만 원 단위로 떨어지지 않는다 (공공임대는 산식으로 정해져 끝자리가 남는다)
- 같은 면적대·같은 해 시세(전세 환산 중위값)의 절반 미만이다
"""
from __future__ import annotations

from statistics import median

from .deals import Deal, area_band
from .trend import equiv

LOW_RATIO = 0.5


def odd_deposit(d: Deal) -> bool:
    return d.deposit % 100 != 0


def market_mask(deals: list[Deal], rate_pct: float) -> list[bool]:
    """True = 일반 시장 거래로 본다."""
    pool: dict[tuple, list[int]] = {}
    for d in deals:
        if not odd_deposit(d):
            pool.setdefault((area_band(d.area), d.year), []).append(equiv(d.deposit, d.rent, rate_pct))
    med = {k: median(v) for k, v in pool.items() if len(v) >= 5}

    def ok(d: Deal) -> bool:
        if odd_deposit(d):
            return False
        m = med.get((area_band(d.area), d.year))
        return m is None or equiv(d.deposit, d.rent, rate_pct) >= LOW_RATIO * m

    return [ok(d) for d in deals]


def drop_public_like(deals: list[Deal], rate_pct: float) -> list[Deal]:
    return [d for d, ok in zip(deals, market_mask(deals, rate_pct)) if ok]
