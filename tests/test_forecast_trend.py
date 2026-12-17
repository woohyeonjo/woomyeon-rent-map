import pytest

from collector.forecast import add_months, build_forecast
from collector.trend import build_area_trend, equiv, quarter, quarter_list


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


def test_quarters():
    assert quarter("2026-03") == "2026Q1" and quarter("2026-10") == "2026Q4"
    assert quarter_list("2025Q4", "2026Q2") == ["2025Q4", "2026Q1", "2026Q2"]


def test_area_trend_sums_only_new_and_fills_gaps():
    rows = [dict(area="a", ym="2026-01", band="59", kind="new", deposit=40000, rent=0),
            dict(area="a", ym="2026-02", band="59", kind="new", deposit=50000, rent=50),
            dict(area="a", ym="2026-02", band="59", kind="renew", deposit=1, rent=0),
            dict(area="b", ym="2026-07", band="84", kind="new", deposit=80000, rent=0)]
    t = build_area_trend(rows, 5.0)
    assert t["quarters"] == ["2026Q1", "2026Q2", "2026Q3"]
    assert t["areas"]["a"]["59"] == [[2, 1, 40, 1, 62, 1], 0, 0]  # 4억, 6.2억 구간
    assert t["areas"]["b"]["84"] == [0, 0, [1, 0, 80, 1]]