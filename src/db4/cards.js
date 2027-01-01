// カードの読み取り (配信データと同じ形)。書き込みは /db/ops (src/db/ops.js) だけ
import { decodeWords, TAGS } from './tag-codec.js'
import { toCard } from './to-legacy.js'
import { SYMBOLS, WORDS } from './write-layer.js'

/** DB のカードを全部、配信データと同じ形で。読み取りは記号 52 + 語 */
export async function readCards(store) {
  const snap = await store.collection(SYMBOLS).where('kind', '==', 'card').get()
  const symbols = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
  const ids = [...new Set(symbols.flatMap((s) => s.wordIds ?? []))]
  const wordSnaps = ids.length
    ? await store.getAll(...ids.map((id) => store.collection(WORDS).doc(id)))
    : []
  const tags = (await store.collection(TAGS).get()).docs.map((d) => ({
    id: d.id,
    ...d.data(),
  }))
  const wordsById = Object.fromEntries(
    decodeWords(
      wordSnaps.filter((w) => w.exists).map((w) => ({ id: w.id, ...w.data() })),
      tags
    ).map((w) => [w.id, w])
  )
  return symbols.map((s) => toCard(s, wordsById))
}
