// 画像の置き場 (043:w1) の口を 合意した ER の表の上に作る。src/images/slot-store.js と同じ口。
// 画像は語に付くので、置き場の位置は «今その位置に出ている語» に読み替える。語を動かしても画像は付いて回る
import { isDateKey4 } from '../date-keys.js'
import { applyMark, slotDocId } from '../images/slot-docs.js'
import { pegIdOf } from './model.js'
import { collectionOf, loadPegs } from './store.js'
import { applyChanges, rowKey } from './tables.js'
import { toLegacySymbols } from './to-legacy.js'

/** 番号・カード 1 つ = 1 文書の写し。一覧はこれだけを読む (多くて 1,100 回ほど) */
export const SLOT_VIEWS = 'slot_views'
/** 端末やインスタンスの時計のずれを吸収する重なり。読み直しは無害 */
const PULL_OVERLAP_MS = 5 * 60 * 1000

const NUMBER_SLOTS = {
  person: ['w1', 'w1_2', 'wh3'],
  thing: ['w2', 'w2_2', 'wm3'],
}
const CARD_SLOTS = { person: ['P'], thing: ['O'], action: ['A'] }
const CARD_ID = /^(10|[2-9AJQK])([SHCD])$/
/** 置き場の ID (043 / 1212 / AS) ⇔ 今の記号の ID */
const symbolIdOfSlot = (id) => {
  const card = id.match(CARD_ID)
  if (card) return `card:${card[2]}${card[1]}`
  return isDateKey4(id) ? `date:${id}` : `num:${id}`
}
/**
 * 置き場の ID → 語を持ちうる peg。10 月の日付 (10dd) は移行で保管 (dec:10dd、archive) に入り、
 * 日付のカテゴリは dec:0dd に置く (model.js の dateKeys) ので両方を読む
 */
const pegIdsOfSlot = (id) => {
  const [kind, key] = symbolIdOfSlot(id).split(':')
  if (kind === 'card') return [pegIdOf('card', key)]
  if (kind === 'date' && key.startsWith('10'))
    return [pegIdOf('dec', `0${key.slice(2)}`), pegIdOf('dec', key)]
  return [pegIdOf('dec', key)]
}

/** 番号の 4 つ目以降の置き場は枠の名前のまま (wh4 / wm4 …。D-0264) */
const NUMBER_PREFIX = { person: 'wh', thing: 'wm' }
const numberSlotOf = (role, order) =>
  NUMBER_SLOTS[role]?.[order] ??
  (NUMBER_PREFIX[role] ? `${NUMBER_PREFIX[role]}${order + 1}` : undefined)

const byCreated = (a, b) =>
  String(a.created_at).localeCompare(String(b.created_at)) ||
  a.id.localeCompare(b.id)

/**
 * peg × カテゴリの割り当て → 画像の置き場の枠 (割り当て ID → w1 / w2_2 / P など)。
 * 旧の形の枠の順 (to-legacy.js の linksOf: 作った順、番号・日付の行動は物の側) と同じ決め方。
 * 画像の口 (/api/console) が位置で語を指すあいだの橋 (設計 peg-api-design.md の段 5 で消す)
 */
export function imageSlotsOf(t, pegId, category) {
  const roleOf = new Map(t.words.map((w) => [w.id, w.role]))
  const isCard = category === 'card'
  const counts = new Map()
  const rows = t.assignments
    .filter((a) => a.peg_id === pegId && a.category === category)
    .sort(byCreated)
  return new Map(
    rows.flatMap((a) => {
      const role = roleOf.get(a.word_id)
      const side = isCard
        ? role === 'object'
          ? 'thing'
          : role
        : role === 'person'
          ? 'person'
          : 'thing'
      const order = counts.get(side) ?? 0
      counts.set(side, order + 1)
      const slot = isCard
        ? CARD_SLOTS[side]?.[order]
        : numberSlotOf(side, order)
      return slot ? [[a.id, slot]] : []
    })
  )
}

