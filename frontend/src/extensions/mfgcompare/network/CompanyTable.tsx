/** 회사 선택과 회사별 개요 — 둘 다 법인을 어디까지 실었는지를 함께 말한다. */

import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/components/ui/table'
import { cn } from '@/shared/lib/utils'

import { Block } from '../figures'
import { shown } from '../format'
import type { NetworkCompany } from './api'
import type { Slot } from './lookup'
import { WHOLE_LIST } from './state'

/** 회사 선택 — 법인이 모두 실린 회사와 아닌 회사를 갈라 놓는다. 둘의 수를 견주면 틀린 결론이 나온다. */
export function CompanyChoice({
  companies,
  slots,
  onToggle,
}: {
  companies: NetworkCompany[]
  slots: Slot[]
  onToggle: (id: string) => void
}) {
  const whole = companies.filter((one) => one.scope === WHOLE_LIST)
  const partial = companies.filter((one) => one.scope !== WHOLE_LIST)
  const kinds = [
    { label: '법인이 모두 실린 회사', mine: whole },
    { label: '일부만 실린 회사', mine: partial },
  ].filter((one) => one.mine.length > 0)
  return (
    <div className="flex flex-wrap gap-x-6 gap-y-3">
      {kinds.map(({ label, mine }) => (
        <div key={label} role="group" aria-label={label} className="space-y-1">
          <p className="text-muted-foreground text-xs">{label}</p>
          <div className="flex flex-wrap gap-1">
            {mine.map((one) => {
              const slot = slots.find((each) => each.id === one.id)
              return (
                <Button
                  key={one.id}
                  size="sm"
                  variant={slot ? 'secondary' : 'outline'}
                  aria-pressed={slot !== undefined}
                  title={one.scope_note ?? undefined}
                  onClick={() => onToggle(one.id)}
                >
                  <span
                    aria-hidden
                    className={cn('size-2.5 rounded-full', slot ? slot.tone.bg : 'border')}
                  />
                  {one.short}
                </Button>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}

/** 「837곳 중 835곳」 — 하나도 없으면 미공시. */
function Known({ known, total }: { known: number; total: number }) {
  if (known === 0) return <span className="text-muted-foreground">미공시</span>
  return known === total ? <>모두</> : <>{shown(known, 0)}곳</>
}

export function CompanyTable({
  id,
  companies,
  slots,
  countryName,
}: {
  id: string
  companies: NetworkCompany[]
  slots: Slot[]
  countryName: (code: string | null) => string
}) {
  return (
    <Block
      id={id}
      title="회사별 개요"
      hint="등록된 회사 모두의 법인 수와 수록 범위입니다. 위의 기준과 상관없이 표시합니다."
    >
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>회사</TableHead>
            <TableHead className="text-right">법인 · 사업장</TableHead>
            <TableHead className="text-right">생산</TableHead>
            <TableHead className="text-right">나라 수</TableHead>
            <TableHead>생산 법인이 많은 나라</TableHead>
            <TableHead className="text-right">매출 공시</TableHead>
            <TableHead className="text-right">자산 공시</TableHead>
            <TableHead>수록 범위</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {companies.map((one) => {
            const slot = slots.find((each) => each.id === one.id)
            return (
              <TableRow key={one.id} data-state={slot ? 'selected' : undefined}>
                <TableCell className="align-top">
                  <span className="flex items-center gap-2 font-medium">
                    <span
                      aria-hidden
                      className={cn('size-2.5 rounded-full', slot ? slot.tone.bg : 'border')}
                    />
                    {one.label}
                  </span>
                </TableCell>
                <TableCell className="text-right align-top tabular-nums">
                  {shown(one.entities, 0)}곳
                  {one.sites > 0 && (
                    <span className="text-muted-foreground"> (사업장 {one.sites})</span>
                  )}
                </TableCell>
                <TableCell className="text-right align-top tabular-nums">
                  {shown(one.producing, 0)}곳
                </TableCell>
                <TableCell className="text-right align-top tabular-nums">
                  {one.countries}개국
                </TableCell>
                <TableCell className="align-top">
                  {one.top.length > 0 ? (
                    one.top
                      .map(
                        ({ code, count }) =>
                          `${countryName(code)} ${shown((count / one.producing) * 100, 0)}%`,
                      )
                      .join(' · ')
                  ) : (
                    <span className="text-muted-foreground">생산 법인 없음</span>
                  )}
                </TableCell>
                <TableCell className="text-right align-top tabular-nums">
                  <Known known={one.with_revenue} total={one.entities} />
                </TableCell>
                <TableCell className="text-right align-top tabular-nums">
                  <Known known={one.with_assets} total={one.entities} />
                </TableCell>
                <TableCell className="min-w-60 space-y-1 align-top whitespace-normal">
                  <Badge variant={one.scope === WHOLE_LIST ? 'secondary' : 'outline'}>
                    {one.scope ?? '미확인'}
                  </Badge>
                  {one.scope_note && (
                    <p className="text-muted-foreground text-xs">{one.scope_note}</p>
                  )}
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </Block>
  )
}
