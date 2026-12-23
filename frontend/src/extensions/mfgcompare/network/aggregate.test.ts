/** 법인을 더하는 셈 — 모르는 값을 0 으로 더하지 않고, 부품을 완제품과 더하지 않는다. */

import { describe, expect, it } from 'vitest'

import {
  areaTable,
  coverage,
  filterEntities,
  shareOf,
  tallyOf,
  within,
  written,
  type Choice,
} from './aggregate'
import type { Entity, NetworkCountry, NetworkProduct } from './api'

const PRODUCTS: NetworkProduct[] = [
  { id: 'p-home', key: 'home_appliance', label: '생활가전', parent: null },
  { id: 'p-fridge', key: 'refrigerator', label: '냉장고', parent: 'p-home' },
  { id: 'p-parts', key: 'components', label: '부품', parent: null },
]
const COUNTRIES: NetworkCountry[] = [
  { code: 'VN', label: '베트남', region: '동남아' },
  { code: 'TH', label: '태국', region: '동남아' },
  { code: 'CN', label: '중국', region: '중국' },
]
const ALL: Choice = { measure: 'count', role: null, product: null, since: null, partners: false }

let next = 0
function entity(more: Partial<Entity> = {}): Entity {
  next += 1
  return {
    id: `e-${next}`,
    company: 'c-1',
    label: `법인 ${next}`,
    name: null,
    unit: '법인',
    tie: '종속기업',
    country: 'VN',
    city: null,
    basis: null,
    roles: ['생산'],
    products: [],
    since: null,
    year: 2025,
    revenue: null,
    before: null,
    assets: null,
    net: null,
    made: [],
    paper: null,
    page: null,
    ...more,
  }
}

describe('법인 지도 — 거르기', () => {
  it('관계기업은 처음에 빠지고, 포함하면 든다', () => {
    const mine = [entity(), entity({ tie: '관계기업' }), entity({ tie: '공동기업' })]
    expect(filterEntities(mine, ALL, PRODUCTS)).toHaveLength(1)
    expect(filterEntities(mine, { ...ALL, partners: true }, PRODUCTS)).toHaveLength(3)
  })

  it('위 제품을 선택하면 그 아래 제품의 법인도 든다', () => {
    const mine = [entity({ products: ['p-fridge'] }), entity({ products: ['p-parts'] }), entity()]
    expect(filterEntities(mine, { ...ALL, product: 'home_appliance' }, PRODUCTS)).toEqual([mine[0]])
  })

  it('역할이 없는 법인은 「미기재」 로만 찾는다', () => {
    const mine = [entity({ roles: [] }), entity({ roles: ['판매'] })]
    expect(filterEntities(mine, { ...ALL, role: '미기재' }, PRODUCTS)).toEqual([mine[0]])
    expect(filterEntities(mine, { ...ALL, role: '판매' }, PRODUCTS)).toEqual([mine[1]])
  })

  it('설립 시기로 거르면 설립일을 모르는 곳은 빠진다', () => {
    const mine = [entity({ since: 2016 }), entity({ since: 2014 }), entity()]
    expect(filterEntities(mine, { ...ALL, since: 2015 }, PRODUCTS)).toEqual([mine[0]])
  })

  it('부품의 수량은 부품을 선택했을 때만 더한다', () => {
    const plant = entity({
      products: ['p-parts', 'p-fridge'],
      made: [
        { kind: 'capacity', product: 'p-parts', item: '압축기', year: 2025, value: 20000, note: null },
        { kind: 'capacity', product: 'p-fridge', item: null, year: 2025, value: 500, note: null },
      ],
    })
    const total = (product: string | null) =>
      tallyOf(filterEntities([plant], { ...ALL, product }, PRODUCTS), 'capacity').value
    expect([total(null), total('home_appliance'), total('components')]).toEqual([500, 500, 20000])
  })
})

describe('법인 지도 — 합', () => {
  it('모르는 값은 더하지 않고 몇 곳의 값인지 말한다', () => {
    const tally = tallyOf([entity({ revenue: 12000 }), entity(), entity()], 'revenue')
    expect(tally).toEqual({ count: 3, known: 1, value: 12000, net: null })
    expect([written(tally, 'revenue'), coverage(tally)]).toEqual(['1.2조원', '3곳 중 1곳 공시'])
  })

  it('하나도 모르면 0 이 아니라 미공시다', () => {
    const tally = tallyOf([entity(), entity()], 'assets')
    expect([tally.value, written(tally, 'assets')]).toEqual([null, '미공시'])
  })

  it('순이익률은 합의 비율이다 — 법인마다의 비율을 평균하지 않는다', () => {
    const mine = [
      entity({ revenue: 900, net: 9 }),
      entity({ revenue: 100, net: 21 }),
      entity({ revenue: 500 }),
      entity({ revenue: 0, net: -5 }),
    ]
    const tally = tallyOf(mine, 'margin')
    expect([written(tally, 'margin'), tally.known]).toEqual(['3.0%', 2])
  })
})

describe('법인 지도 — 나라 비교', () => {
  const mine = [
    entity({ company: 'big', country: 'CN' }),
    entity({ company: 'big', country: 'CN' }),
    entity({ company: 'big', country: 'CN' }),
    entity({ company: 'big', country: 'TH' }),
    entity({ company: 'small', country: 'VN' }),
    entity({ company: 'small', country: null }),
  ]

  it('비중을 더해 큰 곳부터 — 작은 회사의 첫째 나라가 묻히지 않는다', () => {
    const { rows, totals } = areaTable(mine, COUNTRIES, 'count', 'country')
    expect(rows.map((one) => one.label)).toEqual(['중국', '베트남', '태국'])
    expect(shareOf(rows[0].cells.get('big'), totals.get('big'))).toBe(75)
    // 나라를 모르는 법인도 회사의 합에는 든다 — 빼면 비중이 부풀려진다.
    expect(shareOf(rows[1].cells.get('small'), totals.get('small'))).toBe(50)
    expect(rows[0].cells.has('small')).toBe(false)
  })

  it('권역으로 묶고, 나라로도 권역으로도 좁힌다', () => {
    const { rows } = areaTable(mine, COUNTRIES, 'count', 'region')
    expect(rows.map((one) => one.key).sort()).toEqual(['동남아', '중국'])
    const seen = (at: string | null) => mine.filter((one) => within(one, at, COUNTRIES)).length
    expect([seen(null), seen('VN'), seen('동남아')]).toEqual([6, 1, 2])
  })
})
