/** 숫자 표기 — 이 확장의 표와 그림이 한 모양으로 읽히게 한다. */

const MINUS = '−'

/** 소수 `digits` 자리. 반올림해 0 이 되는 음수는 부호를 떼고 적는다(「−0.0」 은 읽는 사람을 세운다). */
export function shown(value: number, digits = 1): string {
  const rounded = Number(value.toFixed(digits))
  const text = Math.abs(rounded).toLocaleString('ko-KR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
  return rounded < 0 ? `${MINUS}${text}` : text
}

/** 부호를 늘 적는 차이 — 「+1.0」 · 「−3.4」 · 「0.0」. */
export function signed(value: number, digits = 1): string {
  return Number(value.toFixed(digits)) > 0 ? `+${shown(value, digits)}` : shown(value, digits)
}

/** 단가 — 세 자리까지. 3달러와 1,700달러가 한 표에 서므로 크기에 따라 소수를 줄인다. */
export function priced(value: number): string {
  const size = Math.abs(value)
  return shown(value, size >= 100 ? 0 : size >= 10 ? 1 : 2)
}

/** 폭 — 값이 하나뿐이면 하나만. */
export function ranged(low: number, high: number, write: (value: number) => string): string {
  return write(low) === write(high) ? write(low) : `${write(low)} ~ ${write(high)}`
}

/** 수량 — 기록의 단위 「천 대」 는 억 · 만으로 바꿔 적는다(277,551천 대 → 2억 7,755만 대). */
export function volume(value: number, unit: string | null): string {
  if (unit !== '천 대') return unit ? `${shown(value, 0)} ${unit}` : shown(value, 0)
  const tens = Math.round(value / 10)
  const [large, small] = [Math.floor(tens / 10000), tens % 10000]
  if (large === 0) return `${shown(small, 0)}만 대`
  return small === 0 ? `${shown(large, 0)}억 대` : `${shown(large, 0)}억 ${shown(small, 0)}만 대`
}

/** `2025Q1` → 「2025년 1분기」. */
export function quarterName(code: string): string {
  const found = /^(\d{4})Q([1-4])$/.exec(code)
  return found ? `${found[1]}년 ${found[2]}분기` : code
}

export type Domain = readonly [number, number]

/** 여러 막대가 함께 쓰는 축 — **0 을 늘 담는다.** 0 을 자르면 막대의 길이가 값을 말하지 않는다. */
export function domainOf(values: Iterable<number | null | undefined>): Domain {
  let low = 0
  let high = 0
  for (const value of values) {
    if (typeof value !== 'number') continue
    low = Math.min(low, value)
    high = Math.max(high, value)
  }
  return low === high ? [0, 1] : [low, high]
}

/** 축 위의 자리(%) — 그림 밖으로 나가지 않게 양끝에서 멈춘다. */
export function placeOf(value: number, [low, high]: Domain): number {
  return Math.min(100, Math.max(0, ((value - low) / (high - low)) * 100))
}

/** 금액 — 기록의 단위 「억원」 은 1조부터 조로 바꿔 적는다(888,931억 → 88.9조원). */
export function won(value: number): string {
  if (Math.abs(value) >= 10_000) return `${shown(value / 10_000, 1)}조원`
  return `${shown(value, Math.abs(value) >= 10 ? 0 : 1)}억원`
}
