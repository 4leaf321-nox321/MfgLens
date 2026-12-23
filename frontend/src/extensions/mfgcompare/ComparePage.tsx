/**
 * 경쟁력 비교 — 비교 과제 하나의 양편을 세 층(결과 · 효율 · 가격)과 공장 원가 구성으로 나란히.
 *
 * ⚠️ **판정을 적지 않는다.** 「B편이 진다」 같은 문장을 만들지 않고, 값과 그 단위 · 근거 · 빠진 것을
 *    나란히 둔다. 단위가 다른 값(연결 전체 · 묶음 공시 · 나라 전체)을 한 문장으로 묶으면 그 문장이
 *    자료보다 많은 것을 말한다.
 * ⚠️ **기준 연도는 주소에 둔다**(`?year=2024`) — 보던 화면을 그대로 보낼 수 있게.
 */

import { Scale } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router-dom'

import { EmptyState } from '@/shared/components/EmptyState'
import { ErrorNotice } from '@/shared/components/ErrorNotice'
import { PageHeader } from '@/shared/components/PageHeader'
import { Button } from '@/shared/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select'
import { Skeleton } from '@/shared/components/ui/skeleton'
import { TooltipProvider } from '@/shared/components/ui/tooltip'
import { useResource } from '@/shared/hooks/useResource'
import { cn } from '@/shared/lib/utils'

import { BENCHMARK_TYPE, compareApi, type Compare } from './api'
import { EfficiencyLayer } from './EfficiencyLayer'
import { Notes, RecordsProvider } from './figures'
import { Highlights } from './Highlights'
import { PlantLayer } from './PlantLayer'
import { PriceLayer } from './PriceLayer'
import { ResultLayer } from './ResultLayer'

const LAYERS = [
  { id: 'mfg-result', label: '1층 결과' },
  { id: 'mfg-efficiency', label: '2층 효율' },
  { id: 'mfg-price', label: '3층 가격' },
  { id: 'mfg-plant', label: '공장 원가 구성' },
]

function CaseLink({ id }: { id: string }) {
  return (
    <Button asChild size="sm" variant="outline">
      <Link to={`/o/${BENCHMARK_TYPE}/${id}`}>
        <Scale className="mr-1 size-4" />
        과제 열기
      </Link>
    </Button>
  )
}

function YearPicker({ data, onPick }: { data: Compare; onPick: (year: string) => void }) {
  return (
    <Select value={String(data.year)} onValueChange={onPick}>
      <SelectTrigger size="sm" aria-label="기준 연도">
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        {[...data.years].reverse().map((year) => (
          <SelectItem key={year} value={String(year)}>
            {year}년 기준
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function Body({ data }: { data: Compare }) {
  if (data.parties.length === 0) {
    return (
      <EmptyState
        title="비교 대상이 없습니다"
        hint="과제의 화면에서 관계 「비교 대상」 으로 기업이나 사업부문을 양편에 추가하면 여기에 표시됩니다."
        action={<CaseLink id={data.id} />}
      />
    )
  }
  return (
    <>
      <Highlights items={data.highlights} />
      <ResultLayer data={data} />
      <EfficiencyLayer data={data} />
      {/* 과제나 해가 바뀌면 먼저 표시할 단위도 다시 정한다 — 앞 화면에서 고른 단위를 물려받지 않게. */}
      <PriceLayer key={`${data.id}-${data.year}`} data={data} />
      <PlantLayer data={data} />
    </>
  )
}

export default function ComparePage() {
  const { benchmarkId = '' } = useParams()
  const [query, setQuery] = useSearchParams()
  const year = query.get('year')
  const compare = useResource(() => compareApi.open(benchmarkId, year), [benchmarkId, year])
  // 오류면 앞 과제 · 앞 해의 값을 그대로 두지 않는다 — 지금 주소의 값으로 읽힌다.
  const data = compare.error ? null : compare.data

  return (
    <TooltipProvider>
      <div className="mx-auto max-w-screen-2xl space-y-6">
        <PageHeader
          title={data?.label ?? '경쟁력 비교'}
          description={data?.question}
          back={{ to: '/ext/mfgcompare/benchmarks', label: '경쟁력 비교' }}
          actions={
            data && (
              <>
                <YearPicker data={data} onPick={(value) => setQuery({ year: value })} />
                <CaseLink id={data.id} />
              </>
            )
          }
        />
        <ErrorNotice error={compare.error} />
        {!data && !compare.error && (
          <div aria-label="불러오는 중" className="space-y-4">
            <Skeleton className="h-40 w-full" />
            <Skeleton className="h-72 w-full" />
          </div>
        )}
        {data && (
          <RecordsProvider value={data.records}>
            <div
              aria-busy={compare.stale}
              className={cn('space-y-8 transition-opacity', compare.stale && 'opacity-50')}
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm">
                  <p className="text-muted-foreground">
                    {data.products.length > 0 && <>제품군 {data.products.join(' · ')}. </>}
                    값을 클릭하면 근거(문서 · 쪽 · 비고)가 표시됩니다.
                  </p>
                  <nav aria-label="바로 가기" className="flex flex-wrap gap-x-4 gap-y-1">
                    {LAYERS.map((one) => (
                      <a
                        key={one.id}
                        href={`#${one.id}`}
                        className="text-muted-foreground hover:text-foreground underline-offset-4 hover:underline"
                      >
                        {one.label}
                      </a>
                    ))}
                  </nav>
                </div>
                {data.caveat && <Notes title="비교의 한계" lines={[data.caveat]} />}
                {data.notices.length > 0 && (
                  <ul className="text-muted-foreground space-y-1 rounded-md border border-dashed p-3 text-sm">
                    {data.notices.map((one) => (
                      <li key={one}>{one}</li>
                    ))}
                  </ul>
                )}
              </div>
              <Body data={data} />
            </div>
          </RecordsProvider>
        )}
      </div>
    </TooltipProvider>
  )
}
