// 今のコードが読み書きする symbols / words / tags を、合意した ER の表から組み立てて見せる口。
// Firestore のうち、使っている操作 (doc / getAll / where / transaction) だけを持つ。
// 書き込みは transaction の終わりにまとめて表の行にする (記号と語は組で見ないと区分が決まらないため)
import {
  prepareSlotViews,
  SLOT_VIEWS,
  slotIdOfAssignment,
} from './slot-store.js'
import { collectionOf, loadPegs } from './store.js'
import { SNAPSHOTS, snapshotEntryOf, snapshotIdOf } from '../db4/snapshot.js'
import { applyChanges, rowKey } from './tables.js'
import { toLegacySymbols, toLegacyWords } from './to-legacy.js'
import { targetOf, writeBack } from './write-back.js'

const VIRTUAL = new Set(['symbols', 'words', 'tags'])
const ATTR_CODES = new Set(['g', 'i'])
const IN_LIMIT = 30

const chunks = (list, size) =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) =>
    list.slice(i * size, (i + 1) * size)
  )
const snapOf = (id, data, ref) => ({
  id,
  ref,
  exists: data !== undefined,
  data: () => data,
})
const queryResult = (name, entries) => ({
  docs: entries.map(([id, data]) => snapOf(id, data, { virtual: name, id })),
  empty: entries.length === 0,
})
const withoutId = ({ id: _id, ...rest }) => rest

async function rowsWhere(db, get, table, field, values) {
  const col = db.collection(collectionOf(table))
  const parts = await Promise.all(
    chunks([...new Set(values)], IN_LIMIT).map((part) =>
      get(col.where(field, 'in', part))
    )
  )
  return parts.flatMap((snap) => snap.docs.map((d) => d.data()))
}

const allRows = async (db, get, table) =>
  (await get(db.collection(collectionOf(table)))).docs.map((d) => d.data())

/** peg の行一式 + 作品の全行 (書くときに出典コードから作品を引くため) */
async function tablesFor(db, get, pegIds, wordIds = []) {
  const [t, works, hex_details] = await Promise.all([
    loadPegs(db, pegIds, get, wordIds),
    allRows(db, get, 'works'),
    rowsWhere(db, get, 'hex_details', 'peg_id', pegIds),
  ])
  return { ...t, works, hex_details }
}

async function readSymbols(db, get, ids) {
  const t = await tablesFor(
    db,
    get,
    ids.map((id) => targetOf(id).pegId)
  )
  const wanted = new Set(ids)
  return new Map(
    toLegacySymbols(t, ids)
      .symbols.filter((s) => wanted.has(s.id))
      .map((s) => [s.id, { ...withoutId(s), wordIds: wordIdsOf(s) }])
  )
}

const wordIdsOf = (symbol) => [...new Set(symbol.links.map((l) => l.wordId))]

const tagDoc = ({ code, title, short }) => ({ code, title, short })

/** 語の文書 (DB の形: 出典は sourceId、属性は attrs) */
async function readWords(db, get, ids) {
  if (!ids.length) return new Map()
  const [words, word_marks, word_images, works] = await Promise.all([
    rowsWhere(db, get, 'words', 'id', ids),
    rowsWhere(db, get, 'word_marks', 'word_id', ids),
    rowsWhere(db, get, 'word_images', 'word_id', ids),
    allRows(db, get, 'works'),
  ])
  const images = await rowsWhere(
    db,
    get,
    'images',
    'hash',
    word_images.map((r) => r.image_hash)
  )
  const built = toLegacyWords({
    words,
    word_marks,
    word_images,
    images,
    works,
  })
  const workOfCode = new Map(works.map((w) => [w.code, w.id]))
  return new Map(
    Object.values(built).map(({ id, source, ...rest }) => [
      id,
      { ...rest, ...(source ? { sourceId: workOfCode.get(source) } : {}) },
    ])
  )
}

async function pegsUsing(db, get, wordIds) {
  const rows = await rowsWhere(db, get, 'assignments', 'word_id', wordIds)
  return toLegacyIds(rows)
}

function toLegacyIds(assignments) {
  const t = { assignments, words: [] }
  return [...new Set(t.assignments.map((a) => `${a.peg_id}|${a.category}`))]
}

const READERS = {
  symbols: readSymbols,
  words: readWords,
  tags: async (db, get, ids) => {
    const works = await allRows(db, get, 'works')
    return new Map(
      works
        .filter((w) => ids.includes(w.id) && !ATTR_CODES.has(w.code))
        .map((w) => [w.id, tagDoc(w)])
    )
  },
}

/** 条件付きの読み。使っている条件だけを持つ */
const SYMBOL_TABLES = [
  'peg_categories',
  'assignments',
  'assignment_marks',
  'words',
  'word_marks',
  'word_images',
  'images',
  'works',
  'hex_details',
]
const SYMBOL_FILTERS = {
  kind: (symbol, value) => symbol.kind === value,
  updatedAt: (symbol, value) => (symbol.updatedAt ?? '') > value,
}

