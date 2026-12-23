/**
 * 값 하나와 그 근거 — **화면의 값마다 어느 기록에서 왔는지 그 자리에서 보인다.**
 *
 * 비교표의 숫자는 회의에서 「이건 어떻게 알아?」 를 듣는다. 값을 클릭하면 문서 · 자리 · 비고가,
 * 빈 값을 클릭하면 까닭이 표시된다. 빈칸만 두면 0 인지, 공개되지 않은 것인지 알 수 없다.
 */

import { createContext, useContext, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { Popover, PopoverContent, PopoverTrigger } from '@/shared/components/ui/popover'
import { cn } from '@/shared/lib/utils'

import type { Figure, SourceRecord } from './api'
import { shown, signed } from './format'

const RecordsContext = createContext<Record<string, SourceRecord>>({})

export const RecordsProvider = RecordsContext.Provider

/** 빈 값의 까닭을 칸에 들어갈 길이로 — 전문은 클릭하면 표시된다. */
function emptyWord(missing: string | null): string {
  const head = ['미공시', '기록 없음', '열람 제한'].find((word) => missing?.startsWith(word))
  return head ?? '—'
}

/** 까닭의 나머지 — 「미공시 — 영업이익」 에서 「영업이익」. 값의 자리에는 앞말이 이미 있다. */
export function Reason({ figure }: { figure: Figure }) {
  if (figure.value !== null || !figure.missing) return null
  const known = emptyWord(figure.missing) !== '—'
  const rest = known ? figure.missing.split(' — ').slice(1).join(' — ') : figure.missing
  return rest ? <span className="text-muted-foreground text-xs">{rest}</span> : null
}

function Source({ id, record }: { id: string; record: SourceRecord }) {
  const place = [record.where, record.basis].filter(Boolean).join(' · ')
  return (
    <li className="space-y-0.5 border-t pt-2">
      <Link
        to={`/o/${record.type_slug}/${id}`}
        className="font-medium underline-offset-4 hover:underline"
      >
        {record.label}
      </Link>
      {record.source && (
        <p>
          {record.url ? (
            <a
              href={record.url}
              target="_blank"
              rel="noreferrer"
              className="text-primary break-words underline underline-offset-4"
            >
              {record.source}
            </a>
          ) : (
            record.source
          )}
        </p>
      )}
      {place && <p className="text-muted-foreground">{place}</p>}
      {/* 비고의 전문은 그 기록의 화면에 있다 — 여기서는 앞부분만. */}
      {record.note && (
        <p className="text-muted-foreground line-clamp-4 break-words">{record.note}</p>
      )}
    </li>
  )
}

interface ValueProps {
  /** 무엇의 값인가 — 근거 창의 제목이고, 화면 읽기 프로그램이 읽는 이름이다. */
  name: string
  figure: Figure
  write?: (value: number) => string
  className?: string
}

export function Value({ name, figure, write = shown, className }: ValueProps) {
  const records = useContext(RecordsContext)
  const used = figure.evidence.flatMap((id) => (id in records ? [{ id, record: records[id] }] : []))
  const { value, before, missing } = figure
  const text = value === null ? emptyWord(missing) : write(value)
  return (
    <Popover>
      <PopoverTrigger
        title={value === null ? (missing ?? undefined) : undefined}
        aria-label={`${name} ${value === null ? (missing ?? text) : text}, 근거 표시`}
        className={cn(
          'decoration-muted-foreground/50 hover:decoration-foreground focus-visible:ring-ring/50 cursor-pointer rounded-sm tabular-nums underline decoration-dotted underline-offset-4 focus-visible:ring-2 focus-visible:outline-none',
          value === null && 'text-muted-foreground',
          className,
        )}
      >
        {text}
      </PopoverTrigger>
      <PopoverContent className="max-h-96 w-96 space-y-2 overflow-y-auto p-3 text-xs">
        <div>
          <p className="text-sm font-medium">{name}</p>
          {value === null ? (
            <p className="text-muted-foreground">{missing ?? '값이 없습니다.'}</p>
          ) : (
            <p className="tabular-nums">
              {write(value)}
              {before !== null && (
                <span className="text-muted-foreground"> · 전년 {write(before)}</span>
              )}
            </p>
          )}
        </div>
        {used.length > 0 && (
          <ul aria-label="근거" className="space-y-2">
            {used.map((one) => (
              <Source key={one.id} {...one} />
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  )
}

/** 전년과의 차이 — 비율은 %p 로. 좋고 나쁨은 값마다 달라 색을 주지 않는다. */
export function Change({ figure, unit = '%p' }: { figure: Figure; unit?: string }) {
  const { value, before } = figure
  if (value === null || before === null) {
    return (
      <span className="text-muted-foreground" title="전년 값이 없습니다.">
        —
      </span>
    )
  }
  return (
    <span className="text-muted-foreground tabular-nums">
      {signed(value - before)}
      {unit}
    </span>
  )
}

/** 층 하나 — 제목 · 이 층이 답하는 질문 · 본문 · 「읽을 때 주의」. */
export function Layer({
  id,
  title,
  question,
  notes = [],
  children,
}: {
  id: string
  title: string
  question: string
  notes?: string[]
  children: ReactNode
}) {
  return (
    <section aria-labelledby={id} className="space-y-4 border-t pt-6">
      <div>
        <h2 id={id} className="scroll-mt-20 text-lg font-semibold tracking-tight">
          {title}
        </h2>
        <p className="text-muted-foreground text-sm">{question}</p>
      </div>
      {children}
      {notes.length > 0 && <Notes title="읽을 때 주의" lines={notes} />}
    </section>
  )
}

export function Notes({ title, lines }: { title: string; lines: string[] }) {
  return (
    <details className="text-muted-foreground text-sm">
      <summary className="hover:text-foreground w-fit cursor-pointer">{title}</summary>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </details>
  )
}

/** 표 하나의 제목과 읽는 법 한 줄. */
export function Block({
  id,
  title,
  hint,
  actions,
  children,
}: {
  /** 「바로 가기」 가 가리키는 자리. */
  id?: string
  title: string
  hint?: ReactNode
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <div id={id} className="scroll-mt-20 space-y-2">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-80">
          <h3 className="text-sm font-medium">{title}</h3>
          {hint && <p className="text-muted-foreground text-xs">{hint}</p>}
        </div>
        {actions}
      </div>
      <div className="rounded-md border">{children}</div>
    </div>
  )
}
