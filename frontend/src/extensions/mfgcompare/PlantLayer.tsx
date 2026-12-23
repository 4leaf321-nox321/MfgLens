/** 공장 원가 구성 — 재무제표가 공개된 생산법인의 재료 외 비용, 그리고 기업의 원가 구성. */

import { Badge } from '@/shared/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/components/ui/table'

import type { Company, Compare, CostMix, Plant } from './api'
import { COST_PARTS } from './colors'
import { Block, Change, Layer, Value } from './figures'
import { domainOf, shown, type Domain } from './format'
import { Legend, Spark, Stack, type SparkPoint } from './marks'
import { NAME_CELL, SideGroups } from './sides'

/** 해마다 한 자리 — 공시가 빠진 해는 비워 선이 끊기게 한다. */
function yearly(plant: Plant): SparkPoint[] {
  const known = new Map(plant.history.map((one) => [one.year, one.nonmaterial]))
  const years = [...known.keys()]
  if (years.length === 0) return []
  const [first, last] = [Math.min(...years), Math.max(...years)]
  return Array.from({ length: last - first + 1 }, (_, index) => ({
    label: `${first + index}년`,
    value: known.get(first + index) ?? null,
  }))
}

function PlantRow({
  plant,
  high,
  trend,
  year,
}: {
  plant: Plant
  high: number
  trend: Domain
  year: number
}) {
  const { value } = plant.nonmaterial
  const points = yearly(plant)
  return (
    <TableRow>
      <TableCell className={NAME_CELL}>
        <span className="font-medium">{plant.label}</span>
        {plant.year !== year && (
          <Badge variant="outline" className="ml-2">
            {plant.year}년
          </Badge>
        )}
        <p className="text-muted-foreground text-xs">
          {[plant.company, plant.product].filter(Boolean).join(' · ')}
        </p>
      </TableCell>
      <TableCell className="align-top">
        <div className="flex items-center gap-3">
          <span className="w-14 shrink-0 text-right">
            <Value name={`${plant.label} 재료 외 비용의 비중(%)`} figure={plant.nonmaterial} />
          </span>
          {value === null ? (
            <span className="text-muted-foreground text-xs">비용의 성격별 구분 없음</span>
          ) : (
            <Stack
              high={high}
              write={(amount) => `${shown(amount)}%`}
              parts={COST_PARTS.map((one) => ({ ...one, value: plant[one.key] ?? 0 }))}
            />
          )}
        </div>
      </TableCell>
      <TableCell className="text-right align-top">
        <Change figure={plant.nonmaterial} />
      </TableCell>
      <TableCell className="text-right align-top tabular-nums">
        {plant.margin === null ? '—' : shown(plant.margin)}
      </TableCell>
      <TableCell className="text-right align-top tabular-nums">
        {plant.unit_nonmaterial === null
          ? '—'
          : `${shown(plant.unit_nonmaterial)} ${plant.currency ?? ''}`}
      </TableCell>
      <TableCell className="text-right align-top tabular-nums">
        {plant.units_per_head === null ? '—' : shown(plant.units_per_head, 0)}
      </TableCell>
      <TableCell className="align-top">
        {points.length > 1 ? (
          <Spark
            points={points}
            domain={trend}
            side={plant.side}
            name={`${plant.label} 재료 외 비용의 비중`}
            write={(amount) => `${shown(amount)}%`}
          />
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </TableCell>
    </TableRow>
  )
}

/** 정의의 차례 — 여기 없는 항목도 뒤에 붙여 표시한다(정의에 항목이 더해져도 사라지지 않게). */
const ITEMS = [
  '원재료 · 상품',
  '인건비',
  '감가상각 · 상각',
  '에너지 · 동력',
  '외주가공',
  '물류 · 운반',
  '기타',
]

/** 분모와 그 이름 — 두 분모의 비중은 서로 견줄 수 없어 표를 나눈다. 적힌 차례로 선다. */
const BASES = [
  { basis: '매출원가 구성', title: '매출원가를 100으로 본 기업의 원가 구성' },
  { basis: '성격별 비용(전체)', title: '전체 비용을 100으로 본 기업의 원가 구성' },
]

function basesOf(lines: MixLine[]): { basis: string; title: string }[] {
  const used = [...new Set(lines.map((one) => one.mix.basis))]
  const known = BASES.filter((one) => used.includes(one.basis))
  const others = used.filter((name) => !BASES.some((one) => one.basis === name))
  return [...known, ...others.map((name) => ({ basis: name, title: name }))]
}

interface MixLine {
  side: Company['side']
  company: Company
  mix: CostMix
}

function MixTable({ lines }: { lines: MixLine[] }) {
  const used = new Set(lines.flatMap((one) => one.mix.parts.map((part) => part.item)))
  const items = [
    ...ITEMS.filter((one) => used.has(one)),
    ...[...used].filter((one) => !ITEMS.includes(one)),
  ]
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>기업</TableHead>
          {items.map((one) => (
            <TableHead key={one} className="text-right">
              {one}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        <SideGroups rows={lines} span={items.length + 1} empty="이 분모로 공시한 기업이 없습니다.">
          {({ company, mix }) => (
            <TableRow>
              <TableCell className={NAME_CELL}>
                {company.short}
                <p className="text-muted-foreground text-xs">{mix.label ?? '기업 전체'}</p>
              </TableCell>
              {mix.parts.length === 0 ? (
                <TableCell colSpan={items.length}>
                  <Value
                    name={`${company.short} 원가 구성`}
                    figure={{
                      value: null,
                      before: null,
                      missing: mix.missing,
                      evidence: mix.evidence,
                    }}
                  />
                </TableCell>
              ) : (
                items.map((item) => {
                  const part = mix.parts.find((one) => one.item === item)
                  return (
                    <TableCell key={item} className="text-right">
                      {part ? (
                        <Value
                          name={`${company.short} ${item} 비중(%)`}
                          figure={{
                            value: part.share,
                            before: null,
                            missing: null,
                            evidence: part.evidence,
                          }}
                        />
                      ) : (
                        <span className="text-muted-foreground" title="따로 공시되지 않았습니다.">
                          —
                        </span>
                      )}
                    </TableCell>
                  )
                })
              )}
            </TableRow>
          )}
        </SideGroups>
      </TableBody>
    </Table>
  )
}

export function PlantLayer({ data }: { data: Compare }) {
  const high = Math.max(1, ...data.plants.map((one) => one.nonmaterial.value ?? 0))
  const trend = domainOf(data.plants.flatMap((one) => one.history.map((line) => line.nonmaterial)))
  const lines = data.companies.flatMap((company) =>
    company.cost_mix.map((mix) => ({ side: company.side, company, mix })),
  )
  const bases = basesOf(lines)
  return (
    <Layer
      id="mfg-plant"
      title="공장 원가 구성"
      question="공장이 바꿀 수 있는 비용은 얼마인가 — 재료 외 비용(외부 용역 · 인건비 · 감가상각 · 기타)으로 봅니다."
      notes={[
        ...(data.notes.plant ?? []),
        ...(bases.length > 0 ? (data.notes.cost_mix ?? []) : []),
      ]}
    >
      <Block
        title="재무제표가 공개된 공장"
        hint="막대는 영업비용 중 재료 외 비용의 비중이고, 같은 축입니다. 공장마다 공시된 가장 최근 해입니다."
      >
        {data.plants.length === 0 ? (
          <p className="text-muted-foreground p-4 text-sm">
            비교하는 제품을 만드는 공장 중 재무제표가 공개된 곳이 없습니다.
          </p>
        ) : (
          <>
            <div className="border-b px-3 py-2">
              <Legend items={COST_PARTS.map(({ label, bg }) => ({ label, bg }))} />
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>공장</TableHead>
                  <TableHead>재료 외 비용 (%)</TableHead>
                  <TableHead className="text-right">전년 대비</TableHead>
                  <TableHead className="text-right">영업이익률 (%)</TableHead>
                  <TableHead className="text-right">대당 재료 외 비용</TableHead>
                  <TableHead className="text-right">1인당 생산 (대)</TableHead>
                  <TableHead>추이</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <SideGroups
                  rows={data.plants}
                  span={7}
                  empty="재무제표가 공개된 공장이 없습니다."
                  others="참고 — 제3의 회사 공장"
                >
                  {(plant) => <PlantRow plant={plant} high={high} trend={trend} year={data.year} />}
                </SideGroups>
              </TableBody>
            </Table>
          </>
        )}
      </Block>
      {bases.map(({ basis, title }) => (
        <Block key={basis} title={`${title} (${data.year}년, %)`}>
          <MixTable lines={lines.filter((one) => one.mix.basis === basis)} />
        </Block>
      ))}
    </Layer>
  )
}
