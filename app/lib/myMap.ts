import type { NumberEntry } from '../data/schema'
import { candidateAt, resolveSlot, type Slot } from './choice'
import { buildMyCodes, classifyMy, type MyCode } from './myCode'
import {
  assignToLayout,
  tileImageOf,
  type LayoutCell,
  type MapTile,
  type RenderedCell,
} from './yearMap'
import type { ImageStoreState } from './imageStore'

/** 1〜9 月の番号 (115〜924) の代表①を読む百の位。10〜12 月は日付の辞書の絵を使う */
export const MY_HUNDREDS: readonly number[] = Array.from(
  { length: 9 },
  (_, i) => i + 1
)

const UP_DOWN = '#22c55e'

/**
 * MYマップの配置 (D-0303, M-2)。横 8 × 縦 14 に 120 枚ちょうど。
 * up・0・down は年マップと同じ横詰めの帯、左 4 列に 5・4・1、右 4 列に 6・3・2。
 * 色はユーザーが決めた MYマップの色 (年マップの色とは別)
 */
export const MY_MAP_LAYOUT: LayoutCell[] = [
  { label: 'up', x: 2, y: 2, w: 8, h: 1, color: UP_DOWN, strip: true },
  { label: '5', x: 2, y: 3, w: 4, h: 4, color: '#cd4c4c' },
  { label: '6', x: 6, y: 3, w: 4, h: 3, color: '#cd4cbb' },
  { label: '3-1', x: 6, y: 6, w: 4, h: 3, color: '#86cd4c' },
  { label: '4-1', x: 2, y: 7, w: 4, h: 3, color: '#a04bcd' },
  { label: '3-2', x: 6, y: 9, w: 1, h: 1, color: '#86cd4c' },
  { label: '2-1', x: 7, y: 9, w: 3, h: 1, color: '#4ecdc4' },
  { label: '4-2', x: 2, y: 10, w: 1, h: 1, color: '#a04bcd' },
  { label: '1-1', x: 3, y: 10, w: 3, h: 1, color: '#5b8def' },
  { label: '2-2', x: 6, y: 10, w: 4, h: 3, color: '#4ecdc4' },
  { label: '1-2', x: 2, y: 11, w: 4, h: 2, color: '#5b8def' },
  { label: '0-1', x: 2, y: 13, w: 8, h: 1, color: '#ffbe3d', strip: true },
  { label: '0-2', x: 2, y: 14, w: 8, h: 1, color: '#ffbe3d', strip: true },
  { label: 'down', x: 2, y: 15, w: 8, h: 1, color: UP_DOWN, strip: true },
]

/** 辞書の peg から引いた 1 枚分 (MYコード / YMコードで共通) */
export type PegFields = {
  num: string
  entry: NumberEntry | null
  slot: Slot | null
  img?: string
  word?: string
  /** 代表のよみ (記法のまま)。九九の下の句を代表から読むのに使う */
  kana?: string
}

/** 曜日のコード表の 1 枚。月 (うるう年の印) とコードを持つ */
export type CodeTile = PegFields & { month: number; code: number }

export type MyTile = MyCode & PegFields

/** 番号の peg の代表 (overrides、無ければ 1 番手) の絵と語 */
export function pegFieldsOf(
  num: string,
  byNum: ReadonlyMap<string, NumberEntry>,
  overrides: Readonly<Record<string, string>>,
  images?: ImageStoreState
): PegFields {
  const entry = byNum.get(num) ?? null
  if (!entry) return { num, entry: null, slot: null }
  const slot = resolveSlot(entry, overrides)
  const cand = candidateAt(entry, slot)
  const img = tileImageOf(num, cand, images)
  return { num, entry, slot, img, word: cand?.word, kana: cand?.kana }
}

/**
 * MYマップの 120 枚 (月の順、同じ月は年頭の順)。絵は 1〜9 月が番号の辞書、10〜12 月が日付の辞書の
 * その番号の peg から引く (どちらも代表、無ければ 1 番手)
 */
export function buildMyTiles(
  numbers: readonly NumberEntry[],
  dates: readonly NumberEntry[],
  overrides: Readonly<Record<string, string>> = {},
  images?: ImageStoreState
): MyTile[] {
  const byNum = new Map([...numbers, ...dates].map((e) => [e.num, e]))
  return [...buildMyCodes()].map(([n, my]) => ({
    ...my,
    ...pegFieldsOf(String(n), byNum, overrides, images),
  }))
}

/** コード表の地図のマス。番号は 3〜4 桁のまま出す (年マップの下 2 桁とは違う) */
export const mapTileOf = (tile: CodeTile): MapTile => ({
  xy: tile.num,
  z: String(tile.code),
  num: tile.num,
  slot: tile.slot,
  img: tile.img,
  word: tile.word,
})

/** 枚を組 (up / down / 0〜6) ごとに、渡された並びのまま区画へ割り当てる */
export function buildCodeMap(
  tiles: readonly CodeTile[],
  classify: (num: string) => string,
  layout: LayoutCell[]
): RenderedCell[] {
  return assignToLayout(layout, (group) =>
    tiles.filter((tile) => classify(tile.num) === group).map(mapTileOf)
  )
}

/** 120 枚を MYコードの組ごとに、番号の並び (月 → 年頭) のまま区画へ割り当てる */
export function buildMyMap(
  tiles: readonly CodeTile[],
  layout: LayoutCell[] = MY_MAP_LAYOUT
): RenderedCell[] {
  return buildCodeMap(tiles, classifyMy, layout)
}
