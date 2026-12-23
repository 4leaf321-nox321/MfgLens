/**
 * 경쟁력 비교 화면이 지키는 것 — **값의 단위와 근거가 그 자리에서 보인다**: 대상의 이익이 없으면 묶음
 * 공시를 이름과 함께, 빈 값은 까닭을, 값은 문서를 말한다. 한 편에 나라가 둘이면 몫을 셈하지 않는다.
 */

import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type {
  Company,
  Compare,
  Efficiency,
  ExportCountry,
  Figure,
  Party,
  Plant,
  Span,
} from '@/extensions/mfgcompare/api'
import { ApiError } from '@/shared/api/client'

const compareApi = vi.hoisted(() => ({ cases: vi.fn(), open: vi.fn() }))
vi.mock('@/extensions/mfgcompare/api', async (original) => ({
  ...(await original<typeof import('@/extensions/mfgcompare/api')>()),
  compareApi,
}))

function figure(value: number | null, more: Partial<Figure> = {}): Figure {
  return { value, before: null, missing: value === null ? '미공시' : null, evidence: [], ...more }
}

const NOTHING: Efficiency = {
  status: '미공시',
  missing: '인건비',
  labour_share: figure(null, { missing: '미공시 — 인건비' }),
  per_ppe: figure(null),
  per_head: figure(null),
  value_ratio: figure(null),
}

function party(side: 'A' | 'B', short: string, more: Partial<Party> = {}): Party {
  return {
    id: `p-${short}`,
    type_slug: 'company',
    short,
    alias: null,
    side,
    role: null,
    company_id: `c-${short}`,
    margins: [{ scope: 'own', label: '연결 전체', figure: figure(7.8), revenue_won: 59.8 }],
    quarters: [],
    quarters_of: null,
    outputs: [],
    outputs_missing: '미공시 — 생산 · 판매 수량',
    efficiency: null,
    ...more,
  }
}

function company(side: 'A' | 'B', short: string, more: Partial<Company> = {}): Company {
  return {
    id: `c-${short}`,
    short,
    side,
    direct: true,
    efficiency: { ...NOTHING, labour_share: figure(52.8), per_ppe: figure(1.7) },
    profile: {
      cogs: figure(73.3),
      sga: figure(15.8),
      rnd: figure(3.3),
      profit: figure(7.8),
      inventory_days: figure(77),
      capex_ratio: figure(101),
    },
    cost_mix: [],
    ...more,
  }
}

function country(label: string, side: 'A' | 'B' | null, kg: number | null): ExportCountry {
  return {
    code: label,
    label,
    side,
    per_kg: figure(kg, { missing: kg === null ? '믿을 수 있는 신고 중량 없음' : null }),
    per_unit: figure(200),
    value_usd_m: 100,
    growth: -28.5,
  }
}

function plant(label: string, side: 'A' | 'B' | null, share: number | null): Plant {
  return {
    label,
    company: '제조사',
    side,
    country: '폴란드',
    product: '생활가전',
    year: 2025,
    nonmaterial: figure(share),
    material: null,
    service: 12,
    labor: 9,
    depreciation: 6,
    other: 3,
    margin: 4.7,
    currency: null,
    unit_cost: null,
    unit_nonmaterial: null,
    units_per_head: null,
    employees: null,
    history: [],
  }
}

const SPAN: Span = { low: 1, high: 2, known: 1, total: 1, names: ['대상'], missing: null }

function compare(more: Partial<Compare> = {}): Compare {
  return {
    id: 'b-1',
    label: '하이얼 대 삼성 DA',
    question: '어디에서 다른가',
    caveat: null,
    progress: null,
    products: ['생활가전'],
    years: [2024, 2025],
    year: 2025,
    notices: [],
    notes: {},
    highlights: [
      { key: 'margin', label: '영업이익률', unit: '%', digits: 1, detail: '', a: SPAN, b: SPAN },
    ],
    parties: [party('A', '하이얼'), party('B', '삼성 DA 사업부')],
    companies: [company('A', '하이얼')],
    exports: { year: 2025, unit: 'kg', items: [] },
    tariffs: { as_of: null, rule: '', products: [], origins: [] },
    plants: [],
    records: {},
    ...more,
  }
}

function Where() {
  const { pathname, search } = useLocation()
  return <output>{pathname + search}</output>
}

async function show(data: Compare | Error, path = '/ext/mfgcompare/benchmarks/b-1') {
  if (data instanceof Error) compareApi.open.mockRejectedValue(data)
  else compareApi.open.mockResolvedValue(data)
  const { default: ComparePage } = await import('@/extensions/mfgcompare/ComparePage')
  render(
    <MemoryRouter initialEntries={[path]}>
      <Where />
      <Routes>
        <Route path="ext/mfgcompare/benchmarks/:benchmarkId" element={<ComparePage />} />
      </Routes>
    </MemoryRouter>,
  )
}

