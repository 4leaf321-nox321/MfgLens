/**
 * 화면의 상태는 주소에 둔다 — 보던 지도를 링크로 그대로 보낼 수 있게. 기본값은 적지 않는다.
 *
 * ⚠️ **회사의 자리가 곧 색이다.** 가운데 회사를 빼면 그 자리를 비워 둔다(`c=samsung,,hon_hai`). 당겨서
 *    채우면 남은 회사의 색이 바뀌어, 방금 보던 지도와 다른 회사로 읽힌다.
 */

import { MAKING, MEASURES, ROLES, type Choice, type Measure } from './aggregate'
import type { NetworkCompany } from './api'

/** 한 지도에 함께 표시하는 회사의 수 — 색으로 구별되는 한도다. */
export const TOGETHER = 3
export const WHOLE_LIST = '전체 목록'

export interface MapState extends Choice {
  /** 자리마다의 기업 id. */
  slots: (string | null)[]
  /** 배경의 key. */
  shade: string | null
  /** 선택한 곳 — 나라 코드 또는 권역 이름. */
  at: string | null
  /** 회사마다 지도를 따로 — 넷부터는 늘 그렇다. */
  split: boolean
  by: 'country' | 'region'
}

type Slots = MapState['slots']

/** 셋 이하면 앞의 세 자리로 — 넷째 자리에는 색이 없다. 끝의 빈자리는 버린다. */
function settled(slots: Slots): Slots {
  const next = [...slots]
  if (next.filter(Boolean).length <= TOGETHER) {
    for (let index = TOGETHER; index < next.length; index += 1) {
      if (next[index] === null) continue
      next[next.indexOf(null)] = next[index]
      next[index] = null
    }
  }
  while (next.length > 0 && next.at(-1) === null) next.pop()
  return next
}

export function toggled(slots: Slots, id: string): Slots {
  if (slots.includes(id)) return settled(slots.map((one) => (one === id ? null : one)))
  const free = slots.indexOf(null)
  return settled(free < 0 ? [...slots, id] : slots.map((one, at) => (at === free ? id : one)))
}

/** 처음 표시할 회사 — 전체 목록을 실은 회사끼리만 법인 수를 견줄 수 있다. */
function firstSlots(companies: NetworkCompany[]): Slots {
  const whole = companies.filter((one) => one.scope === WHOLE_LIST)
  return (whole.length > 0 ? whole : companies).slice(0, TOGETHER).map((one) => one.id)
}

export function readState(query: URLSearchParams, companies: NetworkCompany[]): MapState {
  const asked = query.get('c')
  // 기업의 객체 화면에서 오는 링크는 id 를, 이 화면이 적는 주소는 key 를 쓴다.
  const idOf = (word: string) =>
    companies.find((one) => one.key === word || one.id === word)?.id ?? null
  const slots = asked === null ? firstSlots(companies) : settled(asked.split(',').map(idOf))
  const measure = query.get('m') ?? ''
  const role = query.get('r')
  const since = Number(query.get('s'))
  return {
    slots,
    measure: Object.hasOwn(MEASURES, measure) ? (measure as Measure) : 'count',
    role: role === 'all' ? null : role !== null && ROLES.includes(role) ? role : MAKING,
    product: query.get('p'),
    since: Number.isInteger(since) && since > 0 ? since : null,
    partners: query.get('tie') === 'all',
    shade: query.get('bg'),
    at: query.get('at'),
    split: query.get('v') === 'split' || slots.filter(Boolean).length > TOGETHER,
    by: query.get('by') === 'region' ? 'region' : 'country',
  }
}

export function queryOf(state: MapState, companies: NetworkCompany[]): URLSearchParams {
  const query = new URLSearchParams()
  const same = (a: Slots, b: Slots) => a.length === b.length && a.every((one, at) => one === b[at])
  if (!same(state.slots, firstSlots(companies))) {
    const keyOf = (id: string | null) => companies.find((one) => one.id === id)?.key ?? ''
    query.set('c', state.slots.map(keyOf).join(','))
  }
  if (state.measure !== 'count') query.set('m', state.measure)
  if (state.role !== MAKING) query.set('r', state.role ?? 'all')
  if (state.product !== null) query.set('p', state.product)
  if (state.since !== null) query.set('s', String(state.since))
  if (state.partners) query.set('tie', 'all')
  if (state.shade !== null) query.set('bg', state.shade)
  if (state.at !== null) query.set('at', state.at)
  if (state.split) query.set('v', 'split')
  if (state.by !== 'country') query.set('by', state.by)
  return query
}