/** 記号の結び付き → [{ slot, wordId }] (置き場のある位置だけ) */
function positionsOf(symbol) {
  const isCard = symbol.kind === 'card'
  return symbol.links.flatMap((link) => {
    const slot = isCard
      ? CARD_SLOTS[link.role]?.[link.order]
      : numberSlotOf(link.role, link.order)
    return slot ? [{ slot, wordId: link.wordId }] : []
  })
}

/** 画面が固定した word。その peg の assignment に残っているときだけ */
const pinnedHit = (t, wordId) =>
  t.assignments.some((a) => a.word_id === wordId) ? { wordId } : null

/** 置き場の ID の記号のうち、その位置に語があるもの (10 月は同じ ID の記号が 2 つありうる) */
function findPosition(symbols, id, position) {
  const symbolId = symbolIdOfSlot(id)
  return (
    symbols
      .filter((s) => s.id === symbolId)
      .flatMap(positionsOf)
      .find((p) => p.slot === position) ?? null
  )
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
    ...(word?.id ? { wordId: word.id } : {}),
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
    ...(choices.length ? { choices } : {}),
  }
}

/** 置き場の文書 → 語 1 つの画像の行 */
function rowsOf(doc, wordId) {
  const entries = [
    ...(doc.image ? [[doc.image, 'current']] : []),
    ...(doc.choices ?? []).map((image) => [image, 'choice']),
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
      redo_reason: doc.redo ? (doc.redo.reason ?? '') : null,
    },
  }
}

const indexBy = (rows, key) => new Map(rows.map((r) => [r[key], r]))

/** 記号 → 置き場の ID (番号 043・日付 1212 はそのまま、カード card:SA → AS) */
const slotIdOfSymbol = (symbol) => {
  const key = symbol.id.split(':')[1]
  return symbol.kind === 'card' ? `${key.slice(1)}${key.slice(0, 1)}` : key
}

