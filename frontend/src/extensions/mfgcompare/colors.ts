/**
 * 이 확장의 색 — **한 곳에만 적는다.**
 *
 * 편의 색은 화면 어디서나 같다(A편 호박색 · B편 파랑). 두 색과 재료 외 비용의 세 색은 색각 이상 ·
 * 표면 대비 · 밝기 폭을 검증기로 확인한 것이다 — 라이트(#ffffff) · 다크(#0a0a0a) 모두 통과
 * (2026-12-22). 하나를 바꾸면 이웃과의 구별이 함께 바뀌므로 다시 확인한다.
 *
 * ⚠️ **글자에는 쓰지 않는다.** 값과 이름은 글자색으로 적고, 곁의 점 · 막대가 어느 편인지 말한다.
 */

import type { Side } from './api'

interface Tone {
  bg: string
  fill: string
  stroke: string
}

export const SIDE_TONE: Record<Side, Tone> = {
  A: { bg: 'bg-[#d97706]', fill: 'fill-[#d97706]', stroke: 'stroke-[#d97706]' },
  B: {
    bg: 'bg-[#2563eb] dark:bg-[#3b82f6]',
    fill: 'fill-[#2563eb] dark:fill-[#3b82f6]',
    stroke: 'stroke-[#2563eb] dark:stroke-[#3b82f6]',
  },
}

/** 어느 편도 아닌 것 — 다른 나라 · 제3의 회사 공장. */
export const NEUTRAL_TONE: Tone = {
  bg: 'bg-muted-foreground/60',
  fill: 'fill-muted-foreground/60',
  stroke: 'stroke-muted-foreground/60',
}

export function toneOf(side: Side | null | undefined): Tone {
  return side ? SIDE_TONE[side] : NEUTRAL_TONE
}

/** 재료 외 비용의 네 몫 — 쌓는 차례 그대로다. 「기타」 는 색이 아니라 회색이다. */
export const COST_PARTS = [
  { key: 'service', label: '외부 용역', bg: 'bg-[#0891b2]' },
  { key: 'labor', label: '인건비', bg: 'bg-[#7c3aed] dark:bg-[#8b5cf6]' },
  { key: 'depreciation', label: '감가상각', bg: 'bg-[#db2777] dark:bg-[#ec4899]' },
  { key: 'other', label: '기타', bg: 'bg-muted-foreground/60' },
] as const

export interface CompanyTone extends Tone {
  border: string
}

/**
 * 법인 지도의 회사 색 — **자리마다 하나.** 셋이 한 지도에 섞여 서므로 이웃만이 아니라 모든 쌍을
 * 확인했다(라이트 #ffffff · 다크 #0a0a0a, 2026-12-23). 넷째 색은 없다 — 넷부터는 회사마다 지도를 따로
 * 그린다. 라이트의 주황 · 초록은 표면과의 대비가 3:1 에 못 미쳐 이름과 표가 늘 곁에 있어야 한다.
 */
export const COMPANY_TONES: CompanyTone[] = [
  {
    bg: 'bg-[#257de0] dark:bg-[#338ced]',
    fill: 'fill-[#257de0] dark:fill-[#338ced]',
    stroke: 'stroke-[#257de0] dark:stroke-[#338ced]',
    border: 'border-[#257de0] dark:border-[#338ced]',
  },
  {
    bg: 'bg-[#f47230] dark:bg-[#e76624]',
    fill: 'fill-[#f47230] dark:fill-[#e76624]',
    stroke: 'stroke-[#f47230] dark:stroke-[#e76624]',
    border: 'border-[#f47230] dark:border-[#e76624]',
  },
  {
    bg: 'bg-[#00b894] dark:bg-[#00a888]',
    fill: 'fill-[#00b894] dark:fill-[#00a888]',
    stroke: 'stroke-[#00b894] dark:stroke-[#00a888]',
    border: 'border-[#00b894] dark:border-[#00a888]',
  },
]

/** 회사마다 지도를 따로 그릴 때 — 이름이 제목에 있어 색이 말할 것이 없다. */
export const PLAIN_TONE: CompanyTone = {
  bg: 'bg-foreground/60',
  fill: 'fill-foreground/60',
  stroke: 'stroke-foreground/60',
  border: 'border-foreground/60',
}
