/**
 * 표 안의 작은 그림 — **값은 늘 곁의 숫자가 말한다.** 그림은 크기를 견주게 할 뿐이라, 그림만
 * 보고도 틀리지 않게 두 가지를 지킨다: 막대는 0 에서 시작하고, 나란히 선 그림은 같은 축을 쓴다.
 */

import type { ReactNode } from 'react'

import { Tooltip, TooltipContent, TooltipTrigger } from '@/shared/components/ui/tooltip'
import { cn } from '@/shared/lib/utils'

import type { Side } from './api'
import { SIDE_TONE, toneOf } from './colors'
import { placeOf, type Domain } from './format'

/** 편을 말하는 점 — 색만으로 말하지 않게 이름(「A편」)을 함께 둔다. */
export function SideMark({ side, className }: { side: Side; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap', className)}>
      <span aria-hidden className={cn('size-2.5 rounded-full', SIDE_TONE[side].bg)} />
      {side}편
    </span>
  )
}

interface BarProps {
  value: number
  domain: Domain
  /** 채우는 색 — 배경 클래스. */
  tone: string
  /** 기준선 — 가동률의 100% 처럼 넘고 못 넘고가 뜻을 갖는 값. */
  mark?: number
  className?: string
}

/** 0 에서 뻗는 막대. 음수는 왼쪽으로 — 데이터 쪽 끝만 둥글다. */
export function Bar({ value, domain, tone, mark, className }: BarProps) {
  const zero = placeOf(0, domain)
  const end = placeOf(value, domain)
  return (
    <div aria-hidden className={cn('relative h-5 min-w-24 flex-1', className)}>
      <div
        className={cn(
          'absolute inset-y-[3px] min-w-[2px]',
          tone,
          value < 0 ? 'rounded-l-[4px]' : 'rounded-r-[4px]',
        )}
        style={{ left: `${Math.min(zero, end)}%`, width: `${Math.abs(end - zero)}%` }}
      />
      <div className="bg-muted-foreground/40 absolute inset-y-0 w-px" style={{ left: `${zero}%` }} />
      {mark !== undefined && (
        <div
          className="border-muted-foreground/70 absolute inset-y-0 border-l border-dashed"
          style={{ left: `${placeOf(mark, domain)}%` }}
        />
      )}
    </div>
  )
}

export interface SparkPoint {
  label: string
  value: number | null | undefined
}

interface SparkProps {
  points: SparkPoint[]
  domain: Domain
  side: Side | null | undefined
  /** 무엇의 추이인가 — 화면 읽기 프로그램이 읽는다. */
  name: string
  write: (value: number) => string
}

const WIDTH = 136
const HEIGHT = 36
const EDGE = 6

/** 추이 — 빈 분기에서는 선을 끊는다. 이으면 없는 값을 지어낸 것이 된다. */
export function Spark({ points, domain, side, name, write }: SparkProps) {
  const [low, high] = domain
  const step = points.length > 1 ? (WIDTH - EDGE * 2) / (points.length - 1) : 0
  const x = (index: number) => (points.length > 1 ? EDGE + index * step : WIDTH / 2)
  const y = (value: number) => EDGE + ((high - value) / (high - low)) * (HEIGHT - EDGE * 2)
  const known = points.flatMap(({ label, value }, index) =>
    typeof value === 'number' ? [{ label, value, index }] : [],
  )
  const last = known.at(-1)
  if (!last) return null
  const tone = toneOf(side)
  const path = known
    .map((one, order) => {
      const joined = order > 0 && known[order - 1].index === one.index - 1
      return `${joined ? 'L' : 'M'}${x(one.index).toFixed(1)} ${y(one.value).toFixed(1)}`
    })
    .join('')
  // 양옆이 빈 점은 선이 없어 그려지지 않는다 — 점으로 남긴다.
  const alone = known.filter(
    (one, order) =>
      known[order - 1]?.index !== one.index - 1 && known[order + 1]?.index !== one.index + 1,
  )
  const reach = Math.max(step, 12)
  return (
    <svg
      width={WIDTH}
      height={HEIGHT}
      role="img"
      aria-label={`${name}: ${known.map((one) => `${one.label} ${write(one.value)}`).join(', ')}`}
      className="block"
    >
      <line x1={0} x2={WIDTH} y1={y(0)} y2={y(0)} className="stroke-border" strokeWidth={1} />
      <path
        d={path}
        fill="none"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={tone.stroke}
      />
      {alone.map((one) => (
        <circle key={one.index} cx={x(one.index)} cy={y(one.value)} r={2} className={tone.fill} />
      ))}
      <circle
        cx={x(last.index)}
        cy={y(last.value)}
        r={4}
        strokeWidth={2}
        className={cn(tone.fill, 'stroke-background')}
      />
      {known.map((one) => (
        <Tooltip key={one.index}>
          <TooltipTrigger asChild>
            <rect
              x={x(one.index) - reach / 2}
              y={0}
              width={reach}
              height={HEIGHT}
              className="fill-transparent"
            />
          </TooltipTrigger>
          <TooltipContent>
            {one.label} {write(one.value)}
          </TooltipContent>
        </Tooltip>
      ))}
    </svg>
  )
}

