// 読む形の写し (snapshots)。アプリを開くたびに記号と語を全部 (約 3,500 回) 読まないため、
// 番号は 100 件ずつ 10 文書、日付とカードは 1 文書ずつに旧の形で持つ。保存のたびに同じ transaction で書き換える
import { withDerived } from '../firestore/derived.js'
import { toCard, toNumberDoc } from './to-legacy.js'

export const SNAPSHOTS = 'snapshots'
export const CARDS_SNAPSHOT = 'cards'
/** 10〜12 月の 92 日。番号の写しとは分け、番号の一覧に混ぜない */
export const DATES_SNAPSHOT = 'dates'
export const NUMBER_SNAPSHOTS = Array.from({ length: 10 }, (_, i) => `num_${i}`)

/** 最後に DB を書いた時刻を置く文書 */
export const CHANGE_DOC = { col: 'meta', id: 'dbChange' }

export const snapshotIdOf = (symbolId) =>
  symbolId.startsWith('num:')
    ? `num_${symbolId.slice('num:'.length, 'num:'.length + 1)}`
    : symbolId.startsWith('date:')
      ? DATES_SNAPSHOT
      : symbolId.startsWith('card:')
        ? CARDS_SNAPSHOT
        : null

/** 記号 1 つ → 写しに入れる (キー, 旧の形)。番号・日付・カードだけ */
export function snapshotEntryOf(symbol, wordsById) {
  if (symbol.kind === 'num' || symbol.kind === 'date') {
    const doc = withDerived(toNumberDoc(symbol, wordsById))
    return [doc.num, doc]
  }
  if (symbol.kind === 'card') {
    const card = toCard(symbol, wordsById)
    return [card.suit + card.rank, card]
  }
  return null
}
