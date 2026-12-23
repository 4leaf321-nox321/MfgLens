/**
 * 법인 지도 — 회사마다 법인을 어느 나라에 어떤 역할로 두었는지를 지도와 표로 견준다.
 *
 * 위에서 아래로 한 가지씩: 회사를 선택하고 → 기준을 정하고 → 지도에서 어디에 몰려 있는지 보고 → 표에서
 * 정확한 값을 견주고 → 목록에서 법인 하나와 그 근거까지 간다. 선택은 모두 주소에 있다(`state.ts`).
 *
 * ⚠️ **판정을 적지 않는다.** 「분산돼 불리하다」 같은 문장을 만들지 않는다. 대신 이 값으로 말할 수 없는
 *    것(수록 범위 · 미공시 · 그룹 안의 거래)을 값 곁에 적는다.
 */

import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'

import { EmptyState } from '@/shared/components/EmptyState'
import { ErrorNotice } from '@/shared/components/ErrorNotice'
import { PageHeader } from '@/shared/components/PageHeader'
import { Skeleton } from '@/shared/components/ui/skeleton'
import { TooltipProvider } from '@/shared/components/ui/tooltip'
import { useResource } from '@/shared/hooks/useResource'
import { cn } from '@/shared/lib/utils'

import { COMPANY_TONES, PLAIN_TONE } from '../colors'
import { Block, Notes } from '../figures'
import { areaTable, filterEntities, MEASURES, productScope, within } from './aggregate'
import { networkApi, type Entities, type Entity, type Network } from './api'
import { AreaTableView } from './AreaTableView'
import { CompanyMaps } from './CompanyMaps'
import { CompanyChoice, CompanyTable } from './CompanyTable'
import { Controls, Pressed } from './Controls'
import { EntityList } from './EntityList'
import { ANCHORS } from './Land'
import { LookupProvider, type Lookup, type Slot } from './lookup'
import { Changes, Founded } from './OverTime'
import { queryOf, readState, toggled, TOGETHER, WHOLE_LIST, type MapState } from './state'
import { WorldMap } from './WorldMap'

/** 「바로 가기」 — 위에서 아래로의 차례. */
const PARTS = [
  { id: 'net-map', label: '지도' },
  { id: 'net-areas', label: '나라 비교' },
  { id: 'net-list', label: '법인 목록' },
  { id: 'net-founded', label: '설립 시기' },
  { id: 'net-changes', label: '법인 변동' },
  { id: 'net-companies', label: '회사별 개요' },
]

const NOTHING: Entities = { entities: [], cities: {}, changes: [], papers: {}, hidden: [] }

/** 지금 보이는 값이 말하지 못하는 것 — 있을 때만 한 줄씩. */
function warnings(
  network: Network,
  data: Entities,
  kept: Entity[],
  state: MapState,
  slots: Slot[],
): string[] {
  const told: string[] = []
  const partial = slots.filter(
    (slot) => network.companies.find((one) => one.id === slot.id)?.scope !== WHOLE_LIST,
  )
  if (partial.length > 0 && slots.length > 1) {
    told.push(
      `${partial.map((one) => one.short).join(' · ')}: 법인이 모두 실려 있지 않습니다. 수를 다른 회사와 견주지 마세요.`,
    )
  }
  if (state.since !== null) {
    const undated = filterEntities(data.entities, { ...state, since: null }, network.products)
      .filter((one) => one.since === null).length
    if (undated > 0) told.push(`설립일을 모르는 ${undated}곳은 제외했습니다.`)
  }
  // 수량은 제품마다 있지만 금액은 법인 하나의 것이라 제품으로 나눌 수 없다.
  if (state.product !== null && MEASURES[state.measure].money) {
    const scope = productScope(network.products, state.product)
    const mixed = kept.filter((one) => one.products.some((id) => !scope.has(id))).length
    if (mixed > 0) {
      told.push(`${mixed}곳은 다른 제품도 만듭니다. 그 법인의 금액에는 다른 제품의 몫이 들어 있습니다.`)
    }
  }
  return told
}

