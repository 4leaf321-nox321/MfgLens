/**
 * 회사마다 지도 하나 — 넷부터는 색으로 구별되지 않아 나눠 그린다. 셋 이하에서도 퍼진 모양을 견줄 때 쓴다.
 *
 * 작은 지도라 도시가 아니라 **나라마다 원 하나**다. 원의 크기는 모든 지도가 같은 값을 쓴다 — 지도마다
 * 다르면 작은 회사의 원이 큰 회사와 같아 보인다.
 */

import { useMemo } from 'react'

import { Tooltip, TooltipContent, TooltipTrigger } from '@/shared/components/ui/tooltip'
import { cn } from '@/shared/lib/utils'

import { shareOf, sizeOf, type AreaTable } from './aggregate'
import type { Shade } from './api'
import { shown } from '../format'
import { largestAt, mostOf, radiusOf } from './groups'
import { ANCHORS, Land, ShadeLegend, useWidth } from './Land'
import { Coverage, Sum, useLookup, type Slot } from './lookup'
import { fit, WORLD } from './projection'
import { DiscMark } from './WorldMap'

interface CompanyMapsProps {
  table: AreaTable
  shade: Shade | null
  chosen: ReadonlySet<string>
  onArea: (at: string) => void
}

function CompanyMap({
  slot,
  most,
  table,
  shade,
  chosen,
  onArea,
}: CompanyMapsProps & { slot: Slot; most: number }) {
  const [ref, width] = useWidth()
  const height = Math.round(width * 0.48)
  const view = useMemo(() => fit(WORLD, height / width), [height, width])
  const scale = width / view.w
  const total = table.totals.get(slot.id)
  const marks = table.rows
    .flatMap((row) => {
      const [tally, at] = [row.cells.get(slot.id), ANCHORS[row.key]]
      return tally && at ? [{ row, tally, at, r: radiusOf(sizeOf(tally), most, largestAt(width)) }] : []
    })
    .sort((a, b) => b.r - a.r)
  return (
    <figure className="space-y-2 rounded-md border p-3">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <span className="font-medium">{slot.short}</span>
        {total ? (
          <span className="flex items-baseline gap-2">
            <Sum tally={total} />
            <Coverage tally={total} />
            <span className="text-muted-foreground text-xs">{marks.length}개국</span>
          </span>
        ) : (
          <span className="text-muted-foreground text-xs">조건에 맞는 법인이 없습니다</span>
        )}
      </figcaption>
      <div ref={ref} className="relative overflow-hidden rounded-md" style={{ height }}>
        <Land view={view} shade={shade} chosen={chosen} />
        {marks.map(({ row, tally, at, r }) => {
          const share = shareOf(tally, total)
          return (
            <Tooltip key={row.key}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={`${slot.short} ${row.label}의 법인만 표시`}
                  className={cn(
                    'absolute rounded-full',
                    chosen.size > 0 && !chosen.has(row.key) && 'opacity-25',
                  )}
                  style={{
                    left: (at[0] - view.x) * scale - r,
                    top: (at[1] - view.y) * scale - r,
                    width: r * 2,
                    height: r * 2,
                  }}
                  onClick={() => onArea(row.key)}
                >
                  <DiscMark
                    disc={{ company: slot.id, tally, x: 0, y: 0, r }}
                    slot={slot}
                    located
                  />
                </button>
              </TooltipTrigger>
              <TooltipContent>
                {row.label}
                <Sum tally={tally} className="text-background" />
                {share !== null && <span>{shown(share, 0)}%</span>}
                <Coverage tally={tally} className="text-background/70" />
              </TooltipContent>
            </Tooltip>
          )
        })}
      </div>
    </figure>
  )
}

export function CompanyMaps(props: CompanyMapsProps) {
  const { slots, measure } = useLookup()
  const { table, shade } = props
  const most = mostOf(
    table.rows.flatMap((row) => [...row.cells.values()]),
    measure,
  )
  return (
    <div className="space-y-3 p-3">
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {slots.map((slot) => (
          <CompanyMap key={slot.id} slot={slot} most={most} {...props} />
        ))}
      </div>
      <p className="text-muted-foreground text-xs">
        나라마다 원 하나입니다. 원의 크기는 모든 지도가 같은 기준을 씁니다.
      </p>
      {shade && <ShadeLegend shade={shade} />}
    </div>
  )
}
