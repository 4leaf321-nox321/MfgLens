"""확장 `mfgcompare` 의 응답 모양.

**값마다 근거가 붙는다** — `MfgFigureOut.evidence` 는 `MfgCompareOut.records` 의 열쇠다. 같은
기록이 여러 값의 근거가 되므로 기록은 한 번만 싣고 값은 열쇠만 든다. 빈 값에는
까닭(`missing`)이 붙는다 — 빈칸만 주면 0 인지, 공개되지 않은 것인지, 아직 모으지 않은 것인지
알 수 없다.

이름 앞의 `Mfg` 는 떼지 않는다 — OpenAPI 의 이름은 앱 전체가 함께 쓴다. `RecordOut` 처럼 흔한
이름이 다른 모듈의 것과 겹치면 **그쪽 이름까지** 긴 것으로 바뀌어 화면의 타입이 깨진다.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

Side = Literal["A", "B"]


class MfgRecordOut(BaseModel):
    """값의 근거가 된 기록 하나."""

    type_slug: str
    label: str
    source: str | None = None
    """문서 · 통계의 이름."""
    url: str | None = None
    where: str | None = None
    """그 안의 자리 — 쪽 · 주석 번호 · 표 이름."""
    basis: str | None = None
    """값의 성격 — 공시 원문 · 공시값으로 계산 · 추정."""
    note: str | None = None


class MfgFigureOut(BaseModel):
    """값 하나. `value` 가 비면 `missing` 이 까닭을 말한다."""

    value: float | None = None
    before: float | None = None
    """전년(바로 앞 회계연도)의 같은 값."""
    missing: str | None = None
    evidence: list[str] = Field(default_factory=list)


class MfgCaseOut(BaseModel):
    """목록의 비교 과제 하나."""

    id: str
    label: str
    question: str | None
    products: list[str]
    year_from: int | None
    year_to: int | None
    progress: str | None
    a: list[str]
    b: list[str]


class MfgCasesOut(BaseModel):
    ready: bool
    missing_types: list[str]
    items: list[MfgCaseOut]


class MfgMarginOut(BaseModel):
    """영업이익률 하나 — 어느 단위의 것인지(`scope`)를 늘 함께 준다."""

    scope: Literal["own", "bundle", "part"]
    """own = 대상 자신(기업이면 연결 전체) · bundle = 묶음 공시 · part = 대상 안의 부문."""
    label: str
    figure: MfgFigureOut
    revenue_won: float | None = None
    """매출(조원) — 그 해 평균 환율로 환산."""


class MfgQuarterOut(BaseModel):
    quarter: str
    """달력 분기 — `2025Q1`. 회계연도가 다른 회사도 끝난 달로 맞춘다."""
    value: float | None = None
    evidence: list[str] = Field(default_factory=list)


class MfgOutputOut(BaseModel):
    """제품 하나의 생산 — 가동률은 인쇄된 값이 먼저이고, 없으면 생산실적 ÷ 생산능력."""

    label: str
    item: str | None = None
    """문서가 적은 품목 이름 — 제품군과 범위가 다를 때만(「TV, 모니터 등」)."""
    year: int
    unit: str | None
    utilization: MfgFigureOut
    capacity: float | None = None
    output: float | None = None
    sales: float | None = None


class MfgEfficiencyOut(BaseModel):
    status: str | None
    """계산됨 · 일부 미공시 · 미공시. 기록이 없으면 비어 있다."""
    missing: str | None
    labour_share: MfgFigureOut
    """인건비 ÷ 부가가치(%)."""
    per_ppe: MfgFigureOut
    """부가가치 ÷ 유형자산(배)."""
    per_head: MfgFigureOut
    """인당 부가가치(천 달러)."""
    value_ratio: MfgFigureOut
    """부가가치율(%) — 부가가치 ÷ 매출."""


class MfgProfileOut(BaseModel):
    """연결 손익의 모양 — 앞의 넷은 매출 100 에 대한 몫이다."""

    cogs: MfgFigureOut
    sga: MfgFigureOut
    rnd: MfgFigureOut
    profit: MfgFigureOut
    inventory_days: MfgFigureOut
    capex_ratio: MfgFigureOut
    """설비투자 ÷ 감가상각(%)."""


class MfgCostPartOut(BaseModel):
    item: str
    share: float
    evidence: list[str] = Field(default_factory=list)


class MfgCostMixOut(BaseModel):
    basis: str
    label: str | None
    """제품군 · 부문 — 비면 기업 전체."""
    parts: list[MfgCostPartOut]
    missing: str | None = None
    evidence: list[str] = Field(default_factory=list)
    """비중이 하나도 없을 때의 근거 — 비중이 있으면 항목마다 따로 든다."""


class MfgPartyOut(BaseModel):
    """비교 대상 하나 — 기업 또는 사업부문."""

    id: str
    type_slug: str
    short: str
    alias: str | None
    """이름의 괄호 안 — 「폭스콘」 · 「영상디스플레이」."""
    side: Side
    role: str | None
    company_id: str
    margins: list[MfgMarginOut]
    """첫 줄이 대표 값이다 — 자신의 값이 없으면 묶음 공시가 앞에 선다."""
    quarters: list[MfgQuarterOut]
    quarters_of: str | None
    """분기 추이가 어느 단위의 것인가(「연결 전체」 · 부문 이름)."""
    outputs: list[MfgOutputOut]
    outputs_missing: str | None
    efficiency: MfgEfficiencyOut | None
    """사업부문의 것 — 기업이면 비고 `MfgCompanyOut.efficiency` 를 본다."""


class MfgCompanyOut(BaseModel):
    """비교 대상이 속한 기업 하나 — 연결 전체의 값."""

    id: str
    short: str
    side: Side
    direct: bool
    """기업 자신이 비교 대상인가 — 아니면 사업부문의 참고 값이다."""
    efficiency: MfgEfficiencyOut
    profile: MfgProfileOut
    cost_mix: list[MfgCostMixOut]


class MfgExportCountryOut(BaseModel):
    code: str
    label: str
    side: Side | None
    """그 나라가 어느 편 기업의 본사 소재국인가."""
    per_kg: MfgFigureOut
    per_unit: MfgFigureOut
    value_usd_m: float | None = None
    growth: float | None = None
    """수출액 전년 대비(%)."""


class MfgExportOut(BaseModel):
    hs_code: str
    label: str
    product: str | None
    countries: list[MfgExportCountryOut]


class MfgExportsOut(BaseModel):
    year: int | None
    unit: Literal["kg", "unit"]
    """먼저 표시할 단위 — 양편의 본사 소재국이 모두 값을 가진 쪽."""
    items: list[MfgExportOut]


class MfgTariffOriginOut(BaseModel):
    code: str
    label: str
    side: Side | None
    rates: list[MfgFigureOut]
    """`MfgTariffsOut.products` 와 같은 차례."""


class MfgTariffsOut(BaseModel):
    as_of: str | None
    rule: str
    products: list[str]
    origins: list[MfgTariffOriginOut]


class MfgPlantYearOut(BaseModel):
    year: int
    nonmaterial: float


class MfgPlantOut(BaseModel):
    """공장(생산법인) 하나 — 비중은 영업비용에 대한 %."""

    label: str
    company: str
    side: Side | None
    country: str | None
    product: str | None
    year: int
    nonmaterial: MfgFigureOut
    material: float | None = None
    service: float | None = None
    labor: float | None = None
    depreciation: float | None = None
    other: float | None = None
    margin: float | None = None
    """영업이익률(%)."""
    currency: str | None = None
    unit_cost: float | None = None
    """대당 매출원가."""
    unit_nonmaterial: float | None = None
    """대당 재료 외 비용."""
    units_per_head: float | None = None
    employees: float | None = None
    history: list[MfgPlantYearOut]


class MfgSpanOut(BaseModel):
    """한 편의 값의 폭 — 값이 있는 대상만."""

    low: float | None = None
    high: float | None = None
    known: int = 0
    total: int = 0
    names: list[str] = Field(default_factory=list)
    """값이 있는 대상 — 어느 값인지 괄호로 밝힌다."""
    missing: str | None = None


class MfgHighlightOut(BaseModel):
    """맨 위의 요약 하나."""

    key: Literal["margin", "labour", "price", "plant"]
    label: str
    unit: str
    digits: int
    detail: str
    a: MfgSpanOut
    b: MfgSpanOut


class MfgCompareOut(BaseModel):
    id: str
    label: str
    question: str | None
    caveat: str | None
    progress: str | None
    products: list[str]
    years: list[int]
    year: int
    notices: list[str]
    """층이 통째로 비는 까닭 · 표시하지 않은 것."""
    notes: dict[str, list[str]]
    """층마다의 「읽을 때 주의」."""
    highlights: list[MfgHighlightOut]
    parties: list[MfgPartyOut]
    companies: list[MfgCompanyOut]
    exports: MfgExportsOut
    tariffs: MfgTariffsOut
    plants: list[MfgPlantOut]
    records: dict[str, MfgRecordOut]
