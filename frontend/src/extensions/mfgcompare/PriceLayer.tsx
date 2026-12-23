/** 3층 가격 — 같은 품목이 얼마에 팔리는가: 나라별 수출 단가, 미국의 원산지별 관세. */

import { ChevronDown, ChevronRight } from 'lucide-react'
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
import { Tabs, TabsList, TabsTrigger } from '@/shared/components/ui/tabs'
import { cn } from '@/shared/lib/utils'

import type { Compare, Export, ExportCountry, Figure, PriceUnit, Side, Tariffs } from './api'
import { NEUTRAL_TONE, SIDE_TONE, toneOf } from './colors'
import { Block, Layer, Value } from './figures'
import { domainOf, priced, shown, signed } from './format'
import { Legend, SideMark, Strip } from './marks'
import { NAME_CELL } from './sides'

const UNITS: Record<PriceUnit, { tab: string; unit: string }> = {
  kg: { tab: 'kg당', unit: '달러/kg' },
  unit: { tab: '대당', unit: '달러/대' },
}

function priceOf(country: ExportCountry, unit: PriceUnit): Figure {
  return unit === 'kg' ? country.per_kg : country.per_unit
}

function grown(country: ExportCountry): string {
  return country.growth === null ? '—' : `${signed(country.growth)}%`
}

/** 한 편의 본사 소재국들 — 나라가 둘일 수 있다(애플은 미국, 샤오미는 중국). */
function Homes({ item, side, unit }: { item: Export; side: Side; unit: PriceUnit }) {
  const homes = item.countries.filter((one) => one.side === side)
  if (homes.length === 0) return <span className="text-muted-foreground">통계 없음</span>
  return homes.map((one) => (
    <div key={one.code} className="flex items-baseline justify-between gap-3">
      <span className="text-muted-foreground text-xs">{one.label}</span>
      <Value
        name={`${one.label} ${item.label} 수출 단가(${UNITS[unit].unit})`}
        figure={priceOf(one, unit)}
        write={priced}
      />
    </div>
  ))
}

/** B편 ÷ A편 — 양편의 단가가 하나씩일 때만. 둘 중 하나를 골라 나누면 고른 쪽이 답이 된다. */
function gapOf(item: Export, unit: PriceUnit): number | null {
  const only = (side: Side) => {
    const known = item.countries.flatMap((one) => {
      const { value } = priceOf(one, unit)
      return one.side === side && value !== null ? [value] : []
    })
    return known.length === 1 ? known[0] : null
  }
  const [a, b] = [only('A'), only('B')]
  return a !== null && b !== null && a > 0 ? b / a : null
}

