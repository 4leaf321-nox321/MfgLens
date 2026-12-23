/** 법인 목록 — 지도와 표에 더해진 법인을 하나씩. 이름은 그 법인의 화면으로, 근거는 공시 문서로 간다. */

import { ArrowDown, ArrowUp } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'

import { EmptyState } from '@/shared/components/EmptyState'
import { Pagination } from '@/shared/components/Pagination'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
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
import { shown, signed, volume, won } from '../format'
import { NAME_CELL } from '../sides'
import { isPartner, type Measure } from './aggregate'
import { ENTITY_TYPE, type Entity } from './api'
import { absent, CompanyMark, useLookup } from './lookup'
import { useDoing } from './PlaceCard'

const PAGE = 20

type SortKey = 'since' | 'revenue' | 'assets' | 'margin' | 'made'

const marginOf = (one: Entity) =>
  one.net === null || !one.revenue || one.revenue < 0 ? null : (one.net / one.revenue) * 100

const madeOf = (one: Entity) =>
  one.made.length === 0 ? null : Math.max(...one.made.map((each) => each.value))

const SORTS: Record<SortKey, (one: Entity) => number | null> = {
  since: (one) => one.since,
  revenue: (one) => one.revenue,
  assets: (one) => one.assets,
  margin: marginOf,
  made: madeOf,
}

/** 처음의 차례 — 선택한 기준이 큰 법인부터. */
const FIRST_SORT: Record<Measure, SortKey> = {
  count: 'revenue',
  revenue: 'revenue',
  assets: 'assets',
  margin: 'margin',
  output: 'made',
  capacity: 'made',
}

const letters = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

/** 표시 이름과 정식 이름 — 정식 이름이 표시 이름에 「Co., Ltd.」 만 더한 것이면 한 번만 적는다. */
function namesOf({ label, name }: Entity): [string, string | null] {
  if (!name) return [label, null]
  return letters(name).startsWith(letters(label)) ? [name, null] : [label, name]
}

/** 값이 없는 법인은 어느 차례에서든 끝이다 — 0 이 아니라 모르는 것이다. */
function sorted(entities: Entity[], key: SortKey, up: boolean): Entity[] {
  const of = SORTS[key]
  return [...entities].sort((a, b) => {
    const [x, y] = [of(a), of(b)]
    if (x === null || y === null) {
      if (x === null && y === null) return (b.assets ?? -1) - (a.assets ?? -1)
      return x === null ? 1 : -1
    }
    return up ? x - y : y - x
  })
}

function Money({ value, measure }: { value: number | null; measure: Measure }) {
  const { data } = useLookup()
  return value === null ? (
    <span className="text-muted-foreground">{absent(measure, data.hidden)}</span>
  ) : (
    <>{won(value)}</>
  )
}

function Growth({ one }: { one: Entity }) {
  if (one.revenue === null || !one.before || one.before < 0) return null
  return (
    <span className="text-muted-foreground block text-xs">
      전년 대비 {signed((one.revenue / one.before - 1) * 100)}%
    </span>
  )
}

/** 공장의 수량 — 제품마다 생산실적 · 생산능력. */
function Quantity({ one }: { one: Entity }) {
  const { productName } = useLookup()
  if (one.made.length === 0) return <span className="text-muted-foreground">미공시</span>
  return (
    <ul className="space-y-0.5">
      {one.made.map((each) => (
        <li key={`${each.kind}-${each.product}`} title={each.note ?? undefined}>
          {each.kind === 'output' ? '생산실적' : '생산능력'} {volume(each.value, '천 대')}
          <span className="text-muted-foreground block text-xs">
            {each.item ?? (each.product ? productName(each.product) : '제품 미기재')} · {each.year}년
          </span>
        </li>
      ))}
    </ul>
  )
}

function Evidence({ one }: { one: Entity }) {
  const { data } = useLookup()
  const paper = one.paper === null ? null : data.papers[one.paper]
  if (!paper) return <span className="text-muted-foreground">—</span>
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="xs" aria-label={`${one.label} 근거 표시`}>
          근거
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 space-y-1 p-3 text-xs">
        {paper.url ? (
          <a
            href={paper.url}
            target="_blank"
            rel="noreferrer"
            className="text-primary break-words underline underline-offset-4"
          >
            {paper.label}
          </a>
        ) : (
          <p>{paper.label}</p>
        )}
        {one.page && <p className="text-muted-foreground break-words">{one.page}</p>}
        {one.basis && <p className="text-muted-foreground">지도 위치의 근거: {one.basis}</p>}
      </PopoverContent>
    </Popover>
  )
}

