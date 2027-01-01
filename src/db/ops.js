// 新しい表への操作。表 (必要な行だけでよい) を受けて、変更の並びを返す純粋関数。
// 返り値は { changes } か { error }。書き込み側は changes を 1 transaction で当てる
import { RATINGS } from '../firestore/number-doc.js'
import { MARKS } from './model.js'
// 新しい語の ID は今の形 (w_ + 10 字) で出す。db-route は lib 越しにこれを使う
// (前は db-route が w_ + 16 進 12 字を作り、その語を指す記号が C8 で保存できなくなった)
export { issueWordId } from '../db4/ids.js'

const fail = (error) => ({ error })
const ok = (...changes) => ({ changes: changes.flat() })
const put = (table, row) => ({ table, put: row })
const remove = (table, row) => ({ table, remove: row })

const isMember = (t, pegId, category) =>
  t.peg_categories.some((r) => r.peg_id === pegId && r.category === category)
const isAllowed = (t, category, role) =>
  t.category_roles.some((r) => r.category === category && r.role === role)

/** peg とカテゴリに word を割り当てられるか (無理なら理由) */
function placeError(t, { pegId, category, word, exceptId }) {
  if (!isMember(t, pegId, category)) return 'peg がそのカテゴリに属さない'
  if (!isAllowed(t, category, word.role)) return 'そのカテゴリに使えない区分'
  const taken = t.assignments.some(
    (a) =>
      a.id !== exceptId &&
      a.peg_id === pegId &&
      a.category === category &&
      a.word_id === word.id
  )
  return taken ? '同じ語が割り当て済み' : null
}

/** 代表の順位を 1 から詰め直す (抜けた順位を残さない)。順位が変わる行だけ返す */
const compactReps = (rows) =>
  rows
    .filter((a) => a.rep_rank)
    .sort((a, b) => a.rep_rank - b.rep_rank)
    .flatMap((a, i) =>
      a.rep_rank === i + 1
        ? []
        : [put('assignments', { ...a, rep_rank: i + 1 })]
    )

const others = (t, target) =>
  t.assignments.filter(
    (a) =>
      a.id !== target.id &&
      a.peg_id === target.peg_id &&
      a.category === target.category
  )

/** word を割り当てる。word が無ければ newWord を作る */
export function addAssignment(
  t,
  { id, pegId, category, wordId, newWord, kana, now }
) {
  // 送り直し (前の送信が届いていた): 同じ ID の割り当てが同じ所にあれば何もしない
  const existing = t.assignments.find((a) => a.id === id)
  if (existing) {
    const wantedWord = wordId ?? newWord?.id
    return existing.peg_id === pegId &&
      existing.category === category &&
      existing.word_id === wantedWord
      ? ok()
      : fail('割り当ての ID が重なった')
  }
  // 新しい word の ID がもう在るのも送り直し (word だけ書けて割り当てがまだ、は起きないが、在るなら使う)
  const reused = newWord && t.words.find((w) => w.id === newWord.id)
  const created = newWord && !reused ? newWordRows(t, newWord) : null
  if (created?.error) return created
  const word = wordId
    ? t.words.find((w) => w.id === wordId)
    : (reused ?? created?.word)
  if (!word) return fail('語が無い')
  if (!wordId && !String(word.text ?? '').trim()) return fail('語が空')
  const error = placeError(t, { pegId, category, word })
  if (error) return fail(error)
  return ok(
    created ? created.changes : [],
    put('assignments', {
      id,
      peg_id: pegId,
      category,
      word_id: word.id,
      kana: kana ?? '',
      rating: null,
      rep_rank: null,
      created_at: now,
    })
  )
}

/**
 * 新しい word の行。タグは works の code (work)、印は word の印 (marks)。
 * 古い形 (work_id に works の id) も受ける
 */
function newWordRows(t, { id, text, role, work, work_id, marks = [] }) {
  const workRow = work ? t.works.find((w) => w.code === work) : null
  if (work && !workRow) return fail(`works に無いタグ: ${work}`)
  const error = markError(marks, 'word')
  if (error) return fail(error)
  const word = {
    id,
    text: String(text ?? '').trim(),
    role,
    work_id: workRow?.id ?? work_id ?? null,
  }
  return {
    word,
    changes: [
      put('words', word),
      ...marks.map((mark) => put('word_marks', { word_id: id, mark })),
    ],
  }
}

/** 割り当てを外す。語は消さない (画像や他の割り当てを失わないため) */
export function removeAssignment(t, { id }) {
  const target = t.assignments.find((a) => a.id === id)
  if (!target) return fail('割り当てが無い')
  return ok(
    remove('assignments', target),
    t.assignment_marks
      .filter((m) => m.assignment_id === id)
      .map((m) => remove('assignment_marks', m)),
    compactReps(others(t, target))
  )
}

const markCodes = (target) =>
  new Set(MARKS.filter((m) => m.target === target).map((m) => m.code))

/** 印を next の集合にする。足りない行を足し、外れた行を消す (変わらない行は書かない) */
function markChanges(table, owner, rows, next) {
  const current = new Set(rows.map((r) => r.mark))
  return [
    ...[...new Set(next)]
      .filter((mark) => !current.has(mark))
      .map((mark) => put(table, { ...owner, mark })),
    ...rows.filter((r) => !next.includes(r.mark)).map((r) => remove(table, r)),
  ]
}

