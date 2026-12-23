/**
 * 법인 지도의 응답 모양 — 백엔드 `network_schemas.py` 의 짝(`../api.test.ts` 가 견준다).
 *
 * 금액은 **억원**, 수량은 **천 대**다. 빈 값은 0 이 아니라 「모른다」 — 더하지 않고 몇 곳인지 센다.
 */

import { api } from '@/shared/api/client'

export interface NetworkPlace {
  code: string
  count: number
}

export interface NetworkCompany {
  id: string
  key: string
  label: string
  short: string
  home: string | null
  /** 수록 범위 — 전체 목록 · 주요 자회사만 · 일부만. */
  scope: string | null
  scope_note: string | null
  /** 회사가 공시한 종속기업 수. */
  listed: number | null
  /** 아래 수는 모두 관계 · 공동기업을 뺀 것이다. */
  entities: number
  sites: number
  partners: number
  producing: number
  countries: number
  top: NetworkPlace[]
  with_revenue: number
  with_assets: number
}

export interface NetworkCountry {
  code: string
  label: string
  region: string
}

export interface NetworkProduct {
  id: string
  key: string
  label: string
  parent: string | null
}

export interface ShadeValue {
  value: number
  year: number | null
}

/** 지도의 배경 — 나라마다 값 하나. `cuts` 는 다섯 단계를 가르는 네 값이다. */
export interface Shade {
  key: string
  label: string
  unit: string
  digits: number
  cuts: number[]
  note: string
  values: Record<string, ShadeValue>
}

export interface Network {
  ready: boolean
  missing_types: string[]
  notices: string[]
  notes: string[]
  companies: NetworkCompany[]
  countries: NetworkCountry[]
  products: NetworkProduct[]
  shades: Shade[]
}

/** 그 공장 하나의 수량 — 천 대. */
export interface Made {
  kind: 'output' | 'capacity'
  product: string | null
  item: string | null
  year: number
  value: number
  note: string | null
}

export interface Entity {
  id: string
  /** 소속 기업의 id. */
  company: string
  label: string
  name: string | null
  /** 법인 · 사업장. */
  unit: string | null
  /** 지배회사 · 종속기업 · 관계기업 · 공동기업. */
  tie: string | null
  country: string | null
  city: string | null
  /** 위치의 근거 — 주소 · 생산지 · 이름 · 가까운 도시. */
  basis: string | null
  roles: string[]
  products: string[]
  since: number | null
  year: number | null
  revenue: number | null
  before: number | null
  assets: number | null
  net: number | null
  made: Made[]
  paper: string | null
  page: string | null
}

export interface City {
  label: string
  country: string | null
  lat: number
  lon: number
}

export interface Paper {
  label: string
  url: string | null
}

export interface EntityChange {
  company: string
  year: number
  /** 편입 · 제외. */
  direction: string
  kind: string | null
  name: string
  entity: string | null
  region: string | null
  paper: string | null
  page: string | null
}

export interface Entities {
  entities: Entity[]
  cities: Record<string, City>
  changes: EntityChange[]
  papers: Record<string, Paper>
  /** 열람 제한으로 가려진 금액. */
  hidden: ('revenue' | 'assets' | 'net')[]
}

/** 법인 · 기업 타입의 slug — 객체 화면으로 가는 링크가 쓴다. */
export const ENTITY_TYPE = 'entity'
export const COMPANY_TYPE = 'company'

const BASE = '/ext/mfgcompare/network'

export const networkApi = {
  overview: () => api.get<Network>(BASE),
  entities: (companies: string[]) =>
    api.get<Entities>(
      `${BASE}/entities?${new URLSearchParams(companies.map((id) => ['company', id])).toString()}`,
    ),
}
