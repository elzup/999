// 重なり図の並べ方 (D-0283: B-6・B-8・B-9 を切り替える) と、SVG に描く座標・パス・目盛り。
// 単位は SVG の viewBox の 1。«100 列» は実寸で描いて横スクロール、ほかは画面の幅いっぱいに伸び縮みする
import { GRID_CELLS, type OverlapCell } from './overlapMap'

export type LayoutId = 'wide' | 'fold' | 'tiles'

export const LAYOUT_OPTIONS: ReadonlyArray<{ id: LayoutId; label: string }> = [
  { id: 'wide', label: '100 列' },
  { id: 'fold', label: '縦 2 組' },
  { id: 'tiles', label: '10×10' },
]

type Margin = { l: number; t: number; r: number; b: number }

export type GridLayout = {
  id: LayoutId
  cols: number
  rows: number
  /** マスの幅・高さ */
  cw: number
  ch: number
  margin: Margin
  /** 10 列ごとに区切り線を引く (100 列あると 10 の位を数えられないため) */
  hasTens: boolean
  /** 縮めずに実寸で描き、横スクロールで見る。行の見出しは左端に固定する */
  isScrollX: boolean
  /** 番号 → [列, 行] */
  pos: (n: number) => readonly [number, number]
}

// 縦 2 組: 左に下 2 桁 00〜49、1 列あけて右に 50〜99
const FOLD_AT = 50
const FOLD_SHIFT = 14
// 10×10 を 3 枚ずつ。1 枚の幅は 10 マス + 隙間 1、高さは 見出し 1 + 10 マス + 隙間 1
const TILE_PER_ROW = 3
const TILE_SPAN = 11
const TILE_ROW_SPAN = 12

const rowOf = (n: number) => Math.floor(n / 100)

export const LAYOUTS: Record<LayoutId, GridLayout> = {
  // B-6 の 100 列。マスは黄金比の縦長 (1 : 1.618) にして、幅に収めずに横スクロールで見る (D-0286)
  wide: {
    id: 'wide',
    cols: 100,
    rows: 13,
    cw: 11,
    ch: 17.8,
    margin: { l: 30, t: 16, r: 8, b: 16 },
    hasTens: true,
    isScrollX: true,
    pos: (n) => [n % 100, rowOf(n)],
  },
  // B-8: 下 2 桁を縦に回し、00〜49 と 50〜99 を左右に並べる
  fold: {
    id: 'fold',
    cols: FOLD_SHIFT * 2 - 1,
    rows: FOLD_AT,
    cw: 10.5,
    ch: 10.5,
    margin: { l: 34, t: 16, r: 40, b: 4 },
    hasTens: false,
    isScrollX: false,
    pos: (n) => {
      const low = n % 100
      return low < FOLD_AT
        ? [rowOf(n), low]
        : [rowOf(n) + FOLD_SHIFT, low - FOLD_AT]
    },
  },
  // B-9: 百の位ごとの 10×10 を 3 枚ずつ並べる
  tiles: {
    id: 'tiles',
    cols: TILE_PER_ROW * TILE_SPAN - 1,
    rows: Math.ceil(13 / TILE_PER_ROW) * TILE_ROW_SPAN,
    cw: 10.5,
    ch: 10.5,
    margin: { l: 6, t: 4, r: 6, b: 4 },
    hasTens: false,
    isScrollX: false,
    pos: (n) => {
      const tile = rowOf(n)
      const low = n % 100
      return [
        (tile % TILE_PER_ROW) * TILE_SPAN + (low % 10),
        Math.floor(tile / TILE_PER_ROW) * TILE_ROW_SPAN +
          1 +
          Math.floor(low / 10),
      ]
    },
  },
}

export type Geometry = {
  layout: GridLayout
  width: number
  height: number
  x: (col: number) => number
  y: (row: number) => number
  /** viewBox 上の点 → 番号。マスの外なら null */
  numberAt: (px: number, py: number) => number | null
  /** 番号のマスの左上 */
  cornerOf: (n: number) => readonly [number, number]
}

const NUMBERS = Array.from({ length: GRID_CELLS }, (_, n) => n)
const spotKey = (col: number, row: number) => `${col},${row}`