function section(name: string) {
  return within(screen.getByRole('region', { name }))
}

beforeEach(() => {
  vi.clearAllMocks()
  // Radix 의 Select 가 jsdom 에 없는 것을 부른다.
  Element.prototype.hasPointerCapture = () => false
  Element.prototype.scrollIntoView = () => {}
})

describe('경쟁력 비교 — 1층 결과', () => {
  it('이익이 공시되지 않은 대상은 묶음 공시를 이름과 함께, 자신의 줄은 까닭과 함께', async () => {
    await show(
      compare({
        parties: [
          party('B', '삼성 DA 사업부', {
            margins: [
              {
                scope: 'bundle',
                label: 'VD / 가전 (의료기기 포함)',
                figure: figure(-0.3, { before: 3 }),
                revenue_won: 57.3,
              },
              {
                scope: 'own',
                label: 'DA 사업부',
                figure: figure(null, { missing: '미공시 — 영업이익' }),
                revenue_won: 26.4,
              },
            ],
          }),
        ],
      }),
    )
    const result = within(await screen.findByRole('region', { name: '1층 결과' }))
    expect(result.getByText('묶음 공시 · VD / 가전 (의료기기 포함)')).toBeInTheDocument()
    expect(
      result.getByRole('button', {
        name: '삼성 DA 사업부 (묶음 공시: VD / 가전 (의료기기 포함)) 영업이익률(%) −0.3, 근거 표시',
      }),
    ).toBeInTheDocument()
    expect(result.getByText('−3.3%p')).toBeInTheDocument()
    const own = within(result.getByRole('row', { name: /DA 사업부 자체/ }))
    expect(own.getByText('미공시')).toBeInTheDocument()
    expect(own.getByText('영업이익')).toBeInTheDocument()
  })

  it('제품군보다 넓은 공시 품목과, 기준 연도가 아닌 해를 밝힌다', async () => {
    await show(
      compare({
        parties: [
          party('B', '삼성 VD 사업부', {
            outputs: [
              {
                label: 'TV',
                item: 'TV, 모니터 등',
                year: 2024,
                unit: '천 대',
                utilization: figure(78.8),
                capacity: 56280,
                output: 44361,
                sales: null,
              },
            ],
          }),
        ],
      }),
    )
    const row = within(await screen.findByRole('row', { name: /공시 품목: TV, 모니터 등/ }))
    expect(row.getByText('2024년')).toBeInTheDocument()
    expect(row.getByText('4,436만 대')).toBeInTheDocument()
    // 판매 대수는 공시되지 않았다 — 0 으로 읽히지 않게.
    expect(row.getByText('미공시')).toBeInTheDocument()
  })
})

describe('경쟁력 비교 — 근거', () => {
  it('값을 클릭하면 문서 · 자리 · 비고와 그 기록의 링크', async () => {
    await show(
      compare({
        parties: [
          party('A', '하이얼', {
            margins: [
              {
                scope: 'own',
                label: '연결 전체',
                figure: figure(7.8, { before: 8, evidence: ['r-1'] }),
                revenue_won: 59.8,
              },
            ],
          }),
        ],
        records: {
          'r-1': {
            type_slug: 'company_financials',
            label: '하이얼 2025 연결',
            source: '2025년 연차보고서',
            url: 'https://example.com/report',
            where: 'p.118',
            basis: '공시 원문',
            note: '합병 손익계산서',
          },
        },
      }),
    )
    await userEvent.click(
      await screen.findByRole('button', { name: '하이얼 연결 전체 영업이익률(%) 7.8, 근거 표시' }),
    )
    const popover = within(await screen.findByRole('dialog'))
    expect(popover.getByText(/전년 8\.0/)).toBeInTheDocument()
    expect(popover.getByRole('link', { name: '하이얼 2025 연결' })).toHaveAttribute(
      'href',
      '/o/company_financials/r-1',
    )
    expect(popover.getByRole('link', { name: '2025년 연차보고서' })).toHaveAttribute(
      'href',
      'https://example.com/report',
    )
    expect(popover.getByText('p.118 · 공시 원문')).toBeInTheDocument()
    expect(popover.getByText('합병 손익계산서')).toBeInTheDocument()
  })
})

