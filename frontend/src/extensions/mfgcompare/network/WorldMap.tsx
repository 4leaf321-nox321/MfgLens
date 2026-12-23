/**
 * 법인 지도 — 회사 셋까지를 한 지도에. 색은 회사, 원의 넓이는 선택한 기준이다.
 *
 * ⚠️ **정확한 값은 아래 표가 말한다.** 지도는 어디에 몰려 있는지를 보이는 자리라, 원에는 숫자를 적지
 *    않는다. 키보드로도 표에서 같은 곳을 선택할 수 있어 원은 초점을 받지 않는다(수십 개를 지나야 한다).
 * ⚠️ **휠로 확대하지 않는다.** 화면을 내리던 사람의 휠을 지도가 가져간다. 단추와 끌기로 옮긴다.
 */

import { Minus, Plus } from 'lucide-react'
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as Clicked,
  type PointerEvent as Pointed,
} from 'react'

import { Button } from '@/shared/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/shared/components/ui/tooltip'
import { cn } from '@/shared/lib/utils'

import { sizeOf, written, type AreaTable } from './aggregate'
import type { Entity, NetworkCountry, Shade } from './api'
import {
  groupsOf,
  largestAt,
  nameOf,
  radiusOf,
  spotsOf,
  tagsOf,
  type Disc,
  type Group,
} from './groups'
import { ANCHORS, COARSE, Land, ShadeLegend, shadeValue, useWidth, type Outline } from './Land'
import { CompanyMark, Coverage, Sum, useLookup, type Slot } from './lookup'
import { PlaceCard } from './PlaceCard'
import { fit, moved, REGIONS, WORLD, zoomed, type Frame } from './projection'

/** 이름표의 수 — 세계를 볼 때. 확대하면 그만큼 늘린다. */
const NAMED = 10
/** 이보다 좁게 보면 자세한 경계선으로 바꾼다. */
const DETAIL = 110

/** 한 회사의 원 — 값을 모르면 속을 비우고, 도시를 모르면 테두리를 점선으로. */
export function DiscMark({ disc, slot, located }: { disc: Disc; slot: Slot; located: boolean }) {
  const known = sizeOf(disc.tally) > 0
  return (
    <span
      aria-hidden
      className={cn(
        'absolute rounded-full',
        known && located && [slot.tone.bg, 'ring-background ring-1'],
        !known && ['bg-background border-2', slot.tone.border],
        known && !located && ['border-2 border-dashed bg-background/70', slot.tone.border],
      )}
      style={{
        left: `calc(50% + ${disc.x - disc.r}px)`,
        top: `calc(50% + ${disc.y - disc.r}px)`,
        width: disc.r * 2,
        height: disc.r * 2,
      }}
    />
  )
}

function Bubble({
  group,
  dimmed,
  onArea,
}: {
  group: Group
  dimmed: boolean
  onArea: (at: string) => void
}) {
  const { slots, countryName } = useLookup()
  const mine = group.discs.flatMap((disc) => {
    const slot = slots.find((one) => one.id === disc.company)
    return slot ? [{ disc, slot }] : []
  })
  const { country, located } = group.spots[0]
  const title = located ? `${nameOf(group)}, ${countryName(country)}` : nameOf(group)
  const side = Math.max(group.reach * 2, 14)
  return (
    <Popover>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger
            tabIndex={-1}
            aria-label={`${title} 법인 표시`}
            className={cn(
              'data-open:outline-foreground absolute rounded-full transition-opacity data-open:outline-2',
              dimmed && 'opacity-25',
            )}
            style={{ left: group.x - side / 2, top: group.y - side / 2, width: side, height: side }}
          >
            {mine.map((one) => (
              <DiscMark key={one.slot.id} {...one} located={located} />
            ))}
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>
          <div className="space-y-0.5">
            <p className="font-medium">{title}</p>
            {mine.map(({ disc, slot }) => (
              <p key={slot.id} className="flex items-center gap-2">
                <CompanyMark slot={slot} />
                <Sum tally={disc.tally} className="text-background" />
                <Coverage tally={disc.tally} className="text-background/70" />
              </p>
            ))}
          </div>
        </TooltipContent>
      </Tooltip>
      <PopoverContent collisionPadding={8} className="w-96 p-0">
        <PlaceCard title={title} group={group} onArea={onArea} />
      </PopoverContent>
    </Popover>
  )
}