export function EntityList({
  id,
  entities,
  place,
  onClear,
}: {
  id: string
  entities: Entity[]
  /** 좁혀 보는 곳의 이름 — 없으면 모든 곳. */
  place: string | null
  onClear: () => void
}) {
  const { slots, measure, data, countryName } = useLookup()
  const doing = useDoing()
  const [word, setWord] = useState('')
  const [sort, setSort] = useState<{ key: SortKey; up: boolean } | null>(null)
  const [offset, setOffset] = useState(0)
  const { key, up } = sort ?? { key: FIRST_SORT[measure], up: false }

  const cityOf = (one: Entity) => (one.city === null ? null : (data.cities[one.city]?.label ?? null))
  const needle = word.trim().toLowerCase()
  const found = needle
    ? entities.filter((one) =>
        [one.label, one.name, countryName(one.country), cityOf(one)]
          .join(' ')
          .toLowerCase()
          .includes(needle),
      )
    : entities
  // 거르기가 바뀌어 줄이 줄면 첫 쪽으로 — 없는 쪽에 서 있으면 빈 표가 된다.
  const from = offset < found.length ? offset : 0
  const seen = sorted(found, key, up).slice(from, from + PAGE)

  const head = (name: SortKey, label: string) => (
    <TableHead
      className="text-right"
      aria-sort={key === name ? (up ? 'ascending' : 'descending') : undefined}
    >
      <Button
        variant="ghost"
        size="xs"
        onClick={() => {
          setSort({ key: name, up: key === name && !up })
          setOffset(0)
        }}
      >
        {label}
        {key === name && (up ? <ArrowUp /> : <ArrowDown />)}
      </Button>
    </TableHead>
  )

  return (
    <Block
      id={id}
      title="법인 목록"
      hint="매출 · 자산은 회사가 공시한 법인만 있고, 원화로 환산한 값입니다. 열 이름을 클릭하면 정렬이 바뀝니다."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {place && (
            <Button variant="secondary" size="sm" onClick={onClear}>
              {place}만 표시 중 — 해제
            </Button>
          )}
          <Input
            value={word}
            onChange={(event) => {
              setWord(event.target.value)
              setOffset(0)
            }}
            placeholder="법인 · 도시 이름으로 검색"
            aria-label="법인 검색"
            className="h-7 w-56"
          />
        </div>
      }
    >
      {found.length === 0 ? (
        <EmptyState
          title="조건에 맞는 법인이 없습니다"
          hint="역할 · 제품군 · 설립 시기를 바꾸거나 검색어를 삭제하면 다시 표시됩니다."
        />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>법인</TableHead>
                <TableHead>회사</TableHead>
                <TableHead>위치</TableHead>
                <TableHead>역할 · 제품</TableHead>
                {head('since', '설립')}
                {head('revenue', '매출')}
                {head('assets', '자산')}
                {head('margin', '순이익률')}
                {head('made', '공장의 수량')}
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {seen.map((one) => {
                const slot = slots.find((each) => each.id === one.company)
                const margin = marginOf(one)
                const [title, full] = namesOf(one)
                return (
                  <TableRow key={one.id}>
                    <TableCell className={NAME_CELL}>
                      <Link
                        to={`/o/${ENTITY_TYPE}/${one.id}`}
                        className="font-medium underline-offset-4 hover:underline"
                      >
                        {title}
                      </Link>{' '}
                      {one.unit === '사업장' && <Badge variant="outline">사업장</Badge>}
                      {isPartner(one) && <Badge variant="outline">{one.tie}</Badge>}
                      {full && <span className="text-muted-foreground block text-xs">{full}</span>}
                    </TableCell>
                    <TableCell className="align-top">{slot && <CompanyMark slot={slot} />}</TableCell>
                    <TableCell className="align-top">
                      {countryName(one.country)}
                      <span className="text-muted-foreground block text-xs">
                        {cityOf(one) ?? '도시 미확인'}
                      </span>
                    </TableCell>
                    <TableCell className="min-w-44 align-top whitespace-normal">{doing(one)}</TableCell>
                    <TableCell className="text-right align-top tabular-nums">
                      {one.since ?? <span className="text-muted-foreground">—</span>}
                    </TableCell>
                    <TableCell className="text-right align-top tabular-nums">
                      <Money value={one.revenue} measure="revenue" />
                      <Growth one={one} />
                    </TableCell>
                    <TableCell className="text-right align-top tabular-nums">
                      <Money value={one.assets} measure="assets" />
                    </TableCell>
                    <TableCell className="text-right align-top tabular-nums">
                      {margin === null ? (
                        <span className="text-muted-foreground">—</span>
                      ) : (
                        `${shown(margin)}%`
                      )}
                    </TableCell>
                    <TableCell className="max-w-52 text-right align-top whitespace-normal tabular-nums">
                      <Quantity one={one} />
                    </TableCell>
                    <TableCell className="align-top">
                      <Evidence one={one} />
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
          <div className="border-t p-3">
            <Pagination
              total={found.length}
              limit={PAGE}
              offset={from}
              onChange={setOffset}
              unit="곳"
            />
          </div>
        </>
      )}
    </Block>
  )
}
