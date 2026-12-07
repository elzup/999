// 新しい表 → 今の形 (記号 / 語)。画面と API を変えずに読み先だけ移すための層 (convert.js の逆向き)。
// 欄の位置は保存しない。今の形の並び (枠の順) は登録順で決める。
// 代表・評価で並べ直すと、代表を選ぶたびに枠がずれ、押した語が別の位置へ動いて見える
// (代表 → 評価 → 登録順 の並びは新しい画面 (view.js の pegView) だけで使う)

const byCreated = (a, b) =>
  String(a.created_at).localeCompare(String(b.created_at)) ||
  a.id.localeCompare(b.id)

const LEGACY_ROLE = { person: 'person', object: 'thing', action: 'action' }
const ATTR_CODES = new Set(['g', 'i'])
const OCTOBER_PEG = /^0(0[1-9]|[12]\d|3[01])$/

/** (peg, category) → 今の記号の ID。時刻は今の形に置き場が無いので null */
export function legacySymbolId(pegId, category) {
  const [, key] = pegId.split(':')
  if (category === 'number') return `num:${key}`
  if (category === 'date')
    return `date:${OCTOBER_PEG.test(key) ? `10${key.slice(1)}` : key}`
  if (category === 'archive') return `date:${key}`
  if (category === 'card' || category === 'hex') return `${category}:${key}`
  return null
}

const groupBy = (rows, keyOf) =>
  rows.reduce((acc, row) => {
    const key = keyOf(row)
    const list = acc.get(key)
    if (list) list.push(row)
    else acc.set(key, [row])
    return acc
  }, new Map())

/** 表の語 → 今の語 (ID 引き。source は出典コード) */
export function toLegacyWords(t) {
  const works = new Map(t.works.map((w) => [w.id, w]))
  const images = new Map(t.images.map((i) => [i.hash, i.url]))
  const current = new Map(
    t.word_images
      .filter((r) => r.state === 'current')
      .map((r) => [r.word_id, images.get(r.image_hash)])
  )
  const marks = groupBy(t.word_marks, (m) => m.word_id)
  return Object.fromEntries(
    t.words.map((w) => {
      const code = works.get(w.work_id)?.code ?? ''
      const isAttr = ATTR_CODES.has(code)
      return [
        w.id,
        {
          id: w.id,
          text: w.text,
          source: isAttr ? '' : code,
          ...(isAttr ? { attrs: [code] } : {}),
          labels: (marks.get(w.id) ?? []).map((m) => m.mark),
          ...(current.has(w.id) ? { imageUrl: current.get(w.id) } : {}),
        },
      ]
    })
  )
}

/**
 * role ごとに並び順を振り直して、今の «結び付き» にする。
 * 同じ表記で出典だけ違う語 (カレン#ｺｰﾄﾞｷﾞｱｽ と カレン#ﾄﾘｯｶﾙ) は、よみが同じか片方が空なら、今の形では
 * 1 つの欄 (カレン#ｺｰﾄﾞｷﾞｱｽ#ﾄﾘｯｶﾙ) の語なので同じ順にする。別の順にすると欄が増え、
 * 3 つを超えた分が番号の文書 (slots) から落ちて、保存した語が編集画面から消える
 */
function linksOf(rows, symbolId, words, roles, marks) {
  const counts = new Map()
  const variantOrder = new Map()
  const isHex = symbolId.startsWith('hex:')
  return [...rows].sort(byCreated).map((a) => {
    const role = isHex ? 'hex' : LEGACY_ROLE[roles.get(a.word_id)]
    const word = words[a.word_id]
    const kana = a.kana ?? ''
    const variantKey = word.source ? `${role}|${word.text}` : null
    // よみが空の語 (出典だけ違う語を後から足した分) も同じ欄に寄せる。よみが違えば別の欄
    const sibling = variantKey
      ? (variantOrder.get(variantKey) ?? []).find(
          (v) => v.kana === kana || v.kana === '' || kana === ''
        )
      : undefined
    const isVariant = sibling !== undefined && !sibling.sources.has(word.source)
    const order = isVariant ? sibling.order : (counts.get(role) ?? 0)
    if (isVariant) {
      sibling.sources.add(word.source)
      if (sibling.kana === '') sibling.kana = kana
    } else {
      counts.set(role, order + 1)
      if (variantKey && sibling === undefined)
        variantOrder.set(variantKey, [
          ...(variantOrder.get(variantKey) ?? []),
          { order, kana, sources: new Set([word.source]) },
        ])
    }
    const labels = (marks.get(a.id) ?? []).map((m) => m.mark)
    const imageUrl = word.imageUrl
    return {
      wordId: a.word_id,
      role,
      order,
      ...(a.kana ? { kana: a.kana } : {}),
      ...(a.rating !== null ? { rating: a.rating } : {}),
      ...(labels.length ? { labels } : {}),
      ...(imageUrl ? { imageUrl } : {}),
    }
  })
}

/** @returns {{ symbols, words }} words は ID 引き (toNumberDoc / toCard / toFf の入力) */
export function toLegacySymbols(t, ids = []) {
  const words = toLegacyWords(t)
  const roles = new Map(t.words.map((w) => [w.id, w.role]))
  const marks = groupBy(t.assignment_marks, (m) => m.assignment_id)
  const states = new Map(
    t.peg_categories.map((r) => [`${r.peg_id}|${r.category}`, r])
  )
  const hex = new Map(t.hex_details.map((h) => [h.peg_id, h]))
  const byTarget = groupBy(t.assignments, (a) => `${a.peg_id}|${a.category}`)
  // 語を全部消した対象にも語を足せるように、指定された対象は割り当て 0 件でも作る
  const wanted = new Set(ids)
  // 語の無い番号も文書は出す (出さないと、配信データに焼いた古い語が画面に残る)。
  // 番号は全部、日付などは一度でも保存されたもの、ほかは指定されたもの
  for (const [target, state] of states) {
    const [pegId, category] = target.split('|')
    const id = legacySymbolId(pegId, category)
    const isRecorded = category === 'number' || Boolean(state.updated_at)
    if (id && !byTarget.has(target) && (isRecorded || wanted.has(id)))
      byTarget.set(target, [])
  }
  const symbols = [...byTarget].flatMap(([target, rows]) => {
    const [pegId, category] = target.split('|')
    const id = legacySymbolId(pegId, category)
    if (!id) return []
    const reps = rows
      .filter((a) => a.rep_rank !== null)
      .sort((a, b) => a.rep_rank - b.rep_rank)
    const state = states.get(target)
    const confirmed = Boolean(state?.rep_confirmed)
    const { peg_id: _peg, ...extras } = hex.get(pegId) ?? {}
    return [
      {
        id,
        kind: id.split(':')[0],
        links: linksOf(rows, id, words, roles, marks),
        kanaOnly: [],
        // 番号の文書は looseRatings があるときだけ評価を返すので、評価があれば空でも付ける
        ...(rows.some((a) => a.rating !== null) ? { looseRatings: [] } : {}),
        ...(state?.updated_at ? { updatedAt: state.updated_at } : {}),
        ...(state?.source ? { source: state.source } : {}),
        extras: category === 'hex' ? extras : {},
        ...(reps.length || confirmed
          ? {
              rep: {
                picks: reps.map((a) => ({ wordId: a.word_id })),
                confirmed,
              },
            }
          : {}),
      },
    ]
  })
  return { symbols, words }
}
