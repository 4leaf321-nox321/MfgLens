/**
 * 맨 위의 요약 — 층마다 하나, 양편의 값이 **어디쯤 있는지만** 말한다. 이겼다 졌다를 적지 않는다:
 * 값마다 단위(연결 전체 · 묶음 공시 · 나라 전체)가 달라, 판정은 아래 표를 본 사람의 일이다.
 */

import { cn } from '@/shared/lib/utils'

import type { Highlight, Side, Span } from './api'
import { domainOf, priced, ranged, shown, type Domain } from './format'
import { Reach, SideMark } from './marks'

function writer(one: Highlight): (value: number) => string {
  return one.key === 'price' ? priced : (value) => shown(value, one.digits)
}

function Row({
  one,
  side,
  span,
  domain,
}: {
  one: Highlight
  side: Side
  span: Span
  domain: Domain
}) {
  const names = span.names.join(' · ')
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2">
        <SideMark side={side} className="text-muted-foreground text-xs" />
        {span.low !== null && span.high !== null ? (
          <span className="text-lg font-semibold tabular-nums">
            {ranged(span.low, span.high, writer(one))}
          </span>
        ) : (
          <span className="text-muted-foreground text-lg">—</span>
        )}
      </div>
      {span.low !== null && span.high !== null && (
        <Reach low={span.low} high={span.high} domain={domain} side={side} />
      )}
      <p
        className={cn('text-muted-foreground text-xs', span.known > 0 && 'line-clamp-2')}
        title={span.known > 0 ? names : undefined}
      >
        {span.known === 0 ? span.missing : names}
        {span.known > 0 && span.known < span.total && ` (${span.total}곳 중 ${span.known}곳)`}
      </p>
    </div>
  )
}

export function Highlights({ items }: { items: Highlight[] }) {
  return (
    <section aria-label="요약" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {items.map((one) => {
        const domain = domainOf([one.a.low, one.a.high, one.b.low, one.b.high])
        return (
          <div key={one.key} className="flex flex-col gap-3 rounded-md border p-4">
            <h2 className="text-sm font-medium">
              {one.label}
              {one.unit && (
                <span className="text-muted-foreground font-normal"> ({one.unit})</span>
              )}
            </h2>
            <Row one={one} side="A" span={one.a} domain={domain} />
            <Row one={one} side="B" span={one.b} domain={domain} />
            <p className="text-muted-foreground mt-auto border-t pt-2 text-xs">{one.detail}</p>
          </div>
        )
      })}
    </section>
  )
}
