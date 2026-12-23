/** 지도의 원과 좌표 — 나라를 넘어 묶지 않고, 겹치면 합치고, 도시가 경계선 안에 찍힌다. */

import { describe, expect, it } from 'vitest'

import type { City, Entity, NetworkCountry } from './api'
import { groupsOf, largestAt, nameOf, spotsOf, tagsOf } from './groups'
import { fit, moved, project, REGIONS, WORLD, zoomed } from './projection'
import world from './world-110m.json'
import detailed from './world-50m.json'

const CITIES: Record<string, City> = {
  shenzhen: { label: '선전', country: 'CN', lat: 22.54, lon: 114.06 },
  dongguan: { label: '둥관', country: 'CN', lat: 23.02, lon: 113.75 },
  hanoi: { label: '하노이', country: 'VN', lat: 21.03, lon: 105.83 },
  xinhua: { label: '신화', country: 'CN', lat: 33.8, lon: 120.0 },
  namesake: { label: '신화', country: 'CN', lat: 27.7, lon: 111.3 },
}
const COUNTRIES: NetworkCountry[] = [
  { code: 'CN', label: '중국', region: '중국' },
  { code: 'VN', label: '베트남', region: '동남아' },
]

function entity(id: string, company: string, city: string | null, more: Partial<Entity> = {}): Entity {
  return {
    id,
    company,
    label: id,
    name: null,
    unit: '법인',
    tie: '종속기업',
    country: city ? CITIES[city].country : 'VN',
    city,
    basis: null,
    roles: ['생산'],
    products: [],
    since: null,
    year: null,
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

const drawn = (entities: Entity[], scale: number, measure: 'count' | 'revenue' = 'count') =>
  groupsOf(spotsOf(entities, CITIES, COUNTRIES, world.anchors), ['a', 'b'], measure, scale)

describe('법인 지도 — 원의 묶음', () => {
  const mine = [
    entity('1', 'a', 'shenzhen'),
    entity('2', 'a', 'shenzhen'),
    entity('3', 'a', 'dongguan'),
    entity('4', 'b', 'hanoi'),
  ]

  it('가까운 도시는 묶고 큰 곳의 이름을 쓴다', () => {
    const { groups, most } = drawn(mine, 3)
    expect(groups.map(nameOf)).toEqual(['선전 외 1개 도시', '하노이'])
    // 가장 큰 곳이 3곳뿐이어도 원은 20곳의 눈금으로 그린다.
    expect(most).toBe(20)
    expect(groups[0].discs[0].r).toBeLessThan(12)
  })

  it('확대하면 풀린다', () => {
    expect(drawn(mine, 400).groups.map(nameOf).sort()).toEqual(['둥관', '선전', '하노이'])
  })

  it('이름이 같은 두 도시는 서로 다른 원이다', () => {
    const { groups } = drawn([entity('1', 'a', 'xinhua'), entity('2', 'a', 'namesake')], 10)
    expect(groups.map(nameOf)).toEqual(['신화', '신화'])
    expect(new Set(groups.map((one) => one.key)).size).toBe(2)
  })

  it('아무리 줄여도 나라를 넘어 묶지 않는다', () => {
    const lands = drawn(mine, 0.01).groups.map((one) => one.spots[0].country)
    expect(lands.sort()).toEqual(['CN', 'VN'])
  })

  it('한자리의 두 회사는 맞닿을 뿐 겹치지 않는다', () => {
    const [group] = drawn([entity('1', 'a', 'hanoi'), entity('2', 'b', 'hanoi')], 3).groups
    const [one, other] = group.discs
    expect(Math.hypot(one.x - other.x, one.y - other.y)).toBeCloseTo(one.r + other.r)
    expect(one.company).toBe('a')
    expect(one.x).toBeLessThan(other.x)
  })

  it('이웃 나라의 원이 겹치면 조금 민다 — 멀리 옮기지는 않는다', () => {
    const [big, small] = drawn(mine, 3).groups
    expect(Math.hypot(big.x - small.x, big.y - small.y)).toBeGreaterThan(big.reach + small.reach)
    for (const one of drawn(mine, 1).groups) {
      expect(Math.hypot(one.x - one.spots[0].x, one.y - one.spots[0].y)).toBeLessThan(12.01)
    }
  })

  it('값을 모르는 곳도 사라지지 않는다 — 작은 빈 원으로 남는다', () => {
    const { groups } = drawn(
      [entity('1', 'a', 'shenzhen', { revenue: 100 }), entity('2', 'b', 'hanoi')],
      3,
      'revenue',
    )
    const blank = groups.find((one) => one.spots[0].country === 'VN')
    expect(blank?.discs[0].tally.value).toBeNull()
    expect(blank?.discs[0].r).toBeGreaterThan(0)
  })

  it('도시를 모르는 법인은 나라의 가운데에, 도시의 원과 섞지 않는다', () => {
    const { groups } = drawn([entity('1', 'a', 'hanoi'), entity('2', 'a', null)], 0.01)
    expect(groups.map(nameOf).sort()).toEqual(['베트남 (도시 미확인)', '하노이'])
  })

  it('이름표는 다른 원이나 이름표와 닿으면 적지 않는다', () => {
    const { groups } = drawn(mine, 3)
    const tags = tagsOf(groups, 10)
    expect(tags.length).toBeGreaterThan(0)
    for (const tag of tags) {
      for (const group of groups) {
        if (group.key === tag.key) continue
        expect(Math.hypot(tag.x - group.x, tag.y - group.y)).toBeGreaterThan(group.reach)
      }
    }
  })
})

/** 점이 그 나라의 경계선 안에 있나 — 경로는 `M x y l dx dy … z` 뿐이다. */
function inside(map: typeof detailed, code: string, x: number, y: number): boolean {
  const shape = map.shapes.find((one) => one.code === code)
  let hit = false
  for (const ring of (shape?.d ?? '').split('z').filter(Boolean)) {
    const [head, tail] = ring.slice(1).split('l')
    const numbers = (text: string) => (text.match(/-?\d+/g) ?? []).map((one) => Number(one) / map.unit)
    const points = [numbers(head)]
    const steps = numbers(tail)
    for (let at = 0; at < steps.length; at += 2) {
      const [px, py] = points[points.length - 1]
      points.push([px + steps[at], py + steps[at + 1]])
    }
    points.forEach(([ax, ay], at) => {
      const [bx, by] = points[(at + 1) % points.length]
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit
    })
  }
  return hit
}

describe('법인 지도 — 좁은 지도', () => {
  const mine = [entity('1', 'a', 'shenzhen'), entity('2', 'a', 'hanoi')]

  it('원이 지도를 따라 작아진다', () => {
    const spots = spotsOf(mine, CITIES, COUNTRIES, world.anchors)
    const [wide, narrow] = [1120, 340].map(
      (width) => groupsOf(spots, ['a', 'b'], 'count', 3, largestAt(width)).groups[0].reach,
    )
    expect(narrow).toBeLessThan(wide * 0.7)
  })

  it('이름표는 지도의 오른쪽 끝을 넘지 않는다', () => {
    const { groups } = drawn([entity('1', 'a', 'shenzhen')], 3)
    const [free] = tagsOf(groups, 1)
    const [tight] = tagsOf(groups, 1, free.x)
    expect([free.text, tight.text]).toEqual(['선전', '선전'])
    expect([free.x, tight.x < free.x - 14]).toEqual([groups[0].x, true])
  })
})

describe('법인 지도 — 좌표', () => {
  it.each([
    ['정저우', 'CN', 34.75, 113.62],
    ['뮌헨', 'DE', 48.14, 11.58],
    ['마나우스', 'BR', -3.12, -60.02],
    ['오스틴', 'US', 30.27, -97.74],
    ['요하네스버그', 'ZA', -26.2, 28.04],
    ['하바롭스크', 'RU', 48.48, 135.08],
  ])('%s 가 제 나라의 경계선 안에 찍힌다', (_, code, lat, lon) => {
    const { x, y } = project(lat, lon)
    expect([inside(world, code, x, y), inside(detailed, code, x, y)]).toEqual([true, true])
  })

  it('도시를 모르는 법인의 자리는 모든 나라에서 제 나라 안이다', () => {
    const lost = Object.entries(world.anchors).filter(([code, [x, y]]) => !inside(detailed, code, x, y))
    // 바티칸은 경계선의 눈금보다 작다.
    expect(lost.map(([code]) => code)).toEqual(['VA'])
  })

  it('선택할 수 있는 범위는 모두 지도 안이고, 다 보이게 맞춘다', () => {
    for (const aspect of [0.46, 1.2]) {
      for (const { frame } of REGIONS) {
        const view = fit(frame, aspect)
        expect(view.h / view.w).toBeCloseTo(aspect)
        expect(view.w).toBeGreaterThanOrEqual(frame.w - 0.01)
        expect(view.h).toBeGreaterThanOrEqual(frame.h - 0.01)
      }
    }
  })

  it('확대해도 끌어도 지도 밖으로 나가지 않는다', () => {
    let view = zoomed(fit(WORLD, 0.46), 4)
    view = moved(view, -9999, -9999)
    expect(view.x).toBeCloseTo(WORLD.x)
    expect(view.y).toBeCloseTo(WORLD.y)
    view = zoomed(view, 1 / 100)
    expect(view.w).toBeGreaterThanOrEqual(WORLD.w)
  })
})
