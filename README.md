# woomyeon-rent-map

## 목적

**첫 화면(index.html)**: 정해 둔 단지(기본: 우면동 네이처힐 1~7단지·서초힐스·호반써밋 3곳)만 깊게 본다. 단지별 매달 절약액·전세 환산 시세·1년 변화, 가격대 비교, 매물 나올 달, 단지마다 2021년부터의 점그래프·층별 시세·갱신청구권 비율. 단지 목록은 `config/focus.yaml`의 동 전체에서 화면 ⚙으로 고른다.

**지역 지도(map.html)**: 아래 설명.

기준 위치(회사·학교 등)를 주소로 고르면, 그 반경 안 아파트의 전월세 실거래를 지도에 보여 준다.
각 거래를 "지금 집보다 매달 얼마 아끼는지"로 바꿔 보여 주고, 매물이 몰리는 달과 요즘 시세도 한 문장으로 알려 준다.
수집 지역은 서초구·강남구·과천시 전체 (collector/settings.py의 LAWD_CODES에 추가하면 넓어진다).

- 페이지: https://woohyeonjo.github.io/woomyeon-rent-map/
- 공개되는 것은 국토교통부 실거래가 공개자료뿐이다. 보증금·대출 같은 개인 값은 각 폰의 브라우저에만 저장된다.

## 실행 방법

```bash
python -m venv .venv && .venv/Scripts/pip install -r requirements.txt
cp .env.example .env   # 키 채우기
.venv/Scripts/python -m collector.build            # 수집 → docs/data/*.json
.venv/Scripts/python -m pytest -q && npm test      # 테스트
python -m http.server -d docs 8000                 # http://localhost:8000
```

- 주간 자동 실행: `.github/workflows/weekly.yml` (월 03:00 KST). Secrets: `DATA_GO_KR_KEY`, `KAKAO_REST_KEY`.
- 설정 링크: 페이지 ⚙ → 값 입력 → "설정 링크 복사" → 카톡으로 전송. 링크의 `#` 뒷부분은 서버로 전송되지 않는다.
- 신축 입주 물량은 `config/move_in.yaml`에 좌표와 함께 손으로 넣는다.
- 단지 추적 자료: `docs/data/focus.json` (focus.yaml의 동 전체, 2021년~, 공공임대 제외).
- 공공임대로 보이는 거래(100만 원 단위가 아닌 보증금, 시세 절반 미만)는 뺀다: `collector/filters.py`.
- 원본 캐시는 `data/raw/<시군구>/<YYYY-MM>.json.gz`. 지난 달은 받는 즉시 저장해서 중간에 끊겨도 이어 받는다.
- 시세 추세는 동·면적대·분기별 1,000만 원 구간 분포를 보내고, 화면에서 반경 안 동들을 합쳐 중간값을 낸다.

## 남은 할 일

- [ ] K-apt 단지별 관리비 (지금은 현재 집 ㎡당 관리비로 어림)
- [ ] 전월세전환율을 한국부동산원 최신값으로 확인 (`collector/settings.py`)
- [ ] 실제 경로 기반 자전거 15분 범위