/** 渡した表にある番号・日付・カードの置き場の文書 */
export function slotDocs(t) {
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
      .filter((s) => ['num', 'date', 'card'].includes(s.kind))
      .flatMap((symbol) => {
        const id = slotIdOfSymbol(symbol)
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

/** 置き場の文書を番号・カードごとの写しにまとめる。ids を渡すと、置き場が空になった分も作る */
export function slotViews(t, now, ids = []) {
  const empty = Object.fromEntries(ids.map((id) => [id, {}]))
  const grouped = Object.values(slotDocs(t)).reduce(
    (acc, doc) => ({ ...acc, [doc.id]: { ...acc[doc.id], [doc.slot]: doc } }),
    empty
  )
  return Object.entries(grouped).map(([id, slots]) => ({
    id,
    slots,
    updatedAt: now,
  }))
}

const refOf = (db, table, row) =>
  db.collection(collectionOf(table)).doc(rowKey(table, row))
const rowsWhere = async (db, get, table, field, values) =>
  (
    await Promise.all(
      Array.from({ length: Math.ceil(values.length / 30) }, (_, i) =>
        get(
          db
            .collection(collectionOf(table))
            .where(field, 'in', values.slice(i * 30, (i + 1) * 30))
        )
      )
    )
  ).flatMap((snap) => snap.docs.map((d) => d.data()))

/** 番号・日付・カードの peg (写しを持つもの) → 置き場の ID */
export function slotIdOfAssignment({ peg_id: pegId, category }) {
  const key = pegId.split(':')[1]
  if (category === 'number') return key
  // 日付のカテゴリの 10 月は dec:0dd に置く (model.js の dateKeys)。置き場の ID は 10dd
  if (category === 'date') return key.length === 3 ? `10${key.slice(1)}` : key
  if (category === 'archive') return key
  if (category === 'card') return `${key.slice(1)}${key.slice(0, 1)}`
  return null
}

/**
 * 写しを作り直すのに要る行を読み、作り直す口を返す。transaction の読みを先に済ませるので 2 段
 * @returns (changes, now) => 写しの配列
 */
export async function prepareSlotViews(db, get, ids) {
  const unique = [...new Set(ids.filter(Boolean))]
  if (!unique.length) return () => []
  const t = await loadPegs(db, [...new Set(unique.flatMap(pegIdsOfSlot))], get)
  const image_searches = await rowsWhere(
    db,
    get,
    'image_searches',
    'word_id',
    t.words.map((w) => w.id)
  )
  return (changes, now) =>
    slotViews(
      applyChanges({ ...t, image_searches, hex_details: [] }, changes),
      now,
      unique
    )
}

/**
 * derive を渡すと、画像を書くのと同じ transaction でほかの写しも直す (配信データの delivered.js)。
 * 渡し方は store.js の runOperation と同じ ({ db, get, after, changes } → [{ collection, id, data }])
 */
export function createTableSlotStore({ db, derive }) {
  let docs = null
  let pulledAt = null

  const docsOfViews = (snap) =>
    snap.docs.reduce((acc, d) => {
      const view = d.data()
      const kept = Object.fromEntries(
        Object.entries(acc).filter(([, doc]) => doc.id !== view.id)
      )
      const own = Object.values(view.slots).map((doc) => [
        slotDocId(view.id, doc.slot),
        doc,
      ])
      return { ...kept, ...Object.fromEntries(own) }
    }, docs ?? {})

  async function listSlots({ now }) {
    const col = db.collection(SLOT_VIEWS)
    if (!docs) {
      docs = docsOfViews(await col.get())
    } else {
      const from = new Date(
        Date.parse(pulledAt) - PULL_OVERLAP_MS
      ).toISOString()
      docs = docsOfViews(await col.where('updatedAt', '>', from).get())
    }
    pulledAt = now
    return docs
  }

  /**
   * wordId を渡すと、位置から探さずにその word へ書く (画面が開いた時点の word に固定する)。
   * 並びが変わっても別の word に書かない。その word がもう peg に無ければ no_word
   */
  async function update(id, slot, fn, { wordId } = {}) {
    // タグ違いの置き場 (w1#res) は無くなった。語が分かれたので位置だけで決まる
    const [position] = slot.split('#')
    return db.runTransaction(async (tx) => {
      const get = (query) => tx.get(query)
      const t = await loadPegs(db, pegIdsOfSlot(id), get)
      const hit = wordId
        ? pinnedHit(t, wordId)
        : findPosition(
            toLegacySymbols({ ...t, hex_details: [] }).symbols,
            id,
            position
          )
      if (!hit) return { error: 'no_word' }
      const rows = t.word_images.filter((r) => r.word_id === hit.wordId)
      const [search] = await rowsWhere(db, get, 'image_searches', 'word_id', [
        hit.wordId,
      ])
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
      const changes = [
        ...next.images.map((put) => ({ table: 'images', put })),
        ...next.word_images.map((put) => ({ table: 'word_images', put })),
        ...rows
          .filter((r) => !kept.has(r.image_hash))
          .map((remove) => ({ table: 'word_images', remove })),
        { table: 'image_searches', put: next.search },
      ]
      // 同じ語を使う他の番号の写しも作り直す
      const usedOn = await rowsWhere(db, get, 'assignments', 'word_id', [
        hit.wordId,
      ])
      const build = await prepareSlotViews(
        db,
        get,
        usedOn.map(slotIdOfAssignment)
      )
      const at = applied.doc.updatedAt ?? new Date().toISOString()
      const views = build(changes, at)
      // 写しの読みも書く前に済ませる (transaction は読み終えてから書く)
      const derived = derive
        ? await derive({ db, get, after: applyChanges(t, changes), changes })
        : []

      for (const change of changes) {
        const ref = refOf(db, change.table, change.put ?? change.remove)
        if (change.put) tx.set(ref, change.put)
        else tx.delete(ref)
      }
      for (const view of views)
        tx.set(db.collection(SLOT_VIEWS).doc(view.id), view)
      for (const doc of derived)
        tx.set(db.collection(doc.collection).doc(doc.id), doc.data)
      return applied
    })
  }

  return {
    listSlots,
    update,
    setMark: (mark, options) =>
      update(mark.id, mark.slot, (doc) => applyMark(doc, mark), options),
  }
}
