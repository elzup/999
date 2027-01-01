// テスト用の番号の見え方 (GET /db/pegs の形) を短く作る
import type { NumberView } from '../lib/numberView'
import type { PegItem, PegRole } from '../lib/pegOps'

type ItemOver = {
  role?: PegRole
  work?: string | null
  rating?: number | null
  repRank?: number | null
}

/** 割り当て 1 つ。id は a_ + 表記 */
export const item = (
  text: string,
  kana: string,
  over: ItemOver = {}
): PegItem => ({
  id: `a_${text}`,
  word: {
    id: `w_${text}`,
    text,
    role: over.role ?? 'person',
    work: over.work ? { code: over.work, title: '', short: '' } : null,
    marks: [],
  },
  kana,
  rating: over.rating ?? null,
  repRank: over.repRank ?? null,
  imageUrl: null,
  marks: [],
})

export const viewOf = (
  num: string,
  items: PegItem[],
  repConfirmed = false
): NumberView => ({ num, repConfirmed, items })
