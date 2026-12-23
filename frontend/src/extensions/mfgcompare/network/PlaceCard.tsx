/** 지도에서 클릭한 곳의 법인 — 회사마다 모아, 하나하나가 그 법인의 화면으로 간다. */

import { Link } from 'react-router-dom'

import { Button } from '@/shared/components/ui/button'

import { tallyOf, valueOf } from './aggregate'
import { ENTITY_TYPE, type Entity } from './api'
import type { Group } from './groups'
import { CompanyMark, Coverage, Sum, useLookup } from './lookup'

const FIRST = 40

/** 역할과 제품 — 「생산 · 판매 — 냉장고, 세탁기」. */
export function useDoing(): (one: Entity) => string {
  const { productName } = useLookup()
  return (one) => {
    const roles = one.roles.length > 0 ? one.roles.join(' · ') : '역할 미기재'
    const made = one.products.map(productName).join(', ')
    return made ? `${roles} — ${made}` : roles
  }
}

export function PlaceCard({
  title,
  group,
  onArea,
}: {
  title: string
  group: Group
  onArea: (at: string) => void
}) {
  const { slots, measure, countryName } = useLookup()
  const doing = useDoing()
  const { country } = group.spots[0]
  const held = group.spots.flatMap((one) => one.entities)
  const order = (one: Entity) => valueOf(one, measure === 'count' ? 'revenue' : measure) ?? -1
  return (
    <div className="flex max-h-96 flex-col text-xs">
      <p className="border-b px-3 py-2 text-sm font-medium">{title}</p>
      <div className="flex-1 space-y-3 overflow-y-auto px-3 py-2">
        {slots.map((slot) => {
          const mine = held
            .filter((one) => one.company === slot.id)
            .sort((a, b) => order(b) - order(a))
          if (mine.length === 0) return null
          return (
            <section key={slot.id} aria-label={slot.short} className="space-y-1">
              <p className="flex items-center gap-2 font-medium">
                <CompanyMark slot={slot} />
                <Sum tally={tallyOf(mine, measure)} />
                <Coverage tally={tallyOf(mine, measure)} />
              </p>
              <ul className="space-y-1">
                {mine.slice(0, FIRST).map((one) => (
                  <li key={one.id} className="flex items-start justify-between gap-3">
                    <span className="min-w-0">
                      <Link
                        to={`/o/${ENTITY_TYPE}/${one.id}`}
                        className="underline-offset-4 hover:underline"
                      >
                        {one.label}
                      </Link>
                      <span className="text-muted-foreground block">{doing(one)}</span>
                    </span>
                    {measure !== 'count' && (
                      <Sum tally={tallyOf([one], measure)} className="shrink-0" />
                    )}
                  </li>
                ))}
              </ul>
              {mine.length > FIRST && (
                <p className="text-muted-foreground">
                  나머지 {mine.length - FIRST}곳은 아래 목록에 있습니다.
                </p>
              )}
            </section>
          )
        })}
      </div>
      <div className="border-t p-2">
        <Button variant="outline" size="xs" onClick={() => onArea(country)}>
          {countryName(country)}의 법인만 표와 목록에 표시
        </Button>
      </div>
    </div>
  )
}
