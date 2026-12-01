// 今の本番 (symbols / words / tags / imageSlots) → 合意した ER の表。純粋関数で、DB には触らない。
// 決められないものは捨てずに unresolved に積む (人が見てから決める)
import { createHash } from 'node:crypto'
import {
  allPegs,
  CATEGORIES,
  CATEGORY_ROLES,
  MARKS,
  pegIdOf,
  ROLES,
} from './model.js'
import { migrationWordId } from '../db4/ids.js'

const ROLE_OF = { person: 'person', thing: 'object', action: 'action' }
const ATTR_WORKS = [
  { id: 't_concept', code: 'g', title: '概念', short: '概念' },
  { id: 't_family', code: 'i', title: '身内', short: '身内' },
]
// ユーザーが決めた扱い (2026-11-29): 589 チャクチは作品を残す。632 むには身内と作品の別の word
/** 概念・身内の作品。同じコードのタグがもうあれば、それを使う (2 つ作らない) */
const attrWorksOf = (tags) =>
  ATTR_WORKS.map((work) => {
    const tag = tags.find((t) => t.code === work.code)
    return tag ? { ...work, id: tag.docId } : work
  })

const SPLIT_BY_PEG = { 'dec:632': 'むに' }

const ORDER_BASE = Date.parse('2026-01-01T00:00:00.000Z')
const sha = (seed) => createHash('sha1').update(seed).digest('hex').slice(0, 12)
const assignmentId = (pegId, category, wordId) =>
  `a_${sha(`${pegId}|${category}|${wordId}`)}`

export function pegIdOfSymbol(symbolId) {
  const [kind, key] = symbolId.split(':')
  if (kind === 'num' || kind === 'date') return pegIdOf('dec', key)
  return pegIdOf(kind === 'card' ? 'card' : 'hex', key)
}

const categoryOfSymbol = (symbolId) => {
  const [kind, key] = symbolId.split(':')
  if (kind === 'num') return 'number'
  if (kind === 'date') return key.startsWith('10') ? 'archive' : 'date'
  return kind
}

/** 語の出典 (work)。作品と属性 (概念 g / 身内 i) の両方があれば作品を残し、衝突として返す */
function workOf(word, attrIds) {
  const attrs = (word.attrs ?? []).filter((a) => a === 'g' || a === 'i')
  if (word.sourceId) return { workId: word.sourceId, dropped: attrs }
  return {
    workId: attrs[0] ? attrIds[attrs[0]] : null,
    dropped: attrs.slice(1),
  }
}

function buildWords(data) {
  const { symbols, words } = data
  const oldById = new Map(words.map((w) => [w.docId, w]))
  const attrIds = Object.fromEntries(
    attrWorksOf(data.tags ?? []).map((w) => [w.code, w.id])
  )
  const made = new Map() // `${oldId}|${role}|${variant}` → word
  const unresolved = []

  const wordFor = (oldId, role, variant = '') => {
    const key = `${oldId}|${role}|${variant}`
    if (made.has(key)) return made.get(key)
    const old = oldById.get(oldId)
    const taken = [...made.values()].some((w) => w.id === oldId)
    const id = taken ? migrationWordId(key) : oldId
    const { workId, dropped } = workOf(old, attrIds)
    const word = {
      id,
      text: old.text,
      role,
      work_id: variant === 'family' ? attrIds.i : workId,
      from: oldId,
    }
    const isSettled = old.text === 'チャクチ' || old.text === 'むに'
    if (dropped.length && !isSettled)
      unresolved.push({
        kind: '作品と属性の両方',
        word: old.text,
        kept: workId,
        dropped,
      })
    made.set(key, word)
    return word
  }

  return { wordFor, made, unresolved, oldById }
}

/** 番号・日付・カードで使われている role (1 つに決まる語だけ)。FF の語はこれを引き継ぐ */
function roleHints(data) {
  const roles = new Map()
  for (const symbol of data.symbols)
    for (const link of symbol.links ?? []) {
      const role = ROLE_OF[link.role]
      if (role)
        roles.set(link.wordId, (roles.get(link.wordId) ?? new Set()).add(role))
    }
  return new Map(
    [...roles]
      .filter(([, set]) => set.size === 1)
      .map(([id, set]) => [id, [...set][0]])
  )
}

