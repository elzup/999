// 今の保存の口が作った «記号 1 つ + 語» → 新しい表への変更 (to-legacy.js の逆向き)。純粋関数。
// 欄の位置は持たないので、並べ替えだけの保存は何も変えない (並びは代表 → 評価 → 登録順)
import { createHash } from 'node:crypto'
import { MARKS } from './model.js'
import { migrationWordId } from '../db4/ids.js'
import { byOrder } from './view.js'
import { legacySymbolId } from './to-legacy.js'

const TABLE_ROLE = { person: 'person', thing: 'object', action: 'action' }
const OCTOBER_DATE = /^10(0[1-9]|[12]\d|3[01])$/
const sha = (seed) => createHash('sha1').update(seed).digest('hex').slice(0, 12)

/** 今の記号の ID → (peg, category) */
export function targetOf(symbolId) {
  const [kind, key] = symbolId.split(':')
  if (kind === 'num') return { pegId: `dec:${key}`, category: 'number' }
  if (kind === 'date') {
    // 10 月は 001〜031 の peg。1001〜1031 の peg は保管にしか使わない
    const pegKey = OCTOBER_DATE.test(key) ? `0${key.slice(2)}` : key
    return { pegId: `dec:${pegKey}`, category: 'date' }
  }
  return { pegId: `${kind}:${key}`, category: kind }
}

const markCodes = (target) =>
  new Set(MARKS.filter((m) => m.target === target).map((m) => m.code))

/** 同じ行なら書かない (書き込みは課金されるので、変わった行だけ) */
function diffRows(table, before, after, keyOf) {
  const old = new Map(before.map((r) => [keyOf(r), r]))
  const kept = new Set(after.map(keyOf))
  const isSame = (a, b) =>
    a && Object.keys({ ...a, ...b }).every((k) => a[k] === b[k])
  return [
    ...after
      .filter((r) => !isSame(old.get(keyOf(r)), r))
      .map((put) => ({ table, put })),
    ...before
      .filter((r) => !kept.has(keyOf(r)))
      .map((remove) => ({ table, remove })),
  ]
}

/** 語 1 つ分の行。出典コードは work の ID にする (属性 g / i も work) */
function wordRow(t, legacyWord, id, role) {
  const code = legacyWord.source || legacyWord.attrs?.[0] || ''
  const work = code ? t.works.find((w) => w.code === code) : null
  if (code && !work) throw new Error(`works に無い出典: ${code}`)
  return { id, text: legacyWord.text, role, work_id: work?.id ?? null }
}

/**
 * 結び付きごとの語の ID と区分。新しい表の語は区分が 1 つなので、
 * 人の語を物の欄にも置いたときは、区分ごとの別の語にする
 */
function resolveWord(t, link, legacyWords, category) {
  const known = t.words.find((w) => w.id === link.wordId)
  // 番号・日付の物の側には行動の word も並ぶ (to-legacy.js の linksOf)。そこから戻ってきた行動の word は、
  // 物の別 word に分けずに行動のまま残す (分けるとカードと共有している word が 2 つに割れる)
  const keepsAction =
    category !== 'card' && link.role === 'thing' && known?.role === 'action'
  const role =
    link.role === 'hex'
      ? known?.role
      : keepsAction
        ? 'action'
        : TABLE_ROLE[link.role]
  if (!role) throw new Error(`区分が決まらない: ${link.wordId}`)
  const id =
    known && known.role !== role
      ? migrationWordId(`${link.wordId}|${role}`)
      : link.wordId
  const legacyWord = legacyWords[link.wordId]
  if (!legacyWord) throw new Error(`語が無い: ${link.wordId}`)
  return { id, row: wordRow(t, legacyWord, id, role), legacyWord }
}

function assignmentRow({ t, target, link, wordId, rank, previous, now }) {
  const old = previous.find((a) => a.word_id === wordId)
  return {
    id: old?.id ?? `a_${sha(`${target.pegId}|${target.category}|${wordId}`)}`,
    peg_id: target.pegId,
    category: target.category,
    word_id: wordId,
    kana: link.kana ?? '',
    rating: link.rating ?? null,
    rep_rank: rank,
    created_at: old?.created_at ?? now,
  }
}

/**
 * @param t       この peg の行と、関係する語・作品の行
 * @param symbol  保存の口が作った記号
 * @param words   記号が指す語 (ID 引き。source は出典コード)
 * @returns {Array} tables.js の applyChanges に渡す変更
 */
