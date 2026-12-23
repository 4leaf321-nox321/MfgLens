/**
 * 지도 위의 원 — 가까운 도시를 묶고, 한자리에 있는 여러 회사는 원을 맞대어 놓는다.
 *
 * ⚠️ **나라를 넘어 묶지 않는다.** 하노이의 공장이 「선전 외 40개 도시」 에 들어가면 이 지도가 답하려는
 *    질문(어느 나라에 두었나)이 사라진다.
 * ⚠️ **겹쳐서 가리지 않는다.** 같은 도시의 세 회사를 한 점에 그리면 작은 회사는 없는 것으로 보인다.
 *    이웃 나라의 원끼리 겹치면 서로 조금 민다 — 정확한 자리는 확대하면 나온다.
 */

import { groupBy, sizeOf, tallyOf, type Measure, type Tally } from './aggregate'
import type { City, Entity, NetworkCountry } from './api'
import { project, type Point } from './projection'

/** 법인이 있는 한 곳 — 도시, 또는 도시를 모르는 법인을 놓는 나라의 가운데. */
export interface Spot extends Point {
  /** 도시의 id — 이름은 겹친다(미국의 캠던은 사우스캐롤라이나에도 델라웨어에도 있다). */
  id: string
  label: string
  country: string
  located: boolean
  entities: Entity[]
}

export interface Disc extends Point {
  company: string
  r: number
  tally: Tally
}

/** 화면에서 한 덩어리로 보이는 곳. 좌표는 그 배율의 화면 px 다. */
export interface Group extends Point {
  key: string
  /** 큰 곳부터 — 첫째가 이름을 준다. */
  spots: Spot[]
  discs: Disc[]
  /** 가운데에서 원 묶음의 끝까지. */
  reach: number
}

export type Anchors = Record<string, number[]>

const NEAR = 14
/** 법인 수의 눈금 — 이보다 적으면 가장 큰 원을 쓰지 않는다. 한 곳뿐인 회사의 원이 화면을 채운다. */
const FEW = 20
/** 가장 큰 원의 반지름 — 작은 지도에서는 줄인다. 그대로 두면 중국의 원 하나가 아시아를 덮는다. */
const LARGEST = 24
export const largestAt = (width: number) => Math.min(LARGEST, Math.max(11, width / 22))
const SMALLEST = 3.5
/** 값을 모르는 곳 — 속이 빈 작은 원. */
const HOLLOW = 4
const OVERLAP = 0.75
/** 겹친 원을 미는 한계(px) — 이보다 밀면 남의 나라 위에 선다. */
const NUDGE = 12
const ROUNDS = 24

export function spotsOf(
  entities: Entity[],
  cities: Record<string, City>,
  countries: NetworkCountry[],
  anchors: Anchors,
): Spot[] {
  const names = new Map(countries.map((one) => [one.code, one.label]))
  const placed = groupBy(entities, (one) =>
    one.city !== null && one.city in cities ? one.city : one.country && `~${one.country}`,
  )
  return [...placed].flatMap(([key, held]): Spot[] => {
    const city = cities[key]
    if (city) {
      const country = city.country ?? held[0].country ?? ''
      return [
        { id: key, ...project(city.lat, city.lon), label: city.label, country, located: true, entities: held },
      ]
    }
    const country = key.slice(1)
    const at = anchors[country]
    if (!at) return []
    return [
      { id: key, x: at[0], y: at[1], label: names.get(country) ?? country, country, located: false, entities: held },
    ]
  })
}

