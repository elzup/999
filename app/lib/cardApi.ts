// カードの語の読み書き。番号と同じ汎用の口 (GET /db/pegs/:pegId, POST /db/ops) を使い、
// 読み直した見え方は保存キュー (pegQueue) に置く。一覧・テスト・番号の画面はそこから描き直す
// (サーバーは /db/ops と同じトランザクションで配信データも直すので、端末に上書きを残さない)
import type { CardEntry } from './cardView'
import { cardPegId } from './cardView'
import { detailOps, placeOps, type CardDraft, type PegItem } from './cardWords'
import { postOp } from './pegApi'
import type { DbOp, PegCategory } from './pegOps'
import { pegQueue } from './pegQueue'

export { cardPegId }

/** 読み直して保存キューに置き、割り当ての並びを返す */
export async function fetchPeg(
  pegId: string,
  category: PegCategory
): Promise<PegItem[]> {
  return (await pegQueue().load(pegId, category)).items
}

/**
 * word を書き換える操作を送ったあと、その word を出しているほかの peg (番号・日付) も読み直す。
 * word は番号と共有するので、番号の画面に古い表記・タグが残らないように
 */
async function reloadWordPegs(ops: DbOp[], skip: string) {
  const wordIds = new Set(
    ops.flatMap((op) => (op.op === 'word' ? [op.wordId] : []))
  )
  if (wordIds.size === 0) return
  const queue = pegQueue()
  const views = queue.viewsOf(queue.store.getState())
  const byCategory = new Map<PegCategory, string[]>()
  for (const [key, view] of Object.entries(views)) {
    const [pegId, category] = key.split('|') as [string, PegCategory]
    if (pegId === skip) continue
    if (!view.items.some((item) => wordIds.has(item.word.id))) continue
    byCategory.set(category, [...(byCategory.get(category) ?? []), pegId])
  }
  await Promise.all(
    [...byCategory].map(([category, ids]) => queue.loadMany(ids, category))
  )
}

async function sendAll(ops: DbOp[], token: string) {
  for (const op of ops) await postOp(op, token)
}

/** 操作を順に送り、読み直した中身を返す。途中で失敗したら例外 (そこまでは保存されている) */
export async function saveCard(
  c: Pick<CardEntry, 'suit' | 'rank'>,
  token: string,
  items: PegItem[],
  draft: CardDraft
): Promise<PegItem[]> {
  const pegId = cardPegId(c)
  await sendAll(placeOps(pegId, items, draft.rows), token)
  const placed = await fetchPeg(pegId, 'card')
  const rest = detailOps(pegId, placed, draft)
  await sendAll(rest, token)
  return rest.length ? fetchPeg(pegId, 'card') : placed
}

/**
 * 下書きに入れずその場で送る操作 (word の側・タグ・印)。word は番号と共有するので、番号の側も読み直す。
 * 順に送って読み直した中身を返す
 */
export async function sendCardOps(
  c: Pick<CardEntry, 'suit' | 'rank'>,
  token: string,
  ops: DbOp[]
): Promise<PegItem[]> {
  const pegId = cardPegId(c)
  await sendAll(ops, token)
  const [next] = await Promise.all([
    fetchPeg(pegId, 'card'),
    reloadWordPegs(ops, pegId),
  ])
  return next
}
