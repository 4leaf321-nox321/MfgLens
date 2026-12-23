/**
 * 제조 경쟁력 비교 — 서버와 주고받는 것. 서버의 `extensions/mfgcompare/schemas.py` 와 같은 모양이다.
 *
 * 생성 타입(`@/shared/api/schema`)을 쓰지 않는 까닭은 `modules/objects/api.ts` 의 「채울 곳」 과
 * 같다 — 커밋하지 않는 생성물이라 CI 의 빌드 단계에는 아직 없다. 대신 `api.test.ts` 가 아래
 * 모양을 커밋된 `openapi.json` 과 견준다 — 칸이 어긋나면 화면은 `undefined` 를 그릴 뿐이다.
 */

import { api } from '@/shared/api/client'

export type Side = 'A' | 'B'

/** 값 하나. 비면(`null`) `missing` 이 까닭을 말한다. */
export interface Figure {
  value: number | null
  /** 전년(바로 앞 회계연도)의 같은 값. */
  before: number | null
  missing: string | null
  /** `Compare.records` 의 열쇠. */
  evidence: string[]
}

/** 값의 근거가 된 기록 하나. */
export interface SourceRecord {
  type_slug: string
  label: string
  /** 문서 · 통계의 이름. */
  source: string | null
  url: string | null
  /** 그 안의 자리 — 쪽 · 주석 번호 · 표 이름. */
  where: string | null
  /** 값의 성격 — 공시 원문 · 공시값으로 계산 · 추정. */
  basis: string | null
  note: string | null
}

export interface Case {
  id: string
  label: string
  question: string | null
  products: string[]
  year_from: number | null
  year_to: number | null
  progress: string | null
  a: string[]
  b: string[]
}

export interface Cases {
  ready: boolean
  missing_types: string[]
  items: Case[]
}

export interface Margin {
  /** own = 대상 자신(기업이면 연결 전체) · bundle = 묶음 공시 · part = 대상 안의 부문. */
  scope: 'own' | 'bundle' | 'part'
  label: string
  figure: Figure
  /** 매출(조원) — 그 해 평균 환율로 환산. */
  revenue_won: number | null
}

export interface Quarter {
  /** 달력 분기 — `2025Q1`. */
  quarter: string
  value: number | null
  evidence: string[]
}

export interface Output {
  label: string
  /** 문서가 적은 품목 이름 — 제품군과 범위가 다를 때만(「TV, 모니터 등」). */
  item: string | null
  /** 기준 연도의 기록이 없으면 전년이다. */
  year: number
  unit: string | null
  utilization: Figure
  capacity: number | null
  output: number | null
  sales: number | null
}

export interface Efficiency {
  /** 계산됨 · 일부 미공시 · 미공시. 기록이 없으면 비어 있다. */
  status: string | null
  missing: string | null
  /** 인건비 ÷ 부가가치(%). */
  labour_share: Figure
  /** 부가가치 ÷ 유형자산(배). */
  per_ppe: Figure
  /** 인당 부가가치(천 달러). */
  per_head: Figure
  /** 부가가치율(%). */
  value_ratio: Figure
}

/** 연결 손익의 모양 — 앞의 넷은 매출 100 에 대한 몫이다. */
export interface Profile {
  cogs: Figure
  sga: Figure
  rnd: Figure
  profit: Figure
  inventory_days: Figure
  /** 설비투자 ÷ 감가상각(%). */
  capex_ratio: Figure
}

export interface CostPart {
  item: string
  share: number
  evidence: string[]
}

export interface CostMix {
  /** 분모 — 매출원가 구성 · 성격별 비용(전체). */
  basis: string
  /** 제품군 · 부문 — 비면 기업 전체. */
  label: string | null
  parts: CostPart[]
  missing: string | null
  /** 비중이 하나도 없을 때의 근거 — 비중이 있으면 항목마다 따로 든다. */
  evidence: string[]
}

