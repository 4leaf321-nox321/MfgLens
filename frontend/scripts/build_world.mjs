/**
 * 법인 지도의 나라 경계선을 만든다 — world-atlas(Natural Earth) → 투영한 SVG 경로.
 *
 *     npm pack world-atlas@2.0.2 && tar -xzf world-atlas-2.0.2.tgz
 *     node scripts/build_world.mjs package src/extensions/mfgcompare/network
 *
 * 화면에서 지도 라이브러리를 쓰지 않으려고 미리 투영해 둔다(밀러 도법, 1도 = 1단위). 결과 두 파일은
 * 저장소에 담는다 — 폐쇄망에서도 지도가 표시되고, 다시 만들 일은 경계선을 새 판으로 바꿀 때뿐이다.
 * 남극은 뺀다(법인이 없고 화면의 4분의 1을 차지한다). 지도의 왼쪽 끝은 서경 169도(베링 해협)다 — 180도에서
 * 자르면 러시아의 동쪽 끝이 지도 왼쪽으로 떨어져 나온다. 화면의 `projection.ts` 와 같은 값이어야 한다.
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [source, target] = process.argv.slice(2)
if (!source || !target) {
  console.error('쓰는 법: node scripts/build_world.mjs <world-atlas 폴더> <결과 폴더>')
  process.exit(1)
}

/** ISO 3166-1 숫자 → 두 글자. 두 글자 코드 676개의 숫자 코드를 Intl 은 주지 않아 표로 둔다. */
const ISO = Object.fromEntries(
  `004AF 008AL 010AQ 012DZ 016AS 020AD 024AO 028AG 031AZ 032AR 036AU 040AT 044BS 048BH 050BD 051AM 052BB 056BE
  060BM 064BT 068BO 070BA 072BW 076BR 084BZ 086IO 090SB 092VG 096BN 100BG 104MM 108BI 112BY 116KH 120CM 124CA
  132CV 136KY 140CF 144LK 148TD 152CL 156CN 158TW 170CO 174KM 178CG 180CD 184CK 188CR 191HR 192CU 196CY 203CZ
  204BJ 208DK 212DM 214DO 218EC 222SV 226GQ 231ET 232ER 233EE 234FO 238FK 239GS 242FJ 246FI 248AX 250FR 258PF
  260TF 262DJ 266GA 268GE 270GM 275PS 276DE 288GH 296KI 300GR 304GL 308GD 316GU 320GT 324GN 328GY 332HT 334HM
  336VA 340HN 344HK 348HU 352IS 356IN 360ID 364IR 368IQ 372IE 376IL 380IT 384CI 388JM 392JP 398KZ 400JO 404KE
  408KP 410KR 414KW 417KG 418LA 422LB 426LS 428LV 430LR 434LY 438LI 440LT 442LU 446MO 450MG 454MW 458MY 462MV
  466ML 470MT 478MR 480MU 484MX 492MC 496MN 498MD 499ME 500MS 504MA 508MZ 512OM 516NA 520NR 524NP 528NL 531CW
  533AW 534SX 540NC 548VU 554NZ 558NI 562NE 566NG 570NU 574NF 578NO 580MP 583FM 584MH 585PW 586PK 591PA 598PG
  600PY 604PE 608PH 612PN 616PL 620PT 624GW 626TL 630PR 634QA 642RO 643RU 646RW 652BL 654SH 659KN 660AI 662LC
  663MF 666PM 670VC 674SM 678ST 682SA 686SN 688RS 690SC 694SL 702SG 703SK 704VN 705SI 706SO 710ZA 716ZW 724ES
  728SS 729SD 732EH 740SR 748SZ 752SE 756CH 760SY 762TJ 764TH 768TG 776TO 780TT 784AE 788TN 792TR 795TM 796TC
  798TV 800UG 804UA 807MK 818EG 826GB 831GG 832JE 833IM 834TZ 840US 850VI 854BF 858UY 860UZ 862VE 876WF 882WS
  887YE 894ZM`
    .split(/\s+/)
    .map((one) => [one.slice(0, 3), one.slice(3)]),
)

const RAD = Math.PI / 180
const WEST = -169
const miller = ([lon, lat]) => [
  lon,
  -(1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * lat * RAD))) / RAD,
]

function read(name) {
  const topology = JSON.parse(readFileSync(join(source, name), 'utf8'))
  const { scale, translate } = topology.transform
  const arcs = topology.arcs.map((arc) => {
    let [x, y] = [0, 0]
    return arc.map(([dx, dy]) => {
      x += dx
      y += dy
      return [x * scale[0] + translate[0], y * scale[1] + translate[1]]
    })
  })
  const lineOf = (index) => (index < 0 ? arcs[~index].toReversed() : arcs[index])
  // 호주의 코드를 쓰는 땅이 둘이다(본토, 애시모어 카르티에 제도) — 합치지 않으면 섬이 본토를 덮어쓴다.
  const shapes = new Map()
  for (const [at, one] of topology.objects.countries.geometries.entries()) {
    const code = ISO[one.id] ?? ''
    if (code === 'AQ') continue
    const polygons = one.type === 'Polygon' ? [one.arcs] : one.arcs
    const rings = polygons.flatMap((polygon) =>
      polygon.map((ring) => ring.flatMap((index, order) => lineOf(index).slice(order ? 1 : 0))).map((ring) => unwrap(ring).map(miller)),
    )
    const key = code || at
    shapes.set(key, { code, rings: [...(shapes.get(key)?.rings ?? []), ...rings] })
  }
  return [...shapes.values()]
}