export function geometryOf(layout: GridLayout): Geometry {
  const { margin, cw, ch } = layout
  const x = (col: number) => margin.l + col * cw
  const y = (row: number) => margin.t + row * ch
  const at = new Map(NUMBERS.map((n) => [spotKey(...layout.pos(n)), n]))
  return {
    layout,
    width: margin.l + layout.cols * cw + margin.r,
    height: margin.t + layout.rows * ch + margin.b,
    x,
    y,
    numberAt: (px, py) =>
      at.get(
        spotKey(
          Math.floor((px - margin.l) / cw),
          Math.floor((py - margin.t) / ch)
        )
      ) ?? null,
    cornerOf: (n) => {
      const [col, row] = layout.pos(n)
      return [x(col), y(row)]
    },
  }
}

// ---- パス ----

const inCategory = (cells: readonly OverlapCell[], code: string) =>
  cells.filter((cell) => cell.categories.includes(code)).map((cell) => cell.n)

/** 番号のマスを塗る四角の集まり。省略時は全部のマス (地) */
export function squaresPath(
  geo: Geometry,
  numbers: readonly number[] = NUMBERS
): string {
  const { cw, ch } = geo.layout
  return numbers
    .map((n) => {
      const [left, top] = geo.cornerOf(n)
      return `M${left} ${top}h${cw}v${ch}h${-cw}z`
    })
    .join('')
}

export const fillPath = (
  geo: Geometry,
  cells: readonly OverlapCell[],
  code: string
) => squaresPath(geo, inCategory(cells, code))

/** カテゴリの外周だけを結ぶ線。隣 (並べ方の上での上下左右) が同じカテゴリでない辺を引く */
export function edgePath(
  geo: Geometry,
  cells: readonly OverlapCell[],
  code: string
): string {
  const { layout } = geo
  const members = new Set(inCategory(cells, code))
  const occupied = new Set([...members].map((n) => spotKey(...layout.pos(n))))
  const isOutside = (col: number, row: number) =>
    !occupied.has(spotKey(col, row))
  return [...members]
    .map((n) => {
      const [col, row] = layout.pos(n)
      const [left, top] = geo.cornerOf(n)
      const right = left + layout.cw
      const bottom = top + layout.ch
      return [
        isOutside(col, row - 1) ? `M${left} ${top}H${right}` : '',
        isOutside(col, row + 1) ? `M${left} ${bottom}H${right}` : '',
        isOutside(col - 1, row) ? `M${left} ${top}V${bottom}` : '',
        isOutside(col + 1, row) ? `M${right} ${top}V${bottom}` : '',
      ].join('')
    })
    .join('')
}

/** 10 列ごとの区切り線 */
export function tensPath(geo: Geometry): string {
  if (!geo.layout.hasTens) return ''
  return Array.from({ length: 9 }, (_, i) => {
    const left = geo.x((i + 1) * 10)
    return `M${left} ${geo.y(0)}V${geo.y(geo.layout.rows)}`
  }).join('')
}

// ---- 印 (HEX・カード): マスを箱で塗る (D-0285) ----

export type Box = { x: number; y: number; width: number; height: number }
export type BoxPart = 'whole' | 'hex' | 'card'

/**
 * 印の箱。HEX とカードが同じマスにあるときは半分ずつ塗る。
 * 縦長のマスは上がカード・下が HEX、正方形のマスは左が HEX・右がカード (細長くならない向きに割る)
 */
export function markBoxOf(geo: Geometry, n: number, part: BoxPart): Box {
  const { cw, ch } = geo.layout
  const [x, y] = geo.cornerOf(n)
  if (part === 'whole') return { x, y, width: cw, height: ch }
  if (ch > cw) {
    return part === 'card'
      ? { x, y, width: cw, height: ch / 2 }
      : { x, y: y + ch / 2, width: cw, height: ch / 2 }
  }
  return part === 'hex'
    ? { x, y, width: cw / 2, height: ch }
    : { x: x + cw / 2, y, width: cw / 2, height: ch }
}

const boxPath = ({ x, y, width, height }: Box) =>
  `M${x} ${y}h${width}v${height}h${-width}z`

