// タグを付けるときの候補。番号とカードの編集画面で同じものを出す
import { useMemo } from 'preact/hooks'
import type { NumberEntry } from '../data/schema'
import { useNumberContext } from './numberContext'
import { collectNumberTags } from './tags'
import type { TagSuggestion } from './wordTags'

/** 配信データの番号で使われているタグを回数順に。numbers を渡さなければ文脈の番号を使う */
export function useKnownTags(numbers?: NumberEntry[] | null): TagSuggestion[] {
  const ctx = useNumberContext()
  const source = numbers ?? ctx?.numbers
  const names = ctx?.tagNames
  return useMemo(
    () =>
      source
        ? collectNumberTags(source).map(({ tag, count }) => ({
            tag,
            count,
            name: names?.[tag],
          }))
        : [],
    [source, names]
  )
}