/** 원의 크기를 읽는 자 — 큰 값과 그 5분의 1. */
function sizeSteps(most: number): number[] {
  if (most <= 0) return []
  const unit = 10 ** Math.floor(Math.log10(most))
  const top = [5, 2, 1].map((one) => one * unit).find((one) => one <= most) ?? unit
  return [top, top / 5].filter((one) => one >= 1)
}

interface SizeLegendProps {
  most: number
  /** 가장 큰 원의 반지름. */
  largest: number
  hollow: boolean
  loose: boolean
}

function SizeLegend({ most, largest, hollow, loose }: SizeLegendProps) {
  const { slots, measure } = useLookup()
  const sized = measure === 'margin' ? 'revenue' : measure
  return (
    <ul className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
      {slots.map((slot) => (
        <li key={slot.id} className="text-foreground">
          <CompanyMark slot={slot} />
        </li>
      ))}
      {sizeSteps(most).map((value) => {
        const side = radiusOf(value, most, largest) * 2
        return (
          <li key={value} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden
              className="border-muted-foreground rounded-full border"
              style={{ width: side, height: side }}
            />
            {written({ count: 1, known: 1, value, net: null }, sized)}
          </li>
        )
      })}
      {hollow && (
        <li className="inline-flex items-center gap-1.5">
          <span aria-hidden className="border-muted-foreground size-2 rounded-full border-2" />값
          없음
        </li>
      )}
      {loose && (
        <li className="inline-flex items-center gap-1.5">
          <span
            aria-hidden
            className="border-muted-foreground size-3 rounded-full border-2 border-dashed"
          />
          도시를 모르는 곳 — 나라의 가운데에 표시합니다
        </li>
      )}
    </ul>
  )
}

/** 마우스가 있는 나라 — 배경의 값과 회사마다의 합. */
function Readout({ code, shade, table }: { code: string; shade: Shade | null; table: AreaTable }) {
  const { slots, countryName } = useLookup()
  const row = table.rows.find((one) => one.key === code)
  return (
    <div className="bg-background/90 pointer-events-none absolute bottom-2 left-2 rounded-md border px-2.5 py-1.5 text-xs">
      <p>
        <span className="font-medium">{countryName(code)}</span>
        {shade && (
          <span className="text-muted-foreground">
            {' '}
            · {shade.label} {shadeValue(shade, code)}
          </span>
        )}
      </p>
      {slots.map((slot) => {
        const cell = row?.cells.get(slot.id)
        return cell ? (
          <p key={slot.id} className="flex items-center gap-2">
            <CompanyMark slot={slot} />
            <Sum tally={cell} />
            <Coverage tally={cell} />
          </p>
        ) : null
      })}
    </div>
  )
}

interface WorldMapProps {
  entities: Entity[]
  countries: NetworkCountry[]
  table: AreaTable
  shade: Shade | null
  /** 선택한 나라 — 비면 모두 또렷하게. */
  chosen: ReadonlySet<string>
  onArea: (at: string) => void
}

const codeAt = (event: { target: EventTarget }) =>
  event.target instanceof SVGElement ? (event.target.dataset.code ?? null) : null

