import type { NumberEntry } from '../data/schema'
import { SLOTS } from './choice'
import { checkReading, type ReadingTables } from './reading'

// 読みが怪しい (⚠) 語の一覧 (W-2, D-0307)。編集画面のカードの ⚠ と同じ判定 (checkReading) を
// 辞書の全部の語にかけ、読みルールで読んだ番号 (移す先) ごとにまとめる

export type ReadingWarn = {
  num: string
  slot: string
  word: string
  kana: string
  /** 日付の辞書の語 (編集を日付の見出しで開く) */
  isDate: boolean
}

export type ReadingWarnGroup = {
  /** 読みルールで読んだ番号。表に無いかなを含んで読めないときは null */
  read: string | null
  items: ReadingWarn[]
}

/** 枠の短い名前 (wh1 → 人1、wm2 → 物2) */
export const slotLabelOf = (slot: string) =>
  `${slot.startsWith('wm') ? '物' : '人'}${slot.slice(-1)}`

/**
 * 番号と日付の辞書から ⚠ の語を集め、読みの番号の順にまとめる (読めないかなの組は最後)。
 * 日付の辞書のうち番号と同じ番号 (1〜10 月の 3 桁) は番号の peg と同じなので数えない
 */
export function buildReadingWarns(
  tables: ReadingTables,
  numbers: readonly NumberEntry[],
  dates: readonly NumberEntry[] = []
): ReadingWarnGroup[] {
  const known = new Set(numbers.map((entry) => entry.num))
  const entries = [
    ...numbers.map((entry) => ({ entry, isDate: false })),
    ...dates
      .filter((entry) => !known.has(entry.num))
      .map((entry) => ({ entry, isDate: true })),
  ]
  const groups = new Map<string, ReadingWarn[]>()
  for (const { entry, isDate } of entries) {
    for (const slot of SLOTS) {
      const word = entry[slot]
      const kana = entry[`${slot}k`]
      if (!word || !kana) continue
      const check = checkReading(tables, kana, entry.num)
      if (check.status !== 'mismatch' && check.status !== 'unreadable') continue
      const read = check.status === 'mismatch' ? check.suggest[0] : ''
      const item = { num: entry.num, slot, word, kana, isDate }
      groups.set(read, [...(groups.get(read) ?? []), item])
    }
  }
  return [...groups]
    .sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b)))
    .map(([read, items]) => ({ read: read || null, items }))
}