export interface StripDot {
  key: string
  label: string
  value: number
  side: Side | null | undefined
}

/** 한 축 위의 점들 — 편이 있는 점은 크고 앞에 선다. */
export function Strip({
  dots,
  domain,
  name,
  write,
}: {
  dots: StripDot[]
  domain: Domain
  name: string
  write: (value: number) => string
}) {
  const order = [...dots].sort((a, b) => Number(!!a.side) - Number(!!b.side))
  return (
    <div
      role="img"
      aria-label={`${name}: ${dots.map((one) => `${one.label} ${write(one.value)}`).join(', ')}`}
      className="relative mx-2 h-6 min-w-40"
    >
      <div className="bg-border absolute inset-x-0 top-1/2 h-px" />
      {order.map((one) => (
        <Tooltip key={one.key}>
          <TooltipTrigger asChild>
            {/* 닿는 자리는 점보다 넓게 — 8px 점을 마우스로 짚기는 어렵다. */}
            <span
              className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 p-1"
              style={{ left: `${placeOf(one.value, domain)}%` }}
            >
              <span
                className={cn(
                  'ring-background block rounded-full ring-2',
                  one.side ? 'size-3' : 'size-2',
                  toneOf(one.side).bg,
                )}
              />
            </span>
          </TooltipTrigger>
          <TooltipContent>
            {one.label} {write(one.value)}
          </TooltipContent>
        </Tooltip>
      ))}
    </div>
  )
}

export interface StackPart {
  key: string
  label: string
  value: number
  bg: string
}

/** 쌓은 막대 — 조각 사이는 표면색 2px 로 띄운다(붙이면 어디서 갈리는지 색으로만 안다). */
export function Stack({
  parts,
  high,
  write,
}: {
  parts: StackPart[]
  high: number
  write: (value: number) => string
}) {
  const seen = parts.filter((one) => one.value > 0)
  return (
    <div className="flex h-4 min-w-48 flex-1 gap-[2px]">
      {seen.map((one, index) => (
        <Tooltip key={one.key}>
          <TooltipTrigger asChild>
            <span
              className={cn('h-full min-w-[2px]', one.bg, index === seen.length - 1 && 'rounded-r-[4px]')}
              style={{ width: `${(one.value / high) * 100}%` }}
            />
          </TooltipTrigger>
          <TooltipContent>
            {one.label} {write(one.value)}
          </TooltipContent>
        </Tooltip>
      ))}
    </div>
  )
}

/** 한 편의 폭 — 값이 하나면 점, 둘 이상이면 가장 낮은 값에서 가장 높은 값까지. */
export function Reach({
  low,
  high,
  domain,
  side,
}: {
  low: number
  high: number
  domain: Domain
  side: Side
}) {
  const from = placeOf(low, domain)
  const to = placeOf(high, domain)
  return (
    <div aria-hidden className="relative mx-1.5 h-3">
      <div className="bg-border absolute inset-x-0 top-1/2 h-px" />
      {domain[0] < 0 && (
        <div
          className="bg-muted-foreground/50 absolute inset-y-0 w-px"
          style={{ left: `${placeOf(0, domain)}%` }}
        />
      )}
      <div
        className={cn('absolute inset-y-[2px] min-w-2 -translate-x-1 rounded-full', SIDE_TONE[side].bg)}
        style={{ left: `${from}%`, width: `calc(${to - from}% + 8px)` }}
      />
    </div>
  )
}

/** 색과 이름의 짝 — 둘 이상의 색을 쓰는 그림 위에 둔다. */
export function Legend({ items }: { items: { label: ReactNode; bg: string; round?: boolean }[] }) {
  return (
    <ul className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs">
      {items.map((one, index) => (
        <li key={index} className="inline-flex items-center gap-1.5">
          <span
            aria-hidden
            className={cn('size-2.5', one.round ? 'rounded-full' : 'rounded-[2px]', one.bg)}
          />
          {one.label}
        </li>
      ))}
    </ul>
  )
}