/** HEX・カード (主)・カード (副だけのマス) の 3 つの塗り */
export function markPaths(
  geo: Geometry,
  hexAt: ReadonlyMap<number, unknown>,
  cardAt: ReadonlyMap<number, ReadonlyArray<{ isSub?: boolean }>>
): { hex: string; cardMain: string; cardSub: string } {
  const hex = [...hexAt.keys()]
    .map((n) => boxPath(markBoxOf(geo, n, cardAt.has(n) ? 'hex' : 'whole')))
    .join('')
  const cardPath = (isMain: boolean) =>
    [...cardAt.entries()]
      .filter(([, marks]) => marks.some((m) => !m.isSub) === isMain)
      .map(([n]) => boxPath(markBoxOf(geo, n, hexAt.has(n) ? 'card' : 'whole')))
      .join('')
  return { hex, cardMain: cardPath(true), cardSub: cardPath(false) }
}

// ---- 目盛り ----

export type AxisLabel = {
  x: number
  y: number
  text: string
  anchor?: 'start' | 'middle' | 'end'
  /** 範囲の右端の印 (日付の 31・時刻の 59)。その範囲の色で出す */
  edge?: 'date' | 'time'
  /** 行の見出し。横スクロールの並べ方では左端に固定する */
  isRowHead?: boolean
}

const tens = (from: number, to: number) =>
  Array.from({ length: (to - from) / 10 }, (_, i) => from + i * 10)
const pad2 = (n: number) => String(n).padStart(2, '0')

function wideLabels({ x, y, layout }: Geometry): AxisLabel[] {
  const rows = Array.from(
    { length: 13 },
    (_, r): AxisLabel => ({
      x: layout.margin.l - 4,
      y: y(r) + layout.ch / 2 + 3,
      text: `${r}xx`,
      anchor: 'end',
      isRowHead: true,
    })
  )
  const cols = tens(0, 100).map(
    (c): AxisLabel => ({ x: x(c) + 1, y: layout.margin.t - 5, text: pad2(c) })
  )
  // 範囲の右端の印は格子の下の段に出す (格子の中の見出しと重ならないように)
  const below = y(13) + 11
  return [
    ...rows,
    ...cols,
    { x: x(32), y: below, text: '31', anchor: 'middle', edge: 'date' },
    { x: x(60), y: below, text: '59', anchor: 'middle', edge: 'time' },
  ]
}

function foldLabels({ x, y, layout }: Geometry): AxisLabel[] {
  const { cw, margin } = layout
  // 13 列に 9px の数字を全部置くと 10〜12 が詰まるので 1 つおき
  const heads = Array.from({ length: 7 }, (_, i) => i * 2).flatMap(
    (r): AxisLabel[] => [
      { x: x(r) + cw / 2, y: margin.t - 5, text: `${r}`, anchor: 'middle' },
      {
        x: x(r + FOLD_SHIFT) + cw / 2,
        y: margin.t - 5,
        text: `${r}`,
        anchor: 'middle',
      },
    ]
  )
  const left = tens(0, FOLD_AT).map(
    (c): AxisLabel => ({
      x: margin.l - 4,
      y: y(c) + 8,
      text: pad2(c),
      anchor: 'end',
    })
  )
  // 右の組の 60 は時刻の右端の印 59 と同じ高さに来るので出さない
  const right = tens(FOLD_AT, 100)
    .filter((c) => c !== 60)
    .map(
      (c): AxisLabel => ({
        x: x(layout.cols) + 4,
        y: y(c - FOLD_AT) + 8,
        text: `${c}`,
      })
    )
  return [
    ...heads,
    ...left,
    ...right,
    {
      x: margin.l - 26,
      y: y(32) + 3,
      text: '31',
      anchor: 'middle',
      edge: 'date',
    },
    {
      x: x(layout.cols) + 28,
      y: y(10) + 3,
      text: '59',
      anchor: 'middle',
      edge: 'time',
    },
  ]
}

function tileLabels({ x, y, layout }: Geometry): AxisLabel[] {
  return Array.from(
    { length: 13 },
    (_, r): AxisLabel => ({
      x: x((r % TILE_PER_ROW) * TILE_SPAN),
      y: y(Math.floor(r / TILE_PER_ROW) * TILE_ROW_SPAN) + layout.ch * 0.85,
      text: `${r}xx`,
    })
  )
}

export function axisLabels(geo: Geometry): AxisLabel[] {
  if (geo.layout.id === 'wide') return wideLabels(geo)
  if (geo.layout.id === 'fold') return foldLabels(geo)
  return tileLabels(geo)
}