async function allSymbols(db, get, filter) {
  const keep = filter ? SYMBOL_FILTERS[filter.field] : () => true
  if (!keep) throw new Error(`symbols の条件に未対応: ${filter.field}`)
  const lists = await Promise.all(
    SYMBOL_TABLES.map((name) => allRows(db, get, name))
  )
  const t = Object.fromEntries(SYMBOL_TABLES.map((n, i) => [n, lists[i]]))
  return toLegacySymbols(t)
    .symbols.filter((s) => keep(s, filter?.value))
    .map((s) => [s.id, { ...withoutId(s), wordIds: wordIdsOf(s) }])
}

const QUERIES = {
  async tags(db, get, filter) {
    const works = await allRows(db, get, 'works')
    return works
      .filter((w) => !ATTR_CODES.has(w.code))
      .map((w) => [w.id, tagDoc(w)])
      .filter(([, doc]) => !filter || doc[filter.field] === filter.value)
  },
  async words(db, get, filter) {
    if (!filter) {
      const all = await allRows(db, get, 'words')
      return [
        ...(await readWords(
          db,
          get,
          all.map((w) => w.id)
        )),
      ]
    }
    if (filter.field !== 'text') throw new Error('words の条件は text だけ')
    const rows = await rowsWhere(db, get, 'words', 'text', filter.value)
    return [
      ...(await readWords(
        db,
        get,
        rows.map((w) => w.id)
      )),
    ]
  },
  async symbols(db, get, filter) {
    if (filter?.field !== 'wordIds') return allSymbols(db, get, filter)
    const targets = await pegsUsing(db, get, filter.value)
    const t = await tablesFor(
      db,
      get,
      targets.map((x) => x.split('|')[0])
    )
    const used = new Set(filter.value)
    return toLegacySymbols(t)
      .symbols.filter((s) => s.links.some((l) => used.has(l.wordId)))
      .map((s) => [s.id, { ...withoutId(s), wordIds: wordIdsOf(s) }])
  },
}

const virtualQuery = (name, filter) => ({
  virtual: name,
  filter,
  where: (field, _op, value) => virtualQuery(name, { field, value }),
  limit: () => virtualQuery(name, filter),
})

/**
 * @param db  Admin SDK の Firestore (合意した ER の表がある)
 * @param now 書き込み時刻を返す関数
 */
export function legacyStore(db, { now = () => new Date().toISOString() } = {}) {
  const directGet = (query) => query.get()

  const read = async (get, target) => {
    if (target.virtual && target.id === undefined)
      return queryResult(
        target.virtual,
        await QUERIES[target.virtual](db, get, target.filter)
      )
    if (target.virtual) {
      const found = await READERS[target.virtual](db, get, [target.id])
      return snapOf(target.id, found.get(target.id))
    }
    return get(target)
  }

  const readAll = async (get, refs) => {
    const byName = refs.reduce((acc, ref) => {
      if (ref.virtual)
        acc.set(ref.virtual, [...(acc.get(ref.virtual) ?? []), ref.id])
      return acc
    }, new Map())
    const found = new Map()
    for (const [name, ids] of byName)
      found.set(name, await READERS[name](db, get, ids))
    return Promise.all(
      refs.map((ref) =>
        ref.virtual
          ? snapOf(ref.id, found.get(ref.virtual).get(ref.id))
          : get(ref)
      )
    )
  }

  // 写し (snapshots) の文書への参照 → 文書 ID。書き込みを表から作り直した中身に差し替えるため
  const snapshotRefs = new WeakMap()
  const collection = (name) => {
    if (name === SNAPSHOTS) {
      const col = db.collection(name)
      const doc = (id) => {
        const ref = col.doc(id)
        snapshotRefs.set(ref, id)
        return ref
      }
      // 他の操作 (get / where) はそのまま通す
      return new Proxy(col, {
        get: (target, key) => {
          if (key === 'doc') return doc
          const value = target[key]
          return typeof value === 'function' ? value.bind(target) : value
        },
      })
    }
    if (!VIRTUAL.has(name)) return db.collection(name)
    const query = virtualQuery(name)
    const self = (target) => ({
      ...target,
      get: () => read(directGet, target),
      where: (field, _op, value) => self(virtualQuery(name, { field, value })),
      limit: () => self(target),
    })
    return {
      ...self(query),
      doc: (id) => {
        const ref = { virtual: name, id }
        return { ...ref, get: () => read(directGet, ref) }
      },
    }
  }

  return {
    collection,
    getAll: (...refs) => readAll(directGet, refs),
    batch: () => db.batch(),
    runTransaction: (fn) =>
      db.runTransaction(async (tx) => {
        const get = (query) => tx.get(query)
        const pending = []
        // そのまま通す書き込み (写し・meta) も最後まで溜める。表を読む前に書くと transaction が失敗する
        const direct = []
        const result = await fn({
          get: (target) => read(get, target),
          getAll: (...refs) => readAll(get, refs),
          set: (ref, data) =>
            ref.virtual
              ? pending.push({ name: ref.virtual, id: ref.id, data })
              : direct.push({ ref, data }),
          delete: (ref) =>
            ref.virtual
              ? pending.push({ name: ref.virtual, id: ref.id, data: null })
              : direct.push({ ref, data: null }),
        })
        const rebuilt = pending.length
          ? await flush(db, tx, pending, now())
          : new Map()
        for (const { ref, data } of direct) {
          if (data === null) {
            tx.delete(ref)
            continue
          }
          // 写しは画面が送った並びで作られている。表から読み直した並び (API が返す形) にそろえる。
          // ずれると画像の対象 (枠の名前) が API の文書と食い違い、画像の保存が «id/slot が不正» で落ちる
          const entries = rebuilt.get(snapshotRefs.get(ref))
          tx.set(
            ref,
            entries ? { ...data, docs: { ...data.docs, ...entries } } : data
          )
        }
        return result
      }),
  }
}

