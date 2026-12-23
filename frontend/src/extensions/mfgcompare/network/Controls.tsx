/** 지도 · 표 · 목록에 함께 걸리는 기준 — 한 줄에 모은다. 하나를 바꾸면 아래가 모두 바뀐다. */

import type { ReactNode } from 'react'

import { SearchablePicker, type PickerOption } from '@/shared/components/SearchablePicker'
import { Button } from '@/shared/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select'

import { MEASURE_ORDER, MEASURES, NO_ROLE, ROLES } from './aggregate'
import type { Network } from './api'
import type { MapState } from './state'

const ALL = 'all'
const FOUNDED = [2020, 2015, 2010, 2000]

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <p className="text-muted-foreground text-xs">{label}</p>
      {children}
    </div>
  )
}

function Choices({
  label,
  value,
  options,
  onPick,
}: {
  label: string
  value: string | null
  /** 첫째가 「모두」 다 — 값이 없을 때 선택돼 있는 것. */
  options: { value: string; label: string }[]
  onPick: (value: string | null) => void
}) {
  return (
    <Field label={label}>
      <Select
        value={value ?? ALL}
        onValueChange={(picked) => onPick(picked === ALL ? null : picked)}
      >
        <SelectTrigger size="sm" aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((one) => (
            <SelectItem key={one.value} value={one.value}>
              {one.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )
}

/** 여럿 중 하나 — 눌린 것을 `aria-pressed` 로 말한다. */
export function Pressed<T extends string>({
  label,
  value,
  options,
  onPick,
}: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onPick: (value: T) => void
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1">
      {options.map((one) => (
        <Button
          key={one.value}
          size="sm"
          variant={one.value === value ? 'secondary' : 'outline'}
          aria-pressed={one.value === value}
          onClick={() => onPick(one.value)}
        >
          {one.label}
        </Button>
      ))}
    </div>
  )
}

/** 제품군의 나무를 차례로 — 위 제품을 선택하면 그 아래까지 든다. */
function productOptions({ products }: Network): PickerOption[] {
  const under = (parent: string | null) =>
    products
      .filter((one) => one.parent === parent)
      .sort((a, b) => a.label.localeCompare(b.label, 'ko'))
  return [
    { value: ALL, label: '모든 제품' },
    ...under(null).flatMap((top) => [
      { value: top.key, label: top.label },
      ...under(top.id).map((one) => ({
        value: one.key,
        label: one.label,
        hint: `${top.label} › ${one.label}`,
      })),
    ]),
  ]
}

export function Controls({
  network,
  state,
  onChange,
}: {
  network: Network
  state: MapState
  onChange: (patch: Partial<MapState>) => void
}) {
  return (
    <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
      <Field label="기준">
        <Pressed
          label="기준"
          value={state.measure}
          options={MEASURE_ORDER.map((one) => ({ value: one, label: MEASURES[one].label }))}
          onPick={(measure) => onChange({ measure })}
        />
      </Field>
      <Choices
        label="역할"
        value={state.role}
        options={[
          { value: ALL, label: '모든 역할' },
          ...ROLES.map((one) => ({ value: one, label: one === NO_ROLE ? '역할 미기재' : one })),
        ]}
        onPick={(role) => onChange({ role })}
      />
      <Field label="제품군">
        <SearchablePicker
          ariaLabel="제품군"
          className="h-7 w-48 text-[0.8rem]"
          options={productOptions(network)}
          value={state.product ?? ALL}
          onChange={(picked) => onChange({ product: picked === ALL ? null : picked })}
        />
      </Field>
      <Choices
        label="설립 시기"
        value={state.since === null ? null : String(state.since)}
        options={[
          { value: ALL, label: '모든 시기' },
          ...FOUNDED.map((year) => ({ value: String(year), label: `${year}년 이후` })),
        ]}
        onPick={(picked) => onChange({ since: picked === null ? null : Number(picked) })}
      />
      <Choices
        label="지도 배경"
        value={state.shade}
        options={[
          { value: ALL, label: '배경 없음' },
          ...network.shades.map((one) => ({ value: one.key, label: one.label })),
        ]}
        onPick={(shade) => onChange({ shade })}
      />
      <label className="flex h-7 cursor-pointer items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={state.partners}
          onChange={(event) => onChange({ partners: event.target.checked })}
        />
        관계 · 공동기업 포함
      </label>
    </div>
  )
}
