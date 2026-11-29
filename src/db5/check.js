// 新しい表の制約 (外部キー・一意・区分) と、元のデータが落ちていないかの検査
import { pegIdOfSymbol } from './convert.js'

const dup = (rows, keyOf) => {
  const seen = new Set()
  return rows.filter((r) => {
    const k = keyOf(r)
    const isDup = seen.has(k)
    seen.add(k)
    return isDup
  })
}

/** @returns {string[]} 制約の違反 (無ければ空) */
export function checkTables(t) {
  const ids = (rows, key = 'id') => new Set(rows.map((r) => r[key]))
  const pegs = ids(t.pegs)
  const words = new Map(t.words.map((w) => [w.id, w]))
  const works = ids(t.works)
  const images = ids(t.images, 'hash')
  const membership = new Set(
    t.peg_categories.map((r) => `${r.peg_id}|${r.category}`)
  )
  const allowed = new Set(
    t.category_roles.map((r) => `${r.category}|${r.role}`)
  )
  const assignments = ids(t.assignments)
  const errors = []
  const need = (ok, message) => {
    if (!ok) errors.push(message)
  }

  for (const name of ['pegs', 'works', 'words', 'assignments'])
    need(!dup(t[name], (r) => r.id).length, `${name}: ID が重複`)
  need(
    !dup(t.pegs, (p) => `${p.space}|${p.key}`).length,
    'pegs: (space, key) が重複'
  )
  for (const r of t.peg_categories)
    need(pegs.has(r.peg_id), `peg_categories: peg が無い ${r.peg_id}`)
  for (const w of t.words)
    need(
      w.work_id === null || works.has(w.work_id),
      `words: work が無い ${w.text}`
    )
  for (const a of t.assignments) {
    need(
      membership.has(`${a.peg_id}|${a.category}`),
      `assignments: ${a.peg_id} は ${a.category} に属さない`
    )
    const word = words.get(a.word_id)
    need(word, `assignments: word が無い ${a.word_id}`)
    if (word?.role)
      need(
        allowed.has(`${a.category}|${word.role}`),
        `assignments: ${a.category} に ${word.role} は使えない (${word.text})`
      )
  }
  need(
    !dup(t.assignments, (a) => `${a.peg_id}|${a.category}|${a.word_id}`).length,
    'assignments: 同じ語が 2 回'
  )
  need(
    !dup(
      t.assignments.filter((a) => a.rep_rank),
      (a) => `${a.peg_id}|${a.category}|${a.rep_rank}`
    ).length,
    'assignments: 代表の順位が重複'
  )
  for (const r of t.assignment_marks)
    need(assignments.has(r.assignment_id), 'assignment_marks: 割り当てが無い')
  for (const r of t.word_marks)
    need(words.has(r.word_id), 'word_marks: word が無い')
  for (const r of t.word_images)
    need(
      words.has(r.word_id) && images.has(r.image_hash),
      'word_images: 参照が無い'
    )
  need(
    !dup(
      t.word_images.filter((r) => r.state === 'current'),
      (r) => r.word_id
    ).length,
    'word_images: 今の画像が 2 枚'
  )
  for (const r of t.image_searches)
    need(words.has(r.word_id), 'image_searches: word が無い')
  return errors
}

/** 元の結び付き・評価・代表・画像が新しい表に残っているか。@returns {string[]} 落ちたもの */
export function checkCoverage(data, { tables: t, unresolved }) {
  const words = new Map(t.words.map((w) => [w.id, w]))
  const lost = []
  const onPeg = Map.groupBy(t.assignments, (a) => a.peg_id)
  const oldWords = new Map(data.words.map((w) => [w.docId, w]))
  for (const symbol of data.symbols) {
    const rows = onPeg.get(pegIdOfSymbol(symbol.docId)) ?? []
    for (const link of symbol.links ?? []) {
      const text = oldWords.get(link.wordId).text
      const hit = rows.find(
        (a) =>
          words.get(a.word_id).text === text &&
          a.kana === (link.kana ?? '') &&
          a.rating === (link.rating ?? null)
      )
      if (!hit) lost.push(`${symbol.docId} ${text} の割り当て`)
    }
    const picks = (symbol.rep?.picks ?? []).filter((p) => p.wordId)
    if (rows.filter((a) => a.rep_rank).length < picks.length)
      lost.push(`${symbol.docId} の代表`)
  }
  const kept = new Set(t.images.map((i) => i.url))
  const pending = new Set(
    unresolved
      .filter((u) => u.kind === '画像の語が決まらない')
      .map((u) => u.key)
  )
  for (const slot of data.imageSlots)
    for (const image of [
      slot.image,
      ...(slot.choices ?? []),
      ...(slot.history ?? []),
    ])
      if (image?.url && !kept.has(image.url) && !pending.has(slot.docId))
        lost.push(`${slot.docId} の画像`)
  return lost
}