const bare = (s) =>
  String(s ?? '')
    .normalize('NFC')
    .replace(/\s+-\w+/g, '')
    .trim()

/**
 * 文字列で持っている代表・評価 ({ k, w }) が、この記号のどの結び付きを指すか。
 * 表記 (本体 + 出典か属性) とかなが同じもの。同じものが 2 つ (人と物) なら先の方
 */
function linkOfText(symbol, value, ctx, codeOf) {
  const notations = (old) => {
    const codes = [codeOf.get(old.sourceId), ...(old.attrs ?? [])].filter(
      Boolean
    )
    return codes.length ? codes.map((c) => `${old.text}#${c}`) : [old.text]
  }
  return (symbol.links ?? []).find(
    (link) =>
      bare(link.kana) === bare(value.k) &&
      notations(ctx.oldById.get(link.wordId)).map(bare).includes(bare(value.w))
  )
}

function buildAssignments(data, ctx) {
  const codeOf = new Map((data.tags ?? []).map((t) => [t.docId, t.code]))
  const hints = roleHints(data)
  const assignments = []
  const assignmentMarks = []
  const pegCategoryState = new Map()
  const unresolved = []

  for (const symbol of data.symbols) {
    const pegId = pegIdOfSymbol(symbol.docId)
    const category = categoryOfSymbol(symbol.docId)
    const picks = (symbol.rep?.picks ?? []).map((pick) => {
      if (pick.wordId) return pick
      const hit = linkOfText(symbol, pick, ctx, codeOf)
      return hit ? { wordId: hit.wordId } : pick
    })
    // 指す先のある評価は割り当てに移し、無いものは一覧に残す
    const loose = (symbol.looseRatings ?? []).map((value) => ({
      value,
      wordId: linkOfText(symbol, value, ctx, codeOf)?.wordId,
    }))
    pegCategoryState.set(`${pegId}|${category}`, {
      rep_confirmed: Boolean(symbol.rep?.confirmed),
      updated_at: symbol.updatedAt ?? null,
      source: symbol.source ?? null,
    })

    for (const link of symbol.links ?? []) {
      const old = ctx.oldById.get(link.wordId)
      // FF の語は、他で使われていれば同じ role。どこにも無ければ未決定
      const role =
        ROLE_OF[link.role] ??
        hints.get(link.wordId) ??
        (symbol.kind === 'hex'
          ? (ctx.hexRoles[symbol.docId.slice(4)] ?? null)
          : null)
      const isSplit =
        SPLIT_BY_PEG[pegId] === old.text &&
        (old.attrs ?? []).includes('i') &&
        old.sourceId
      const variants = isSplit ? ['', 'family'] : ['']
      for (const variant of variants) {
        const word = ctx.wordFor(link.wordId, role, variant)
        const rank = picks.findIndex((p) => p.wordId === link.wordId)
        const row = {
          id: assignmentId(pegId, category, word.id),
          peg_id: pegId,
          category,
          word_id: word.id,
          kana: link.kana ?? '',
          rating:
            link.rating ??
            loose.find((l) => l.wordId === link.wordId)?.value.v ??
            null,
          // 1 語を 2 つに分けた (むに) ときは、2 つとも代表のまま (分けた側は後ろの順位)
          rep_rank:
            rank < 0 ? null : variant === '' ? rank + 1 : picks.length + 1,
          // 元の並びを «登録した順» として残す (slot は持たない)
          order_hint: link.order,
          image_url: link.imageUrl ?? null,
        }
        if (assignments.some((a) => a.id === row.id))
          unresolved.push({
            kind: '同じ peg に同じ語が 2 回',
            peg: pegId,
            word: word.text,
          })
        else assignments.push(row)
        for (const mark of link.labels ?? [])
          if (MARKS.some((m) => m.code === mark && m.target === 'assignment'))
            assignmentMarks.push({ assignment_id: row.id, mark })
          else unresolved.push({ kind: '表に無い印', peg: pegId, mark })
      }
      if (link.act) ctx.acts.push({ pegId, category, text: link.act })
    }
    for (const pick of picks)
      if (!pick.wordId)
        unresolved.push({ kind: '文字列だけの代表', peg: pegId, value: pick })
    for (const { value } of loose.filter((l) => !l.wordId))
      unresolved.push({ kind: '語に結び付かない評価', peg: pegId, value })
    if (symbol.kind === 'card')
      for (const [key, value] of Object.entries(symbol.extras ?? {}))
        if (value !== '' && value !== null)
          unresolved.push({
            kind: '語の無いカードの欄',
            peg: pegId,
            value: { [key]: value },
          })
  }
  return { assignments, assignmentMarks, pegCategoryState, unresolved }
}

