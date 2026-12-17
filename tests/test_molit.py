from pathlib import Path

import pytest

from collector.deals import area_band, parse_term_end
from collector.molit import MolitError, parse_items

FIXTURE = Path(__file__).parent / "fixtures" / "molit_sample.xml"

ITEM_XML = """<?xml version="1.0" encoding="UTF-8"?>
<response><header><resultCode>000</resultCode><resultMsg>OK</resultMsg></header>
<body><items><item>
<aptNm>서초힐스</aptNm><umdNm> 우면동</umdNm><jibun>773</jibun><excluUseAr>59.97</excluUseAr>
<floor>7</floor><deposit>{deposit}</deposit><monthlyRent>{rent}</monthlyRent>
<dealYear>2026</dealYear><dealMonth>6</dealMonth><dealDay>27</dealDay>
<contractType>{ctype}</contractType><contractTerm>{term}</contractTerm><useRRRight></useRRRight>
</item></items><numOfRows>1000</numOfRows><pageNo>1</pageNo><totalCount>1</totalCount></body></response>"""


def test_area_band():
    assert area_band(54.9) is None
    assert area_band(59.97) == "59"
    assert area_band(74.0) == "74"
    assert area_band(84.99) == "84"
    assert area_band(101.2) == "90+"


def test_parse_term_end():
    assert parse_term_end("24.08~26.08") == "2026-08"
    assert parse_term_end("") is None
    assert parse_term_end("  ") is None


def test_parse_items_fixture():
    deals = parse_items(FIXTURE.read_text(encoding="utf-8"), "11650")
    assert deals and all(isinstance(d.deposit, int) for d in deals)
    assert {d.kind for d in deals} <= {"new", "renew", "unknown"}
    assert any(d.kind == "renew" for d in deals)
    assert any(d.rent > 0 for d in deals)


def test_parse_numbers_with_commas_and_blank_type():
    xml = ITEM_XML.format(deposit=" 40,000", rent="0", ctype="", term="")
    d = parse_items(xml, "11650")[0]
    assert (d.deposit, d.rent, d.kind, d.term_end) == (40000, 0, "unknown", None)
    assert d.umd == "우면동"


def test_new_contract_fields():
    xml = ITEM_XML.format(deposit="50,000", rent="110", ctype="신규", term="26.08~28.08")
    d = parse_items(xml, "11650")[0]
    assert (d.kind, d.term_end, d.rent) == ("new", "2028-08", 110)


def test_error_response_raises():
    err = """<OpenAPI_ServiceResponse><cmmMsgHeader><errMsg>SERVICE ERROR</errMsg>
    <returnAuthMsg>LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR</returnAuthMsg>
    <returnReasonCode>22</returnReasonCode></cmmMsgHeader></OpenAPI_ServiceResponse>"""
    with pytest.raises(MolitError):
        parse_items(err, "11650")


def test_non_xml_raises():
    with pytest.raises(MolitError):
        parse_items("Unexpected errors", "11650")
