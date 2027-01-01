import type { NumberEntry } from '../data/schema'
import { checkReading, type ReadingTables } from './reading'

// 読みが怪しい (⚠) 語の一覧 (W-2, D-0307)。編集画面のカードの ⚠ と同じ判定 (checkReading) を
// 辞書の全部の語にかけ、読みルールで読んだ番号 (移す先) ごとにまとめる

export type ReadingWarn = {
  num: string
  /** 割り当ての ID (編集を開いたときにこの行を選ぶ) */
  id: string
  /** 人1 / 物2 (その番号の人・物のうち何番目か) */
  label: string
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

/** 割り当ての短い名前 (人1 / 物2)。人以外 (物・行動) はまとめて物で数える */
function labelsOf(entry: NumberEntry): Map<string, string> {
  const sideOf = (item: NumberEntry['items'][number]) =>
    item.word.role === 'person' ? '人' : '物'
  return new Map(
    entry.items.map((item, i) => {
      const side = sideOf(item)
      const order = entry.items
        .slice(0, i + 1)
        .filter((other) => sideOf(other) === side).length
      return [item.id, `${side}${order}`]
    })
  )
}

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
    const labels = labelsOf(entry)
    for (const cand of entry.items) {
      if (!cand.kana) continue
      const check = checkReading(tables, cand.kana, entry.num)
      if (check.status !== 'mismatch' && check.status !== 'unreadable') continue
      const read = check.status === 'mismatch' ? check.suggest[0] : ''
      const item: ReadingWarn = {
        num: entry.num,
        id: cand.id,
        label: labels.get(cand.id) ?? '',
        word: cand.word.text,
        kana: cand.kana,
        isDate,
      }
      groups.set(read, [...(groups.get(read) ?? []), item])
    }
  }
  return [...groups]
    .sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b)))
    .map(([read, items]) => ({ read: read || null, items }))
}