function CountryTable({ item, unit }: { item: Export; unit: PriceUnit }) {
  return (
    <Table className="w-auto">
      <TableHeader>
        <TableRow>
          <TableHead>나라</TableHead>
          <TableHead className="text-right">단가 ({UNITS[unit].unit})</TableHead>
          <TableHead className="text-right">전년</TableHead>
          <TableHead className="text-right">수출액 (백만 달러)</TableHead>
          <TableHead className="text-right">수출액 전년 대비</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {item.countries.map((one) => {
          const figure = priceOf(one, unit)
          return (
            <TableRow key={one.code}>
              <TableCell>
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden className={cn('size-2 rounded-full', toneOf(one.side).bg)} />
                  {one.label}
                  {one.side && <span className="text-muted-foreground">({one.side}편)</span>}
                </span>
              </TableCell>
              <TableCell className="text-right">
                <Value
                  name={`${one.label} ${item.label} 수출 단가(${UNITS[unit].unit})`}
                  figure={figure}
                  write={priced}
                />
              </TableCell>
              <TableCell className="text-muted-foreground text-right tabular-nums">
                {figure.before === null ? '—' : priced(figure.before)}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {one.value_usd_m === null ? '—' : shown(one.value_usd_m, 0)}
              </TableCell>
              <TableCell className="text-right tabular-nums">{grown(one)}</TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}

function ItemRows({ item, unit }: { item: Export; unit: PriceUnit }) {
  const [open, setOpen] = useState(false)
  const dots = item.countries.flatMap((one) => {
    const { value } = priceOf(one, unit)
    return value === null ? [] : [{ key: one.code, label: one.label, value, side: one.side }]
  })
  const gap = gapOf(item, unit)
  const homes = item.countries.filter((one) => one.side !== null)
  return (
    <>
      <TableRow>
        <TableCell className={NAME_CELL}>
          {item.label}
          {item.product && item.product !== item.label && (
            <p className="text-muted-foreground text-xs">{item.product}</p>
          )}
        </TableCell>
        <TableCell className="align-top">
          <Homes item={item} side="A" unit={unit} />
        </TableCell>
        <TableCell className="align-top">
          <Homes item={item} side="B" unit={unit} />
        </TableCell>
        <TableCell className="text-right align-top font-medium tabular-nums">
          {gap === null ? (
            <span className="text-muted-foreground font-normal">—</span>
          ) : (
            `${shown(gap)}배`
          )}
        </TableCell>
        <TableCell className="w-72 align-top">
          {dots.length > 0 ? (
            <Strip
              dots={dots}
              domain={domainOf(dots.map((one) => one.value))}
              name={`${item.label} 나라별 수출 단가(${UNITS[unit].unit})`}
              write={priced}
            />
          ) : (
            <span className="text-muted-foreground text-xs">이 단위로 신고된 단가 없음</span>
          )}
        </TableCell>
        <TableCell className="align-top">
          {homes.map((one) => (
            <div key={one.code} className="flex items-baseline justify-between gap-3">
              <span className="text-muted-foreground text-xs">{one.label}</span>
              <span className="tabular-nums">{grown(one)}</span>
            </div>
          ))}
        </TableCell>
        <TableCell className="text-right align-top">
          <Button
            size="sm"
            variant="ghost"
            aria-expanded={open}
            onClick={() => setOpen((now) => !now)}
          >
            {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
            나라 {item.countries.length}곳
          </Button>
        </TableCell>
      </TableRow>
      {open && (
        <TableRow className="hover:bg-transparent">
          <TableCell colSpan={7} className="bg-muted/20 px-6">
            <CountryTable item={item} unit={unit} />
          </TableCell>
        </TableRow>
      )}
    </>
  )
}

/** 제품이 행, 원산지가 열 — 원산지는 늘 열둘 안팎이고 제품은 하나일 때도 있다. */
function TariffTable({ tariffs }: { tariffs: Tariffs }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>제품</TableHead>
          {tariffs.origins.map((one) => (
            <TableHead key={one.code} className="text-right">
              <span className="inline-flex items-center gap-1.5">
                {one.side && (
                  <span aria-hidden className={cn('size-2.5 rounded-full', toneOf(one.side).bg)} />
                )}
                {one.label}
                {one.side && <span className="sr-only">({one.side}편)</span>}
              </span>
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {tariffs.products.map((product, index) => (
          <TableRow key={product}>
            <TableCell>{product}</TableCell>
            {tariffs.origins.map((one) => (
              <TableCell key={one.code} className="text-right">
                <Value name={`${one.label}산 ${product} 미국 관세율(%)`} figure={one.rates[index]} />
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

export function PriceLayer({ data }: { data: Compare }) {
  const [unit, setUnit] = useState<PriceUnit>(data.exports.unit)
  const { exports, tariffs } = data
  return (
    <Layer
      id="mfg-price"
      title="3층 가격"
      question="같은 품목이 얼마에 팔리는가 — 나라별 수출 단가와 미국의 관세입니다."
      notes={data.notes.price}
    >
      <Block
        title={exports.year ? `나라별 수출 단가 (${exports.year}년)` : '나라별 수출 단가'}
        hint="점 하나가 나라 하나입니다. 가로 축은 품목마다 0에서 그 품목의 가장 높은 단가까지입니다."
        actions={
          <Tabs value={unit} onValueChange={(value) => setUnit(value as PriceUnit)}>
            <TabsList aria-label="단가의 단위">
              {(['kg', 'unit'] as const).map((one) => (
                <TabsTrigger key={one} value={one} className="px-3">
                  {UNITS[one].tab}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        }
      >
        {exports.items.length === 0 ? (
          <p className="text-muted-foreground p-4 text-sm">
            비교하는 제품의 수출 통계가 없습니다 — 「국가 통계」 에 추가하면 여기에 표시됩니다.
          </p>
        ) : (
          <>
            <div className="border-b px-3 py-2">
              <Legend
                items={[
                  { label: 'A편 본사 소재국', bg: SIDE_TONE.A.bg, round: true },
                  { label: 'B편 본사 소재국', bg: SIDE_TONE.B.bg, round: true },
                  { label: '그 밖의 나라', bg: NEUTRAL_TONE.bg, round: true },
                ]}
              />
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>품목</TableHead>
                  <TableHead>
                    <SideMark side="A" /> ({UNITS[unit].unit})
                  </TableHead>
                  <TableHead>
                    <SideMark side="B" /> ({UNITS[unit].unit})
                  </TableHead>
                  <TableHead className="text-right">B편 ÷ A편</TableHead>
                  <TableHead>나라별 분포</TableHead>
                  <TableHead>수출액 전년 대비</TableHead>
                  <TableHead>
                    <span className="sr-only">나라별 값</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {exports.items.map((one) => (
                  <ItemRows key={one.hs_code} item={one} unit={unit} />
                ))}
              </TableBody>
            </Table>
          </>
        )}
      </Block>
      <Block
        title={
          tariffs.as_of
            ? `미국의 원산지별 관세율 (${tariffs.as_of} 기준, %)`
            : '미국의 원산지별 관세율'
        }
        hint={tariffs.rule}
      >
        {tariffs.origins.length === 0 ? (
          <p className="text-muted-foreground p-4 text-sm">
            비교하는 제품의 관세율 기록이 없습니다.
          </p>
        ) : (
          <TariffTable tariffs={tariffs} />
        )}
      </Block>
    </Layer>
  )
}
