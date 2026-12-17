"""거래 자료형과 작은 변환 함수들."""
from __future__ import annotations

import re
from dataclasses import asdict, dataclass


@dataclass(frozen=True)
class Deal:
    lawd: str
    umd: str
    jibun: str
    apt: str
    year: int
    month: int
    day: int
    floor: int
    area: float
    deposit: int  # 만원
    rent: int  # 만원
    kind: str  # "new" | "renew" | "unknown"
    rr_used: bool
    term_end: str | None  # "YYYY-MM"

    def to_dict(self) -> dict:
        return asdict(self)

    @staticmethod
    def from_dict(d: dict) -> "Deal":
        return Deal(**d)


def area_band(area: float) -> str | None:
    if area < 55:
        return None
    if area <= 65:
        return "59"
    if area < 80:
        return "74"
    if area <= 90:
        return "84"
    return "90+"


_TERM = re.compile(r"(\d{2})\.(\d{2})\s*~\s*(\d{2})\.(\d{2})")


def parse_term_end(text: str | None) -> str | None:
    m = _TERM.search(text or "")
    if not m:
        return None
    return f"20{m.group(3)}-{m.group(4)}"


def to_int(text: str | None) -> int:
    s = (text or "").replace(",", "").strip()
    if not s:
        return 0
    return int(float(s))


def kind_of(contract_type: str | None) -> str:
    t = (contract_type or "").strip()
    if t == "신규":
        return "new"
    if t == "갱신":
        return "renew"
    return "unknown"