function Ready({ network }: { network: Network }) {
  const [query, setQuery] = useSearchParams()
  const { companies, countries, products } = network
  const state = useMemo(() => readState(query, companies), [query, companies])
  // 기준을 바꿀 때마다 방문 기록이 쌓이면 「뒤로」 가 앞 화면이 아니라 앞 기준으로 간다.
  const change = (patch: Partial<MapState>) =>
    setQuery(queryOf({ ...state, ...patch }, companies), { replace: true })

  const slots = useMemo(
    () =>
      state.slots.flatMap((id, index): Slot[] => {
        const one = companies.find((each) => each.id === id)
        const many = state.slots.filter(Boolean).length > TOGETHER
        return one ? [{ id: one.id, short: one.short, tone: many ? PLAIN_TONE : COMPANY_TONES[index] }] : []
      }),
    [state.slots, companies],
  )
  const ids = slots.map((one) => one.id)
  const rows = useResource(
    () => (ids.length > 0 ? networkApi.entities(ids) : Promise.resolve(NOTHING)),
    [ids.join(',')],
  )
  const data = rows.error ? null : rows.data

  const kept = useMemo(
    () => filterEntities(data?.entities ?? [], state, products),
    [data, state, products],
  )
  const byCountry = useMemo(
    () => areaTable(kept, countries, state.measure, 'country'),
    [kept, countries, state.measure],
  )
  const byRegion = useMemo(
    () => areaTable(kept, countries, state.measure, 'region'),
    [kept, countries, state.measure],
  )
  const names = useMemo(() => new Map(countries.map((one) => [one.code, one.label])), [countries])
  const countryName = (code: string | null) =>
    code === null ? '나라 미확인' : (names.get(code) ?? code)
  const chosen = useMemo(
    () =>
      new Set(
        countries
          .filter((one) => one.code === state.at || one.region === state.at)
          .map((one) => one.code),
      ),
    [countries, state.at],
  )
  const lookup: Lookup = {
    slots,
    measure: state.measure,
    data: data ?? NOTHING,
    countryName,
    productName: (id) => products.find((one) => one.id === id)?.label ?? '제품 미확인',
  }
  const shade = network.shades.find((one) => one.key === state.shade) ?? null
  const pickArea = (at: string | null) => change({ at: at === state.at ? null : at })
  const lost = kept.filter(
    (one) => one.city === null && (one.country === null || !(one.country in ANCHORS)),
  ).length

  return (
    <div className="space-y-6">
      {network.notices.length > 0 && (
        <ul className="text-muted-foreground space-y-1 rounded-md border border-dashed p-3 text-sm">
          {network.notices.map((one) => (
            <li key={one}>{one}</li>
          ))}
        </ul>
      )}
      <div className="space-y-3">
        <CompanyChoice
          companies={companies}
          slots={slots}
          onToggle={(id) => change({ slots: toggled(state.slots, id), split: false })}
        />
        <div className="text-muted-foreground flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
          <p className="text-xs">
            {TOGETHER}곳까지는 한 지도에, 그보다 많으면 회사마다 지도를 따로 표시합니다.
          </p>
          {slots.length > 0 && (
            <nav aria-label="바로 가기" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {PARTS.map((one) => (
                <a
                  key={one.id}
                  href={`#${one.id}`}
                  className="hover:text-foreground underline-offset-4 hover:underline"
                >
                  {one.label}
                </a>
              ))}
            </nav>
          )}
        </div>
      </div>
      {slots.length === 0 ? (
        <EmptyState
          title="표시할 회사가 없습니다"
          hint="위에서 회사를 선택하면 지도와 표가 표시됩니다."
        />
      ) : (
        <>
          <Controls network={network} state={state} onChange={change} />
          <ErrorNotice error={rows.error} />
          {!data && !rows.error && <Skeleton aria-label="불러오는 중" className="h-96 w-full" />}
          {data && (
            <LookupProvider value={lookup}>
              <div
                aria-busy={rows.stale}
                className={cn('space-y-6 transition-opacity', rows.stale && 'opacity-50')}
              >
                {warnings(network, data, kept, state, slots).map((one) => (
                  <p key={one} className="text-muted-foreground text-sm">
                    {one}
                  </p>
                ))}
                <Block
                  id="net-map"
                  title={`지도 — ${MEASURES[state.measure].label}`}
                  hint={
                    <>
                      {MEASURES[state.measure].hint} 원을 클릭하면 그곳의 법인이, 나라를 클릭하면 아래
                      표와 목록이 그 나라로 좁혀져 표시됩니다.
                      {lost > 0 && ` 위치를 모르는 ${lost}곳은 지도에 없습니다.`}
                    </>
                  }
                  actions={
                    slots.length <= TOGETHER && (
                      <Pressed
                        label="지도 나누기"
                        value={state.split ? 'split' : 'one'}
                        options={[
                          { value: 'one', label: '한 지도' },
                          { value: 'split', label: '회사별 지도' },
                        ]}
                        onPick={(value) => change({ split: value === 'split' })}
                      />
                    )
                  }
                >
                  {state.split ? (
                    <CompanyMaps table={byCountry} shade={shade} chosen={chosen} onArea={pickArea} />
                  ) : (
                    <WorldMap
                      entities={kept}
                      countries={countries}
                      table={byCountry}
                      shade={shade}
                      chosen={chosen}
                      onArea={pickArea}
                    />
                  )}
                </Block>
                <AreaTableView
                  id="net-areas"
                  table={state.by === 'country' ? byCountry : byRegion}
                  by={state.by}
                  at={state.at}
                  onBy={(by) => change({ by, at: null })}
                  onArea={pickArea}
                />
                <EntityList
                  id="net-list"
                  entities={kept.filter((one) => within(one, state.at, countries))}
                  place={state.at === null ? null : countryName(state.at)}
                  onClear={() => change({ at: null })}
                />
                <Founded id="net-founded" entities={kept} />
                <Changes id="net-changes" changes={data.changes} />
              </div>
            </LookupProvider>
          )}
        </>
      )}
      <CompanyTable
        id="net-companies"
        companies={companies}
        slots={slots}
        countryName={countryName}
      />
      <Notes title="읽을 때 주의" lines={network.notes} />
      <p className="text-muted-foreground text-xs">
        경계선 Natural Earth · 도시의 위치 GeoNames, Wikidata. 나라의 경계는 자료의 것이며 이 플랫폼의
        입장이 아닙니다.
      </p>
    </div>
  )
}

