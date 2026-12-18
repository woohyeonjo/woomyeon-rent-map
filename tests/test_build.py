import gzip
import json

import pytest

from collector.build import run
from collector.deals import Deal
from collector.molit import MolitError

NEAR = (37.4700, 127.0300)
FAR = (37.5663, 126.9779)


class FakeGeo:
    def __init__(self, table):
        self.table = table

    def locate(self, a):
        return self.table.get(a)

    def save(self):
        pass


def deal(jibun="773", day=1, area=59.97, deposit=50000, rent=110, month=12, year=2026):
    return Deal("11650", "우면동", jibun, "서초힐스", year, month, day, 7, area, deposit, rent, "new", False, "2028-08")


GEO = FakeGeo({"서울특별시 서초구 우면동 773": NEAR, "서울특별시 서초구 우면동 1": FAR})
LAWDS = {"11650": "서울특별시 서초구"}


def fetcher(by_month):
    def f(lawd, ym):
        v = by_month.get(ym, [])
        if isinstance(v, Exception):
            raise v
        return v
    return f


def go(root, today, by_month, backfill):
    return run(root=root, today=today, fetch=fetcher(by_month), geocoder=GEO, backfill=backfill, lawds=LAWDS)


def out(root, name):
    return json.loads((root / "docs" / "data" / name).read_text(encoding="utf-8"))


def raw(root, ym):
    return json.loads(gzip.decompress((root / "data" / "raw" / "11650" / f"{ym}.json.gz").read_bytes()))


def test_first_run_has_no_new(tmp_path):
    meta = go(tmp_path, "2026-12-14", {"202612": [deal(day=1), deal(day=2)]}, "202612")
    assert meta["bootstrap"] is True and meta["new"] == 0
    assert len(out(tmp_path, "deals.json")) == 2


def test_second_run_marks_only_unseen_as_new(tmp_path):
    go(tmp_path, "2026-12-14", {"202612": [deal(day=1)]}, "202612")
    meta = go(tmp_path, "2026-12-21", {"202612": [deal(day=1), deal(day=2)]}, "202612")
    rows = {r[2]: r for r in out(tmp_path, "deals.json")}
    assert meta["new"] == 1 and rows[2][8] == 1 and rows[1][8] == 0


def test_duplicate_keys_get_suffix(tmp_path):
    go(tmp_path, "2026-12-14", {"202612": [deal(), deal()]}, "202612")
    ids = [r["id"] for r in raw(tmp_path, "2026-12")]
    assert len(set(ids)) == 2 and ids[1].endswith("#2")


def test_whole_area_kept_small_area_and_ungeocoded_dropped(tmp_path):
    go(tmp_path, "2026-12-14", {"202612": [deal(), deal(jibun="1"), deal(area=40.0), deal(jibun="999")]}, "202612")
    assert len(out(tmp_path, "deals.json")) == 2  # 멀어도 남는다 (반경은 화면에서)
    assert len(out(tmp_path, "complexes.json")) == 2


def test_public_like_dropped(tmp_path):
    go(tmp_path, "2026-12-14", {"202612": [deal(deposit=6497, rent=25)]}, "202612")
    assert out(tmp_path, "deals.json") == []


def test_fetch_error_keeps_existing_outputs(tmp_path):
    go(tmp_path, "2026-12-14", {"202612": [deal()]}, "202612")
    before = (tmp_path / "docs" / "data" / "deals.json").read_bytes()
    raw_before = (tmp_path / "data" / "raw" / "11650" / "2026-12.json.gz").read_bytes()
    with pytest.raises(MolitError):
        go(tmp_path, "2026-12-21", {"202611": [deal(month=11)], "202612": MolitError("limit")}, "202611")
    assert (tmp_path / "docs" / "data" / "deals.json").read_bytes() == before
    assert (tmp_path / "data" / "raw" / "11650" / "2026-12.json.gz").read_bytes() == raw_before
    assert not (tmp_path / "data" / "raw" / "11650" / "2026-11.json.gz").exists()


def test_old_months_saved_even_if_later_month_fails(tmp_path):
    with pytest.raises(MolitError):
        go(tmp_path, "2026-12-14", {"202601": [deal(month=1)], "202612": MolitError("x")}, "202601")
    assert (tmp_path / "data" / "raw" / "11650" / "2026-01.json.gz").exists()
    assert not (tmp_path / "docs" / "data" / "deals.json").exists()


def test_cached_old_months_not_refetched(tmp_path):
    go(tmp_path, "2026-08-01", {"202601": [deal(month=1)]}, "202601")
    calls = []

    def f(lawd, ym):
        calls.append(ym)
        return []
    meta = run(root=tmp_path, today="2026-12-01", fetch=f, geocoder=GEO, backfill="202601", lawds=LAWDS)
    assert "202601" not in calls and "202612" in calls
    assert meta["count"] == 1


def test_deals_json_only_recent_months(tmp_path):
    go(tmp_path, "2027-03-01", {"202601": [deal(month=1)], "202612": [deal()]}, "202601")
    assert [r[1] for r in out(tmp_path, "deals.json")] == ["2026-12"]


def test_new_month_after_bootstrap_is_new(tmp_path):
    go(tmp_path, "2026-12-14", {"202612": [deal()]}, "202612")
    meta = go(tmp_path, "2027-01-04", {"202612": [deal()], "202701": [deal(month=1, year=2027)]}, "202612")
    assert meta["new"] == 1


def test_trend_and_forecast_shapes(tmp_path):
    go(tmp_path, "2026-12-14", {"202612": [deal()]}, "202612")
    t = out(tmp_path, "trend.json")
    assert t["quarters"] == ["2026Q4"]
    assert t["areas"]["11650-우면동"]["59"] == [[1, 1, round(50000 + 110 * 12 / 0.0433) // 1000, 1]]
    assert t["centers"]["11650-우면동"][2] == "우면동"
    f = out(tmp_path, "forecast.json")
    assert len(f["months"]) == 12 and "move_in" in f


def test_resume_after_failure_is_still_bootstrap(tmp_path):
    with pytest.raises(MolitError):
        go(tmp_path, "2026-12-14", {"202601": [deal(month=1)], "202612": MolitError("x")}, "202601")
    meta = go(tmp_path, "2026-12-14", {"202601": [deal(month=1)], "202612": [deal()]}, "202601")
    assert meta["bootstrap"] is True and meta["new"] == 0


def test_focus_has_full_history_of_focus_umds_only(tmp_path):
    (tmp_path / "config").mkdir()
    (tmp_path / "config" / "focus.yaml").write_text("umds: [우면동]\ndefault: [서초힐스, 없는단지]\n", encoding="utf-8")
    go(tmp_path, "2027-03-01", {"202601": [deal(month=1)], "202612": [deal(), deal(jibun="1")]}, "202601")
    f = out(tmp_path, "focus.json")
    names = {ci: c[0] for ci, c in f["complexes"].items()}
    assert sorted(names.values()) == ["서초힐스", "서초힐스"]  # 우면동 773, 1 둘 다 (이름 같아도 단지 다름)
    assert [d[1] for d in f["deals"]] == ["2026-01", "2026-12", "2026-12"]  # 오래된 달도 남는다
    assert len(f["deals"][0]) == 10 and f["rate"] > 0
    assert [names[ci] for ci in f["default"]] == ["서초힐스", "서초힐스"]
