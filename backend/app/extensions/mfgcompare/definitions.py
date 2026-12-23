"""이 확장이 글자로 쥔 타입 · 값과, 값과 함께 화면에 나가는 말.

**온톨로지 정의(`ontology/mfglens-ontology.json`)의 짝이다.** 타입의 slug 와 선택 값이
여기 박혀 있다 — 정의에서 이름을 바꾸면 여기도 함께 바꾼다. 화면에서 바꾸는 길은
`services.held_types` 가 까닭을 말하고 막는다.
"""

from __future__ import annotations

BENCHMARK = "benchmark"
COMPANY = "company"
SEGMENT = "segment"
PRODUCT = "product_category"
COUNTRY = "country"
DISCLOSURE = "disclosure"
COMPANY_FACTS = "company_financials"
SEGMENT_FACTS = "segment_financials"
OUTPUT = "production"
EFFICIENCY = "efficiency"
COST_MIX = "cost_breakdown"
TRADE = "market_stat"
TARIFF = "tariff_total"
PLANT = "plant_account"
FX = "fx_rate"
ENTITY = "entity"
ENTITY_FACTS = "entity_financials"
ENTITY_CHANGE = "entity_change"
CITY = "city"
FACTOR = "country_indicator"

#: 하나라도 없으면 비교 화면이 서지 않는 타입.
REQUIRED = (BENCHMARK, COMPANY, SEGMENT, PRODUCT)

#: 없으면 그 층만 비는 타입.
FACTS = (
    COUNTRY,
    DISCLOSURE,
    COMPANY_FACTS,
    SEGMENT_FACTS,
    OUTPUT,
    EFFICIENCY,
    COST_MIX,
    TRADE,
    TARIFF,
    PLANT,
    FX,
)

#: 법인 지도 — 앞의 셋이 없으면 화면이 서지 않고, 뒤의 것이 없으면 그 값만 빈다.
NETWORK_REQUIRED = (COMPANY, ENTITY, COUNTRY)
NETWORK_FACTS = (
    PRODUCT,
    DISCLOSURE,
    CITY,
    ENTITY_FACTS,
    ENTITY_CHANGE,
    OUTPUT,
    PLANT,
    FACTOR,
    TARIFF,
    FX,
)

#: 이 확장이 slug 를 쥔 타입 전부 — 두 화면이 함께 쓰는 것이 많아 한 번씩만.
TYPES = tuple(dict.fromkeys((*REQUIRED, *FACTS, *NETWORK_REQUIRED, *NETWORK_FACTS)))

#: 타입이 아예 없을 때 쓰는 이름 — 있으면 정의의 이름을 쓴다.
TYPE_LABELS = {
    BENCHMARK: "비교 과제",
    COMPANY: "기업",
    SEGMENT: "사업부문",
    PRODUCT: "제품군",
    COUNTRY: "국가",
    DISCLOSURE: "공시 문서",
    COMPANY_FACTS: "기업 실적",
    SEGMENT_FACTS: "부문 실적",
    OUTPUT: "생산 · 판매 수량",
    EFFICIENCY: "부가가치 효율",
    COST_MIX: "원가 구성",
    TRADE: "국가 통계",
    TARIFF: "원산지별 합계 관세율",
    PLANT: "공장 재무 · 원가 구성",
    FX: "환율",
    ENTITY: "법인",
    ENTITY_FACTS: "법인 요약 재무",
    ENTITY_CHANGE: "법인 변동",
    CITY: "도시",
    FACTOR: "국가 생산요소 지표",
}

SIDE_RELATION = "benchmark_side"
PARENT_RELATION = "part_of"

# --- 정의의 선택 값 ----------------------------------------------------------
ANNUAL, QUARTERLY = "연간", "분기"
CONSOLIDATED = "연결"
REPORTED = "보고부문"
EXPORT = "수출"
NO_PREFERENCE = "특혜 미적용"
LOW_METAL = "15% 미만"
MAKING = "생산"
LEGAL = "법인"
PARTNERS = ("관계기업", "공동기업")
WHOLE_LIST = "전체 목록"
HEADLINE = "대표"
THOUSANDS = "천 대"
WAGE, POWER = "제조업 월평균 임금", "산업용 전기요금"

# --- 빈 값의 까닭 ------------------------------------------------------------
UNDISCLOSED = "미공시"
HIDDEN = "열람 제한으로 표시되지 않습니다"

