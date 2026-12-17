import json

import pytest

from collector.build import run
from collector.deals import Deal
from collector.molit import MolitError
from collector.settings import CAMPUS_ADDRESS

CAMPUS = (37.4650, 127.0228)
NEAR = (37.4700, 127.0300)  # 약 0.8km
FAR = (37.5663, 126.9779)  # 서울시청


class FakeGeo:
    def __init__(self, table):
        self.table = {CAMPUS_ADDRESS: CAMPUS, **table}

    def locate(self, a):
        return self.table.get(a)

    def save(self):
        pass


def deal(jibun="773", day=1, area=59.97, deposit=50000, rent=110, month=12):
    return Deal("11650", "우면동", jibun, "서초힐스", 2026, month, day, 7, area, deposit, rent, "new", False, "2028-08")


GEO = FakeGeo({"서울특별시 서초구 우면동 773": NEAR, "서울특별시 서초구 우면동 1": FAR})


def fetcher(by_month):
    def f(lawd, ym):
        if lawd != "11650":
            return []
        v = by_month.get(ym, [])
        if isinstance(v, Exception):
            raise v
        return v
    return f


def out(root, name):
    return json.loads((root / "docs" / "data" / name).read_text(encoding="utf-8"))


def test_first_run_has_no_new(tmp_path):
    meta = run(root=tmp_path, today="2026-12-14", fetch=fetcher({"202612": [deal(day=1), deal(day=2)]}),
               geocoder=GEO, backfill="202612")
    assert meta["bootstrap"] is True and meta["new_ids"] == []
    assert len(out(tmp_path, "deals.json")) == 2


def test_second_run_marks_only_unseen_as_new(tmp_path):
    run(root=tmp_path, today="2026-12-14", fetch=fetcher({"202612": [deal(day=1)]}), geocoder=GEO, backfill="202612")
    meta = run(root=tmp_path, today="2026-12-21", fetch=fetcher({"202612": [deal(day=1), deal(day=2)]}),
               geocoder=GEO, backfill="202612")
    rows = {r["day"]: r for r in out(tmp_path, "deals.json")}
    assert meta["new_ids"] == [rows[2]["id"]]
    assert rows[1]["first_seen"] == "2026-12-14"


def test_duplicate_keys_get_suffix(tmp_path):
    run(root=tmp_path, today="2026-12-14", fetch=fetcher({"202612": [deal(), deal()]}), geocoder=GEO, backfill="202612")
    ids = [r["id"] for r in out(tmp_path, "deals.json")]
    assert len(set(ids)) == 2 and ids[1].endswith("#2")


def test_outside_radius_small_area_and_ungeocoded_dropped(tmp_path):
    ds = [deal(), deal(jibun="1"), deal(area=40.0), deal(jibun="999")]
    run(root=tmp_path, today="2026-12-14", fetch=fetcher({"202612": ds}), geocoder=GEO, backfill="202612")
    assert len(out(tmp_path, "deals.json")) == 1
    c = out(tmp_path, "complexes.json")["11650-우면동-773"]
    assert c["walk"] is True and c["dist_km"] < 1.0


def test_fetch_error_keeps_existing_outputs(tmp_path):
    run(root=tmp_path, today="2026-12-14", fetch=fetcher({"202612": [deal()]}), geocoder=GEO, backfill="202612")
    before = (tmp_path / "docs" / "data" / "deals.json").read_text(encoding="utf-8")
    raw_before = (tmp_path / "data" / "raw" / "11650" / "2026-12.json").read_text(encoding="utf-8")
    with pytest.raises(MolitError):
        run(root=tmp_path, today="2026-12-21",
            fetch=fetcher({"202611": [deal(month=11)], "202612": MolitError("limit")}), geocoder=GEO, backfill="202611")
    assert (tmp_path / "docs" / "data" / "deals.json").read_text(encoding="utf-8") == before
    assert (tmp_path / "data" / "raw" / "11650" / "2026-12.json").read_text(encoding="utf-8") == raw_before
    assert not (tmp_path / "data" / "raw" / "11650" / "2026-11.json").exists()


def test_cached_old_months_not_refetched(tmp_path):
    run(root=tmp_path, today="2026-08-01", fetch=fetcher({"202601": [deal(month=1)]}), geocoder=GEO, backfill="202601")
    calls = []

    def f(lawd, ym):
        calls.append(ym)
        return []
    run(root=tmp_path, today="2026-12-01", fetch=f, geocoder=GEO, backfill="202601")
    assert "202601" not in calls and "202612" in calls
    assert len(out(tmp_path, "deals.json")) == 1


def test_sample_data_counts_as_bootstrap(tmp_path):
    d = tmp_path / "docs" / "data"
    d.mkdir(parents=True)
    (d / "deals.json").write_text('[{"id":"x1","first_seen":"2026-01-01"}]', encoding="utf-8")
    (d / "meta.json").write_text('{"sample": true}', encoding="utf-8")
    meta = run(root=tmp_path, today="2026-12-14", fetch=fetcher({"202612": [deal()]}), geocoder=GEO, backfill="202612")
    assert meta["bootstrap"] is True and meta["new_ids"] == []
    assert "sample" not in out(tmp_path, "meta.json")


def test_deals_json_only_recent_months(tmp_path):
    run(root=tmp_path, today="2027-03-01", fetch=fetcher({"202601": [deal(month=1)], "202612": [deal()]}),
        geocoder=GEO, backfill="202601")
    assert [r["ym"] for r in out(tmp_path, "deals.json")] == ["2026-12"]


def test_old_months_outside_display_not_marked_new(tmp_path):
    f = fetcher({"202601": [deal(month=1)], "202612": [deal()]})
    run(root=tmp_path, today="2027-03-01", fetch=f, geocoder=GEO, backfill="202601")
    meta = run(root=tmp_path, today="2027-03-08", fetch=f, geocoder=GEO, backfill="202601")
    assert meta["new_ids"] == []
