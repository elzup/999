// 出典タグの名前 (works の code → { title, short })。アプリで直し、/api/app/data が配信データの上に重ねて返す

import { issueTagId } from '../db4/ids.js'

// 未確定の印。名前として出さない
const UNKNOWN_TITLE = '?'

/** 表示名の表。short_title → title の順で引く (generate-preview-data.js の tagNames と同じ) */
export function displayNamesOf(names) {
  return Object.fromEntries(
    Object.entries(names ?? {})
      .map(([tag, n]) => [
        tag,
        n.short || (n.title === UNKNOWN_TITLE ? '' : n.title),
      ])
      .filter(([, name]) => name)
  )
}

/**
 * 検索に使う正式名の表 (tag → title)。Mac の sync-tags.js が書く src/data/tags.json と同じ規則で、
 * title が空か ? のタグは載せない (略語のまま検索するほうがまし)
 */
export function searchNamesOf(names) {
  return Object.fromEntries(
    Object.entries(names ?? {})
      .map(([tag, n]) => [tag, n.title])
      .filter(([, title]) => title && title !== UNKNOWN_TITLE)
  )
}

/**
 * アプリから 1 タグの名前を直す (D-0174: スプレッドシートの代わり)。出典タグの表 tags (D-0176) を
 * コードで引いて title / short を書く。無いコードなら新しいタグを作る (語はタグの ID で指すので書き換えない)
 */
export async function saveTagName(db, tag, { title, short }, now) {
  const clean = (v) => String(v ?? '').trim()
  const code = clean(tag)
  const isValid =
    code &&
    code.length <= 40 &&
    clean(title).length <= 100 &&
    clean(short).length <= 40
  if (!isValid) return { error: 'invalid_tag' }
  const col = db.raw.collection('tags')
  return db.raw.runTransaction(async (tx) => {
    const found = await tx.get(col.where('code', '==', code).limit(1))
    const ref = found.empty ? col.doc(issueTagId()) : found.docs[0].ref
    const entry = { title: clean(title), short: clean(short) }
    tx.set(ref, { code, ...entry, updatedAt: now }, { merge: true })
    return { ok: true, tag: code, ...entry }
  })
}