const workRow = (id, doc) => ({
  id,
  code: doc.code,
  title: doc.title ?? '',
  short: doc.short ?? '',
})

/** 溜めた記号・語・タグの書き込みを、表の行の変更にして書く (読みを先に全部済ませる) */
async function flush(db, tx, pending, at) {
  const get = (query) => tx.get(query)
  const of = (name) => pending.filter((p) => p.name === name)
  const symbols = of('symbols')
  if (of('symbols').some((p) => p.data === null))
    throw new Error('記号の削除は未対応')

  const written = new Map(of('words').map((p) => [p.id, p.data]))
  const newWorks = of('tags').map((p) => workRow(p.id, p.data))
  const linkIds = symbols.flatMap((p) => p.data.links.map((l) => l.wordId))
  const t = await tablesFor(
    db,
    get,
    symbols.map((p) => targetOf(p.id).pegId),
    [...linkIds, ...written.keys()]
  )
  const tables = { ...t, works: [...t.works, ...newWorks] }
  const codeOf = new Map(tables.works.map((w) => [w.id, w.code]))
  const words = {
    ...toLegacyWords(tables),
    ...Object.fromEntries(
      [...written]
        .filter(([, data]) => data)
        .map(([id, { sourceId, ...data }]) => [
          id,
          { ...data, id, source: sourceId ? codeOf.get(sourceId) : '' },
        ])
    ),
  }
  const removed = [...written].filter(([, data]) => !data).map(([id]) => id)
  const stillUsed = await rowsWhere(db, get, 'assignments', 'word_id', removed)

  const changes = symbols.flatMap((p) =>
    writeBack(tables, {
      symbol: { ...p.data, id: p.id },
      words,
      now: at,
    })
  )
  const gone = new Set(
    changes
      .filter((c) => c.table === 'assignments' && c.remove)
      .map((c) => c.remove.id)
  )
  const orphaned = removed.filter((id) =>
    stillUsed.filter((a) => a.word_id === id).every((a) => gone.has(a.id))
  )

  // 置き場の写し (読みなので、書く前に用意する)
  const buildViews = await prepareSlotViews(
    db,
    get,
    symbols.map((p) => {
      const { pegId, category } = targetOf(p.id)
      return slotIdOfAssignment({ peg_id: pegId, category })
    })
  )
  const views = buildViews(changes, at)

  for (const view of views) tx.set(db.collection(SLOT_VIEWS).doc(view.id), view)
  for (const row of newWorks)
    tx.set(db.collection(collectionOf('works')).doc(row.id), row)
  for (const change of changes) {
    const row = change.put ?? change.remove
    const ref = db
      .collection(collectionOf(change.table))
      .doc(rowKey(change.table, row))
    if (change.put) tx.set(ref, change.put)
    else tx.delete(ref)
  }
  for (const id of orphaned)
    tx.delete(db.collection(collectionOf('words')).doc(id))
  return snapshotEntries(applyChanges(tables, changes), symbols)
}

/** 書いた後の表から、書いた記号の写しの中身を作る。@returns Map<写しの ID, { key: 旧の形 }> */
function snapshotEntries(tables, symbols) {
  const ids = symbols.map((p) => p.id)
  const { symbols: built, words } = toLegacySymbols(tables, ids)
  const wanted = new Set(ids)
  const out = new Map()
  for (const symbol of built.filter((s) => wanted.has(s.id))) {
    const snapId = snapshotIdOf(symbol.id)
    const entry = snapId && snapshotEntryOf(symbol, words)
    if (!entry) continue
    out.set(snapId, { ...(out.get(snapId) ?? {}), [entry[0]]: entry[1] })
  }
  return out
}
