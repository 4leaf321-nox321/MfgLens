/**
 * 시간에 따른 변화 — 언제 어디에 세웠나, 해마다 무엇이 들어오고 나갔나.
 *
 * 설립 시기는 **지금 남아 있는 법인**의 것이다. 청산한 공장은 목록에 없어, 옛 시기의 수는 그때 세운 것보다
 * 적다. 연결 범위의 변동은 회사가 표로 공시한 해만 있다.
 */

import { Popover, PopoverContent, PopoverTrigger } from '@/shared/components/ui/popover'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/components/ui/table'

import { Block } from '../figures'
import { domainOf } from '../format'
import { Bar } from '../marks'
import { groupBy } from './aggregate'
import type { Entity, EntityChange } from './api'
import { CompanyMark, useLookup } from './lookup'

const PERIODS = [
  { label: '1999년까지', from: 0, to: 1999 },
  { label: '2000–2004년', from: 2000, to: 2004 },
  { label: '2005–2009년', from: 2005, to: 2009 },
  { label: '2010–2014년', from: 2010, to: 2014 },
  { label: '2015–2019년', from: 2015, to: 2019 },
  { label: '2020년부터', from: 2020, to: 9999 },
]
const TOP = 4

/** 설립 시기 × 회사 — 그때 세운 곳의 수와, 많이 세운 나라. */
export function Founded({ id, entities }: { id: string; entities: Entity[] }) {
  const { slots, countryName } = useLookup()
  const dated = entities.filter((one) => one.since !== null)
  const cells = PERIODS.map(({ from, to }) =>
    slots.map((slot) =>
      dated.filter(
        (one) => one.company === slot.id && (one.since ?? 0) >= from && (one.since ?? 0) <= to,
      ),
    ),
  )
  const most = Math.max(0, ...cells.flat().map((one) => one.length))
  return (
    <Block
      id={id}
      title="설립 시기"
      hint="지금 등록된 법인을 세워진 해로 나눈 것입니다. 이미 없어진 법인은 들어 있지 않습니다."
    >
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>시기</TableHead>
            {slots.map((slot) => (
              <TableHead key={slot.id} className="min-w-64">
                <CompanyMark slot={slot} />
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {PERIODS.map((period, index) => (
            <TableRow key={period.label}>
              <TableCell>{period.label}</TableCell>
              {slots.map((slot, order) => {
                const mine = cells[index][order]
                if (!dated.some((one) => one.company === slot.id)) {
                  return (
                    <TableCell key={slot.id} className="text-muted-foreground">
                      {index === 0 && '설립일 미공시'}
                    </TableCell>
                  )
                }
                const top = [...groupBy(mine, (one) => one.country)]
                  .sort((a, b) => b[1].length - a[1].length)
                  .slice(0, TOP)
                  .map(([code, held]) => `${countryName(code)} ${held.length}`)
                return (
                  <TableCell key={slot.id} className="align-top whitespace-normal">
                    <div className="flex items-center gap-2">
                      <span className="w-12 shrink-0 text-right tabular-nums">{mine.length}곳</span>
                      <Bar value={mine.length} domain={domainOf([most])} tone={slot.tone.bg} />
                    </div>
                    <p className="text-muted-foreground pl-14 text-xs">{top.join(' · ')}</p>
                  </TableCell>
                )
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Block>
  )
}

/** 한 해의 편입 또는 제외 — 클릭하면 이름과 사유. */
function Moves({ changes, direction }: { changes: EntityChange[]; direction: string }) {
  const { data } = useLookup()
  const mine = changes.filter((one) => one.direction === direction)
  if (mine.length === 0) return <span className="text-muted-foreground">{direction} 0곳</span>
  const kinds = [...groupBy(mine, (one) => one.kind ?? '사유 미기재')]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([kind, held]) => `${kind} ${held.length}`)
  const paper = mine[0].paper === null ? null : data.papers[mine[0].paper]
  return (
    <div>
      <Popover>
        <PopoverTrigger className="decoration-muted-foreground/50 hover:decoration-foreground focus-visible:ring-ring/50 cursor-pointer rounded-sm tabular-nums underline decoration-dotted underline-offset-4 focus-visible:ring-2 focus-visible:outline-none">
          {direction} {mine.length}곳
        </PopoverTrigger>
        <PopoverContent className="max-h-96 w-96 space-y-2 overflow-y-auto p-3 text-xs">
          <ul className="space-y-1">
            {mine.map((one, index) => (
              <li key={index} className="flex items-start justify-between gap-3">
                <span>{one.name}</span>
                <span className="text-muted-foreground shrink-0">
                  {[one.region, one.kind].filter(Boolean).join(' · ')}
                </span>
              </li>
            ))}
          </ul>
          {paper && (
            <p className="text-muted-foreground border-t pt-2">
              {paper.label}
              {mine[0].page && ` · ${mine[0].page}`}
            </p>
          )}
        </PopoverContent>
      </Popover>
      <span className="text-muted-foreground block text-xs">{kinds.join(' · ')}</span>
    </div>
  )
}

/** 해마다 연결 범위에 들어온 법인과 나간 법인 — 역할 · 제품의 거르기가 걸리지 않는다. */
export function Changes({ id, changes }: { id: string; changes: EntityChange[] }) {
  const { slots } = useLookup()
  const years = [...new Set(changes.map((one) => one.year))].sort((a, b) => b - a)
  return (
    <Block
      id={id}
      title="법인 변동"
      hint="회사가 공시한 연결 범위의 변동입니다. 역할 · 제품군 · 나라의 선택과 상관없이 모두 표시합니다. 수를 클릭하면 이름이 표시됩니다."
    >
      {years.length === 0 ? (
        <p className="text-muted-foreground p-4 text-sm">
          선택한 회사에는 등록된 변동 기록이 없습니다.
        </p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>연도</TableHead>
              {slots.map((slot) => (
                <TableHead key={slot.id} className="min-w-64">
                  <CompanyMark slot={slot} />
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {years.map((year) => (
              <TableRow key={year}>
                <TableCell className="align-top">{year}년</TableCell>
                {slots.map((slot) => {
                  const mine = changes.filter((one) => one.year === year && one.company === slot.id)
                  return (
                    <TableCell key={slot.id} className="align-top whitespace-normal">
                      {mine.length === 0 ? (
                        <span className="text-muted-foreground">기록 없음</span>
                      ) : (
                        <div className="grid grid-cols-2 gap-3">
                          <Moves changes={mine} direction="편입" />
                          <Moves changes={mine} direction="제외" />
                        </div>
                      )}
                    </TableCell>
                  )
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Block>
  )
}
