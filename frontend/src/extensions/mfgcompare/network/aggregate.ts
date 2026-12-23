/**
 * 법인을 더하는 셈 — 지도 · 표 · 목록이 같은 함수를 쓴다. 셋의 숫자가 다르면 어느 것도 믿을 수 없다.
 *
 * ⚠️ **모르는 값을 0 으로 더하지 않는다.** 더한 값(`value`) 곁에 몇 곳 가운데 몇 곳의 값인지
 *    (`known` / `count`)를 늘 함께 둔다. 법인 매출을 공시하는 회사는 몇 안 된다.
 */

import { shown, volume, won } from '../format'
import type { Entity, NetworkCountry, NetworkProduct } from './api'

export type Measure = 'count' | 'revenue' | 'assets' | 'margin' | 'output' | 'capacity'

interface MeasureDef {
  label: string
  /** 표 · 지도 곁에 적는 한 줄 — 이 값으로 말할 수 있는 것과 없는 것. */
  hint: string
  /** 회사 전체에 대한 비중을 말할 수 있나 — 비율(순이익률)은 더할 수 없다. */
  shares: boolean
  /** 법인 하나의 금액인가 — 여러 제품을 만드는 법인도 제품으로 나눌 수 없다. */
  money: boolean
}

export const MEASURES: Record<Measure, MeasureDef> = {
  count: {
    label: '법인 수',
    hint: '법인과 사업장을 한 곳으로 셉니다.',
    shares: true,
    money: false,
  },
  revenue: {
    label: '매출',
    hint: '공시된 법인의 매출을 더한 값입니다. 그룹 안의 거래가 들어 있습니다.',
    shares: true,
    money: true,
  },
  assets: {
    label: '자산',
    hint: '공시된 법인의 총자산을 더한 값입니다.',
    shares: true,
    money: true,
  },
  margin: {
    label: '순이익률',
    hint: '순이익의 합 ÷ 매출의 합입니다. 원의 크기는 매출입니다.',
    shares: false,
    money: true,
  },
  output: {
    label: '생산실적',
    hint: '공장별 생산량을 공시한 곳만 표시합니다.',
    shares: true,
    money: false,
  },
  capacity: {
    label: '생산능력',
    hint: '공장별 생산능력을 공시한 곳만 표시합니다. 모터 · 압축기는 제품을 「부품」 으로 선택하면 표시합니다.',
    shares: true,
    money: false,
  },
}

export const MEASURE_ORDER = Object.keys(MEASURES) as Measure[]

export const MAKING = '생산'
/** 역할이 적히지 않은 법인 — 전체 목록에는 이름과 금액만 실린 곳이 많다. */
export const NO_ROLE = '미기재'
export const ROLES = [
  MAKING,
  '판매',
  '연구개발',
  '물류',
  '서비스',
  '지주 · 투자',
  '금융',
  '기타',
  NO_ROLE,
]
const PARTNERS = new Set(['관계기업', '공동기업'])
const PARTS = 'components'

export interface Choice {
  measure: Measure
  /** 비우면 모든 역할. */
  role: string | null
  /** 제품군의 key — 그 아래 제품까지 든다. */
  product: string | null
  /** 이 해부터 설립된 곳만. */
  since: number | null
  /** 관계 · 공동기업도 센다. */
  partners: boolean
}

export function isPartner(one: Entity): boolean {
  return PARTNERS.has(one.tie ?? '')
}

/** 제품군과 그 아래의 id — 「생활가전」 을 선택하면 냉장고 공장도 든다. */
export function productScope(products: NetworkProduct[], key: string): Set<string> {
  const scope = new Set(products.filter((one) => one.key === key).map((one) => one.id))
  for (let before = -1; before !== scope.size; ) {
    before = scope.size
    for (const one of products) if (one.parent && scope.has(one.parent)) scope.add(one.id)
  }
  return scope
}

/** 이 화면의 거르기를 한 번에 — 수량은 제품에 맞는 것만 남긴다. */
export function filterEntities(
  entities: Entity[],
  choice: Choice,
  products: NetworkProduct[],
): Entity[] {
  const { role, product, since, partners } = choice
  const scope = product === null ? null : productScope(products, product)
  const parts = productScope(products, PARTS)
  const fits = (one: Entity) =>
    (partners || !isPartner(one)) &&
    (role === null || (role === NO_ROLE ? one.roles.length === 0 : one.roles.includes(role))) &&
    (scope === null || one.products.some((id) => scope.has(id))) &&
    (since === null || (one.since !== null && one.since >= since))
  return entities.filter(fits).map((one) => {
    if (one.made.length === 0) return one
    // 모터 2천만 대와 에어컨 5백만 대를 더하면 아무것도 아닌 수가 된다 — 부품은 부품끼리만.
    const made = one.made.filter(({ product: id }) =>
      scope === null ? id === null || !parts.has(id) : id !== null && scope.has(id),
    )
    return made.length === one.made.length ? one : { ...one, made }
  })
}

