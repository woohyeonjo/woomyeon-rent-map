import json

from collector.geo import Geocoder, haversine_km


class FakeResp:
    def __init__(self, docs):
        self.docs = docs

    def raise_for_status(self):
        pass

    def json(self):
        return {"documents": self.docs}


class FakeSession:
    def __init__(self, docs):
        self.docs = docs
        self.calls = 0

    def get(self, *a, **k):
        self.calls += 1
        return FakeResp(self.docs)


def test_haversine_known_distance():
    # 서울시청 ↔ 강남역 ≈ 8.8km
    assert 8.5 < haversine_km((37.5663, 126.9779), (37.4979, 127.0276)) < 9.1


def test_geocoder_uses_cache(tmp_path):
    p = tmp_path / "g.json"
    p.write_text(json.dumps({"주소": [37.0, 127.0]}), encoding="utf-8")
    s = FakeSession([])
    g = Geocoder(p, "k", session=s)
    assert g.locate("주소") == (37.0, 127.0)
    assert s.calls == 0


def test_geocoder_failure_returns_none_and_is_cached(tmp_path):
    s = FakeSession([])
    g = Geocoder(tmp_path / "g.json", "k", session=s)
    assert g.locate("없는 주소") is None
    assert g.locate("없는 주소") is None
    assert s.calls == 1
    g.save()
    assert json.loads((tmp_path / "g.json").read_text(encoding="utf-8")) == {"없는 주소": None}


def test_geocoder_parses_lat_lng(tmp_path):
    g = Geocoder(tmp_path / "g.json", "k", session=FakeSession([{"x": "127.02", "y": "37.46"}]))
    assert g.locate("a") == (37.46, 127.02)
