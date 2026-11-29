// 画像の置き場 (043:w1) の口を v5_ の表の上に作る。src/images/slot-store.js と同じ口。
// 画像は語に付くので、置き場の位置は «今その位置に出ている語» に読み替える。語を動かしても画像は付いて回る
import { applyMark, HISTORY_LIMIT, slotDocId } from '../images/slot-docs.js'
import { pegIdOf } from './model.js'
import { collectionOf, loadPegs } from './store.js'
import { rowKey } from './tables.js'
import { toLegacySymbols } from './to-legacy.js'

/** 一覧は全件の読み (約 12,000 回) なので、インスタンス内の写しをこの時間は使い回す */
const CACHE_MS = 10 * 60 * 1000

const NUMBER_SLOTS = {
  person: ['w1', 'w1_2', 'wh3'],
  thing: ['w2', 'w2_2', 'wm3'],
}
const CARD_SLOTS = { person: ['P'], thing: ['O'], action: ['A'] }
const CARD_ID = /^(10|[2-9AJQK])([SHCD])$/
const TABLES = [
  'peg_categories',
  'assignments',
  'words',
  'works',
  'word_marks',
  'assignment_marks',
  'word_images',
  'images',
  'image_searches',
]

/** 置き場の ID (043 / AS) ⇔ 今の記号の ID */
const symbolIdOfSlot = (id) => {
  const card = id.match(CARD_ID)
  return card ? `card:${card[2]}${card[1]}` : `num:${id}`
}
const pegIdOfSlot = (id) => {
  const [kind, key] = symbolIdOfSlot(id).split(':')
  return pegIdOf(kind === 'card' ? 'card' : 'dec', key)
}

/** 記号の結び付き → [{ slot, wordId }] (置き場のある位置だけ) */
function positionsOf(symbol) {
  const table = symbol.kind === 'card' ? CARD_SLOTS : NUMBER_SLOTS
  return symbol.links.flatMap((link) => {
    const slot = table[link.role]?.[link.order]
    return slot ? [{ slot, wordId: link.wordId }] : []
  })
}

const imageOfRow = (row) => ({
  url: row.url,
  hash: row.hash,
  ...(row.source_page ? { sourcePage: row.source_page } : {}),
  ...(row.source_image_url ? { sourceImageUrl: row.source_image_url } : {}),
  ...(row.original_url ? { originalUrl: row.original_url } : {}),
  ...(row.uploaded_at ? { uploadedAt: row.uploaded_at } : {}),
})

const rowOfImage = (image) => ({
  hash: image.hash,
  url: image.url,
  source_page: image.sourcePage ?? null,
  source_image_url: image.sourceImageUrl ?? null,
  original_url: image.originalUrl ?? null,
  uploaded_at: image.uploadedAt ?? null,
})

/** 語 1 つの画像の行 → 置き場の文書 */
function docOf({ id, slot, word, rows, images, search }) {
  const of = (state) =>
    rows
      .filter((r) => r.state === state)
      .map((r) => images.get(r.image_hash))
      .filter(Boolean)
      .map(imageOfRow)
  const [image = null] = of('current')
  const choices = of('choice')
  const redo = search?.redo_reason
  return {
    id,
    slot,
    image,
    keep: rows.some((r) => r.state === 'current' && r.locked),
    redo: redo === null || redo === undefined ? null : { reason: redo },
    candidate:
      search?.query || search?.rejected_urls?.length || image
        ? {
            word: word.text,
            ...(search?.query ? { query: search.query } : {}),
            ...(search?.status ? { status: search.status } : {}),
            ...(search?.rejected_urls?.length
              ? { rejectedUrls: search.rejected_urls }
              : {}),
          }
        : null,
    history: of('history'),
    ...(choices.length ? { choices } : {}),
  }
}

/** 置き場の文書 → 語 1 つの画像の行 */
function rowsOf(doc, wordId) {
  const entries = [
    ...(doc.image ? [[doc.image, 'current']] : []),
    ...(doc.choices ?? []).map((image) => [image, 'choice']),
    ...(doc.history ?? [])
      .slice(0, HISTORY_LIMIT)
      .map((image) => [image, 'history']),
  ]
  // 同じ画像は 1 行。先に並べた状態 (今の画像) を残す
  const byHash = new Map()
  for (const [image, state] of entries)
    if (!byHash.has(image.hash)) byHash.set(image.hash, { image, state })
  return {
    images: [...byHash.values()].map(({ image }) => rowOfImage(image)),
    word_images: [...byHash.values()].map(({ image, state }) => ({
      word_id: wordId,
      image_hash: image.hash,
      state,
      locked: state === 'current' && Boolean(doc.keep),
    })),
    search: {
      word_id: wordId,
      query: doc.candidate?.query ?? null,
      status: doc.candidate?.status ?? null,
      rejected_urls: doc.candidate?.rejectedUrls ?? [],
      redo_reason: doc.redo ? doc.redo.reason ?? '' : null,
    },
  }
}

