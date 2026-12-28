// 今の形 (numbers の文書・カード・FF) → v4 の { symbols, words }。移行で 1 回だけ使う。
// spec: .metarc/db-design-v4.md / D-0163 (最初だけ自動で寄せる) / D-0164 (語の ID)
//
// 番号の語は枠 (slots) だけから読む。枠の数に上限は無い (D-0264)。一覧の文字列 (hito / mono) は
// 枠の写しで、アプリの語編集は枠だけを書くので古いことがある (2026-11-26 の事故: incident-symbols-switch)。

import { migrationWordId, symbolIdOf } from './ids.js'
import { parseItem } from './notation.js'
import { resolveRefs } from './refs.js'
import { splitMarks, unionMarks } from './marks.js'
import { roleFamily } from './roles.js'

const SIDES = [
  // DB の role は person / thing (D-0175)
  { role: 'person', prefix: 'wh' },
  { role: 'thing', prefix: 'wm' },
]
const NUMBER_STRUCTURED = new Set([
  'num',
  'hito',
  'mono',
  'slots',
  'rep',
  'ratings',
  'updatedAt',
  'source',
  'derived',
])
const CARD_FIELDS = [
  { role: 'person', word: 'person', act: 'actionP', score: 'personScore' },
  { role: 'thing', word: 'object', act: 'actionO', score: 'objectScore' },
  { role: 'action', word: 'action', score: 'actionScore' },
]

const groupBy = (list, keyOf) =>
  list.reduce((acc, item) => {
    const key = keyOf(item)
    return acc.set(key, [...(acc.get(key) ?? []), item])
  }, new Map())

const text = (value) =>
  value === null || value === undefined ? '' : String(value).trim()

/** 1 項目 → 結び付きの下書き (出典ごと)。値 (kana など) は先頭の部品にだけ載せる */
function draftLinks(raw, role, order, values = {}) {
  return parseItem(raw, role).map((part, i) => ({
    role,
    order,
    part,
    ...(i === 0
      ? values
      : { ...(values.kana !== undefined ? { kana: values.kana } : {}) }),
  }))
}

/**
 * 枠の word / kana / imageUrl 以外の欄 (画像を確定した時点の語 confirmedFor、タグ違いの画像 tagImages)。
 * 画像は P8 で語へ移すまで枠のものなので、中身を解釈せずそのまま持つ (旧と新の一致: C7)
 */
function slotExtrasOf(slot, withImage = false) {
  const { word: _w, kana: _k, imageUrl, ...rest } = slot
  const extras =
    withImage && imageUrl !== undefined ? { ...rest, imageUrl } : rest
  return Object.keys(extras).length ? { slotExtras: extras } : {}
}

function numberSideLinks(doc, { role, prefix }) {
  // 枠は数の上限なく (D-0264)、番号の順に詰めて読む (sheet-bisync の packGroup と同じ)
  const pattern = new RegExp(`^${prefix}([1-9]\\d*)$`)
  const filled = Object.keys(doc.slots ?? {})
    .map((key) => key.match(pattern))
    .filter(Boolean)
    .sort((a, b) => Number(a[1]) - Number(b[1]))
    .map((m) => doc.slots[m[0]])
    .filter((slot) => text(slot?.word) !== '' || text(slot?.kana) !== '')
  const slotLinks = filled.flatMap((slot, order) =>
    draftLinks(slot.word, role, order, {
      kana: text(slot.kana),
      ...('imageUrl' in slot ? { imageUrl: slot.imageUrl } : {}),
      ...slotExtrasOf(slot),
    })
  )
  const kanaOnly = filled.flatMap((slot, order) =>
    text(slot.word) === ''
      ? [{ role, order, kana: text(slot.kana), ...slotExtrasOf(slot, true) }]
      : []
  )
  // 一覧 (hito / mono) は枠から作る写しなので読まない。保存では前の一覧が残っていて、
  // 読むと消した語が戻ってくる
  return { links: slotLinks, kanaOnly }
}

function numberDraft(doc) {
  const sides = SIDES.map((side) => numberSideLinks(doc, side))
  const extras = Object.fromEntries(
    Object.entries(doc).filter(([key]) => !NUMBER_STRUCTURED.has(key))
  )
  return {
    id: symbolIdOf.entry(doc.num),
    kind: String(doc.num).length === 4 ? 'date' : 'num',
    links: sides.flatMap((s) => s.links),
    kanaOnly: sides.flatMap((s) => s.kanaOnly),
    legacyRefs: { rep: doc.rep, ratings: doc.ratings },
    extras,
    updatedAt: doc.updatedAt,
    source: doc.source,
  }
}

