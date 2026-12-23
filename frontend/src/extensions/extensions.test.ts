/**
 * 확장은 **켠 것만 붙는다** — 서버가 준 목록으로 메뉴 · 라우트가 갈린다.
 */
import { describe, expect, it } from 'vitest'

import {
  enabledExtensions,
  extensionNavGroups,
  extensionObjectLinks,
  extensionRoutes,
  missingExtensions,
} from '.'

describe('extensions', () => {
  it('켜지 않으면 메뉴가 없다', () => {
    expect(enabledExtensions([])).toEqual([])
    expect(extensionNavGroups([])).toEqual([])
  })

  it('켠 것의 메뉴만 붙고, 그룹은 제 이름으로 선다', () => {
    // **「확장」 이라는 바구니에 넣지 않는다.** 켜고 끄는 일이 「그 기능이 열렸다 / 닫혔다」
    // 로 읽혀야 한다 — 사용자는 「확장」 이라는 말로 자기 일을 찾지 않는다.
    const groups = extensionNavGroups(['sample'])
    expect(groups.map((g) => g.title)).toEqual(['본보기'])
    expect(groups[0].items.map((i) => i.to)).toEqual(['/ext/sample'])
  })

  it('경로는 꺼진 것까지 등록한다 — 문이 막는다', () => {
    // 켠 것만 등록하면 **방금 켠 확장의 링크가 새로 고침 전까지 죽는다**. 사이드바는
    // 서버에게 받은 목록으로 이미 살아 있으므로, 링크는 있고 페이지는 없는 상태가 된다.
    const paths = extensionRoutes().map((r) => r.path)
    expect(paths).toContain('ext/sample')
    expect(paths).toContain('ext/caegroup/dt')
    expect(paths).toContain('ext/jajuverify/meetings/review/:meetingId')
  })

  it('caegroup 은 「디지털 트윈」 그룹으로 화면 여섯을 낸다', () => {
    const groups = extensionNavGroups(['caegroup'])
    expect(groups.map((g) => g.title)).toEqual(['디지털 트윈'])
    expect(groups[0].items.map((i) => i.label)).toEqual([
      '대시보드',
      '역량',
      '일괄 입력',
      '인력',
      '인프라',
      '설정',
    ])
    // 「설정」 은 시스템 관리자에게만 보인다 — **표시일 뿐 권한이 아니다**(서버가 막는다).
    expect(groups[0].items.at(-1)?.audience).toBe('system_admin')
  })

  it('jajuverify 는 「자주검증」 그룹으로 회의 종류 셋을 내고, 종류마다 목록 · 한 장이 따로다', () => {
    const groups = extensionNavGroups(['jajuverify'])
    expect(groups.map((g) => g.title)).toEqual(['자주검증'])
    expect(groups[0].items.map((i) => [i.label, i.to])).toEqual([
      ['심사회', '/ext/jajuverify/meetings/review'],
      ['포스트모텀', '/ext/jajuverify/meetings/postmortem'],
      ['설명회', '/ext/jajuverify/meetings/briefing'],
    ])
    const paths = extensionRoutes().map((r) => r.path)
    for (const kind of ['review', 'postmortem', 'briefing']) {
      expect(paths).toContain(`ext/jajuverify/meetings/${kind}`)
      expect(paths).toContain(`ext/jajuverify/meetings/${kind}/:meetingId`)
    }
  })

  it('mfgcompare 는 「제조 경쟁력」 그룹을 내고, 비교 과제와 기업의 객체 화면에 링크를 단다', () => {
    const groups = extensionNavGroups(['mfgcompare'])
    expect(groups.map((g) => g.title)).toEqual(['제조 경쟁력'])
    expect(groups[0].items.map((i) => [i.label, i.to])).toEqual([
      ['경쟁력 비교', '/ext/mfgcompare/benchmarks'],
      ['법인 지도', '/ext/mfgcompare/entities'],
    ])
    const [link, ...others] = extensionObjectLinks('benchmark', ['mfgcompare'])
    expect(others).toEqual([])
    expect(link.to('b-1')).toBe('/ext/mfgcompare/benchmarks/b-1')
    const [map] = extensionObjectLinks('company', ['mfgcompare'])
    expect(map.to('c-1')).toBe('/ext/mfgcompare/entities?c=c-1')
    const paths = extensionRoutes().map((r) => r.path)
    expect(paths).toContain('ext/mfgcompare/benchmarks/:benchmarkId')
    expect(paths).toContain('ext/mfgcompare/entities')
    // 다른 타입의 화면에는 없고, 확장이 꺼지면 비교 과제의 화면에서도 사라진다.
    expect(extensionObjectLinks('segment', ['mfgcompare'])).toEqual([])
    expect(extensionObjectLinks('benchmark', [])).toEqual([])
  })

  it('화면 쪽 짝이 없는 이름은 따로 알린다', () => {
    expect(missingExtensions(['sample', 'nope'])).toEqual(['nope'])
    expect(enabledExtensions(['nope'])).toEqual([])
  })
})
