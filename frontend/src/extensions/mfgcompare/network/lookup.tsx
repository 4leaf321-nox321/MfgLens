/** 지도 · 표 · 목록이 함께 쓰는 이름표 — 회사의 색, 나라 · 제품의 이름, 값이 없을 때의 말. */

import { createContext, useContext } from 'react'

import { cn } from '@/shared/lib/utils'

import type { CompanyTone } from '../colors'
import { coverage, written, type Measure, type Tally } from './aggregate'
import type { Entities } from './api'

/** 표시하는 회사 하나. */
export interface Slot {
  id: string
  short: string
  tone: CompanyTone
}

export interface Lookup {
  slots: Slot[]
  measure: Measure
  data: Entities
  countryName: (code: string | null) => string
  productName: (id: string) => string
}

const LookupContext = createContext<Lookup | null>(null)

export const LookupProvider = LookupContext.Provider

export function useLookup(): Lookup {
  const found = useContext(LookupContext)
  if (!found) throw new Error('LookupProvider 안에서만 쓴다')
  return found
}

const FIELDS: Partial<Record<Measure, Entities['hidden']>> = {
  revenue: ['revenue'],
  assets: ['assets'],
  margin: ['revenue', 'net'],
}

/** 값이 없는 까닭 — 회사가 안 밝힌 것과 이 사람에게 가려진 것은 다른 말이다. */
export function absent(measure: Measure, hidden: Entities['hidden']): string {
  return FIELDS[measure]?.some((one) => hidden.includes(one)) ? '열람 제한' : '미공시'
}

/** 합 하나 — 값이 없으면 까닭을 흐리게. */
export function Sum({ tally, className }: { tally: Tally; className?: string }) {
  const { measure, data } = useLookup()
  const empty = tally.value === null
  return (
    <span className={cn('tabular-nums', empty && 'text-muted-foreground', className)}>
      {empty ? absent(measure, data.hidden) : written(tally, measure)}
    </span>
  )
}

/** 「74곳 중 13곳 공시」 — 모두 알면 아무것도 적지 않는다. */
export function Coverage({ tally, className }: { tally: Tally; className?: string }) {
  const told = tally.value === null ? `${tally.count}곳` : coverage(tally)
  return told ? <span className={cn('text-muted-foreground text-xs', className)}>{told}</span> : null
}

/** 회사의 색 점과 이름 — 색만으로 말하지 않게 늘 함께 적는다. */
export function CompanyMark({ slot, className }: { slot: Slot; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap', className)}>
      <span aria-hidden className={cn('size-2.5 shrink-0 rounded-full', slot.tone.bg)} />
      {slot.short}
    </span>
  )
}
