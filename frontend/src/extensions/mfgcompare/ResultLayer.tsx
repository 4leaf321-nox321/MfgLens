/** 1층 결과 — 시장에서 이기고 있는가: 영업이익률과 그 추이, 공장의 가동률. */

import { Badge } from '@/shared/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/components/ui/table'
import { cn } from '@/shared/lib/utils'

import type { Compare, Margin, Party } from './api'
import { toneOf } from './colors'
import { Block, Change, Layer, Reason, Value } from './figures'
import { domainOf, quarterName, shown, volume, type Domain } from './format'
import { Bar, Spark } from './marks'
import { NAME_CELL, PartyName, SideGroups } from './sides'

/** 근거 창의 제목 — 사업부문 자신의 줄은 이름이 이미 대상의 이름에 들어 있다. */
function titleOf(party: Party, line: Margin): string {
  if (line.scope === 'bundle') return `${party.short} (묶음 공시: ${line.label})`
  return party.short.endsWith(line.label) ? party.short : `${party.short} ${line.label}`
}

function MarginCells({
  party,
  line,
  domain,
  faint,
}: {
  party: Party
  line: Margin
  domain: Domain
  faint?: boolean
}) {
  const { value } = line.figure
  return (
    <>
      <TableCell className="align-top">
        <div className="flex items-center gap-3">
          <span className="w-14 shrink-0 text-right">
            <Value name={`${titleOf(party, line)} 영업이익률(%)`} figure={line.figure} />
          </span>
          {value !== null && (
            <Bar
              value={value}
              domain={domain}
              tone={cn(toneOf(party.side).bg, faint && 'opacity-60')}
              className="min-w-40"
            />
          )}
          <Reason figure={line.figure} />
        </div>
      </TableCell>
      <TableCell className="text-right align-top">
        <Change figure={line.figure} />
      </TableCell>
      <TableCell className="text-right align-top tabular-nums">
        {line.revenue_won === null ? '—' : shown(line.revenue_won)}
      </TableCell>
    </>
  )
}

function PartyRows({
  party,
  domain,
  quarterly,
}: {
  party: Party
  domain: Domain
  quarterly: Domain
}) {
  const [lead, ...rest] = party.margins
  const parts = rest.filter((one) => one.scope === 'part')
  const own = rest.filter((one) => one.scope !== 'part')
  return (
    <>
      <TableRow>
        <TableCell className={NAME_CELL}>
          <PartyName party={party} />
          <p className="text-muted-foreground text-xs">
            {[...new Set([party.alias, party.role])].filter(Boolean).join(' · ')}
          </p>
          {lead.scope === 'bundle' && (
            <Badge variant="outline" className="mt-1 h-auto whitespace-normal">
              묶음 공시 · {lead.label}
            </Badge>
          )}
        </TableCell>
        <MarginCells party={party} line={lead} domain={domain} />
        <TableCell className="align-top">
          {party.quarters.length > 0 ? (
            <Spark
              points={party.quarters.map((one) => ({
                label: quarterName(one.quarter),
                value: one.value,
              }))}
              domain={quarterly}
              side={party.side}
              name={`${party.short} ${party.quarters_of ?? ''} 분기 영업이익률`}
              write={(value) => `${shown(value)}%`}
            />
          ) : (
            <span className="text-muted-foreground text-xs">분기 실적 기록 없음</span>
          )}
        </TableCell>
      </TableRow>
      {own.map((one) => (
        <TableRow key={one.label}>
          <TableCell className={cn(NAME_CELL, 'text-muted-foreground pl-6')}>
            {one.label} 자체
          </TableCell>
          <MarginCells party={party} line={one} domain={domain} faint />
          <TableCell />
        </TableRow>
      ))}
      {parts.map((one, index) => (
        <TableRow key={one.label}>
          <TableCell className={cn(NAME_CELL, 'pl-6')}>
            {index === 0 && <p className="text-muted-foreground text-xs">대상 안의 부문</p>}
            {one.label}
          </TableCell>
          <MarginCells party={party} line={one} domain={domain} faint />
          <TableCell />
        </TableRow>
      ))}
    </>
  )
}

