// 新しい表を Firestore に置く口。表 1 つ = コレクション 1 つ、行 1 つ = 文書 1 つ。
// 移行の間は v5_ を付けて今のコレクションと並べる (今の形は書き換えない)
//
// db は Admin SDK の Firestore (テストでは同じ口の偽物)
import { applyChanges, KEYS, rowKey } from './tables.js'

export const PREFIX = 'v5_'
export const collectionOf = (table) => PREFIX + table
// Firestore の 1 回の書き込みは 500 件まで
const BATCH = 400
// 'in' 条件は 1 回 30 値まで
const IN_LIMIT = 30

const chunks = (list, size) =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) =>
    list.slice(i * size, (i + 1) * size)
  )
const refOf = (db, table, row) =>
  db.collection(collectionOf(table)).doc(rowKey(table, row))

/** 全部の行を書く (移行用)。同じ行は上書きなので、やり直せる。@returns 書いた件数 */
export async function writeAll(db, tables) {
  const rows = Object.entries(tables).flatMap(([table, list]) => {
    if (!KEYS[table]) throw new Error(`表の定義が無い: ${table}`)
    return list.map((row) => ({ table, row }))
  })
  for (const part of chunks(rows, BATCH)) {
    const batch = db.batch()
    for (const { table, row } of part) batch.set(refOf(db, table, row), row)
    await batch.commit()
  }
  return rows.length
}

const dataOf = (snap) => snap.docs.map((d) => d.data())

async function where(get, db, table, field, values) {
  const parts = await Promise.all(
    chunks([...new Set(values)], IN_LIMIT).map((part) =>
      get(db.collection(collectionOf(table)).where(field, 'in', part))
    )
  )
  return parts.flatMap(dataOf)
}

/**
 * 操作と読みに要る行だけを読む (指定した peg の割り当てと、その語の行)。
 * get は transaction の中なら tx.get、外なら query.get
 */
export async function loadPegs(
  db,
  pegIds,
  get = (query) => query.get(),
  extraWordIds = []
) {
  const pegs = await where(get, db, 'pegs', 'id', pegIds)
  const [peg_categories, assignments, bookmarks, category_roles] =
    await Promise.all([
      where(get, db, 'peg_categories', 'peg_id', pegIds),
      where(get, db, 'assignments', 'peg_id', pegIds),
      where(get, db, 'bookmarks', 'peg_id', pegIds),
      get(db.collection(collectionOf('category_roles'))).then(dataOf),
    ])
  const wordIds = [...assignments.map((a) => a.word_id), ...extraWordIds]
  const words = await where(get, db, 'words', 'id', wordIds)
  const [word_marks, assignment_marks, word_images] = await Promise.all([
    where(get, db, 'word_marks', 'word_id', wordIds),
    where(
      get,
      db,
      'assignment_marks',
      'assignment_id',
      assignments.map((a) => a.id)
    ),
    where(get, db, 'word_images', 'word_id', wordIds),
  ])
  const [images, works] = await Promise.all([
    where(
      get,
      db,
      'images',
      'hash',
      word_images.map((r) => r.image_hash)
    ),
    where(get, db, 'works', 'id', words.map((w) => w.work_id).filter(Boolean)),
  ])
  return {
    pegs,
    peg_categories,
    assignments,
    bookmarks,
    category_roles,
    words,
    word_marks,
    assignment_marks,
    word_images,
    images,
    works,
  }
}

/**
 * peg を読んで操作し、変更を同じ transaction で書く
 * @param operate (tables) => { changes } | { error }  (ops.js の関数を包んで渡す)
 */
export function runOperation(db, pegIds, operate, { wordId } = {}) {
  return db.runTransaction(async (tx) => {
    const get = (query) => tx.get(query)
    // 語の区分を変えるときは、その語を使う peg を全部読まないと区分の検査が漏れる
    const usedOn = wordId
      ? (await where(get, db, 'assignments', 'word_id', [wordId])).map(
          (a) => a.peg_id
        )
      : []
    const tables = await loadPegs(
      db,
      [...pegIds, ...usedOn],
      get,
      wordId ? [wordId] : []
    )
    const result = operate(tables)
    if (result.error) return result
    for (const change of result.changes) {
      const ref = refOf(db, change.table, change.put ?? change.remove)
      if (change.put) tx.set(ref, change.put)
      else tx.delete(ref)
    }
    return { ok: true, tables: applyChanges(tables, result.changes) }
  })
}
