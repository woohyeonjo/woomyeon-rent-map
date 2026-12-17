"""프로젝트 상수. 개인 재무값은 여기 두지 않는다."""

LAWD_CODES = {
    "11650": "서울특별시 서초구",
    "11680": "서울특별시 강남구",
    "41290": "경기도 과천시",
}
CAMPUS_ADDRESS = "서울특별시 서초구 성촌길 33"
RADIUS_KM = 3.0  # 자전거 15분 근사
WALK_KM = 1.0  # 걸어서 15분 근사
BACKFILL_FROM = "202101"
REFRESH_MONTHS = 3  # 늦은 신고를 반영하려고 매주 다시 받는 최근 개월 수
MIN_AREA = 55.0

# 매물 출회 예측
LEAD_MONTHS = 2
WEIGHT_RR_USED = 0.8
WEIGHT_DEFAULT = 0.5

# 전월세전환율(%). 시세 추세의 전세 환산가에만 쓴다.
# 서울 아파트 전월세전환율. KB부동산 2026-11 4.33% 보도 기준 (한국부동산원 서울 전체 주택 5.6%는 아파트 외 포함).
CONVERSION_RATE_PCT = 4.33

# 화면용 deals.json에 담는 최근 개월 수 (추세·예측은 전체 기간으로 계산)
DISPLAY_MONTHS = 12
