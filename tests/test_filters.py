from collector.deals import Deal
from collector.filters import drop_public_like


def d(deposit, rent=0, area=59.9, year=2026):
    return Deal("11650", "우면동", "1", "x", year, 6, 1, 3, area, deposit, rent, "new", False, None)


def test_odd_deposit_dropped():
    assert drop_public_like([d(6497, 25), d(50000)], 4.33) == [d(50000)]


def test_far_below_market_dropped():
    market = [d(50000), d(52000), d(48000), d(51000), d(49000)]
    assert drop_public_like(market + [d(2000, 40)], 4.33) == market


def test_not_enough_market_keeps_cheap_round_deal():
    assert drop_public_like([d(2000, 40)], 4.33) == [d(2000, 40)]


def test_market_is_per_year_and_band():
    market = [d(50000)] * 5
    other = d(20000, area=84.9)  # 84 구간은 비교 대상이 부족 → 유지
    old = d(20000, year=2021)
    assert other in drop_public_like(market + [other, old], 4.33)
    assert old in drop_public_like(market + [other, old], 4.33)
