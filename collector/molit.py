"""국토교통부 아파트 전월세 실거래가 API."""
from __future__ import annotations

import time
import xml.etree.ElementTree as ET

import requests

from .deals import Deal, kind_of, parse_term_end, to_int

URL = "https://apis.data.go.kr/1613000/RTMSDataSvcAptRent/getRTMSDataSvcAptRent"
ROWS = 1000


class MolitError(RuntimeError):
    pass


def _t(item: ET.Element, tag: str) -> str:
    el = item.find(tag)
    return (el.text or "").strip() if el is not None and el.text else ""


def _check(root: ET.Element) -> None:
    code = root.findtext("header/resultCode") or root.findtext(".//returnReasonCode")
    msg = root.findtext("header/resultMsg") or root.findtext(".//returnAuthMsg") or ""
    if code is None or code.strip() not in ("00", "000"):
        raise MolitError(f"API 오류: code={code} msg={msg}")


def parse_items(xml_text: str, lawd: str) -> list[Deal]:
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError as e:
        raise MolitError(f"XML 파싱 실패: {xml_text[:200]!r}") from e
    _check(root)
    deals = []
    for it in root.iter("item"):
        deals.append(
            Deal(
                lawd=lawd,
                umd=_t(it, "umdNm"),
                jibun=_t(it, "jibun"),
                apt=_t(it, "aptNm"),
                year=to_int(_t(it, "dealYear")),
                month=to_int(_t(it, "dealMonth")),
                day=to_int(_t(it, "dealDay")),
                floor=to_int(_t(it, "floor")),
                area=float(_t(it, "excluUseAr") or 0),
                deposit=to_int(_t(it, "deposit")),
                rent=to_int(_t(it, "monthlyRent")),
                kind=kind_of(_t(it, "contractType")),
                rr_used=_t(it, "useRRRight") == "사용",
                term_end=parse_term_end(_t(it, "contractTerm")),
            )
        )
    return deals


def _total(xml_text: str) -> int:
    root = ET.fromstring(xml_text)
    return to_int(root.findtext("body/totalCount"))


def fetch_month(lawd: str, ymd: str, key: str, session: requests.Session | None = None) -> list[Deal]:
    s = session or requests.Session()
    out: list[Deal] = []
    page = 1
    while True:
        params = {"serviceKey": key, "LAWD_CD": lawd, "DEAL_YMD": ymd, "numOfRows": ROWS, "pageNo": page}
        text = None
        for attempt in range(5):
            try:
                r = s.get(URL, params=params, timeout=30)
                r.raise_for_status()
                text = r.text
                break
            except requests.RequestException as e:
                if attempt == 4:
                    raise MolitError(f"요청 실패 {lawd} {ymd} p{page}: {e}") from e
                time.sleep(3 * 2 ** attempt)  # 3, 6, 12, 24초
        out.extend(parse_items(text, lawd))
        if page * ROWS >= _total(text):
            return out
        page += 1
