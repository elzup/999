import type { NumberEntry } from '../data/schema'
import type { ImageStoreState } from './imageStore'
import { MY_HEADS, MY_MONTHS } from './myCode'
import { buildCodeMap, pegFieldsOf, type CodeTile } from './myMap'
import { CENTURY_CODES, MONTH_CODES } from './weekday'
import type { LayoutCell, RenderedCell } from './yearMap'

// 曜日の YMコード (D-0305)。年頭のコードは年頭を 4 で割った余りだけで決まる (グレゴリオ暦は 400 年で
// 1 周する) ので、MYコードの 月 × 年頭 120 個が 余り × 月 の 48 個にまとまる
//
// 1・2 月は «前の年» で引く (ツェラーの公式と同じく 1・2 月を前の年の 13・14 月とみなす)。
// うるう日が年の最後に来るので、うるう年かの判断 (閏 −1) が要らなくなる。そのぶん 1・2 月の YM は
// 13・14 月の月コード (1・4 = 5・6 月と同じ) で持ち、MYコード (閏 −1 の方式) より 1 大きい。
// 1500〜2500 年の全日付で暦と一致することを ymCode.test.ts で確かめている

/** 余り。割り切れたときは 0 ではなく 4 にして、番号の先頭を 0 にしない (AQ-0058) */
export const YM_RESIDUES: readonly number[] = [1, 2, 3, 4]

export const residueOf = (head: number) => head % 4 || 4

/** その余りになる年頭 (15〜24 のうち)。詳細の見出しに添える */
export const headsOfResidue = (residue: number) =>
  MY_HEADS.filter((head) => residueOf(head) === residue)

export type YmCode = {
  residue: number
  month: number
  /** 年頭のコード + 月コード (mod 7)。1・2 月は 13・14 月の月コード。同じ余りの年頭ならどれでも同じ */
  code: number
}

/** 番号は 余り + 月の 2 桁 (403 = 余り 4 × 3 月) */
export const ymNumberOf = (residue: number, month: number) =>
  residue * 100 + month

const residueCode = (residue: number) =>
  CENTURY_CODES[headsOfResidue(residue)[0] * 100]

/** 1・2 月を前の年の 13・14 月とみなしたときの月コード (ツェラーの公式の月の項。5・6 月と同じ値) */
const SHIFTED_MONTH_CODES: Record<number, number> = { 1: 1, 2: 4 }

const ymMonthCode = (month: number) =>
  SHIFTED_MONTH_CODES[month] ?? MONTH_CODES[month]

/** YM で引く年。1・2 月は前の年 (2024 年 1 月 → 2023 年、2000 年 2 月 → 1999 年) */
export const ymYearOf = (year: number, month: number) =>
  month <= 2 ? year - 1 : year

/** 年足のコード (年足 + 年足 ÷ 4 の切り捨て、mod 7)。年コード (D3) の Z と同じ */
export const yearTailCodeOf = (tail: number) =>
  (tail + Math.floor(tail / 4)) % 7

export type YmWeekday = {
  /** YM で引く年 (1・2 月は前の年) */
  year: number
  ymNum: number
  ymCode: number
  /** YM で引く年の年足 (0〜99) とそのコード */
  tail: number
  tailCode: number
  dayCode: number
  /** 3 つを足して 7 で割った余り (日曜 = 0) */
  weekday: number
}

/** YM の 3 項 (YM + 年足 + 日) に分ける。1・2 月は年を 1 つ戻してから年頭・年足を読む */
export function ymWeekdayOf(
  year: number,
  month: number,
  day: number
): YmWeekday {
  const y = ymYearOf(year, month)
  const ymNum = ymNumberOf(residueOf(Math.floor(y / 100)), month)
  const ymCode = YM_BY_NUM.get(String(ymNum))?.code ?? 0
  const tail = y % 100
  const tailCode = yearTailCodeOf(tail)
  const dayCode = day % 7
  return {
    year: y,
    ymNum,
    ymCode,
    tail,
    tailCode,
    dayCode,
    weekday: (ymCode + tailCode + dayCode) % 7,
  }
}

/** 番号 → YMコード。番号の順 (余り → 月) */
export function buildYmCodes(): Map<number, YmCode> {
  return new Map(
    YM_RESIDUES.flatMap((residue) =>
      MY_MONTHS.map((month): [number, YmCode] => [
        ymNumberOf(residue, month),
        {
          residue,
          month,
          code: (residueCode(residue) + ymMonthCode(month)) % 7,
        },
      ])
    )
  )
}

const YM_BY_NUM = new Map(
  [...buildYmCodes()].map(([n, ym]): [string, YmCode] => [String(n), ym])
)

/** YMコードの番号の一覧 ("101" … "412")。番号の順 */
export const YM_LIST: readonly string[] = [...YM_BY_NUM.keys()]

export const ymCodeOf = (num: string): YmCode | undefined => YM_BY_NUM.get(num)

/**
 * 末尾の組 (MYコードと同じ分け方、D-0300)。番号を XYZ と見て、X (余り) がコードと同じなら up、
 * Z (月の一の位) がコードと同じなら down、それ以外はコード 0〜6。両方同じときは up
 */
