/** 숫자 표기가 지키는 것 — 부호 · 단위 · 축을 잘못 읽게 하지 않는다. */
import { describe, expect, it } from 'vitest'

import { domainOf, placeOf, priced, quarterName, ranged, shown, signed, volume } from './format'

describe('제조 경쟁력 비교 — 숫자 표기', () => {
  it('음수는 − 로, 반올림해 0 이 되는 음수는 부호 없이', () => {
    expect(shown(-3.94)).toBe('−3.9')
    expect(shown(-0.04)).toBe('0.0')
    expect(shown(1234.56, 0)).toBe('1,235')
  })

  it('차이에는 부호가 늘 붙는다', () => {
    expect([signed(1), signed(-3.4), signed(0.04)]).toEqual(['+1.0', '−3.4', '0.0'])
  })

  it('단가는 세 자리까지 — 7.05달러가 7.0으로 읽히지 않는다', () => {
    expect([priced(7.05), priced(12.44), priced(1702.4)]).toEqual(['7.05', '12.4', '1,702'])
  })

  it('폭은 두 끝이 같게 적히면 하나만', () => {
    expect(ranged(3.41, 5.5, shown)).toBe('3.4 ~ 5.5')
    expect(ranged(3.41, 3.44, shown)).toBe('3.4')
  })

  it('천 대는 억 · 만으로, 다른 단위는 그대로', () => {
    expect(volume(44361, '천 대')).toBe('4,436만 대')
    expect(volume(277551, '천 대')).toBe('2억 7,755만 대')
    expect(volume(100000, '천 대')).toBe('1억 대')
    expect(volume(1851, '백만 개')).toBe('1,851 백만 개')
  })

  it('분기는 우리말로', () => {
    expect(quarterName('2025Q1')).toBe('2025년 1분기')
    expect(quarterName('2025')).toBe('2025')
  })

  it('축은 0 을 늘 담는다 — 자르면 막대의 길이가 값을 말하지 않는다', () => {
    expect(domainOf([5, 7, null])).toEqual([0, 7])
    expect(domainOf([-3, -1])).toEqual([-3, 0])
    expect(domainOf([])).toEqual([0, 1])
    expect(placeOf(0, [-5, 15])).toBe(25)
    expect(placeOf(99, [0, 10])).toBe(100)
  })
})
