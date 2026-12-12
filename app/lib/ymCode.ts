import type { NumberEntry } from '../data/schema'
import type { ImageStoreState } from './imageStore'
import { MY_HEADS, MY_MONTHS } from './myCode'
import {
  MY_MAP_LAYOUT,
  buildCodeMap,
  pegFieldsOf,
  type CodeTile,
} from './myMap'
import { CENTURY_CODES, MONTH_CODES } from './weekday'
import type { LayoutCell, RenderedCell } from './yearMap'

// 曜日の YMコード (D-0305)。年頭のコードは年頭を 4 で割った余りだけで決まる (グレゴリオ暦は 400 年で
// 1 周する) ので、MYコードの 月 × 年頭 120 個が 余り × 月 の 48 個にまとまる

/** 余り。割り切れたときは 0 ではなく 4 にして、番号の先頭を 0 にしない (AQ-0058) */
export const YM_RESIDUES: readonly number[] = [1, 2, 3, 4]

export const residueOf = (head: number) => head % 4 || 4

/** その余りになる年頭 (15〜24 のうち)。詳細の見出しに添える */
export const headsOfResidue = (residue: number) =>
  MY_HEADS.filter((head) => residueOf(head) === residue)

export type YmCode = {
  residue: number
  month: number
  /** 年頭のコード + 月コード (mod 7)。同じ余りの年頭ならどれでも同じ */
  code: number
}

/** 番号は 余り + 月の 2 桁 (403 = 余り 4 × 3 月) */
export const ymNumberOf = (residue: number, month: number) =>
  residue * 100 + month

const residueCode = (residue: number) =>
  CENTURY_CODES[headsOfResidue(residue)[0] * 100]

/** 番号 → YMコード。番号の順 (余り → 月) */
export function buildYmCodes(): Map<number, YmCode> {
  return new Map(
    YM_RESIDUES.flatMap((residue) =>
      MY_MONTHS.map((month): [number, YmCode] => [
        ymNumberOf(residue, month),
        {
          residue,
          month,
          code: (residueCode(residue) + MONTH_CODES[month]) % 7,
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

/** YMマップの配置。MYマップの配置 (M-2) をそのまま流用する (D-0305) */
export const YM_MAP_LAYOUT: LayoutCell[] = MY_MAP_LAYOUT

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