const indexBy = (rows, key) => new Map(rows.map((r) => [r[key], r]))

/** 全部の置き場の文書 (表の全行から) */
function slotDocs(t) {
  const images = indexBy(t.images, 'hash')
  const words = indexBy(t.words, 'id')
  const searches = indexBy(t.image_searches, 'word_id')
  const byWord = t.word_images.reduce((acc, row) => {
    const list = acc.get(row.word_id)
    if (list) list.push(row)
    else acc.set(row.word_id, [row])
    return acc
  }, new Map())
  const symbols = toLegacySymbols({ ...t, hex_details: [] }).symbols
  return Object.fromEntries(
    symbols
      .filter((s) => s.kind === 'num' || s.kind === 'card')
      .flatMap((symbol) => {
        const key = symbol.id.split(':')[1]
        const id =
          symbol.kind === 'card' ? `${key.slice(1)}${key.slice(0, 1)}` : key
        return positionsOf(symbol).map(({ slot, wordId }) => [
          slotDocId(id, slot),
          docOf({
            id,
            slot,
            word: words.get(wordId),
            rows: byWord.get(wordId) ?? [],
            images,
            search: searches.get(wordId),
          }),
        ])
      })
      .filter(([, doc]) => doc.image || doc.candidate || doc.redo || doc.keep)
  )
}

const refOf = (db, table, row) =>
  db.collection(collectionOf(table)).doc(rowKey(table, row))
const rowsWhere = async (db, get, table, field, value) =>
  (
    await get(db.collection(collectionOf(table)).where(field, 'in', [value]))
  ).docs.map((d) => d.data())

export function createV5SlotStore({ db }) {
  let cache = null

  async function loadAll() {
    const lists = await Promise.all(
      TABLES.map(async (name) =>
        (
          await db.collection(collectionOf(name)).get()
        ).docs.map((d) => d.data())
      )
    )
    return Object.fromEntries(TABLES.map((name, i) => [name, lists[i]]))
  }

  async function listSlots({ now }) {
    const at = Date.parse(now)
    if (!cache || at - cache.at > CACHE_MS)
      cache = { at, docs: slotDocs(await loadAll()) }
    return cache.docs
  }

  async function update(id, slot, fn) {
    // タグ違いの置き場 (w1#res) は無くなった。語が分かれたので位置だけで決まる
    const [position] = slot.split('#')
    const result = await db.runTransaction(async (tx) => {
      const get = (query) => tx.get(query)
      const t = await loadPegs(db, [pegIdOfSlot(id)], get)
      const symbol = toLegacySymbols({ ...t, hex_details: [] }).symbols.find(
        (s) => s.id === symbolIdOfSlot(id)
      )
      const hit = symbol && positionsOf(symbol).find((p) => p.slot === position)
      if (!hit) return { error: 'no_word' }
      const rows = t.word_images.filter((r) => r.word_id === hit.wordId)
      const [search] = await rowsWhere(
        db,
        get,
        'image_searches',
        'word_id',
        hit.wordId
      )
      const before = docOf({
        id,
        slot,
        word: t.words.find((w) => w.id === hit.wordId),
        rows,
        images: indexBy(t.images, 'hash'),
        search,
      })
      const applied = fn(before)
      if (!applied.doc) return applied

      const next = rowsOf(applied.doc, hit.wordId)
      const kept = new Set(next.word_images.map((r) => r.image_hash))
      for (const row of next.images) tx.set(refOf(db, 'images', row), row)
      for (const row of next.word_images)
        tx.set(refOf(db, 'word_images', row), row)
      for (const row of rows.filter((r) => !kept.has(r.image_hash)))
        tx.delete(refOf(db, 'word_images', row))
      tx.set(refOf(db, 'image_searches', next.search), next.search)
      return applied
    })
    if (result.doc && cache)
      cache = {
        ...cache,
        docs: { ...cache.docs, [slotDocId(id, slot)]: result.doc },
      }
    return result
  }

  return {
    listSlots,
    update,
    setMark: (mark) =>
      update(mark.id, mark.slot, (doc) => applyMark(doc, mark)),
  }
}
