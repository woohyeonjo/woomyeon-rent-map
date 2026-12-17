import pytest

from collector.forecast import add_months, build_forecast
from collector.trend import build_trend, equiv


def dd(**k):
    base = dict(kind="new", rr_used=False, term_end="2027-05", band="59", cid="a", ym="2026-01", deposit=50000, rent=0)
    base.update(k)
    return base


def test_add_months():
    assert add_months("2026-12", 1) == "2027-01"
    assert add_months("2027-01", -2) == "2026-11"


def test_weights_and_lead():
    f = build_forecast([dd(kind="renew", rr_used=True), dd()], [], today="2026-12-21")
    i = f["months"].index("2027-03")
    assert f["bands"]["59"]["expiry"][i] == pytest.approx(1.3)
    assert f["complex"]["a"]["59"][i] == pytest.approx(1.3)


def test_unknown_or_missing_term_excluded():
    f = build_forecast([dd(kind="unknown"), dd(term_end=None)], [], today="2026-12-21")
    assert sum(f["bands"]["59"]["expiry"]) == 0


def test_outside_12_months_excluded():
    f = build_forecast([dd(term_end="2029-01"), dd(term_end="2026-12")], [], today="2026-12-21")
    assert sum(f["bands"]["59"]["expiry"]) == 0
    assert f["months"][0] == "2027-01" and len(f["months"]) == 12


def test_move_in_split_by_band():
    mv = [{"name": "x", "units": 100, "month": "2027-05", "band_share": {"59": 0.4, "84": 0.6}}]
    f = build_forecast([], mv, today="2026-12-21")
    i = f["months"].index("2027-05")
    assert f["bands"]["59"]["move_in"][i] == 40 and f["bands"]["84"]["move_in"][i] == 60


def test_peak_ratio():
    f = build_forecast([dd(term_end="2027-05"), dd(term_end="2027-05"), dd(term_end="2027-08")], [], today="2026-12-21")
    assert f["peak"]["59"]["month"] == "2027-03"
    assert f["peak"]["59"]["ratio"] == pytest.approx(1.0 / (1.5 / 12), abs=0.1)


def test_equiv_formula():
    assert equiv(10000, 100, 4.8) == 35000


def test_trend_only_new_and_pooled_median():
    deals = [dd(ym="2026-01", deposit=40000), dd(ym="2026-02", deposit=50000), dd(ym="2026-03", deposit=60000, rent=100),
             dd(ym="2026-03", deposit=1, kind="renew")]
    t = build_trend(deals, 5.0)
    rows = {r["ym"]: r for r in t["bands"]["59"]}
    assert rows["2026-03"]["n"] == 3
    assert rows["2026-03"]["equiv"] == 50000  # 40000, 50000, 60000+24000 → 중위 50000
    assert rows["2026-03"]["rent_share"] == pytest.approx(0.33, abs=0.01)


def test_change_6m():
    deals = [dd(ym="2026-01", deposit=50000), dd(ym="2026-07", deposit=55000)]
    t = build_trend(deals, 5.0)
    # 2026-07 묶음 = 05,06,07 → 55000 / 2026-01 묶음 → 50000
    assert t["summary"]["59"]["change_6m"] == pytest.approx(0.1)


def test_change_6m_none_when_short():
    t = build_trend([dd(ym="2026-01")], 5.0)
    assert t["summary"]["59"]["change_6m"] is None