/** カードの «行動» の文字列を action の語にする。同じ文字は 1 語 */
function actionAssignments(acts, words, assignments) {
  const byText = new Map(
    words
      .filter((w) => w.role === 'action' && !w.work_id)
      .map((w) => [w.text, w])
  )
  const newWords = []
  const rows = []
  for (const act of acts) {
    const word = byText.get(act.text) ?? {
      id: migrationWordId(`act|${act.text}`),
      text: act.text,
      role: 'action',
      work_id: null,
      from: null,
    }
    if (!byText.has(act.text)) {
      byText.set(act.text, word)
      newWords.push(word)
    }
    const id = assignmentId(act.pegId, act.category, word.id)
    if (![...assignments, ...rows].some((a) => a.id === id))
      rows.push({
        id,
        peg_id: act.pegId,
        category: act.category,
        word_id: word.id,
        kana: '',
        rating: null,
        rep_rank: null,
        order_hint: 1,
        image_url: null,
      })
  }
  return { newWords, rows }
}

const SLOT_POSITION = {
  w1: ['person', 0],
  w1_2: ['person', 1],
  wh3: ['person', 2],
  w2: ['object', 0],
  w2_2: ['object', 1],
  wm3: ['object', 2],
  P: ['person', 0],
  A: ['action', 0],
  O: ['object', 0],
}
const baseName = (s) =>
  String(s ?? '')
    .split('#')[0]
    .replace(/\s+-\w+/g, '')
    .trim()

/** 画像の置き場 (対象 ID + 位置 + タグ) → 語。採取時の語 (candidate.word) と食い違えば決めない */
function wordOfSlot(slotDoc, assignments, wordsById, workCode) {
  const id = String(slotDoc.id)
  const card = id.match(/^(10|[2-9AJQK])([SHCD])$/)
  const pegId = card ? pegIdOf('card', card[2] + card[1]) : pegIdOf('dec', id)
  const [base, tag] = String(slotDoc.slot).split('#')
  const position = SLOT_POSITION[base]
  if (!position) return null
  const onPeg = assignments
    .filter((a) => a.peg_id === pegId)
    .map((a) => ({ a, w: wordsById.get(a.word_id) }))
  const taken = slotDoc.candidate?.word
    ? baseName(slotDoc.candidate.word)
    : null
  const atPosition = onPeg.filter(
    (x) =>
      x.w.role === position[0] &&
      x.a.order_hint === position[1] &&
      (!tag || workCode(x.w) === tag)
  )
  const agrees = (x) => !taken || baseName(x.w.text) === taken
  if (atPosition.length === 1 && agrees(atPosition[0])) return atPosition[0].w
  // 語が移ったあとの位置は当てにしない。採取時の語が同じ peg に 1 つだけあれば、それに付ける
  const byName = taken
    ? onPeg.filter(
        (x) =>
          x.w.role === position[0] &&
          baseName(x.w.text) === taken &&
          (!tag || workCode(x.w) === tag)
      )
    : []
  if (byName.length === 1) return byName[0].w
  // タグ違いで同じ位置に複数あるとき (タグ指定なし) は先頭の語のもの
  return atPosition.length > 1 && agrees(atPosition[0]) ? atPosition[0].w : null
}

const toHiragana = (s) =>
  s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96))

/**
 * 置き場の番号に語が無いとき (語だけ移った) の行き先。同じ番号の同名・かな違い → 全体で 1 つだけの同名。
 * 採取時の語に作品が付いていれば、同じ作品の語にしか付けない (同名の別キャラを混ぜない)
 */
