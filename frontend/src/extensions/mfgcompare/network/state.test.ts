/** 주소의 상태 — 회사의 자리가 색이라, 하나를 빼도 나머지의 자리는 그대로다. */

import { describe, expect, it } from 'vitest'

import type { NetworkCompany } from './api'
import { queryOf, readState, toggled } from './state'

function company(key: string, scope: string): NetworkCompany {
  return {
    id: `id-${key}`,
    key,
    label: key,
    short: key,
    home: null,
    scope,
    scope_note: null,
    listed: null,
    entities: 1,
    sites: 0,
    partners: 0,
    producing: 1,
    countries: 1,
    top: [],
    with_revenue: 0,
    with_assets: 0,
  }
}

const COMPANIES = [
  company('foxconn', '전체 목록'),
  company('samsung', '전체 목록'),
  company('haier', '주요 자회사만'),
  company('midea', '주요 자회사만'),
]
const read = (text: string) => readState(new URLSearchParams(text), COMPANIES)
const write = (text: string) => queryOf(read(text), COMPANIES).toString()

describe('법인 지도 — 주소', () => {
  it('처음에는 전체 목록을 실은 회사의 생산 법인을 본다', () => {
    expect(read('')).toMatchObject({
      slots: ['id-foxconn', 'id-samsung'],
      measure: 'count',
      role: '생산',
      partners: false,
      split: false,
    })
    expect(write('')).toBe('')
  })

  it('적은 것을 그대로 다시 읽는다', () => {
    const text = 'c=samsung%2C%2Chaier&m=revenue&r=all&p=tv&s=2015&tie=all&bg=wage&at=VN&by=region'
    expect(write(text)).toBe(text)
  })

  it('모르는 회사 · 기준 · 역할은 버린다', () => {
    expect(read('c=nobody,samsung&m=profit&r=모름&s=abc')).toMatchObject({
      slots: [null, 'id-samsung'],
      measure: 'count',
      role: '생산',
      since: null,
    })
    // 객체가 물려받은 이름도 기준이 아니다 — 통과하면 화면이 이름 없는 기준으로 선다.
    expect(read('m=constructor').measure).toBe('count')
  })

  it('객체 화면의 링크는 id 로도 온다', () => {
    expect(read('c=id-haier').slots).toEqual(['id-haier'])
  })
})

describe('법인 지도 — 회사의 자리', () => {
  it('가운데를 빼도 남은 회사의 자리가 바뀌지 않는다', () => {
    expect(toggled(['a', 'b', 'c'], 'b')).toEqual(['a', null, 'c'])
    expect(toggled(['a', null, 'c'], 'd')).toEqual(['a', 'd', 'c'])
    expect(toggled(['a', 'b'], 'b')).toEqual(['a'])
  })

  it('넷에서 셋으로 줄면 모두 색이 있는 자리로 온다', () => {
    expect(toggled(['a', 'b', 'c', 'd'], 'a')).toEqual(['d', 'b', 'c'])
    expect(toggled(['a', 'b', 'c', 'd'], 'd')).toEqual(['a', 'b', 'c'])
  })

  it('모두 빼면 아무 회사도 없다 — 처음 회사로 되돌아가지 않는다', () => {
    const none = queryOf({ ...read(''), slots: [] }, COMPANIES).toString()
    expect(none).toBe('c=')
    expect(read(none).slots).toEqual([])
  })
})
