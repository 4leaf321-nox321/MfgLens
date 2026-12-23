/**
 * 확장 `mfgcompare` — 제조 경쟁력 비교. 백엔드 `app/extensions/mfgcompare` 의 짝.
 *
 * 비교 과제 · 기업 · 실적은 온톨로지의 객체라 여기서는 읽기만 한다. 비교 과제의 객체 화면에는
 * 이 화면으로 오는 단추를 낸다(`objectLinks`).
 */

import { Scale } from 'lucide-react'
import { lazy } from 'react'

import type { ExtensionDef } from '@/extensions'

import { BENCHMARK_TYPE } from './api'

const CasesPage = lazy(() => import('./CasesPage'))
const ComparePage = lazy(() => import('./ComparePage'))

export const mfgcompareExtension: ExtensionDef = {
  name: 'mfgcompare',
  nav: [
    {
      title: '제조 경쟁력',
      items: [{ label: '경쟁력 비교', icon: Scale, to: '/ext/mfgcompare' }],
    },
  ],
  routes: [
    { path: 'ext/mfgcompare', element: <CasesPage /> },
    { path: 'ext/mfgcompare/:benchmarkId', element: <ComparePage /> },
  ],
  objectLinks: [
    {
      typeSlug: BENCHMARK_TYPE,
      label: '경쟁력 비교',
      icon: Scale,
      to: (id) => `/ext/mfgcompare/${id}`,
    },
  ],
}