describe('경쟁력 비교 — 2층 효율', () => {
  it('사업부문은 빠진 항목을, 그 기업의 연결 전체는 참고로 뒤에', async () => {
    await show(
      compare({
        parties: [party('B', '삼성 DA 사업부', { efficiency: NOTHING })],
        companies: [company('B', '삼성전자', { direct: false })],
      }),
    )
    await screen.findByRole('region', { name: '2층 효율' })
    const rows = section('2층 효율').getAllByRole('row')
    const at = (text: RegExp) => rows.findIndex((row) => text.test(row.textContent ?? ''))
    expect(at(/삼성 DA 사업부미공시 — 인건비/)).toBeGreaterThan(-1)
    expect(at(/삼성전자연결 전체52\.8/)).toBeGreaterThan(at(/삼성 DA 사업부/))
  })
})

describe('경쟁력 비교 — 3층 가격', () => {
  const item = (...countries: ExportCountry[]) => ({
    hs_code: '841810',
    label: '냉장 · 냉동고',
    product: '냉장고',
    countries,
  })

  it('양편에 단가가 하나씩이면 몇 배인지, 한 편에 둘이면 셈하지 않는다', async () => {
    await show(
      compare({
        exports: {
          year: 2025,
          unit: 'kg',
          items: [
            item(country('중국', 'A', 3), country('대한민국', 'B', 7.05), country('폴란드', null, 6)),
            {
              ...item(country('중국', 'A', 3), country('미국', 'A', 9), country('대한민국', 'B', 6)),
              hs_code: '851713',
              label: '스마트폰',
            },
          ],
        },
      }),
    )
    const price = within(await screen.findByRole('region', { name: '3층 가격' }))
    const fridge = within(price.getByRole('row', { name: /냉장 · 냉동고/ }))
    expect(fridge.getByText('2.4배')).toBeInTheDocument()
    expect(within(price.getByRole('row', { name: /스마트폰/ })).queryByText(/배$/)).toBeNull()

    await userEvent.click(fridge.getByRole('button', { name: '나라 3곳' }))
    expect(price.getByRole('cell', { name: '폴란드' })).toBeInTheDocument()

    // 단위를 바꾸면 같은 품목의 대당 단가로.
    await userEvent.click(price.getByRole('tab', { name: '대당' }))
    expect(fridge.getByText('1.0배')).toBeInTheDocument()
  })
})

describe('경쟁력 비교 — 공장 원가 구성', () => {
  it('비교하는 기업이 아닌 공장은 참고로 가른다', async () => {
    await show(
      compare({ plants: [plant('브로츠와프', 'B', 30.9), plant('우치', null, 19.7)] }),
    )
    const made = await screen.findByRole('region', { name: '공장 원가 구성' })
    const rows = within(made)
      .getAllByRole('row')
      .map((row) => row.textContent ?? '')
    const third = rows.findIndex((text) => text.includes('참고 — 제3의 회사 공장'))
    expect(rows.findIndex((text) => text.includes('브로츠와프'))).toBeLessThan(third)
    expect(rows.findIndex((text) => text.includes('우치'))).toBeGreaterThan(third)
    expect(rows.some((text) => text.includes('재무제표가 공개된 공장이 없습니다'))).toBe(true)
  })
})

describe('경쟁력 비교 — 화면', () => {
  it('해를 바꾸면 주소에 적고 그 해로 다시 묻는다', async () => {
    await show(compare())
    await userEvent.click(await screen.findByRole('combobox', { name: '기준 연도' }))
    await userEvent.click(await screen.findByRole('option', { name: '2024년 기준' }))
    await waitFor(() => expect(compareApi.open).toHaveBeenLastCalledWith('b-1', '2024'))
    expect(screen.getByRole('status')).toHaveTextContent('/ext/mfgcompare/benchmarks/b-1?year=2024')
  })

  it('대상이 없으면 무엇을 해야 하는지와 과제로 가는 링크', async () => {
    await show(compare({ parties: [], companies: [] }))
    expect(await screen.findByText('비교 대상이 없습니다')).toBeInTheDocument()
    for (const link of screen.getAllByRole('link', { name: '과제 열기' })) {
      expect(link).toHaveAttribute('href', '/o/benchmark/b-1')
    }
    expect(screen.queryByRole('region', { name: '1층 결과' })).toBeNull()
  })

  it('표시하지 않은 것을 말한다', async () => {
    await show(compare({ notices: ['하이얼: 생산능력만 있는 기록 1건은 표시하지 않았습니다.'] }))
    expect(await screen.findByText(/생산능력만 있는 기록 1건/)).toBeInTheDocument()
  })

  it('없는 과제면 오류를 말하고 값을 그리지 않는다', async () => {
    await show(
      new ApiError(404, {
        error: { code: 'MFL-MFGCOMPARE-0002', message: '비교 과제가 삭제됐거나 볼 수 없습니다.' },
      }),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent('삭제됐거나 볼 수 없습니다')
    expect(screen.queryByRole('region')).toBeNull()
  })
})