export interface Party {
  id: string
  type_slug: string
  short: string
  /** 이름의 괄호 안 — 「폭스콘」 · 「영상디스플레이」. */
  alias: string | null
  side: Side
  role: string | null
  company_id: string
  /** 첫 줄이 대표 값이다 — 자신의 값이 없으면 묶음 공시가 앞에 선다. */
  margins: Margin[]
  quarters: Quarter[]
  /** 분기 추이가 어느 단위의 것인가. */
  quarters_of: string | null
  outputs: Output[]
  outputs_missing: string | null
  /** 사업부문의 것 — 기업이면 비고 `Company.efficiency` 를 본다. */
  efficiency: Efficiency | null
}

export interface Company {
  id: string
  short: string
  side: Side
  /** 기업 자신이 비교 대상인가 — 아니면 사업부문의 참고 값이다. */
  direct: boolean
  efficiency: Efficiency
  profile: Profile
  cost_mix: CostMix[]
}

export interface ExportCountry {
  code: string
  label: string
  /** 그 나라가 어느 편 기업의 본사 소재국인가. */
  side: Side | null
  per_kg: Figure
  per_unit: Figure
  value_usd_m: number | null
  /** 수출액 전년 대비(%). */
  growth: number | null
}

export interface Export {
  hs_code: string
  label: string
  product: string | null
  countries: ExportCountry[]
}

export type PriceUnit = 'kg' | 'unit'

export interface Exports {
  year: number | null
  /** 먼저 표시할 단위 — 양편의 본사 소재국이 모두 값을 가진 쪽. */
  unit: PriceUnit
  items: Export[]
}

export interface TariffOrigin {
  code: string
  label: string
  side: Side | null
  /** `Tariffs.products` 와 같은 차례. */
  rates: Figure[]
}

export interface Tariffs {
  as_of: string | null
  rule: string
  products: string[]
  origins: TariffOrigin[]
}

export interface PlantYear {
  year: number
  nonmaterial: number
}

/** 공장(생산법인) 하나 — 비중은 영업비용에 대한 %. */
export interface Plant {
  label: string
  company: string
  side: Side | null
  country: string | null
  product: string | null
  year: number
  nonmaterial: Figure
  material: number | null
  service: number | null
  labor: number | null
  depreciation: number | null
  other: number | null
  /** 영업이익률(%). */
  margin: number | null
  currency: string | null
  /** 대당 매출원가. */
  unit_cost: number | null
  /** 대당 재료 외 비용. */
  unit_nonmaterial: number | null
  units_per_head: number | null
  employees: number | null
  history: PlantYear[]
}

/** 한 편의 값의 폭 — 값이 있는 대상만. */
export interface Span {
  low: number | null
  high: number | null
  known: number
  total: number
  names: string[]
  missing: string | null
}

export interface Highlight {
  key: 'margin' | 'labour' | 'price' | 'plant'
  label: string
  unit: string
  digits: number
  detail: string
  a: Span
  b: Span
}

export interface Compare {
  id: string
  label: string
  question: string | null
  caveat: string | null
  progress: string | null
  products: string[]
  /** 선택할 수 있는 기준 연도. */
  years: number[]
  year: number
  /** 층이 통째로 비는 까닭 · 표시하지 않은 것. */
  notices: string[]
  /** 층마다의 「읽을 때 주의」. */
  notes: Record<string, string[]>
  highlights: Highlight[]
  parties: Party[]
  companies: Company[]
  exports: Exports
  tariffs: Tariffs
  plants: Plant[]
  records: Record<string, SourceRecord>
}

/** 비교 과제 타입의 slug — 객체 화면으로 가는 링크가 쓴다. 서버의 `definitions.BENCHMARK` 와 같다. */
export const BENCHMARK_TYPE = 'benchmark'

const BASE = '/ext/mfgcompare/benchmarks'

export const compareApi = {
  cases: () => api.get<Cases>(BASE),
  /** `year` 를 비우면 서버가 실적이 있는 가장 최근 회계연도를 준다. */
  open: (id: string, year: string | null) =>
    api.get<Compare>(`${BASE}/${id}${year ? `?year=${encodeURIComponent(year)}` : ''}`),
}
