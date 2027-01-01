import type { NumberEntry } from '../data/schema'

/** タグ (works の code) 1 つと、それを付けた割り当ての数 */
export type NumberTagCount = { tag: string; count: number }

/** 番号の割り当てに付いたタグを数える (多い順、同数は code の順) */
export function collectNumberTags(numbers: NumberEntry[]): NumberTagCount[] {
  const counts = new Map<string, number>()
  for (const entry of numbers)
    for (const item of entry.items) {
      const tag = item.word.work?.code
      if (tag) counts.set(tag, (counts.get(tag) ?? 0) + 1)
    }
  return [...counts]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'ja'))
}