/** 付けられない印 (その相手に付けない印・知らない印) があれば理由 */
function markError(marks, target) {
  if (marks === undefined) return null
  const allowed = markCodes(target)
  const wrong = marks.filter((m) => !allowed.has(m))
  return wrong.length ? `${target} に付けない印: ${wrong.join(' ')}` : null
}

/** assignment の よみ・評価・印 (語呂強引 x・連想 r。この peg の出方だけに効く) */
export function updateAssignment(t, { id, kana, rating, marks }) {
  const target = t.assignments.find((a) => a.id === id)
  if (!target) return fail('割り当てが無い')
  if (rating !== undefined && rating !== null && !RATINGS.includes(rating))
    return fail('評価の値が違う')
  const error = markError(marks, 'assignment')
  if (error) return fail(error)
  return ok(
    put('assignments', {
      ...target,
      ...(kana === undefined ? {} : { kana }),
      ...(rating === undefined ? {} : { rating }),
    }),
    marks === undefined
      ? []
      : markChanges(
          'assignment_marks',
          { assignment_id: id },
          t.assignment_marks.filter((m) => m.assignment_id === id),
          marks
        )
  )
}

/** 代表を順に指定する (並びが順位。指定しなかった割り当ては代表でなくなる) */
export function setReps(t, { pegId, category, ids, confirmed, now }) {
  const rows = t.assignments.filter(
    (a) => a.peg_id === pegId && a.category === category
  )
  if (new Set(ids).size !== ids.length) return fail('同じ代表が 2 回')
  if (ids.some((id) => !rows.some((a) => a.id === id)))
    return fail('この peg の割り当てではない')
  // 確定 (候補タブで «これでよい» と決めた) は peg × カテゴリの状態。渡さなければ変えない
  const state = t.peg_categories.find(
    (r) => r.peg_id === pegId && r.category === category
  )
  const stateChange =
    confirmed !== undefined &&
    state &&
    Boolean(state.rep_confirmed) !== confirmed
      ? [
          put('peg_categories', {
            ...state,
            rep_confirmed: confirmed,
            updated_at: now ?? state.updated_at,
          }),
        ]
      : []
  return ok(
    rows
      .map((a) => ({ a, rank: ids.indexOf(a.id) + 1 || null }))
      .filter(({ a, rank }) => (a.rep_rank ?? null) !== rank)
      .map(({ a, rank }) => put('assignments', { ...a, rep_rank: rank })),
    stateChange
  )
}

/**
 * word を書き換える: 表記・人 / 物 / 行動・タグ (work の code、無しは null)・印 (熟語 j・愛称 u・お気に入り f)。
 * word はそれを出すすべての peg で同じなので、ここでの変更はどの peg にも効く。
 * 渡さなかった欄は変えない。t には、その word を使うすべての割り当てと、指定した code の work が要る
 */
export function setWord(t, { wordId, text, role, work, marks }) {
  const word = t.words.find((w) => w.id === wordId)
  if (!word) return fail('word が無い')
  if (text !== undefined && !text.trim()) return fail('表記が空')
  if (role !== undefined) {
    const used = t.assignments.filter((a) => a.word_id === wordId)
    if (used.some((a) => !isAllowed(t, a.category, role)))
      return fail('割り当て先のカテゴリに使えない区分')
  }
  const workRow =
    work === undefined || work === null
      ? null
      : t.works.find((w) => w.code === work)
  if (work && !workRow) return fail(`works に無いタグ: ${work}`)
  const error = markError(marks, 'word')
  if (error) return fail(error)
  return ok(
    put('words', {
      ...word,
      ...(text === undefined ? {} : { text: text.trim() }),
      ...(role === undefined ? {} : { role }),
      ...(work === undefined ? {} : { work_id: workRow?.id ?? null }),
    }),
    marks === undefined
      ? []
      : markChanges(
          'word_marks',
          { word_id: wordId },
          t.word_marks.filter((m) => m.word_id === wordId),
          marks
        )
  )
}

/** 別の peg へ移す。よみと評価は付いて回り、代表の順位は外れる。画像は語にあるので何もしない */
export function moveAssignment(t, { id, toPegId, toCategory, newId }) {
  const target = t.assignments.find((a) => a.id === id)
  if (!target) return fail('割り当てが無い')
  const category = toCategory ?? target.category
  const word = t.words.find((w) => w.id === target.word_id)
  const error = placeError(t, { pegId: toPegId, category, word, exceptId: id })
  if (error) return fail(error)
  const marks = t.assignment_marks.filter((m) => m.assignment_id === id)
  return ok(
    remove('assignments', target),
    put('assignments', {
      ...target,
      id: newId,
      peg_id: toPegId,
      category,
      rep_rank: null,
    }),
    marks.flatMap((m) => [
      remove('assignment_marks', m),
      put('assignment_marks', { ...m, assignment_id: newId }),
    ]),
    compactReps(others(t, target))
  )
}

export function setBookmark(t, { pegId, on, now }) {
  if (!t.pegs.some((p) => p.id === pegId)) return fail('peg が無い')
  const current = (t.bookmarks ?? []).find((b) => b.peg_id === pegId)
  if (!on) return ok(current ? [remove('bookmarks', current)] : [])
  return ok(
    put(
      'bookmarks',
      current ?? { peg_id: pegId, created_at: now, last_viewed_at: now }
    )
  )
}