export default function NetworkPage() {
  const network = useResource(() => networkApi.overview(), [])
  const { data, error } = network
  return (
    <TooltipProvider>
      <div className="mx-auto max-w-screen-2xl space-y-6">
        <PageHeader
          title="법인 지도"
          description="회사마다 어느 나라에 어떤 법인을 두었는지, 매출 · 자산 · 생산량이 어디에 실려 있는지 견줍니다."
        />
        <ErrorNotice error={error} />
        {!data && !error && (
          <div aria-label="불러오는 중" className="space-y-4">
            <Skeleton className="h-72 w-full" />
            <Skeleton className="h-96 w-full" />
          </div>
        )}
        {data && !data.ready && (
          <EmptyState
            title="온톨로지에 필요한 타입이 없습니다"
            hint={`${data.missing_types.join(' · ')} — 시스템 관리자가 정의를 가져오면 법인 지도를 볼 수 있습니다.`}
          />
        )}
        {data?.ready &&
          (data.companies.length === 0 ? (
            <EmptyState
              title="등록된 법인이 없습니다"
              hint="「법인」 을 추가하고 소속 기업과 소재 국가를 입력하면 여기에 표시됩니다."
            />
          ) : (
            <Ready network={data} />
          ))}
      </div>
    </TooltipProvider>
  )
}
