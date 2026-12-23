/**
 * 법인 지도 화면이 지키는 것 — **한 번의 선택이 지도 · 표 · 목록에 함께 걸리고, 모르는 값은 0 이 아니라
 * 까닭으로 보인다.** 수를 견줄 수 없는 회사를 섞으면 그 자리에서 말한다.
 */

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { Moved } from '@/extensions/mfgcompare/Moved'
import type {
  Entities,
  Entity,
  Network,
  NetworkCompany,
} from '@/extensions/mfgcompare/network/api'
import { ApiError } from '@/shared/api/client'

const networkApi = vi.hoisted(() => ({ overview: vi.fn(), entities: vi.fn() }))
vi.mock('@/extensions/mfgcompare/network/api', async (original) => ({
  ...(await original<typeof import('@/extensions/mfgcompare/network/api')>()),
  networkApi,
}))

function company(key: string, short: string, scope = '전체 목록'): NetworkCompany {
  return {
    id: `id-${key}`,
    key,
    label: `${short} 주식회사`,
    short,
    home: 'KR',
    scope,
    scope_note: `${short}의 수록 범위 설명`,
    listed: null,
    entities: 4,
    sites: 1,
    partners: 0,
    producing: 3,
    countries: 2,
    top: [{ code: 'VN', count: 2 }],
    with_revenue: 1,
    with_assets: 4,
  }
}

const NETWORK: Network = {
  ready: true,
  missing_types: [],
  notices: [],
  notes: ['법인 수는 공장 수가 아닙니다.'],
  companies: [
    company('samsung', '삼성전자'),
    company('lg', 'LG전자'),
    company('haier', '하이얼', '주요 자회사만'),
    company('midea', '메이디', '주요 자회사만'),
  ],
  countries: [
    { code: 'KR', label: '대한민국', region: '한국' },
    { code: 'US', label: '미국', region: '북미' },
    { code: 'VN', label: '베트남', region: '동남아' },
  ],
  products: [
    { id: 'p-phone', key: 'smartphone', label: '스마트폰', parent: null },
    { id: 'p-home', key: 'home_appliance', label: '생활가전', parent: null },
  ],
  shades: [
    {
      key: 'wage',
      label: '제조업 월평균 임금',
      unit: '달러',
      digits: 0,
      cuts: [300, 800, 2000, 3000],
      note: '큰 차이만 읽습니다.',
      values: { VN: { value: 350, year: 2024 } },
    },
  ],
}

