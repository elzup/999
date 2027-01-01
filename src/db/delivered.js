// 配信データ (/api/app/data) の語と割り当て。表から作る構造化した写し。
// タグと印は語の文字列につながず、別の欄で持つ (D-0367)。設計 .metarc/er/peg-api-design.md の段 4
//
// 写しは collection «delivered» の文書に分けて持つ (Firestore の 1 文書 1MiB に収めるため):
//   words_<n>       { words: { [wordId]: { text, role, work, marks, imageUrl } } }   (word の id で 4 つに分ける)
//   pegs_<category> { pegs: { [pegId]: { repConfirmed, items: [{ id, wordId, kana, rating, repRank, marks, imageSlot }] } } }
// word を書き換えると、その word を出すすべての peg に効く (peg ごとに語を埋め込まない)
import { imageSlotsOf } from './slot-store.js'
import { byOrder } from './view.js'

export const DELIVERED = 'delivered'
export const WORD_SHARDS = 4
export const CATEGORIES = ['number', 'date', 'time', 'hex', 'card']

/** word の id → 入れる文書。id の文字の和で分ける (決まった分け方なら何でもよい) */
export function wordShardOf(wordId) {
  let sum = 0
  for (const ch of String(wordId)) sum += ch.charCodeAt(0)
  return `words_${sum % WORD_SHARDS}`
}

export const pegShardOf = (category) => `pegs_${category}`

/** 画像の置き場 (043:w1) を持つカテゴリ。画面の画像の口はまだ位置で引くので、割り当てに位置を添える (段 5 で消す) */
const IMAGE_SLOT_CATEGORIES = new Set(['number', 'date', 'card'])

/** 配信する word 1 件。画像は word に付く (word_images の current) */
export function deliveredWord(t, word) {
  const work = t.works.find((w) => w.id === word.work_id)
  const image = t.word_images.find(
    (r) => r.word_id === word.id && r.state === 'current'
  )
  return {
    text: word.text,
    role: word.role,
    work: work ? work.code : null,
    marks: t.word_marks
      .filter((m) => m.word_id === word.id)
      .map((m) => m.mark)
      .sort(),
    imageUrl: image
      ? (t.images.find((i) => i.hash === image.image_hash)?.url ?? null)
      : null,
  }
}

/** 配信する peg 1 つ (1 カテゴリ)。並びは読む形 (view.js) と同じ */
export function deliveredPeg(t, pegId, category) {
  const state = t.peg_categories.find(
    (r) => r.peg_id === pegId && r.category === category
  )
  const slots = IMAGE_SLOT_CATEGORIES.has(category)
    ? imageSlotsOf(t, pegId, category)
    : new Map()
  const items = t.assignments
    .filter((a) => a.peg_id === pegId && a.category === category)
    .sort(byOrder)
    .map((a) => ({
      id: a.id,
      wordId: a.word_id,
      kana: a.kana,
      rating: a.rating ?? null,
      repRank: a.rep_rank ?? null,
      marks: t.assignment_marks
        .filter((m) => m.assignment_id === a.id)
        .map((m) => m.mark)
        .sort(),
      imageSlot: slots.get(a.id) ?? null,
    }))
  return { repConfirmed: Boolean(state?.rep_confirmed), items }
}

/** 表を全部読んだものから、写しの文書を全部作る ({ [docId]: data }) */
export function buildDelivered(t) {
  const docs = Object.fromEntries([
    ...Array.from({ length: WORD_SHARDS }, (_, i) => [
      `words_${i}`,
      { words: {} },
    ]),
    ...CATEGORIES.map((c) => [pegShardOf(c), { pegs: {} }]),
  ])
  for (const word of t.words)
    docs[wordShardOf(word.id)].words[word.id] = deliveredWord(t, word)
  for (const row of t.peg_categories) {
    const doc = docs[pegShardOf(row.category)]
    if (doc) doc.pegs[row.peg_id] = deliveredPeg(t, row.peg_id, row.category)
  }
  return docs
}