/** 맞댄 원들의 자리 — 셋까지. 회사의 차례를 지켜 어느 도시에서든 같은 쪽에 같은 회사가 온다. */
function packed(radii: number[]): { at: Point[]; reach: number } {
  const [a, b = 0, c = 0] = radii
  const at: Point[] = [{ x: 0, y: 0 }]
  if (radii.length > 1) at.push({ x: a + b, y: 0 })
  if (radii.length > 2) {
    const [near, far, base] = [a + c, b + c, a + b]
    const x = (near ** 2 - far ** 2 + base ** 2) / (2 * base)
    at.push({ x, y: Math.sqrt(Math.max(near ** 2 - x ** 2, 0)) })
  }
  const edge = (pick: (one: Point) => number, side: 1 | -1) =>
    side * Math.max(...at.map((one, index) => side * pick(one) + radii[index]))
  const [left, right] = [edge((one) => one.x, -1), edge((one) => one.x, 1)]
  const [top, bottom] = [edge((one) => one.y, -1), edge((one) => one.y, 1)]
  const middle = { x: (left + right) / 2, y: (top + bottom) / 2 }
  return {
    at: at.map((one) => ({ x: one.x - middle.x, y: one.y - middle.y })),
    reach: Math.max(right - left, bottom - top) / 2,
  }
}

/** 가장 큰 원이 뜻하는 값. */
export function mostOf(tallies: Tally[], measure: Measure): number {
  return Math.max(measure === 'count' ? FEW : 0, ...tallies.map(sizeOf))
}

export function radiusOf(size: number, most: number, largest: number = LARGEST): number {
  return size <= 0 ? HOLLOW : Math.max(SMALLEST, largest * Math.sqrt(size / Math.max(most, size)))
}

function draw(
  held: Spot[][],
  companies: string[],
  measure: Measure,
  scale: number,
  largest: number,
): { groups: Group[]; most: number } {
  const tallied = held.map((spots) => {
    const mine = groupBy(
      spots.flatMap((one) => one.entities),
      (one) => one.company,
    )
    return companies.flatMap((company) => {
      const rows = mine.get(company)
      return rows ? [{ company, tally: tallyOf(rows, measure) }] : []
    })
  })
  const most = mostOf(tallied.flat().map((one) => one.tally), measure)
  const groups = held.map((spots, index): Group => {
    const radii = tallied[index].map((one) => radiusOf(sizeOf(one.tally), most, largest))
    const { at, reach } = packed(radii)
    return {
      key: spots[0].id,
      x: spots[0].x * scale,
      y: spots[0].y * scale,
      spots,
      discs: tallied[index].map((one, order) => ({ ...one, ...at[order], r: radii[order] })),
      reach,
    }
  })
  return { groups, most }
}

const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

/** 같은 나라의 원이 겹치면 작은 쪽을 큰 쪽에 더한다. */
function merged(groups: Group[]): Spot[][] {
  const kept: { group: Group; spots: Spot[] }[] = []
  for (const group of groups) {
    const home = kept.find(
      ({ group: other }) =>
        other.spots[0].country === group.spots[0].country &&
        other.spots[0].located === group.spots[0].located &&
        apart(other, group) < (other.reach + group.reach) * OVERLAP,
    )
    if (home) home.spots = [...home.spots, ...group.spots]
    else kept.push({ group, spots: group.spots })
  }
  return kept.map((one) => one.spots)
}

/** 겹친 원을 서로 민다 — 작은 쪽이 더 움직인다. */
function spread(groups: Group[]): Group[] {
  const at = groups.map(({ x, y }) => ({ x, y }))
  for (let round = 0; round < ROUNDS; round += 1) {
    let still = true
    for (let i = 0; i < groups.length; i += 1) {
      for (let j = i + 1; j < groups.length; j += 1) {
        const [a, b] = [groups[i].reach, groups[j].reach]
        const [dx, dy] = [at[j].x - at[i].x, at[j].y - at[i].y]
        const far = Math.hypot(dx, dy)
        const push = a + b + 1 - far
        if (push <= 0.1) continue
        still = false
        const [ux, uy] = far > 0 ? [dx / far, dy / far] : [1, 0]
        const mine = (push * b ** 2) / (a ** 2 + b ** 2)
        at[i].x -= ux * mine
        at[i].y -= uy * mine
        at[j].x += ux * (push - mine)
        at[j].y += uy * (push - mine)
      }
    }
    groups.forEach((home, index) => {
      const moved = apart(home, at[index])
      if (moved <= NUDGE) return
      at[index].x = home.x + ((at[index].x - home.x) * NUDGE) / moved
      at[index].y = home.y + ((at[index].y - home.y) * NUDGE) / moved
    })
    if (still) break
  }
  return groups.map((one, index) => ({ ...one, ...at[index] }))
}

