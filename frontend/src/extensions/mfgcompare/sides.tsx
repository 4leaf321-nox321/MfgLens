/** 표를 편으로 가르는 줄 — 어느 표에서든 A편이 위, B편이 아래다. */

import { Fragment, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { TableCell, TableRow } from '@/shared/components/ui/table'

import type { Party, Side } from './api'
import { SideMark } from './marks'

interface SideGroupsProps<T> {
  rows: T[]
  /** 표의 열 수 — 편의 머리줄이 가로지른다. */
  span: number
  /** 한 편에 줄이 없을 때의 말. */
  empty?: string
  /** 어느 편도 아닌 줄의 머리말 — 없으면 그런 줄을 표시하지 않는다. */
  others?: string
  children: (row: T, index: number) => ReactNode
}

export function SideGroups<T extends { side: Side | null }>({
  rows,
  span,
  empty = '표시할 대상이 없습니다.',
  others,
  children,
}: SideGroupsProps<T>) {
  const group = (key: string, title: ReactNode, mine: T[]) => (
    <Fragment key={key}>
      <TableRow className="bg-muted/40 hover:bg-muted/40">
        <TableCell colSpan={span} className="py-1.5 text-xs font-medium">
          {title}
        </TableCell>
      </TableRow>
      {mine.length === 0 ? (
        <TableRow className="hover:bg-transparent">
          <TableCell colSpan={span} className="text-muted-foreground whitespace-normal">
            {empty}
          </TableCell>
        </TableRow>
      ) : (
        mine.map((row, index) => <Fragment key={index}>{children(row, index)}</Fragment>)
      )}
    </Fragment>
  )
  const loose = rows.filter((row) => row.side === null)
  return (
    <>
      {(['A', 'B'] as const).map((side) =>
        group(
          side,
          <SideMark side={side} />,
          rows.filter((row) => row.side === side),
        ),
      )}
      {others !== undefined && loose.length > 0 && group('others', others, loose)}
    </>
  )
}

/** 비교 대상의 이름 — 그 객체의 화면으로 간다. */
export function PartyName({ party }: { party: Party }) {
  return (
    <Link
      to={`/o/${party.type_slug}/${party.id}`}
      className="font-medium underline-offset-4 hover:underline"
    >
      {party.short}
    </Link>
  )
}

/** 이름 칸 — 긴 이름은 줄을 바꾸고 숫자 칸은 그대로 둔다. */
export const NAME_CELL = 'min-w-52 whitespace-normal align-top'
