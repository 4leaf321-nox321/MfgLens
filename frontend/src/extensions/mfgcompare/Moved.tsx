/**
 * 처음 판의 주소 — `/ext/mfgcompare` 와 `/ext/mfgcompare/<과제>`. 법인 지도가 생기며 비교 과제가
 * `benchmarks` 아래로 옮겨 갔다. 보내 둔 링크가 끊기지 않게 새 자리로 보낸다.
 */

import { Navigate, useLocation, useParams } from 'react-router-dom'

export function Moved() {
  const { benchmarkId } = useParams()
  const { search } = useLocation()
  const one = benchmarkId ? `/${benchmarkId}` : ''
  return <Navigate replace to={`/ext/mfgcompare/benchmarks${one}${search}`} />
}
