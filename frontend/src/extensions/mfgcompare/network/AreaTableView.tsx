/** 회사 × 나라(권역) — **정확한 비교는 여기서 한다.** 이름을 클릭하면 지도와 목록이 그곳으로 좁혀진다. */

import { useState } from 'react'

import { Button } from '@/shared/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/components/ui/table'

import { Block } from '../figures'
import { domainOf, shown } from '../format'
import { Bar } from '../marks'
import { MEASURES, shareOf, type AreaTable, type Tally } from './aggregate'
import { Pressed } from './Controls'
import { CompanyMark, Coverage, Sum, useLookup, type Slot } from './lookup'

const FIRST = 12

function Cell({
  slot,
  tally,
  share,
  most,
}: {
  slot: Slot
  tally: Tally | undefined
  share: number | null
  most: number
}) {
  if (!tally) return <span className="text-muted-foreground">—</span>
  return (
    <div className="flex items-center gap-2">
      <span className="w-28 shrink-0 text-right">
        <Sum tally={tally} />
        <Coverage tally={tally} className="block" />
      </span>
      {share !== null && (
        <>
          <Bar value={share} domain={domainOf([most])} tone={slot.tone.bg} />
          <span className="text-muted-foreground w-10 shrink-0 text-right tabular-nums">
            {shown(share, share < 10 ? 1 : 0)}%
          </span>
        </>
      )}
    </div>
  )
}

export function AreaTableView({
  id,
  table,
  by,
  at,
  onBy,
  onArea,
}: {
  id: string
  table: AreaTable
  by: 'country' | 'region'
  at: string | null
  onBy: (by: 'country' | 'region') => void
  onArea: (at: string | null) => void
}) {
  const { slots, measure } = useLookup()
  const [open, setOpen] = useState(false)
  const { rows, totals } = table
  const shares = rows.map((row) =>
    slots.map((slot) => shareOf(row.cells.get(slot.id), totals.get(slot.id))),
  )
  const comparable = MEASURES[measure].shares
  const most = Math.max(0, ...shares.flat().map((one) => one ?? 0))
  const seen = open ? rows : rows.filter((row, index) => index < FIRST || row.key === at)
  return (
    <Block
      id={id}
      title={by === 'country' ? '회사별 나라 비교' : '회사별 권역 비교'}
      hint={
        <>
          {MEASURES[measure].hint}{' '}
          {comparable && '막대와 %는 그 회사 안에서의 비중이고, 비중을 더해 큰 곳부터 표시합니다.'}
        </>
      }
      actions={
        <Pressed
          label="묶는 단위"
          value={by}
          options={[
            { value: 'country', label: '나라별' },
            { value: 'region', label: '권역별' },
          ]}
          onPick={onBy}
        />
      }
    >
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{by === 'country' ? '나라' : '권역'}</TableHead>
            {slots.map((slot) => (
              <TableHead key={slot.id} className="min-w-64">
                <CompanyMark slot={slot} />
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow className="bg-muted/40 hover:bg-muted/40">
            <TableCell className="font-medium">모든 곳</TableCell>
            {slots.map((slot) => (
              <TableCell key={slot.id}>
                <Cell slot={slot} tally={totals.get(slot.id)} share={null} most={most} />
              </TableCell>
            ))}
          </TableRow>
          {seen.map((row) => {
            const index = rows.indexOf(row)
            const picked = row.key === at
            return (
              <TableRow key={row.key} data-state={picked ? 'selected' : undefined}>
                <TableCell>
                  <Button
                    variant="link"
                    size="sm"
                    aria-pressed={picked}
                    className="h-auto p-0 font-normal"
                    onClick={() => onArea(picked ? null : row.key)}
                  >
                    {row.label}
                  </Button>
                </TableCell>
                {slots.map((slot, order) => (
                  <TableCell key={slot.id}>
                    <Cell
                      slot={slot}
                      tally={row.cells.get(slot.id)}
                      share={comparable ? shares[index][order] : null}
                      most={most}
                    />
                  </TableCell>
                ))}
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
      {rows.length > FIRST && (
        <div className="border-t p-2">
          <Button variant="ghost" size="sm" onClick={() => setOpen(!open)}>
            {open ? '접기' : `더 보기 · 남은 ${rows.length - seen.length}곳`}
          </Button>
        </div>
      )}
    </Block>
  )
}