FIELD_LABELS = {
    "revenue": "매출",
    "operating_profit": "영업이익",
    "cogs": "매출원가",
    "sga": "판관비",
    "rnd_expense": "연구개발비",
    "inventory": "재고",
    "capex": "설비투자",
    "depreciation_amortization": "감가상각",
    "capacity": "생산능력",
    "output": "생산실적",
}

#: HS 6단위의 짧은 이름 — 통계의 공식 설명은 영어 · 법령 문구라 표에서 읽히지 않는다.
#: 여기 없는 코드는 통계가 준 설명을 그대로 쓴다.
HS_NAMES = {
    "841510": "에어컨 (창문 · 벽 · 천장형)",
    "841810": "냉장 · 냉동고 (일체형)",
    "841821": "냉장고 (압축식)",
    "845011": "세탁기 (10kg 이하 전자동)",
    "845012": "세탁기 (10kg 이하 탈수기 내장)",
    "845019": "세탁기 (10kg 이하 기타)",
    "845020": "세탁기 (10kg 초과)",
    "851713": "스마트폰",
    "852872": "컬러 TV",
}

TARIFF_RULE = (
    "미국이 원산지별로 매기는 관세의 합. 특혜는 적용하고 금속 중량은 15% 이상으로 본 "
    "HS 코드 단순 평균이며, 반덤핑 관세는 제외했습니다."
)

#: 층마다 붙는 「읽을 때 주의」 — 그 값으로 말할 수 없는 것.
NOTES: dict[str, list[str]] = {
    "result": [
        "부문 이익의 정의는 회사마다 다릅니다. 회사 사이의 수준보다 같은 회사의 변화를 "
        "봅니다.",
        "연결 전체와 묶음 공시에는 비교하는 제품이 아닌 사업도 들어 있습니다.",
        "가동률은 회사가 정한 생산능력에 대한 비율이라 100%를 넘을 수 있습니다.",
    ],
    "efficiency": [
        "부가가치 = 영업이익 + 인건비 + 감가상각. 셋 중 하나라도 공시되지 않으면 "
        "계산하지 않습니다.",
        "연결 전체로 사업부의 효율을 판정하지 않습니다 — 다른 사업의 설비와 인력이 "
        "섞여 있습니다.",
        "인건비를 세는 방식이 회사마다 다릅니다(비용 주석 · 급여 증가액).",
    ],
    "price": [
        "수출 단가는 그 나라 전체의 값입니다. 한 회사의 값이 아니고, 원가가 아니라 "
        "가격입니다.",
        "비싼 까닭이 사양인지 원가인지는 이 값으로 구별되지 않습니다.",
        "색은 그 편 기업의 본사가 있는 나라입니다. 그 기업의 제품이 모두 그 나라에서 나가는 "
        "것은 아닙니다.",
    ],
    "plant": [
        "재무제표가 공개된 공장만 표시합니다. 본사 공장과 중국 공장의 값은 없습니다.",
        "재료를 싸게 사면 재료 외 비용의 비중은 커집니다. 비중이 낮다고 곧 싸게 만드는 "
        "것은 아닙니다.",
        "만드는 제품과 작업 범위(조립만 · 부품까지)가 공장마다 다릅니다.",
    ],
    "network": [
        "법인 수는 공장 수가 아닙니다. 한 법인이 공장을 여러 곳 두기도 하고, 본사의 국내 "
        "공장은 법인이 아니라 사업장으로 등록돼 있습니다.",
        "회사마다 수록 범위가 다릅니다. 법인 수는 「전체 목록」 인 회사끼리만 견줄 수 "
        "있습니다.",
        "법인의 매출에는 그룹 안의 거래가 들어 있습니다. 법인을 더한 값은 연결 매출보다 클 "
        "수 있습니다.",
        "관계 · 공동기업은 연결 실적에 들지 않아 처음에는 제외합니다. 포함하면 그 회사의 "
        "매출 전부가 더해집니다.",
        "순이익률은 그룹 안에서 정한 거래 가격의 영향을 받습니다. 낮다고 곧 제조가 뒤지는 "
        "것은 아닙니다.",
        "위치는 대부분 등기 주소의 도시입니다. 공장의 자리와 다를 수 있습니다.",
        "설립 시기는 회사가 세워진 해입니다. 인수한 법인은 그룹에 들어온 해와 다릅니다.",
    ],
    "cost_mix": [
        "「매출원가」 와 「전체 비용」 은 분모가 달라 서로 견줄 수 없습니다.",
    ],
}