export interface Tally {
  /** 몇 곳. */
  count: number
  /** 그중 값을 아는 곳. */
  known: number
  /** 아는 곳의 합 — 하나도 모르면 비운다. 순이익률이면 매출의 합. */
  value: number | null
  /** 순이익의 합 — 순이익률일 때만. */
  net: number | null
}

/** 법인 하나의 값. */
export function valueOf(one: Entity, measure: Measure): number | null {
  switch (measure) {
    case 'count':
      return 1
    case 'revenue':
      return one.revenue
    case 'assets':
      return one.assets
    case 'margin':
      return one.net === null || !one.revenue || one.revenue < 0 ? null : one.revenue
    default: {
      const made = one.made.filter((each) => each.kind === measure)
      return made.length === 0 ? null : made.reduce((sum, each) => sum + each.value, 0)
    }
  }
}

export function tallyOf(entities: Entity[], measure: Measure): Tally {
  let [known, value, net] = [0, 0, 0]
  for (const one of entities) {
    const mine = valueOf(one, measure)
    if (mine === null) continue
    known += 1
    value += mine
    net += one.net ?? 0
  }
  const empty = known === 0
  return {
    count: entities.length,
    known,
    value: empty ? null : value,
    net: empty || measure !== 'margin' ? null : net,
  }
}

/** 원의 크기로 쓸 값 — 음수와 빈 값은 크기가 없다. */
export function sizeOf({ value }: Tally): number {
  return Math.max(value ?? 0, 0)
}

/** 값을 글자로 — 「16곳」 · 「88.9조원」 · 「6.5%」 · 「1억 6,162만 대」. */
export function written({ value, net }: Tally, measure: Measure): string {
  if (value === null) return '미공시'
  switch (measure) {
    case 'count':
      return `${shown(value, 0)}곳`
    case 'margin':
      return `${shown(((net ?? 0) / value) * 100, 1)}%`
    case 'revenue':
    case 'assets':
      return won(value)
    default:
      return volume(value, '천 대')
  }
}

/** 몇 곳의 값인가 — 모두 알면 적지 않는다. */
export function coverage({ count, known }: Tally): string | null {
  return known === count ? null : `${shown(count, 0)}곳 중 ${shown(known, 0)}곳 공시`
}

export function groupBy<T>(items: T[], keyOf: (one: T) => string | null): Map<string, T[]> {
  const found = new Map<string, T[]>()
  for (const one of items) {
    const key = keyOf(one)
    if (key === null) continue
    const held = found.get(key)
    if (held) held.push(one)
    else found.set(key, [one])
  }
  return found
}

/** 표의 한 줄 — 나라 또는 권역. */
export interface AreaRow {
  /** 나라 코드 또는 권역 이름 — 주소의 `at` 에 그대로 적는다. */
  key: string
  label: string
  /** 회사 id → 그곳의 합. */
  cells: Map<string, Tally>
}

export interface AreaTable {
  rows: AreaRow[]
  totals: Map<string, Tally>
}

/** 회사 안에서의 비중(%) — 더할 수 없는 기준이거나 합이 0 이면 없다. */
export function shareOf(cell: Tally | undefined, total: Tally | undefined): number | null {
  const whole = total?.value ?? 0
  return cell?.value == null || whole <= 0 ? null : (cell.value / whole) * 100
}

/**
 * 회사 × 나라(또는 권역). **회사별 비중을 더해 큰 곳부터** 세운다 — 값을 그대로 더하면 가장 큰
 * 회사의 차례가 되고, 작은 회사의 첫째 나라가 아래로 묻힌다.
 */
export function areaTable(
  entities: Entity[],
  countries: NetworkCountry[],
  measure: Measure,
  by: 'country' | 'region',
): AreaTable {
  const known = new Map(countries.map((one) => [one.code, one]))
  const areaOf = (one: Entity) =>
    one.country === null ? null : by === 'country' ? one.country : known.get(one.country)?.region
  const totals = new Map<string, Tally>()
  for (const [id, mine] of groupBy(entities, (one) => one.company)) {
    totals.set(id, tallyOf(mine, measure))
  }
  const rows = [...groupBy(entities, (one) => areaOf(one) ?? null)].map(([key, mine]) => ({
    key,
    label: by === 'country' ? (known.get(key)?.label ?? key) : key,
    cells: new Map(
      [...groupBy(mine, (one) => one.company)].map(([id, held]) => [id, tallyOf(held, measure)]),
    ),
  }))
  const weight = (row: AreaRow) =>
    [...row.cells].reduce((sum, [id, cell]) => sum + (shareOf(cell, totals.get(id)) ?? 0), 0)
  const places = (row: AreaRow) => [...row.cells.values()].reduce((sum, one) => sum + one.count, 0)
  rows.sort(
    (a, b) => weight(b) - weight(a) || places(b) - places(a) || a.label.localeCompare(b.label, 'ko'),
  )
  return { rows, totals }
}

/** `at`(나라 코드 또는 권역 이름)에 드는가. */
export function within(one: Entity, at: string | null, countries: NetworkCountry[]): boolean {
  if (at === null) return true
  return (
    one.country !== null &&
    (one.country === at || countries.find((each) => each.code === one.country)?.region === at)
  )
}