function OutputRows({ party, domain, year }: { party: Party; domain: Domain; year: number }) {
  if (party.outputs.length === 0) {
    return (
      <TableRow>
        <TableCell className={NAME_CELL}>
          <PartyName party={party} />
        </TableCell>
        <TableCell colSpan={6} className="text-muted-foreground whitespace-normal">
          {party.outputs_missing}
        </TableCell>
      </TableRow>
    )
  }
  return party.outputs.map((one, index) => (
    <TableRow key={`${one.label}-${index}`}>
      <TableCell className={NAME_CELL}>{index === 0 && <PartyName party={party} />}</TableCell>
      <TableCell className="min-w-40 align-top whitespace-normal">
        {one.label}
        {one.year !== year && (
          <Badge variant="outline" className="ml-2">
            {one.year}년
          </Badge>
        )}
        {one.item && (
          <p className="text-muted-foreground text-xs">공시 품목: {one.item}</p>
        )}
      </TableCell>
      <TableCell className="align-top">
        <div className="flex items-center gap-3">
          <span className="w-14 shrink-0 text-right">
            <Value name={`${party.short} ${one.label} 가동률(%)`} figure={one.utilization} />
          </span>
          {one.utilization.value !== null && (
            <Bar
              value={one.utilization.value}
              domain={domain}
              tone={toneOf(party.side).bg}
              mark={100}
              className="min-w-40"
            />
          )}
        </div>
      </TableCell>
      <TableCell className="text-right align-top">
        <Change figure={one.utilization} />
      </TableCell>
      {[one.output, one.capacity, one.sales].map((amount, at) => (
        <TableCell key={at} className="text-right align-top tabular-nums">
          {amount === null ? (
            <span className="text-muted-foreground">미공시</span>
          ) : (
            volume(amount, one.unit)
          )}
        </TableCell>
      ))}
    </TableRow>
  ))
}

export function ResultLayer({ data }: { data: Compare }) {
  const domain = domainOf(
    data.parties.flatMap((one) => one.margins.map((line) => line.figure.value)),
  )
  const quarters = data.parties.flatMap((one) => one.quarters)
  const quarterly = domainOf(quarters.map((one) => one.value))
  const made = domainOf([
    100,
    ...data.parties.flatMap((one) => one.outputs.map((line) => line.utilization.value)),
  ])
  return (
    <Layer
      id="mfg-result"
      title="1층 결과"
      question="시장에서 이기고 있는가 — 이익률과 공장의 가동률입니다."
      notes={data.notes.result}
    >
      <Block
        title={`영업이익률 (${data.year}년)`}
        hint="막대는 모두 같은 축입니다. 분기 추이의 가는 선은 0%이고, 점은 가장 최근 분기입니다."
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>비교 대상</TableHead>
              <TableHead>영업이익률 (%)</TableHead>
              <TableHead className="text-right">전년 대비</TableHead>
              <TableHead className="text-right">매출 (조원)</TableHead>
              <TableHead>
                분기 추이 ({data.year - 1}–{data.year}년)
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <SideGroups rows={data.parties} span={5}>
              {(party) => <PartyRows party={party} domain={domain} quarterly={quarterly} />}
            </SideGroups>
          </TableBody>
        </Table>
      </Block>
      <Block
        title={`가동률과 생산 (${data.year}년)`}
        hint="점선은 100%입니다. 가동률은 생산실적을 생산능력으로 나눈 값입니다."
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>비교 대상</TableHead>
              <TableHead>제품</TableHead>
              <TableHead>가동률 (%)</TableHead>
              <TableHead className="text-right">전년 대비</TableHead>
              <TableHead className="text-right">생산실적</TableHead>
              <TableHead className="text-right">생산능력</TableHead>
              <TableHead className="text-right">판매</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <SideGroups rows={data.parties} span={7}>
              {(party) => <OutputRows party={party} domain={made} year={data.year} />}
            </SideGroups>
          </TableBody>
        </Table>
      </Block>
    </Layer>
  )
}