/**
 * 그 배율에서의 원들. `scale` 은 지도 1단위의 px 다 — 확대하면 묶음이 풀린다. `largest` 는 가장 큰 원의
 * 반지름이다.
 */
export function groupsOf(
  spots: Spot[],
  companies: string[],
  measure: Measure,
  scale: number,
  largest: number = LARGEST,
): { groups: Group[]; most: number } {
  const weighed = spots
    .map((spot) => ({ spot, weight: sizeOf(tallyOf(spot.entities, measure)) }))
    .sort((a, b) => b.weight - a.weight || b.spot.entities.length - a.spot.entities.length)
  let held: Spot[][] = []
  for (const { spot } of weighed) {
    const home = held.find(
      ([lead]) =>
        lead.country === spot.country &&
        lead.located === spot.located &&
        apart(lead, spot) * scale < NEAR,
    )
    if (home) home.push(spot)
    else held.push([spot])
  }
  for (;;) {
    const drawn = draw(held, companies, measure, scale, largest)
    const next = merged(drawn.groups)
    if (next.length === held.length) return { ...drawn, groups: spread(drawn.groups) }
    held = next
  }
}

/** 묶음의 이름 — 「박닌」 · 「선전 외 12개 도시」 · 「베트남 (도시 미확인)」. */
export function nameOf({ spots: [first, ...rest] }: Pick<Group, 'spots'>): string {
  if (!first.located) return `${first.label} (도시 미확인)`
  return rest.length === 0 ? first.label : `${first.label} 외 ${rest.length}개 도시`
}

interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

export interface Tag extends Point {
  key: string
  text: string
}

const LINE = 15

/** 글자의 너비 어림(11px) — 한글은 온폭, 나머지는 그 반 남짓. */
function widthOf(text: string): number {
  return [...text].reduce((sum, one) => sum + (one > '\u2E7F' ? 11 : 6.2), 6)
}

/**
 * 큰 묶음의 이름표 — **다른 원이나 이름표와 닿으면 적지 않는다.** 이름은 원에 마우스를 올리면 나온다.
 * `right` 는 지도의 오른쪽 끝(px) — 넘으면 글자가 잘린다.
 */
export function tagsOf(groups: Group[], limit: number, right = Infinity): Tag[] {
  const boxOf = (x: number, y: number, w: number, h: number): Box => ({
    left: x - w / 2,
    top: y - h / 2,
    right: x + w / 2,
    bottom: y + h / 2,
  })
  const taken = groups.map((one) => boxOf(one.x, one.y, one.reach * 2, one.reach * 2))
  const free = (box: Box, mine: number) =>
    box.right <= right &&
    taken.every(
      (one, index) =>
        index === mine ||
        box.right <= one.left ||
        box.left >= one.right ||
        box.bottom <= one.top ||
        box.top >= one.bottom,
    )
  const tags: Tag[] = []
  const order = groups
    .map((group, index) => ({ group, index }))
    .sort((a, b) => b.group.reach - a.group.reach)
    .slice(0, limit)
  for (const { group, index } of order) {
    const text = nameOf(group)
    const w = widthOf(text)
    const [down, side] = [group.reach + LINE / 2 + 1, group.reach + w / 2 + 1]
    const at = [
      { x: group.x, y: group.y + down },
      { x: group.x, y: group.y - down },
      { x: group.x + side, y: group.y },
      { x: group.x - side, y: group.y },
    ].find((one) => free(boxOf(one.x, one.y, w, LINE), index))
    if (!at) continue
    taken.push(boxOf(at.x, at.y, w, LINE))
    tags.push({ key: group.key, text, ...at })
  }
  return tags
}