/** 語の一覧で直すカード (card.lists): 区分ごとに何語でも持てる。代表は番号と同じ {k, w} の並び */
function cardListDraft(card) {
  const { suit, rank, lists, rep, updatedAt, ...rest } = card
  const fieldKeys = new Set(
    CARD_FIELDS.flatMap((f) => [f.word, f.act, f.score])
  )
  const links = CARD_FIELDS.flatMap((f) =>
    (lists[f.role] ?? []).flatMap((item, order) =>
      draftLinks(item.word, f.role, order, {
        kana: text(item.kana),
        ...(f.act && item.act ? { act: item.act } : {}),
        ...(item.imageUrl ? { imageUrl: item.imageUrl } : {}),
        ...(item.rating === null || item.rating === undefined
          ? {}
          : { rating: item.rating }),
      })
    )
  )
  return {
    id: symbolIdOf.card(suit, rank),
    kind: 'card',
    links,
    kanaOnly: [],
    ...(rep ? { legacyRefs: { rep } } : {}),
    extras: Object.fromEntries(
      Object.entries(rest).filter(([key]) => !fieldKeys.has(key))
    ),
    ...(updatedAt ? { updatedAt } : {}),
  }
}

function cardDraft(card) {
  if (card.lists) return cardListDraft(card)
  const used = CARD_FIELDS.filter((f) => text(card[f.word]) !== '')
  const links = used.flatMap((f) =>
    draftLinks(card[f.word], f.role, 0, {
      ...(f.act ? { act: card[f.act] ?? '' } : {}),
      ...(card[f.score] === null || card[f.score] === undefined
        ? {}
        : { rating: card[f.score] }),
    })
  )
  const linked = new Set(
    used.flatMap((f) => [f.word, f.act, f.score].filter(Boolean))
  )
  const extras = Object.fromEntries(
    Object.entries(card).filter(
      ([key]) => !['suit', 'rank'].includes(key) && !linked.has(key)
    )
  )
  return {
    id: symbolIdOf.card(card.suit, card.rank),
    kind: 'card',
    links,
    kanaOnly: [],
    extras,
  }
}

function ffDraft(entry) {
  const { hex, word, kana, ...rest } = entry
  const links = draftLinks(word, 'hex', 0, { kana: text(kana) })
  return {
    id: symbolIdOf.hex(hex),
    kind: 'hex',
    links,
    kanaOnly: [],
    extras: links.length ? rest : { ...rest, kana },
  }
}

/**
 * 同じ綴り (本体 + 出典) の語を寄せて ID を決める。同じ記号の中で別の family
 * (人と物) に同じ綴りがあれば、その綴りは family ごとに別の語にする
 */
function assignWords(drafts) {
  const occurrences = drafts.flatMap((symbol) =>
    symbol.links.map((link) => ({
      symbol: symbol.id,
      key: `${link.part.text}|${link.part.source}`,
      text: link.part.text,
      source: link.part.source,
      family: roleFamily(link.role),
      at: `${symbol.id}:${link.role}:${link.order}`,
    }))
  )
  const byKey = groupBy(occurrences, (o) => o.key)
  const clusterOf = (o) => {
    const group = byKey.get(o.key)
    const isSplit = group.some((a) =>
      group.some((b) => a.symbol === b.symbol && a.family !== b.family)
    )
    return isSplit ? `${o.key}#${o.family}` : o.key
  }
  const byCluster = groupBy(occurrences, clusterOf)
  const idOfCluster = new Map(
    [...byCluster].map(([cluster, list]) => {
      const first = list.map((o) => o.at).sort()[0]
      return [
        cluster,
        migrationWordId(`${list[0].text}|${list[0].source}|${first}`),
      ]
    })
  )
  return { clusterOf, idOfCluster }
}

/** @returns {{ symbols, words, report }} */
export function fromLegacy({ numbers = [], cards = [], ff = [] }) {
  const drafts = [
    ...numbers.map(numberDraft),
    ...cards.map(cardDraft),
    ...ff.map(ffDraft),
  ]
  const { clusterOf, idOfCluster } = assignWords(drafts)
  const words = new Map()
  const symbols = drafts.map((draft) => {
    const links = draft.links.map((link) => {
      const { part, ...rest } = link
      const wordId = idOfCluster.get(
        clusterOf({
          key: `${part.text}|${part.source}`,
          family: roleFamily(link.role),
          symbol: draft.id,
        })
      )
      const seen = words.get(wordId)
      if (seen && (seen.text !== part.text || seen.source !== part.source)) {
        throw new Error(`語の ID が重なった: ${wordId}`)
      }
      // 属性と語のラベルは語へ、記号ごとのラベルは結び付きへ、-n は評価 -1 へ (D-0177)
      const marks = splitMarks(part)
      const base = seen ?? {
        id: wordId,
        text: part.text,
        source: part.source,
        labels: [],
      }
      const attrs = unionMarks(base.attrs, marks.wordAttrs)
      words.set(wordId, {
        ...base,
        labels: unionMarks(base.labels, marks.wordLabels),
        ...(attrs.length ? { attrs } : {}),
      })
      const { text: _t, source: _s, attrs: _a, labels: _l, ...layout } = part
      return {
        wordId,
        ...rest,
        ...layout,
        ...(marks.linkLabels.length ? { labels: marks.linkLabels } : {}),
        ...(marks.rating !== undefined && rest.rating === undefined
          ? { rating: marks.rating }
          : {}),
      }
    })
    const { legacyRefs, ...symbol } = { ...draft, links }
    const resolved = resolveRefs(symbol, legacyRefs, [...words.values()])
    return {
      ...resolved.symbol,
      wordIds: [...new Set(resolved.symbol.links.map((l) => l.wordId))],
    }
  })
  return { symbols, words: [...words.values()] }
}