/** 날짜변경선을 넘는 고리를 이어 붙이고, 지도의 범위(서경 169도에서 한 바퀴) 안으로 옮긴다. */
function unwrap(ring) {
  let turn = 0
  const joined = ring.map(([lon, lat], at) => {
    const step = at === 0 ? 0 : lon - ring[at - 1][0]
    if (step > 180) turn -= 360
    if (step < -180) turn += 360
    return [lon + turn, lat]
  })
  const middle = (Math.min(...joined.map((one) => one[0])) + Math.max(...joined.map((one) => one[0]))) / 2
  const shift = middle < WEST ? 360 : middle > WEST + 360 ? -360 : 0
  return joined.map(([lon, lat]) => [lon + shift, lat])
}

const area = (ring) =>
  Math.abs(ring.reduce((sum, [x, y], at) => {
    const [nx, ny] = ring[(at + 1) % ring.length]
    return sum + x * ny - nx * y
  }, 0) / 2)

/** 고리 안쪽이면 경계선까지의 거리, 바깥이면 -1. */
function depth(ring, x, y) {
  let [inside, near] = [false, Infinity]
  ring.forEach(([ax, ay], at) => {
    const [bx, by] = ring[(at + 1) % ring.length]
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside
    const [dx, dy] = [bx - ax, by - ay]
    const along = dx || dy ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))) : 0
    near = Math.min(near, Math.hypot(ax + along * dx - x, ay + along * dy - y))
  })
  return inside ? near : -1
}

/**
 * 도시를 모르는 법인을 나라에 놓는 자리 — 가장 큰 조각에서 경계선으로부터 가장 먼 점. 무게중심은 휜 나라에서
 * 이웃 나라에 떨어진다(베트남의 것은 라오스, 노르웨이의 것은 스웨덴이다).
 */
function anchor(rings) {
  const ring = rings.toSorted((a, b) => area(b) - area(a))[0]
  const [xs, ys] = [ring.map((one) => one[0]), ring.map((one) => one[1])]
  let [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  let best = { x: ring[0][0], y: ring[0][1], d: -1 }
  for (let round = 0; round < 4; round += 1) {
    const [w, h] = [(x1 - x0) / 24, (y1 - y0) / 24]
    for (let i = 0; i <= 24; i += 1) {
      for (let j = 0; j <= 24; j += 1) {
        const [x, y] = [x0 + i * w, y0 + j * h]
        const d = depth(ring, x, y)
        if (d > best.d) best = { x, y, d }
      }
    }
    ;[x0, x1, y0, y1] = [best.x - 2 * w, best.x + 2 * w, best.y - 2 * h, best.y + 2 * h]
  }
  return [best.x, best.y].map((one) => Math.round(one * 100) / 100)
}

/** 경로 — `unit` 분의 1 단위의 정수 상대 좌표. 같은 자리로 반올림된 점은 버린다. */
function pathOf(rings, unit) {
  return rings
    .map((ring) => {
      const points = ring.map(([x, y]) => [Math.round(x * unit), Math.round(y * unit)])
      const kept = points.filter((one, at) => at === 0 || one[0] !== points[at - 1][0] || one[1] !== points[at - 1][1])
      if (kept.length < 4) return ''
      const steps = kept.slice(1, -1).map(([x, y], at) => {
        const [dx, dy] = [x - kept[at][0], y - kept[at][1]]
        return `${dx}${dy < 0 ? '' : ' '}${dy}`
      })
      return `M${kept[0].join(' ')}l${steps.join(' ')}z`
    })
    .join('')
}

const box = (rings) => {
  const all = rings.flat()
  const [xs, ys] = [all.map((one) => one[0]), all.map((one) => one[1])]
  const [low, high] = [(list) => list.reduce((a, b) => Math.min(a, b)), (list) => list.reduce((a, b) => Math.max(a, b))]
  return [Math.floor(low(xs)), Math.floor(low(ys)), Math.ceil(high(xs)), Math.ceil(high(ys))]
}

const fine = read('countries-50m.json')
const anchors = Object.fromEntries(
  fine.filter((one) => one.code).map((one) => [one.code, anchor(one.rings)]).toSorted(([a], [b]) => a.localeCompare(b)),
)
for (const [name, from, unit, more] of [
  ['world-110m.json', read('countries-110m.json'), 10, { anchors }],
  ['world-50m.json', fine, 50, {}],
]) {
  const shapes = from
    .map((one) => ({ code: one.code, box: box(one.rings), d: pathOf(one.rings, unit) }))
    .filter((one) => one.d)
  const text = `${JSON.stringify({ unit, ...more, shapes })}\n`
  writeFileSync(join(target, name), text)
  console.log(name, `나라 ${shapes.length}`, `${Math.round(text.length / 1024)} KB`)
}
