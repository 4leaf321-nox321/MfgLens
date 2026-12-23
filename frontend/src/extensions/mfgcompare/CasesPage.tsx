/** 경쟁력 비교 — 비교 과제의 목록. 과제를 만들고 수정하는 자리는 온톨로지의 객체 화면이다. */

import { Link } from 'react-router-dom'

import { EmptyState } from '@/shared/components/EmptyState'
import { ErrorNotice } from '@/shared/components/ErrorNotice'
import { PageHeader } from '@/shared/components/PageHeader'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { Skeleton } from '@/shared/components/ui/skeleton'
import { useResource } from '@/shared/hooks/useResource'

import { BENCHMARK_TYPE, compareApi, type Case, type Side } from './api'
import { SideMark } from './marks'

function Names({ side, names }: { side: Side; names: string[] }) {
  return (
    <div className="flex gap-3 text-sm">
      <SideMark side={side} className="text-muted-foreground shrink-0 self-start" />
      <span className={names.length === 0 ? 'text-muted-foreground' : undefined}>
        {names.length === 0 ? '비교 대상 없음' : names.join(' · ')}
      </span>
    </div>
  )
}

function periodOf({ year_from: from, year_to: to }: Case): string | null {
  if (from === null && to === null) return null
  return from === to ? `${from}년` : `${from ?? ''}–${to ?? ''}년`
}

function CaseCard({ one }: { one: Case }) {
  const period = periodOf(one)
  return (
    <li className="hover:bg-muted/30 relative flex flex-col gap-3 rounded-md border p-4 transition-colors">
      <div className="space-y-1">
        <h2 className="font-medium">
          {/* 카드 전체가 닿는 자리다 — 링크는 하나만 두어 화면 읽기 프로그램이 두 번 읽지 않게. */}
          <Link to={`/ext/mfgcompare/benchmarks/${one.id}`} className="after:absolute after:inset-0">
            {one.label}
          </Link>
        </h2>
        {one.question && <p className="text-muted-foreground text-sm">{one.question}</p>}
      </div>
      <div className="space-y-1">
        <Names side="A" names={one.a} />
        <Names side="B" names={one.b} />
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-2">
        {one.products.map((name) => (
          <Badge key={name} variant="secondary">
            {name}
          </Badge>
        ))}
        {period && <Badge variant="outline">{period}</Badge>}
        {one.progress && <Badge variant="outline">{one.progress}</Badge>}
      </div>
    </li>
  )
}

export default function CasesPage() {
  const cases = useResource(() => compareApi.cases(), [])
  const { data, error } = cases
  return (
    <div className="mx-auto max-w-screen-2xl space-y-6">
      <PageHeader
        title="경쟁력 비교"
        description="비교 과제의 양편을 결과 · 효율 · 가격 세 층과 공장 원가 구성으로 나란히 봅니다."
        actions={
          data?.ready && (
            <Button asChild size="sm" variant="outline">
              <Link to={`/o/${BENCHMARK_TYPE}`}>과제 관리</Link>
            </Button>
          )
        }
      />
      <ErrorNotice error={error} />
      {!data && !error && <Skeleton className="h-48 w-full" />}
      {data && !data.ready && (
        <EmptyState
          title="온톨로지에 필요한 타입이 없습니다"
          hint={`${data.missing_types.join(' · ')} — 시스템 관리자가 정의를 가져오면 비교 과제를 만들 수 있습니다.`}
        />
      )}
      {data?.ready && data.items.length === 0 && (
        <EmptyState
          title="비교 과제가 없습니다"
          hint="「비교 과제」 를 추가하고 관계 「비교 대상」 으로 기업이나 사업부문을 양편에 연결하면 여기에 표시됩니다."
          action={
            <Button asChild size="sm" variant="outline">
              <Link to={`/o/${BENCHMARK_TYPE}`}>비교 과제 추가</Link>
            </Button>
          }
        />
      )}
      {data && data.items.length > 0 && (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.items.map((one) => (
            <CaseCard key={one.id} one={one} />
          ))}
        </ul>
      )}
    </div>
  )
}