function entity(id: string, more: Partial<Entity>): Entity {
  return {
    id,
    company: 'id-samsung',
    label: id,
    name: null,
    unit: '법인',
    tie: '종속기업',
    country: 'VN',
    city: null,
    basis: null,
    roles: ['생산'],
    products: ['p-phone'],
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

const DATA: Entities = {
  entities: [
    entity('SEVT', {
      name: 'Samsung Electronics Vietnam Thai Nguyen',
      city: 'thai',
      revenue: 369000,
      before: 329000,
      net: 24000,
      assets: 140000,
      since: 2013,
      products: ['p-phone', 'p-home'],
      paper: 'd-1',
      page: '12쪽',
    }),
    entity('SEHC', { city: 'hcm', assets: 50000, since: 2015 }),
    entity('구미사업장', { country: 'KR', unit: '사업장', tie: '지배회사' }),
    entity('SEA', { country: 'US', roles: ['판매'], revenue: 500000 }),
    entity('LGEVH', { company: 'id-lg', city: 'thai', revenue: 119000, since: 2013 }),
  ],
  cities: {
    thai: { label: '타이응우옌', country: 'VN', lat: 21.59, lon: 105.85 },
    hcm: { label: '호찌민', country: 'VN', lat: 10.82, lon: 106.63 },
  },
  changes: [
    {
      company: 'id-samsung',
      year: 2025,
      direction: '편입',
      kind: '설립',
      name: '새 법인',
      entity: null,
      region: '유럽',
      paper: null,
      page: null,
    },
  ],
  papers: { 'd-1': { label: '2025년 사업보고서', url: 'https://example.com/a.pdf' } },
  hidden: [],
}

const Where = () => {
  const { pathname, search } = useLocation()
  return <output>{pathname + search}</output>
}

const PATH = '/ext/mfgcompare/entities'

async function show(query = '', data: Entities | Error = DATA, network: Network | Error = NETWORK) {
  if (network instanceof Error) networkApi.overview.mockRejectedValue(network)
  else networkApi.overview.mockResolvedValue(network)
  if (data instanceof Error) networkApi.entities.mockRejectedValue(data)
  else networkApi.entities.mockResolvedValue(data)
  const { default: NetworkPage } = await import('@/extensions/mfgcompare/network/NetworkPage')
  render(
    <MemoryRouter initialEntries={[PATH + query]}>
      <Where />
      <Routes>
        <Route path="ext/mfgcompare/entities" element={<NetworkPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

/** 제목이 있는 구역의 표 — 구역은 제목의 두 단계 위다. */
async function part(title: string) {
  const heading = await screen.findByRole('heading', { name: title })
  const block = heading.closest<HTMLElement>('[id^="net-"]')
  if (!block) throw new Error(`구역이 없습니다: ${title}`)
  return within(block)
}

/** 표의 한 줄 — 이름 칸을 뺀 글자들. */
async function row(title: string, name: string): Promise<string[]> {
  const line = (await part(title)).getByRole('row', { name: new RegExp(`^${name}`) })
  return within(line)
    .getAllByRole('cell')
    .slice(1)
    .map((one) => one.textContent ?? '')
}

const address = () => screen.getAllByRole('status')[0].textContent

beforeEach(() => {
  vi.clearAllMocks()
  // Radix 의 Select · Popover 가 jsdom 에 없는 것을 부른다.
  Element.prototype.hasPointerCapture = () => false
  Element.prototype.setPointerCapture = () => {}
  Element.prototype.scrollIntoView = () => {}
})

describe('법인 지도 — 처음', () => {
  it('법인이 모두 실린 회사의 생산 법인을 나라마다 센다', async () => {
    await show()
    expect(await row('회사별 나라 비교', '모든 곳')).toEqual(['3곳', '1곳'])
    expect(await row('회사별 나라 비교', '베트남')).toEqual(['2곳67%', '1곳100%'])
    expect(await row('회사별 나라 비교', '대한민국')).toEqual(['1곳33%', '—'])
    expect(networkApi.entities).toHaveBeenCalledWith(['id-samsung', 'id-lg'])
    // 판매 법인은 아직 없다.
    expect((await part('법인 목록')).queryByText('SEA')).toBeNull()
  })

  it('선택하지 않은 회사도 개요에 수록 범위와 함께 있다', async () => {
    await show()
    const overview = await part('회사별 개요')
    expect(overview.getByText('하이얼의 수록 범위 설명')).toBeInTheDocument()
    expect(overview.getAllByText('주요 자회사만')).toHaveLength(2)
  })
})

describe('법인 지도 — 기준', () => {
  it('매출은 공시된 곳만 더하고 몇 곳의 값인지 말한다', async () => {
    await show()
    await userEvent.click(await screen.findByRole('button', { name: '매출' }))
    expect(await row('회사별 나라 비교', '베트남')).toEqual([
      '36.9조원2곳 중 1곳 공시100%',
      '11.9조원100%',
    ])
    expect(await row('회사별 나라 비교', '대한민국')).toEqual(['미공시1곳', '—'])
    expect(address()).toBe(`${PATH}?m=revenue`)
  })

  it('가려진 금액은 미공시와 구별한다', async () => {
    const entities = DATA.entities.map((one) => ({ ...one, revenue: null, before: null }))
    await show('?m=revenue', { ...DATA, entities, hidden: ['revenue'] })
    const [mine] = await row('회사별 나라 비교', '베트남')
    expect(mine).toContain('열람 제한')
    expect(mine).not.toContain('미공시')
  })

  it('제품으로 거른 매출에 다른 제품의 몫이 들어 있으면 말한다', async () => {
    await show('?m=revenue&p=home_appliance')
    expect(await screen.findByText(/1곳은 다른 제품도 만듭니다/)).toBeInTheDocument()
  })

  it('역할을 바꾸면 판매 법인도 센다', async () => {
    await show('?r=all')
    expect(await row('회사별 나라 비교', '미국')).toEqual(['1곳25%', '—'])
  })
})

describe('법인 지도 — 회사', () => {
  it('일부만 실린 회사를 더하면 수를 견주지 말라고 말한다', async () => {
    await show()
    expect(screen.queryByText(/수를 다른 회사와 견주지 마세요/)).toBeNull()
    await userEvent.click(await screen.findByRole('button', { name: '하이얼' }))
    expect(
      await screen.findByText(/^하이얼: 법인이 모두 실려 있지 않습니다/),
    ).toBeInTheDocument()
    expect(networkApi.entities).toHaveBeenLastCalledWith(['id-samsung', 'id-lg', 'id-haier'])
  })

  it('넷부터는 회사마다 지도를 따로 그린다', async () => {
    await show('?c=samsung,lg,haier,midea')
    await part('지도 — 법인 수')
    expect(screen.getAllByRole('figure')).toHaveLength(4)
    expect(screen.queryByRole('button', { name: '한 지도' })).toBeNull()
  })

  it('모두 빼면 무엇을 해야 하는지 말한다', async () => {
    await show('?c=samsung')
    await userEvent.click(await screen.findByRole('button', { name: '삼성전자' }))
    expect(await screen.findByText('표시할 회사가 없습니다')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /^지도/ })).toBeNull()
  })
})

describe('법인 지도 — 나라에서 법인까지', () => {
  it('표에서 나라를 선택하면 목록이 좁혀지고, 해제하면 돌아온다', async () => {
    await show()
    const table = await part('회사별 나라 비교')
    await userEvent.click(table.getByRole('button', { name: '대한민국' }))
    const list = await part('법인 목록')
    expect(list.getAllByRole('row')).toHaveLength(2)
    expect(list.getByRole('link', { name: '구미사업장' })).toHaveAttribute(
      'href',
      '/o/entity/구미사업장',
    )
    expect(address()).toBe(`${PATH}?at=KR`)
    await userEvent.click(list.getByRole('button', { name: /대한민국만 표시 중/ }))
    await waitFor(() => expect(list.getAllByRole('row')).toHaveLength(5))
  })

  it('지도의 원을 클릭하면 그곳의 법인이 회사마다 나온다', async () => {
    await show()
    await part('지도 — 법인 수')
    await userEvent.click(screen.getByRole('button', { name: /^타이응우옌, 베트남 법인 표시/ }))
    const card = within(await screen.findByRole('dialog'))
    expect(card.getByRole('link', { name: 'SEVT' })).toHaveAttribute('href', '/o/entity/SEVT')
    expect(card.getByRole('link', { name: 'LGEVH' })).toBeInTheDocument()
    expect(card.queryByText('SEHC')).toBeNull()
  })

  it('법인의 근거 문서와 쪽을 연다', async () => {
    await show()
    const list = await part('법인 목록')
    await userEvent.click(list.getByRole('button', { name: 'SEVT 근거 표시' }))
    expect(await screen.findByRole('link', { name: '2025년 사업보고서' })).toHaveAttribute(
      'href',
      'https://example.com/a.pdf',
    )
    expect(screen.getByText('12쪽')).toBeInTheDocument()
  })
})

describe('법인 지도 — 끌어서 옮기기', () => {
  const map = () => screen.getByRole('group', { name: /^법인 지도/ })
  const range = () => map().querySelector('svg')?.getAttribute('viewBox')

  /** 왼쪽 단추로 누른 뒤 옆으로 100px — `buttons` 는 움직이는 동안 눌려 있는 단추다. */
  const drag = (target: Element, buttons = 1) => {
    fireEvent.pointerDown(target, { button: 0, buttons: 1, clientX: 400, clientY: 200 })
    fireEvent.pointerMove(target, { buttons, clientX: 300, clientY: 200 })
  }

  /** 세계 전체를 볼 때는 옆으로 갈 곳이 없다 — 아시아로 좁혀 놓고 끈다. */
  async function closer() {
    await show()
    await userEvent.click(await screen.findByRole('button', { name: '아시아' }))
    return range()
  }

  it('지도를 끌면 보이는 범위가 움직인다', async () => {
    const before = await closer()
    drag(map())
    expect(range()).not.toBe(before)
  })

  it('원을 클릭해 연 상자 안에서 끌면 지도는 그대로다', async () => {
    const before = await closer()
    await userEvent.click(screen.getByRole('button', { name: /^타이응우옌, 베트남 법인 표시/ }))
    drag(within(await screen.findByRole('dialog')).getByRole('link', { name: 'SEVT' }))
    expect(range()).toBe(before)
  })

  it('단추를 놓은 뒤에는 마우스를 따라다니지 않는다', async () => {
    const before = await closer()
    drag(map(), 0)
    expect(range()).toBe(before)
  })
})

describe('법인 지도 — 보일 것이 없을 때', () => {
  it('타입이 없는 서버면 무엇이 없는지 말한다', async () => {
    await show('', DATA, { ...NETWORK, ready: false, missing_types: ['법인'] })
    expect(await screen.findByText(/^법인 — 시스템 관리자가/)).toBeInTheDocument()
    expect(networkApi.entities).not.toHaveBeenCalled()
  })

  it('법인을 읽지 못하면 오류를 말하고 지도를 그리지 않는다', async () => {
    const body = { error: { code: 'MFL-CORE-0001', message: '잠시 뒤 다시 시도하세요' } }
    await show('', new ApiError(500, body))
    expect(await screen.findByRole('alert')).toHaveTextContent('잠시 뒤 다시 시도하세요')
    expect(screen.queryByRole('heading', { name: /^지도/ })).toBeNull()
  })
})

describe('처음 판의 주소', () => {
  it.each([
    ['/ext/mfgcompare', '/ext/mfgcompare/benchmarks'],
    ['/ext/mfgcompare/b-1?year=2024', '/ext/mfgcompare/benchmarks/b-1?year=2024'],
  ])('%s 는 새 자리로 간다', (from, to) => {
    render(
      <MemoryRouter initialEntries={[from]}>
        <Where />
        <Routes>
          <Route path="ext/mfgcompare/benchmarks" element={null} />
          <Route path="ext/mfgcompare" element={<Moved />} />
          <Route path="ext/mfgcompare/:benchmarkId" element={<Moved />} />
          <Route path="*" element={null} />
        </Routes>
      </MemoryRouter>,
    )
    expect(address()).toBe(to)
  })
})
