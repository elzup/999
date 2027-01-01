// トランプの札 1 枚 = peg (card:S9) 1 つ。中身は番号と同じ割り当ての並び (GET /db/pegs の items)。
// 語はタグ・印と分けたまま持つ (D-0367)。一覧・テストは役ごとの先頭 (代表 → 評価 → 登録順) を出す
import { RANKS, SUITS } from '../../src/card-rules.js'
import { pegKeyOf, type PegItem, type PegRole, type PegView } from './pegOps'

export type CardSuit = 'S' | 'H' | 'C' | 'D'

export type CardEntry = {
  suit: CardSuit
  rank: string
  repConfirmed: boolean
  items: PegItem[]
}

export const cardPegId = (c: Pick<CardEntry, 'suit' | 'rank'>) =>
  `card:${c.suit}${c.rank}`

/** 保存キューの見え方のキー */
export const cardKeyOf = (c: Pick<CardEntry, 'suit' | 'rank'>) =>
  pegKeyOf(cardPegId(c), 'card')

/** その役の先頭の候補。無ければ null */
export const cardTopOf = (c: CardEntry, role: PegRole): PegItem | null =>
  c.items.find((item) => item.word.role === role) ?? null

// 見え方が変わっていない札は同じ entry を返す (1 つ保存するたびに 52 枚を描き直さない)
const entries = new WeakMap<PegView, CardEntry>()
const empties = new Map<string, CardEntry>()

function entryOf(
  suit: CardSuit,
  rank: string,
  view: PegView | undefined
): CardEntry {
  const key = suit + rank
  const cache = view ? entries.get(view) : empties.get(key)
  if (cache) return cache
  const entry = {
    suit,
    rank,
    repConfirmed: view?.repConfirmed ?? false,
    items: view?.items ?? [],
  }
  if (view) entries.set(view, entry)
  else empties.set(key, entry)
  return entry
}

/** 52 枚 (スートの順 × A〜K)。DB に割り当てが無い札は items が空 */
export function cardsFromViews(views: Record<string, PegView>): CardEntry[] {
  return (SUITS as CardSuit[]).flatMap((suit) =>
    RANKS.map((rank) => entryOf(suit, rank, views[cardKeyOf({ suit, rank })]))
  )
}
