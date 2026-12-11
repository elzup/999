import type { NumberEntry } from '../data/schema'
import { candidateAt, resolveSlot, type Slot } from './choice'
import { buildMyCodes, type MyCode } from './myCode'
import { tileImageOf } from './yearMap'
import type { ImageStoreState } from './imageStore'

/** 1〜9 月の番号 (115〜924) の代表①を読む百の位。10〜12 月は日付の辞書の絵を使う */
export const MY_HUNDREDS: readonly number[] = Array.from(
  { length: 9 },
  (_, i) => i + 1
)

export type MyTile = MyCode & {
  /** MMYy の番号。1〜9 月は 999 の番号 (319)、10〜12 月は日付の 4 桁 (1115) */
  num: string
  entry: NumberEntry | null
  slot: Slot | null
  img?: string
  word?: string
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
  return [...buildMyCodes()].map(([n, my]) => {
    const num = String(n)
    const entry = byNum.get(num) ?? null
    if (!entry) return { ...my, num, entry: null, slot: null }
    const slot = resolveSlot(entry, overrides)
    const cand = candidateAt(entry, slot)
    const img = tileImageOf(num, cand, images)
    return { ...my, num, entry, slot, img, word: cand?.word }
  })
}