export function WorldMap({ entities, countries, table, shade, chosen, onArea }: WorldMapProps) {
  const { slots, measure, data } = useLookup()
  const [ref, width] = useWidth()
  const [focus, setFocus] = useState<Frame>(REGIONS[0].frame)
  const [hovered, setHovered] = useState<string | null>(null)
  const [fine, setFine] = useState<Outline | null>(null)
  const drag = useRef<{ x: number; y: number; from: Frame } | null>(null)
  const dragged = useRef(false)

  const height = Math.round(Math.min(Math.max(width * 0.46, 180), 640))
  const view = useMemo(() => fit(focus, height / width), [focus, height, width])
  const scale = width / view.w
  const spots = useMemo(
    () => spotsOf(entities, data.cities, countries, ANCHORS),
    [entities, data.cities, countries],
  )
  // 끄는 동안에는 배율이 그대로다 — 묶음은 배율이 바뀔 때만 다시 센다.
  const largest = largestAt(width)
  const { groups, most } = useMemo(
    () => groupsOf(spots, slots.map((one) => one.id), measure, scale, largest),
    [spots, slots, measure, scale, largest],
  )
  const tags = useMemo(() => {
    const zoom = Math.max(1, (WORLD.w * scale) / width)
    return tagsOf(groups, NAMED * zoom, (WORLD.x + WORLD.w) * scale)
  }, [groups, scale, width])
  const order = useMemo(() => [...groups].sort((a, b) => b.reach - a.reach), [groups])

  const near = view.w < DETAIL
  useEffect(() => {
    if (!near || fine) return
    let gone = false
    void import('./world-50m.json').then((found) => {
      if (!gone) setFine(found.default)
    })
    return () => {
      gone = true
    }
  }, [near, fine])

  const start = (event: Pointed<HTMLDivElement>) => {
    // 원을 클릭해 연 상자는 문서의 다른 자리에 있지만 그 안의 이벤트도 여기로 올라온다 — 상자의 글자를
    // 끌 때 지도가 함께 움직이지 않게, 지도 위에서 누른 것만 받는다.
    const inside = event.target instanceof Node && event.currentTarget.contains(event.target)
    if (event.button !== 0 || !inside) return
    drag.current = { x: event.clientX, y: event.clientY, from: view }
    dragged.current = false
  }
  const move = (event: Pointed<HTMLDivElement>) => {
    setHovered(codeAt(event))
    // 창 밖에서 단추를 놓으면 놓았다는 말이 오지 않는다 — 그대로 두면 지도가 마우스를 따라다닌다.
    if (event.buttons === 0) drag.current = null
    if (!drag.current) return
    const [dx, dy] = [event.clientX - drag.current.x, event.clientY - drag.current.y]
    if (!dragged.current && Math.hypot(dx, dy) < 4) return
    if (!dragged.current) event.currentTarget.setPointerCapture(event.pointerId)
    dragged.current = true
    setFocus(moved(drag.current.from, -dx / scale, -dy / scale))
  }
  const stop = () => {
    drag.current = null
  }
  // 끌고 놓은 것은 클릭이 아니다 — 놓은 자리의 원이나 나라가 선택되지 않게.
  const guard = (event: Clicked) => {
    if (!dragged.current) return
    dragged.current = false
    event.preventDefault()
    event.stopPropagation()
  }
  const pick = (event: Clicked) => {
    const code = codeAt(event)
    if (code) onArea(code)
  }

  return (
    <div className="space-y-3 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="지도 범위" className="flex flex-wrap gap-1">
          {REGIONS.map((one) => (
            <Button key={one.key} variant="outline" size="xs" onClick={() => setFocus(one.frame)}>
              {one.label}
            </Button>
          ))}
        </div>
        <div className="flex gap-1">
          <Button
            variant="outline"
            size="icon-xs"
            aria-label="확대"
            onClick={() => setFocus(zoomed(view, 1.6))}
          >
            <Plus />
          </Button>
          <Button
            variant="outline"
            size="icon-xs"
            aria-label="축소"
            onClick={() => setFocus(zoomed(view, 1 / 1.6))}
          >
            <Minus />
          </Button>
        </div>
      </div>
      <div
        ref={ref}
        role="group"
        aria-label="법인 지도 — 같은 값이 아래 표에 있습니다"
        className="relative cursor-grab touch-pan-y overflow-hidden rounded-md select-none active:cursor-grabbing"
        style={{ height }}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={stop}
        onPointerCancel={stop}
        onPointerLeave={() => setHovered(null)}
        onClickCapture={guard}
        onClick={pick}
      >
        <Land view={view} outline={(near && fine) || COARSE} shade={shade} chosen={chosen} />
        <div
          className="absolute top-0 left-0"
          style={{ transform: `translate(${-view.x * scale}px, ${-view.y * scale}px)` }}
        >
          {order.map((group) => (
            <Bubble
              key={group.key}
              group={group}
              dimmed={chosen.size > 0 && !chosen.has(group.spots[0].country)}
              onArea={onArea}
            />
          ))}
          {tags.map((tag) => (
            <span
              key={tag.key}
              aria-hidden
              className="text-foreground pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 text-[11px] leading-none whitespace-nowrap [text-shadow:0_0_3px_var(--background),0_0_3px_var(--background)]"
              style={{ left: tag.x, top: tag.y }}
            >
              {tag.text}
            </span>
          ))}
        </div>
        {hovered && <Readout code={hovered} shade={shade} table={table} />}
      </div>
      <SizeLegend
        most={most}
        largest={largest}
        hollow={groups.some((one) => one.discs.some((disc) => sizeOf(disc.tally) === 0))}
        loose={groups.some((one) => !one.spots[0].located)}
      />
      {shade && <ShadeLegend shade={shade} />}
    </div>
  )
}
