/** 2층 효율 — 같은 일을 얼마나 적은 자원으로 하는가: 부가가치로 본 사람 · 설비, 매출 100의 쓰임. */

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

import type { Company, Compare, Efficiency, Figure, Party, Profile, Side } from './api'
import { toneOf } from './colors'
import { Block, Change, Layer, Value } from './figures'
import { domainOf, shown, type Domain } from './format'
import { Bar } from './marks'
import { NAME_CELL, PartyName, SideGroups } from './sides'

interface Line {
  side: Side
  company?: Company
  party?: Party
  efficiency: Efficiency
}

/** 비교 대상이 먼저, 사업부문이 속한 기업의 연결 전체가 그 뒤 — 참고 값이 대상처럼 읽히지 않게. */
function linesOf(data: Compare): Line[] {
  const units = data.parties.flatMap((party) =>
    party.efficiency ? [{ side: party.side, party, efficiency: party.efficiency }] : [],
  )
  const whole = data.companies.map((company) => ({
    side: company.side,
    company,
    efficiency: company.efficiency,
  }))
  return [
    ...whole.filter((one) => one.company.direct),
    ...units,
    ...whole.filter((one) => !one.company.direct),
  ]
}

function CompanyName({ company }: { company: Company }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className={cn(company.direct && 'font-medium')}>{company.short}</span>
      <Badge variant="outline">연결 전체</Badge>
    </span>
  )
}

const TIMES = (value: number) => shown(value, 2)

function EfficiencyRow({ line, domain }: { line: Line; domain: Domain }) {
  const { company, party, efficiency, side } = line
  const name = party?.short ?? `${company?.short} 연결 전체`
  const bare = [
    efficiency.labour_share,
    efficiency.per_ppe,
    efficiency.per_head,
    efficiency.value_ratio,
  ].every((one) => one.value === null)
  const faint = company !== undefined && !company.direct
  return (
    <TableRow>
      <TableCell className={NAME_CELL}>
        {party ? <PartyName party={party} /> : company && <CompanyName company={company} />}
      </TableCell>
      {bare ? (
        <TableCell colSpan={5} className="text-muted-foreground whitespace-normal">
          {efficiency.labour_share.missing}
        </TableCell>
      ) : (
        <>
          <TableCell>
            <div className="flex items-center gap-3">
              <span className="w-14 shrink-0 text-right">
                <Value name={`${name} 인건비 ÷ 부가가치(%)`} figure={efficiency.labour_share} />
              </span>
              {efficiency.labour_share.value !== null && (
                <Bar
                  value={efficiency.labour_share.value}
                  domain={domain}
                  tone={cn(toneOf(side).bg, faint && 'opacity-40')}
                  className="min-w-40"
                />
              )}
            </div>
          </TableCell>
          <TableCell className="text-right">
            <Change figure={efficiency.labour_share} />
          </TableCell>
          <TableCell className="text-right">
            <Value
              name={`${name} 부가가치 ÷ 유형자산(배)`}
              figure={efficiency.per_ppe}
              write={TIMES}
            />
          </TableCell>
          <TableCell className="text-right">
            <Value name={`${name} 인당 부가가치(천 달러)`} figure={efficiency.per_head} />
          </TableCell>
          <TableCell className="text-right">
            <Value name={`${name} 부가가치율(%)`} figure={efficiency.value_ratio} />
          </TableCell>
        </>
      )}
    </TableRow>
  )
}

const PROFILE: { key: keyof Profile; label: string; digits: number; unit: string }[] = [
  { key: 'cogs', label: '매출원가', digits: 1, unit: '%p' },
  { key: 'sga', label: '판관비', digits: 1, unit: '%p' },
  { key: 'rnd', label: '연구개발비', digits: 1, unit: '%p' },
  { key: 'profit', label: '영업이익', digits: 1, unit: '%p' },
  { key: 'inventory_days', label: '재고일수', digits: 0, unit: '일' },
  { key: 'capex_ratio', label: '설비투자 ÷ 감가상각 (%)', digits: 0, unit: '%p' },
]

function ProfileCell({
  name,
  figure,
  digits,
  unit,
}: {
  name: string
  figure: Figure
  digits: number
  unit: string
}) {
  return (
    <TableCell className="text-right align-top">
      <Value name={name} figure={figure} write={(value) => shown(value, digits)} />
      {figure.value !== null && figure.before !== null && (
        <p className="text-xs">
          <Change figure={figure} unit={unit} />
        </p>
      )}
    </TableCell>
  )
}

export function EfficiencyLayer({ data }: { data: Compare }) {
  const lines = linesOf(data)
  const domain = domainOf([100, ...lines.map((one) => one.efficiency.labour_share.value)])
  return (
    <Layer
      id="mfg-efficiency"
      title="2층 효율"
      question="같은 일을 얼마나 적은 자원으로 하는가 — 사 온 재료를 뺀, 회사가 직접 보탠 가치로 봅니다."
      notes={data.notes.efficiency}
    >
      <Block
        title={`부가가치로 본 사람과 설비 (${data.year}년)`}
        hint="인건비 ÷ 부가가치는 낮을수록, 나머지 셋은 높을수록 같은 가치를 적은 자원으로 만든 것입니다."
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>비교 대상</TableHead>
              <TableHead>인건비 ÷ 부가가치 (%)</TableHead>
              <TableHead className="text-right">전년 대비</TableHead>
              <TableHead className="text-right">부가가치 ÷ 유형자산 (배)</TableHead>
              <TableHead className="text-right">인당 부가가치 (천 달러)</TableHead>
              <TableHead className="text-right">부가가치율 (%)</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <SideGroups rows={lines} span={6}>
              {(line) => <EfficiencyRow line={line} domain={domain} />}
            </SideGroups>
          </TableBody>
        </Table>
      </Block>
      <Block
        title={`매출 100의 쓰임 (${data.year}년, 연결 전체)`}
        hint="앞의 네 칸은 매출 100에 대한 몫입니다. 기타 손익이 있어 합이 꼭 100은 아닙니다. 작은 글자는 전년과의 차이입니다."
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>기업</TableHead>
              {PROFILE.map((one) => (
                <TableHead key={one.key} className="text-right">
                  {one.label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            <SideGroups rows={data.companies} span={PROFILE.length + 1}>
              {(company) => (
                <TableRow>
                  <TableCell className={NAME_CELL}>{company.short}</TableCell>
                  {PROFILE.map((one) => (
                    <ProfileCell
                      key={one.key}
                      name={`${company.short} ${one.label}`}
                      figure={company.profile[one.key]}
                      digits={one.digits}
                      unit={one.unit}
                    />
                  ))}
                </TableRow>
              )}
            </SideGroups>
          </TableBody>
        </Table>
      </Block>
    </Layer>
  )
}
