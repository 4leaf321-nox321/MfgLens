/** 비교 과제의 목록 — 카드에서 비교로 가고, 없으면 무엇이 없는지 말한다. */

import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Case, Cases } from '@/extensions/mfgcompare/api'

const compareApi = vi.hoisted(() => ({ cases: vi.fn(), open: vi.fn() }))
vi.mock('@/extensions/mfgcompare/api', async (original) => ({
  ...(await original<typeof import('@/extensions/mfgcompare/api')>()),
  compareApi,
}))

const CASE: Case = {
  id: 'b-1',
  label: '하이얼 대 삼성 DA',
  question: '어디에서 다른가',
  products: ['생활가전'],
  year_from: 2024,
  year_to: 2025,
  progress: '자료 수집',
  a: ['하이얼', '메이디'],
  b: [],
}

async function show(data: Cases) {
  compareApi.cases.mockResolvedValue(data)
  const { default: CasesPage } = await import('@/extensions/mfgcompare/CasesPage')
  render(
    <MemoryRouter>
      <CasesPage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('경쟁력 비교 — 과제 목록', () => {
  it('카드가 양편과 기간을 말하고 비교로 간다', async () => {
    await show({ ready: true, missing_types: [], items: [CASE] })
    const link = await screen.findByRole('link', { name: '하이얼 대 삼성 DA' })
    expect(link).toHaveAttribute('href', '/ext/mfgcompare/benchmarks/b-1')
    expect(screen.getByText('하이얼 · 메이디')).toBeInTheDocument()
    expect(screen.getByText('비교 대상 없음')).toBeInTheDocument()
    expect(screen.getByText('2024–2025년')).toBeInTheDocument()
  })

  it('온톨로지에 타입이 없으면 이름을 말하고, 과제로 가는 단추를 내지 않는다', async () => {
    await show({ ready: false, missing_types: ['비교 과제', '기업'], items: [] })
    expect(await screen.findByText(/비교 과제 · 기업/)).toBeInTheDocument()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('과제가 없으면 추가하는 자리로', async () => {
    await show({ ready: true, missing_types: [], items: [] })
    expect(await screen.findByRole('link', { name: '비교 과제 추가' })).toHaveAttribute(
      'href',
      '/o/benchmark',
    )
  })
})