function wordElsewhere(slotDoc, assignments, wordsById, works) {
  const taken = baseName(slotDoc.candidate?.word)
  if (!taken) return null
  const tag = String(slotDoc.candidate.word).match(/#([^\s]+)/)?.[1]
  const names = new Map(works.map((w) => [w.id, [w.code, w.title, w.short]]))
  const isSameWork = (word) => !tag || names.get(word.work_id)?.includes(tag)
  const only = (rows, isSameName) => {
    const found = new Set(
      rows
        .map((a) => wordsById.get(a.word_id))
        .filter((w) => isSameName(w) && isSameWork(w))
    )
    return found.size === 1 ? [...found][0] : null
  }
  const pegId = pegIdOf('dec', String(slotDoc.id))
  const here = assignments.filter((a) => a.peg_id === pegId)
  const exact = (w) => baseName(w.text) === taken
  return (
    only(here, exact) ??
    only(here, (w) => toHiragana(baseName(w.text)) === toHiragana(taken)) ??
    only(assignments, exact)
  )
}

function buildImages(data, assignments, words, works) {
  const wordsById = new Map(words.map((w) => [w.id, w]))
  const codeById = new Map(works.map((w) => [w.id, w.code]))
  const workCode = (w) => codeById.get(w.work_id)
  const images = new Map()
  const wordImages = new Map()
  const searches = new Map()
  const unresolved = []

  const addImage = (image) => {
    const hash = image.hash ?? sha(image.url)
    if (!images.has(hash))
      images.set(hash, {
        hash,
        url: image.url,
        source_page: image.sourcePage ?? null,
        source_image_url: image.sourceImageUrl ?? null,
        original_url: image.originalUrl ?? null,
        uploaded_at: image.uploadedAt ?? null,
      })
    return hash
  }
  const attach = (wordId, image, state, locked = false) => {
    if (!image?.url) return
    const hash = addImage(image)
    const key = `${wordId}|${hash}`
    if (wordImages.has(key)) return
    const hasCurrent = [...wordImages.values()].some(
      (x) => x.word_id === wordId && x.state === 'current'
    )
    const finalState = state === 'current' && hasCurrent ? 'choice' : state
    wordImages.set(key, {
      word_id: wordId,
      image_hash: hash,
      state: finalState,
      locked: locked && finalState === 'current',
    })
  }

  // ロック済みを先に付ける (同じ語に 2 つの置き場があるとき、ロックした画像を «今の画像» にする)
  const ordered = [...data.imageSlots].sort(
    (a, b) =>
      Number(b.keep) - Number(a.keep) ||
      String(a.docId).localeCompare(String(b.docId))
  )
  // 置き場どおりに決まる画像を先に付ける (移った語の古い画像が «今の画像» を奪わないように)
  const placed = ordered.map((slot) => ({
    slot,
    direct: wordOfSlot(slot, assignments, wordsById, workCode),
  }))
  placed.sort((a, b) => Number(!a.direct) - Number(!b.direct))
  for (const { slot, direct } of placed) {
    const has = slot.image || slot.choices?.length || slot.history?.length
    const word = direct ?? wordElsewhere(slot, assignments, wordsById, works)
    if (!word) {
      if (has || slot.keep || slot.redo)
        unresolved.push({
          kind: '画像の語が決まらない',
          key: slot.docId,
          hasImage: Boolean(slot.image),
          taken: slot.candidate?.word ?? null,
        })
      continue
    }
    attach(word.id, slot.image, 'current', Boolean(slot.keep))
    for (const choice of slot.choices ?? []) attach(word.id, choice, 'choice')
    for (const past of slot.history ?? []) attach(word.id, past, 'history')
    const c = slot.candidate ?? {}
    if (c.query || c.rejectedUrls?.length || slot.redo)
      searches.set(word.id, {
        word_id: word.id,
        query: c.query ?? null,
        status: c.status ?? null,
        rejected_urls: c.rejectedUrls ?? [],
        redo_reason: slot.redo ? (slot.redo.reason ?? '') : null,
      })
  }
  // 置き場に画像が無い語は、語が持っていた画像を使う
  const oldById = new Map(data.words.map((w) => [w.docId, w]))
  for (const word of words) {
    const url = oldById.get(word.from)?.imageUrl
    if (url && ![...wordImages.values()].some((x) => x.word_id === word.id))
      attach(
        word.id,
        { url, hash: url.match(/([0-9a-f]{20})\.\w+$/)?.[1] },
        'current'
      )
  }
  // 番号側だけの画像 (links.imageUrl) が語の画像と違うものは、人が見る
  for (const a of assignments) {
    if (!a.image_url) continue
    const current = [...wordImages.values()].find(
      (x) => x.word_id === a.word_id && x.state === 'current'
    )
    if (current && images.get(current.image_hash).url !== a.image_url)
      unresolved.push({
        kind: '番号側の画像が語の画像と違う',
        peg: a.peg_id,
        word: wordsById.get(a.word_id).text,
      })
  }
  return {
    images: [...images.values()],
    wordImages: [...wordImages.values()],
    searches: [...searches.values()],
    unresolved,
  }
}

/**
 * @param options.hexRoles  どこでも role の決まらない FF の語の role (hex の 2 桁 → role)。人が選んだもの
 * @returns 新しい表と unresolved。入力は書き換えない
 */
export function convert(data, { hexRoles = {} } = {}) {
  const ctx = { ...buildWords(data), acts: [], hexRoles }
  const built = buildAssignments(data, ctx)
  const linked = [...ctx.made.values()]
  const actions = actionAssignments(ctx.acts, linked, built.assignments)
  const words = [...linked, ...actions.newWords]
  const assignments = [...built.assignments, ...actions.rows]
  const works = [
    ...data.tags
      .filter((t) => !ATTR_WORKS.some((a) => a.code === t.code))
      .map((t) => ({
        id: t.docId,
        code: t.code,
        title: t.title ?? '',
        short: t.short ?? '',
      })),
    ...attrWorksOf(data.tags),
  ]
  const imaged = buildImages(data, assignments, words, works)
  const wordMarks = linked.flatMap((w) =>
    (ctx.oldById.get(w.from)?.labels ?? [])
      .filter((code) =>
        MARKS.some((m) => m.code === code && m.target === 'word')
      )
      .map((mark) => ({ word_id: w.id, mark }))
  )
  const pegs = allPegs()
  const pegCategories = pegs.flatMap((p) =>
    p.categories.map((category) => ({
      peg_id: p.id,
      category,
      rep_confirmed:
        built.pegCategoryState.get(`${p.id}|${category}`)?.rep_confirmed ??
        false,
      updated_at:
        built.pegCategoryState.get(`${p.id}|${category}`)?.updated_at ?? null,
      source: built.pegCategoryState.get(`${p.id}|${category}`)?.source ?? null,
    }))
  )
  const used = new Set(assignments.map((a) => a.word_id))
  const unused = data.words.filter(
    (w) => !linked.some((x) => x.from === w.docId)
  )
  return {
    tables: {
      categories: CATEGORIES.map(({ keys, ...c }) => ({ ...c, keys })),
      roles: [...ROLES],
      category_roles: [...CATEGORY_ROLES],
      marks: [...MARKS],
      pegs: pegs.map(({ categories: _c, ...p }) => p),
      peg_categories: pegCategories,
      works,
      words: words.map(({ from: _f, ...w }) => w),
      assignments: assignments.map(({ image_url: _i, order_hint, ...a }) => ({
        ...a,
        // 登録した時刻の記録は無い。元の並び (枠の順) が残るように時刻を作る
        created_at: new Date(ORDER_BASE + order_hint).toISOString(),
      })),
      word_marks: wordMarks,
      assignment_marks: built.assignmentMarks,
      images: imaged.images,
      word_images: imaged.wordImages,
      image_searches: imaged.searches,
      hex_details: data.symbols
        .filter((s) => s.kind === 'hex')
        .map((s) => ({ peg_id: pegIdOfSymbol(s.docId), ...s.extras })),
    },
    unresolved: [
      ...ctx.unresolved,
      ...built.unresolved,
      ...imaged.unresolved,
      ...words
        .filter((w) => w.role === null && used.has(w.id))
        .map((w) => ({ kind: 'role が未決定 (FF)', word: w.text, id: w.id })),
      ...unused.map((w) => ({
        kind: 'どこからも使われていない語',
        word: w.text,
      })),
    ],
  }
}
