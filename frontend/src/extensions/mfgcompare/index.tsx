/**
 * 확장 `mfgcompare` — 제조 경쟁력 비교 · 법인 지도. 백엔드 `app/extensions/mfgcompare` 의 짝.
 *
 * 비교 과제 · 기업 · 법인 · 실적은 온톨로지의 객체라 여기서는 읽기만 한다. 비교 과제와 기업의 객체
 * 화면에는 이 화면으로 오는 단추를 낸다(`objectLinks`).
 */

import { MapPinned, Scale } from 'lucide-react'
import { lazy } from 'react'

import type { ExtensionDef } from '@/extensions'

import { BENCHMARK_TYPE } from './api'
import { Moved } from './Moved'
import { COMPANY_TYPE } from './network/api'

const CasesPage = lazy(() => import('./CasesPage'))
const ComparePage = lazy(() => import('./ComparePage'))
const NetworkPage = lazy(() => import('./network/NetworkPage'))

const CASES = '/ext/mfgcompare/benchmarks'
const NETWORK = '/ext/mfgcompare/entities'

export const mfgcompareExtension: ExtensionDef = {
  name: 'mfgcompare',
  nav: [
    {
      title: '제조 경쟁력',
      items: [
        { label: '경쟁력 비교', icon: Scale, to: CASES },
        { label: '법인 지도', icon: MapPinned, to: NETWORK },
      ],
    },
  ],
  routes: [
    { path: 'ext/mfgcompare/benchmarks', element: <CasesPage /> },
    { path: 'ext/mfgcompare/benchmarks/:benchmarkId', element: <ComparePage /> },
    { path: 'ext/mfgcompare/entities', element: <NetworkPage /> },
    { path: 'ext/mfgcompare', element: <Moved /> },
    { path: 'ext/mfgcompare/:benchmarkId', element: <Moved /> },
  ],
  objectLinks: [
    {
      typeSlug: BENCHMARK_TYPE,
      label: '경쟁력 비교',
      icon: Scale,
      to: (id) => `${CASES}/${id}`,
    },
    {
      typeSlug: COMPANY_TYPE,
      label: '법인 지도',
      icon: MapPinned,
      to: (id) => `${NETWORK}?c=${id}`,
    },
  ],
}