export function classifyYm(num: string): string {
  const ym = YM_BY_NUM.get(num)
  if (!ym) return ''
  const code = String(ym.code)
  if (ym.residue === ym.code) return 'up'
  if (num.at(-1) === code) return 'down'
  return code
}

/** 絵を読む百の位。番号は全部 101〜412 の 3 桁なので日付の辞書は使わない */
export const YM_HUNDREDS: readonly number[] = YM_RESIDUES

const UP_DOWN = '#22c55e'

/**
 * YMマップの配置 (D-0306 Y-2 を 1・2 月を前の年で引く方式に合わせて組み直したもの)。横 6 × 縦 8。
 * up・0・down は年マップと同じ横詰めの帯。中の 30 枚は左 3 列に 5・4・1 (15 枚)、右 3 列に 6・3・2 (15 枚) で、
 * 空きマスもあふれも無い。1・2 月の値が変わって 3 の組が 4 → 6 枚になり、7×7 には入らなくなった。
 * 色は MYマップと同じ
 */
export const YM_MAP_LAYOUT: LayoutCell[] = [
  { label: 'up', x: 2, y: 2, w: 6, h: 1, color: UP_DOWN, strip: true },
  { label: '5-1', x: 2, y: 3, w: 3, h: 2, color: '#cd4c4c' },
  { label: '6-1', x: 5, y: 3, w: 3, h: 1, color: '#cd4cbb' },
  { label: '6-2', x: 5, y: 4, w: 2, h: 1, color: '#cd4cbb' },
  { label: '3-1', x: 7, y: 4, w: 1, h: 1, color: '#86cd4c' },
  { label: '5-2', x: 2, y: 5, w: 1, h: 1, color: '#cd4c4c' },
  { label: '4-1', x: 3, y: 5, w: 2, h: 1, color: '#a04bcd' },
  { label: '3-2', x: 5, y: 5, w: 3, h: 1, color: '#86cd4c' },
  { label: '4-2', x: 2, y: 6, w: 2, h: 1, color: '#a04bcd' },
  { label: '1-1', x: 4, y: 6, w: 1, h: 1, color: '#5b8def' },
  { label: '3-3', x: 5, y: 6, w: 2, h: 1, color: '#86cd4c' },
  { label: '2-1', x: 7, y: 6, w: 1, h: 1, color: '#4ecdc4' },
  { label: '1-2', x: 2, y: 7, w: 3, h: 1, color: '#5b8def' },
  { label: '2-2', x: 5, y: 7, w: 3, h: 1, color: '#4ecdc4' },
  { label: '0', x: 2, y: 8, w: 6, h: 1, color: '#ffbe3d', strip: true },
  { label: 'down', x: 2, y: 9, w: 6, h: 1, color: UP_DOWN, strip: true },
]

/** «up/dw あり / なし» を残すキー。YMコードと YMマップで共有する (片方で選ぶともう片方も揃う) */
export const YM_FLAT_KEY = 'ymMap.flat'

/** «up/dw なし» の組 (コード 0〜6 だけ) */
export const classifyYmFlat = (num: string) => String(ymCodeOf(num)?.code ?? '')

/**
 * «up/dw なし» の配置 (D-0313, U-1)。横 8 × 縦 7。0 を下の 1 行に置き、残りを左 (下から 1・4・5) と
 * 右 (下から 2・3・6) の 4 列に 2 行ずつ。段の中も下から詰めるので、空きは段の上の行の右に残る
 */
export const YM_MAP_FLAT_LAYOUT: LayoutCell[] = [
  { label: '5', x: 2, y: 2, w: 4, h: 2, color: '#cd4c4c', up: true },
  { label: '6', x: 6, y: 2, w: 4, h: 2, color: '#cd4cbb', up: true },
  { label: '4', x: 2, y: 4, w: 4, h: 2, color: '#a04bcd', up: true },
  { label: '3', x: 6, y: 4, w: 4, h: 2, color: '#86cd4c', up: true },
  { label: '1', x: 2, y: 6, w: 4, h: 2, color: '#5b8def', up: true },
  { label: '2', x: 6, y: 6, w: 4, h: 2, color: '#4ecdc4', up: true },
  { label: '0', x: 2, y: 8, w: 8, h: 1, color: '#ffbe3d' },
]

export type YmTile = YmCode & CodeTile

/** YMマップの 48 枚 (番号の順)。絵は番号の peg の代表 (無ければ 1 番手) */
export function buildYmTiles(
  numbers: readonly NumberEntry[],
  overrides: Readonly<Record<string, string>> = {},
  images?: ImageStoreState
): YmTile[] {
  const byNum = new Map(numbers.map((e) => [e.num, e]))
  return [...buildYmCodes()].map(([n, ym]) => ({
    ...ym,
    ...pegFieldsOf(String(n), byNum, overrides, images),
  }))
}

export function buildYmMap(
  tiles: readonly CodeTile[],
  layout: LayoutCell[] = YM_MAP_LAYOUT
): RenderedCell[] {
  return buildCodeMap(tiles, classifyYm, layout)
}

export function buildYmFlatMap(
  tiles: readonly CodeTile[],
  layout: LayoutCell[] = YM_MAP_FLAT_LAYOUT
): RenderedCell[] {
  return buildCodeMap(tiles, classifyYmFlat, layout)
}
