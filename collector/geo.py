"""카카오 지오코딩(캐시)과 거리 계산."""
from __future__ import annotations

import json
import math
from pathlib import Path

import requests

from .deals import Deal
from .settings import LAWD_CODES

URL = "https://dapi.kakao.com/v2/local/search/address.json"


def complex_id(d: Deal) -> str:
    return f"{d.lawd}-{d.umd}-{d.jibun}"


def complex_address(d: Deal) -> str:
    return f"{LAWD_CODES[d.lawd]} {d.umd} {d.jibun}"


def haversine_km(a: tuple[float, float], b: tuple[float, float]) -> float:
    lat1, lng1 = map(math.radians, a)
    lat2, lng2 = map(math.radians, b)
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lng2 - lng1) / 2) ** 2
    return 2 * 6371.0 * math.asin(math.sqrt(h))


class Geocoder:
    def __init__(self, cache_path: Path, key: str, session: requests.Session | None = None):
        self.path = Path(cache_path)
        self.key = key
        self.s = session or requests.Session()
        self.cache: dict[str, list[float] | None] = (
            json.loads(self.path.read_text(encoding="utf-8")) if self.path.exists() else {}
        )
        self.dirty = False

    def locate(self, address: str) -> tuple[float, float] | None:
        if address in self.cache:
            v = self.cache[address]
            return tuple(v) if v else None
        r = self.s.get(URL, params={"query": address}, headers={"Authorization": f"KakaoAK {self.key}"}, timeout=15)
        r.raise_for_status()
        docs = r.json().get("documents", [])
        v = [float(docs[0]["y"]), float(docs[0]["x"])] if docs else None
        self.cache[address] = v
        self.dirty = True
        return tuple(v) if v else None

    def save(self) -> None:
        if self.dirty:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            self.path.write_text(json.dumps(self.cache, ensure_ascii=False, indent=0), encoding="utf-8")
            self.dirty = False