/**
 * 操作の後に直す文書と、その新しい中身。操作で読んだ peg と word の分だけ作り直す
 * (runOperation は word を書き換えるとき、その word を使う peg も全部読む)
 * @param current  { [docId]: data | null }  今の写し (読んだもの)。null は写しがまだ無い
 * @param after    操作後の表 (読んだ peg の分)
 * @param changes  行の変更 ([{ table, put } | { table, remove }])
 */
export function patchDelivered(current, after, changes) {
  const next = {}
  const docOf = (id) => {
    if (!(id in next)) {
      const cur = current[id]
      next[id] = cur ? structuredClone(cur) : null
    }
    return next[id]
  }
  for (const word of after.words) {
    const doc = docOf(wordShardOf(word.id))
    if (doc) doc.words[word.id] = deliveredWord(after, word)
  }
  for (const change of changes) {
    if (change.table !== 'words' || !change.remove) continue
    const doc = docOf(wordShardOf(change.remove.id))
    if (doc) delete doc.words[change.remove.id]
  }
  for (const row of after.peg_categories) {
    const doc = docOf(pegShardOf(row.category))
    if (doc)
      doc.pegs[row.peg_id] = deliveredPeg(after, row.peg_id, row.category)
  }
  // 写しがまだ無い文書は作らない (1 件だけの写しを全部とみなさないよう、作るのは buildDelivered だけ)
  return Object.fromEntries(
    Object.entries(next).filter(([, data]) => data !== null)
  )
}

/** 操作の後に読む写しの文書 (patchDelivered の current に渡す) */
export const deliveredDocIds = (after) => [
  ...new Set([
    ...after.words.map((w) => wordShardOf(w.id)),
    ...after.peg_categories.map((r) => pegShardOf(r.category)),
  ]),
]

/** 写しの文書を 1 つの配信データの形にまとめる */
export function mergeDelivered(docs) {
  const words = {}
  const pegs = Object.fromEntries(CATEGORIES.map((c) => [c, {}]))
  for (const [id, data] of Object.entries(docs)) {
    if (!data) continue
    if (id.startsWith('words_')) Object.assign(words, data.words)
    else if (id.startsWith('pegs_')) pegs[id.slice('pegs_'.length)] = data.pegs
  }
  return { words, pegs }
}

/** 写しの文書の id を全部 */
export const allDeliveredDocIds = () => [
  ...Array.from({ length: WORD_SHARDS }, (_, i) => `words_${i}`),
  ...CATEGORIES.map(pegShardOf),
]

/**
 * runOperation の derive に渡す。操作で読んだ word と peg の分だけ写しを直す (同じ transaction で)
 * @returns [{ collection, id, data }]
 */
export async function deriveDelivered({ db, get, after, changes }) {
  const current = Object.fromEntries(
    await Promise.all(
      deliveredDocIds(after).map(async (id) => {
        const snap = await get(db.collection(DELIVERED).doc(id))
        return [id, snap.exists ? snap.data() : null]
      })
    )
  )
  return Object.entries(patchDelivered(current, after, changes)).map(
    ([id, data]) => ({ collection: DELIVERED, id, data })
  )
}

/**
 * 写しを全部読む。まだ無ければ表を全部読んで作り、書いてから返す (初回だけ。表は数千行)
 * @returns { words, pegs }
 */
export async function readDelivered(db, readAllTables) {
  const ids = allDeliveredDocIds()
  const snaps = await Promise.all(
    ids.map((id) => db.collection(DELIVERED).doc(id).get())
  )
  if (snaps.every((s) => s.exists))
    return mergeDelivered(
      Object.fromEntries(snaps.map((s, i) => [ids[i], s.data()]))
    )
  const docs = buildDelivered(await readAllTables(db))
  const batch = db.batch()
  for (const [id, data] of Object.entries(docs))
    batch.set(db.collection(DELIVERED).doc(id), data)
  await batch.commit()
  return mergeDelivered(docs)
}