export function writeBack(t, { symbol, words, now }) {
  const target = targetOf(symbol.id)
  if (legacySymbolId(target.pegId, target.category) !== symbol.id)
    throw new Error(`この記号は書けない: ${symbol.id}`)
  const previous = t.assignments.filter(
    (a) => a.peg_id === target.pegId && a.category === target.category
  )
  const ranks = new Map(
    (symbol.rep?.picks ?? [])
      .filter((p) => p.wordId)
      .map((p, i) => [p.wordId, i + 1])
  )
  const actions =
    target.category === 'card'
      ? cardActions(t, previous, symbol, words)
      : { links: symbol.links, words }
  const resolved = actions.links.map((link) => {
    const word = resolveWord(t, link, actions.words, target.category)
    const row = assignmentRow({
      t,
      target,
      link,
      wordId: word.id,
      rank: ranks.get(link.wordId) ?? null,
      previous,
      now,
    })
    return { link, ...word, assignment: row }
  })

  const assignments = [
    ...new Map(resolved.map((r) => [r.assignment.id, r.assignment])).values(),
  ]
  const wordRows = [...new Map(resolved.map((r) => [r.id, r.row])).values()]
  const ids = new Set(wordRows.map((w) => w.id))
  const assignmentIds = new Set(previous.map((a) => a.id))
  const wordMarkCodes = markCodes('word')
  const linkMarkCodes = markCodes('assignment')

  return [
    ...diffRows(
      'words',
      t.words.filter((w) => ids.has(w.id)),
      wordRows,
      (w) => w.id
    ),
    ...diffRows('assignments', previous, assignments, (a) => a.id),
    ...diffRows(
      'word_marks',
      t.word_marks.filter((m) => ids.has(m.word_id)),
      resolved.flatMap((r) =>
        (r.legacyWord.labels ?? [])
          .filter((code) => wordMarkCodes.has(code))
          .map((mark) => ({ word_id: r.id, mark }))
      ),
      (m) => `${m.word_id}|${m.mark}`
    ),
    ...diffRows(
      'assignment_marks',
      t.assignment_marks.filter((m) => assignmentIds.has(m.assignment_id)),
      resolved.flatMap((r) =>
        (r.link.labels ?? [])
          .filter((code) => linkMarkCodes.has(code))
          .map((mark) => ({ assignment_id: r.assignment.id, mark }))
      ),
      (m) => `${m.assignment_id}|${m.mark}`
    ),
    ...repState(t, target, symbol),
  ]
}

function repState(t, target, symbol) {
  const row = t.peg_categories.find(
    (r) => r.peg_id === target.pegId && r.category === target.category
  )
  if (!row) throw new Error(`peg がこのカテゴリに無い: ${symbol.id}`)
  const next = {
    ...row,
    rep_confirmed: Boolean(symbol.rep?.confirmed),
    updated_at: symbol.updatedAt ?? row.updated_at ?? null,
    source: symbol.source ?? row.source ?? null,
  }
  const isSame = ['rep_confirmed', 'updated_at', 'source'].every(
    (key) => next[key] === (row[key] ?? null)
  )
  return isSame ? [] : [{ table: 'peg_categories', put: next }]
}

/**
 * カードの行動を語の結び付きにする。画面は行動の語を «,» でつないだ 1 つの欄として持つので、
 * 変わっていなければ元の語のまま。人の行動・物の行動の欄に書いた分は行動の語として足す
 */
function cardActions(t, previous, symbol, words) {
  const actionWords = new Map(
    t.words.filter((w) => w.role === 'action').map((w) => [w.id, w])
  )
  const old = previous.filter((a) => actionWords.has(a.word_id)).sort(byOrder)
  const joined = old.map((a) => actionWords.get(a.word_id).text).join(',')
  const isUntouched = (link) =>
    link.role === 'action' && words[link.wordId]?.text === joined
  const links = symbol.links.flatMap((link) =>
    isUntouched(link)
      ? old.map((a) => ({ wordId: a.word_id, role: 'action' }))
      : [link]
  )
  const acts = symbol.links
    .map((link) => link.act?.trim())
    .filter(Boolean)
    .map((text) => {
      const known = [...actionWords.values()].find((w) => w.text === text)
      return { id: known?.id ?? migrationWordId(`act|${text}`), text }
    })
  const isKept = symbol.links.some(isUntouched)
  const oldWords = Object.fromEntries(
    old.map((a) => [
      a.word_id,
      { text: actionWords.get(a.word_id).text, source: '' },
    ])
  )
  const keptOld = acts.length
    ? old.map((a) => ({ wordId: a.word_id, role: 'action' }))
    : []
  const added = [
    ...keptOld,
    ...acts.map((a) => ({ wordId: a.id, role: 'action' })),
  ].filter((link) => !links.some((l) => l.wordId === link.wordId))
  return {
    links: [...links, ...added],
    words: {
      ...oldWords,
      ...Object.fromEntries(
        acts.map((a) => [a.id, { text: a.text, source: '' }])
      ),
      ...words,
      // 欄が変わっていなければ、つないだ表記で語を書き換えない
      ...(isKept ? oldWords : {}),
    },
  }
}
