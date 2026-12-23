/**
 * 나라의 경계선과 배경 — 원 아래에 깔리는 것. 경계선은 저장소에 담긴 파일이라 폐쇄망에서도 표시된다.
 *
 * 배경은 **무채색 한 가지의 짙고 옅음**이다. 색을 쓰면 회사의 색과 섞여 읽힌다.
 */

import { memo, useLayoutEffect, useRef, useState, type RefObject } from 'react'

import { cn } from '@/shared/lib/utils'

import { shown } from '../format'
import type { Shade } from './api'
import type { Anchors } from './groups'
import type { Frame } from './projection'
import coarse from './world-110m.json'

export interface Outline {
  /** 경로의 좌표 = 지도의 단위 × 이 값. */
  unit: number
  shapes: { code: string; box: number[]; d: string }[]
}

export const COARSE: Outline = coarse
/** 나라의 가운데 — 도시를 모르는 법인을 놓는 자리. */
export const ANCHORS: Anchors = coarse.anchors

const STEPS = [
  { fill: 'fill-foreground/7', bg: 'bg-foreground/7' },
  { fill: 'fill-foreground/16', bg: 'bg-foreground/16' },
  { fill: 'fill-foreground/27', bg: 'bg-foreground/27' },
  { fill: 'fill-foreground/40', bg: 'bg-foreground/40' },
  { fill: 'fill-foreground/55', bg: 'bg-foreground/55' },
]

/** 몇째 단계인가 — 경계의 값은 위 단계다(20% 는 「20–30」). */
export function stepOf(value: number, cuts: number[]): number {
  return cuts.filter((cut) => value >= cut).length
}

function fillOf(code: string, shade: Shade | null): string {
  if (!shade) return 'fill-muted'
  const found = shade.values[code]
  return found ? STEPS[stepOf(found.value, shade.cuts)].fill : 'fill-background'
}

/** 그림의 너비 — 재기 전(시험 포함)에는 어림값을 쓴다. */
export function useWidth(): [RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(960)
  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    const read = () => setWidth(node.clientWidth || 960)
    read()
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(read)
    watch.observe(node)
    return () => watch.disconnect()
  }, [])
  return [ref, width]
}

interface LandProps {
  view: Frame
  outline?: Outline
  shade: Shade | null
  /** 선택한 나라 — 테두리를 짙게. */
  chosen: ReadonlySet<string>
}

const Shapes = memo(function Shapes({ outline, shade, chosen }: Required<Omit<LandProps, 'view'>>) {
  return (
    <g transform={`scale(${1 / outline.unit})`} vectorEffect="non-scaling-stroke">
      {outline.shapes.map((one, index) => (
        <path
          key={index}
          d={one.d}
          data-code={one.code || undefined}
          vectorEffect="non-scaling-stroke"
          strokeWidth={0.5}
          className={cn('stroke-foreground/25', fillOf(one.code, shade))}
        />
      ))}
      {/* 이웃 나라의 선에 덮이지 않게 맨 위에 한 번 더. */}
      {outline.shapes
        .filter((one) => chosen.has(one.code))
        .map((one) => (
          <path
            key={`chosen-${one.code}`}
            d={one.d}
            vectorEffect="non-scaling-stroke"
            strokeWidth={1.5}
            className="stroke-foreground pointer-events-none fill-none"
          />
        ))}
    </g>
  )
})

export function Land({ view, outline = COARSE, shade, chosen }: LandProps) {
  return (
    <svg
      aria-hidden
      viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
      preserveAspectRatio="none"
      className="absolute inset-0 size-full"
    >
      <Shapes outline={outline} shade={shade} chosen={chosen} />
    </svg>
  )
}

/** 배경의 값 하나 — 「347달러 (2024년)」. */
export function shadeValue(shade: Shade, code: string): string {
  const found = shade.values[code]
  if (!found) return '값 없음'
  const text = `${shown(found.value, shade.digits)}${shade.unit}`
  return found.year === null ? text : `${text} (${found.year}년)`
}

/** 배경의 범례 — 단계마다의 값과, 값이 없는 나라. */
export function ShadeLegend({ shade }: { shade: Shade }) {
  const write = (value: number) => shown(value, Number.isInteger(value) ? 0 : 2)
  const { cuts } = shade
  const steps = [
    `${write(cuts[0])} 미만`,
    ...cuts.slice(1).map((cut, index) => `${write(cuts[index])}–${write(cut)}`),
    `${write(cuts[cuts.length - 1])} 이상`,
  ]
  return (
    <div className="text-muted-foreground space-y-1 text-xs">
      <ul className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <li className="text-foreground">
          {shade.label} ({shade.unit})
        </li>
        {steps.map((text, index) => (
          <li key={text} className="inline-flex items-center gap-1.5">
            <span aria-hidden className={cn('h-2.5 w-4 rounded-[2px] border', STEPS[index].bg)} />
            {text}
          </li>
        ))}
        <li className="inline-flex items-center gap-1.5">
          <span aria-hidden className="bg-background h-2.5 w-4 rounded-[2px] border" />값 없음
        </li>
      </ul>
      <p>{shade.note}</p>
    </div>
  )
}
