/**
 * 지도의 좌표 — 밀러 도법, 1도 = 1단위, y 는 아래로 는다. `scripts/build_world.mjs` 가 경계선을 같은
 * 식으로 투영해 둔다. **둘이 어긋나면 도시가 바다에 찍힌다** — `projection.test.ts` 가 견준다.
 */

const RAD = Math.PI / 180
/** 지도의 왼쪽 끝 — 베링 해협. 180도에서 자르면 러시아의 동쪽 끝이 왼쪽으로 떨어져 나온다. */
const WEST = -169

export interface Point {
  x: number
  y: number
}

/** 화면에 드는 범위 — 지도의 단위. */
export interface Frame extends Point {
  w: number
  h: number
}

export function project(lat: number, lon: number): Point {
  return {
    x: lon < WEST ? lon + 360 : lon,
    y: -(1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * lat * RAD))) / RAD,
  }
}

function frameOf(west: number, south: number, east: number, north: number): Frame {
  const [from, to] = [project(north, west), project(south, east)]
  return { x: from.x, y: from.y, w: to.x - from.x, h: to.y - from.y }
}

export const REGIONS: { key: string; label: string; frame: Frame }[] = [
  { key: 'world', label: '세계', frame: { x: WEST, y: -101, w: 360, h: 164 } },
  { key: 'asia', label: '아시아', frame: frameOf(67, -10, 147, 47) },
  { key: 'china', label: '중국 · 한국', frame: frameOf(100, 20, 132, 46) },
  { key: 'europe', label: '유럽', frame: frameOf(-11, 35, 42, 61) },
  { key: 'america', label: '미주', frame: frameOf(-128, -36, -34, 52) },
]

export const WORLD = REGIONS[0].frame
const CLOSEST = 8

/** `frame` 이 모두 보이는 가장 가까운 범위 — `aspect` 는 그림의 세로 ÷ 가로. */
export function fit(frame: Frame, aspect: number): Frame {
  const w = Math.max(frame.w, frame.h / aspect)
  return clamp({ x: frame.x + (frame.w - w) / 2, y: frame.y + frame.h / 2, w, h: 0 }, aspect)
}

/** 넓이를 한도 안으로, 가운데를 지도 안으로. `h` 가 0 이면 `y` 는 가운데다. */
function clamp(one: Frame, aspect: number): Frame {
  const middle = { x: one.x + one.w / 2, y: one.y + one.h / 2 }
  const w = Math.min(Math.max(one.w, CLOSEST), Math.max(WORLD.w, WORLD.h / aspect))
  const h = w * aspect
  const keep = (at: number, size: number, from: number, whole: number) =>
    size >= whole
      ? from + whole / 2
      : Math.min(Math.max(at, from + size / 2), from + whole - size / 2)
  return {
    x: keep(middle.x, w, WORLD.x, WORLD.w) - w / 2,
    y: keep(middle.y, h, WORLD.y, WORLD.h) - h / 2,
    w,
    h,
  }
}

export function zoomed(one: Frame, by: number): Frame {
  const [w, h] = [one.w / by, one.h / by]
  return clamp({ x: one.x + (one.w - w) / 2, y: one.y + (one.h - h) / 2, w, h }, one.h / one.w)
}

export function moved(one: Frame, dx: number, dy: number): Frame {
  return clamp({ ...one, x: one.x + dx, y: one.y + dy }, one.h / one.w)
}
