// v4 の記号 → 今の形 (numbers の文書・カード・FF)。移行中の写しと、往復の検査に使う。
// 番号の一覧の文字列 (hito / mono) は保存せず、ここで毎回作る (db-design-v4.md J4)。

import { itemsOfSymbol, variantOf } from './items.js'

const SIDES = [
  { role: 'person', prefix: 'wh' },
  { role: 'thing', prefix: 'wm' },
]

/** 末尾の空だけ落として連結する (sheet-bisync の joinItems と同じ) */
function joinItems(items) {
  const end = items.findLastIndex((item) => item !== '')
  return items.slice(0, end + 1).join(',')
}

function refOf(items, wordId, wordsById) {
  const item = items.find((i) => i.links.some((l) => l.wordId === wordId))
  if (!item) return null
  // 出典 2 つの項目の 1 語を指す代表は、その 1 語分の表記で返す (P7-4)
  const w =
    item.links.length > 1
      ? (variantOf(
          item,
          item.links.find((l) => l.wordId === wordId),
          wordsById
        ) ?? item.notation)
      : item.notation
  // かなが空の語は表に書くと欄ごと落ちる (undefined)。枠の kana と同じく '' で返す。
  // {w} だけで返すと、次の保存で枠 (kana '') と照合できず、代表が語に戻らない (027 で保存が止まった)
  return { k: item.kana ?? '', w }
}

/**
 * 枠の画像。記号側 (link.imageUrl) にあればそれ、空なら語の画像 (P8: 画像は語に付け、記号ごとに上書きできる)
 */
function imageOf(link, wordsById) {
  const own = link.imageUrl
  const shared = wordsById?.[link.wordId]?.imageUrl
  return own || !shared ? own : shared
}

function sideOf(symbol, items, { role, prefix }, wordsById) {
  const own = items.filter((i) => i.role === role)
  const kanaOnly = (symbol.kanaOnly ?? []).filter((k) => k.role === role)
  const length = Math.max(
    0,
    ...own.map((i) => i.order + 1),
    ...kanaOnly.map((k) => k.order + 1)
  )
  const list = Array.from(
    { length },
    (_, order) => own.find((i) => i.order === order)?.notation ?? ''
  )
  // 枠の数に上限は無い (D-0264)。並びの数だけ枠を作る
  const slots = Array.from({ length }, (_, order) => {
    const item = own.find((i) => i.order === order)
    const kana = kanaOnly.find((k) => k.order === order)
    if (!item && !kana) return []
    const first = item?.links[0]
    return [
      [
        `${prefix}${order + 1}`,
        {
          word: item?.notation ?? '',
          kana: item?.kana ?? kana?.kana ?? '',
          // 検証 (validateNumberDoc) が枠ごとに string を要求する。画像が無ければ空文字
          imageUrl: (first && imageOf(first, wordsById)) ?? '',
          ...(first?.slotExtras ?? kana?.slotExtras ?? {}),
        },
      ],
    ]
  }).flat()
  return { list: joinItems(list), slots }
}

export function toNumberDoc(symbol, wordsById) {
  const items = itemsOfSymbol(symbol, wordsById)
  const sides = SIDES.map((side) => sideOf(symbol, items, side, wordsById))
  const rated = symbol.links.filter((l) => l.rating !== undefined)
  const rep = symbol.rep
    ? {
        ...symbol.rep,
        picks: symbol.rep.picks.map((p) =>
          p.wordId ? refOf(items, p.wordId, wordsById) : p
        ),
      }
    : undefined
  return {
    num: symbol.id.slice(symbol.id.indexOf(':') + 1),
    hito: sides[0].list,
    mono: sides[1].list,
    slots: Object.fromEntries(sides.flatMap((s) => s.slots)),
    ...(rep ? { rep } : {}),
    ...(symbol.looseRatings !== undefined
      ? {
          ratings: [
            ...rated.map((l) => ({
              ...refOf(items, l.wordId, wordsById),
              v: l.rating,
            })),
            ...symbol.looseRatings,
          ],
        }
      : {}),
    ...symbol.extras,
    ...(symbol.updatedAt !== undefined ? { updatedAt: symbol.updatedAt } : {}),
    ...(symbol.source !== undefined ? { source: symbol.source } : {}),
  }
}

const CARD_FIELDS = [
  {
    role: 'person',
    img: 'personImg',
    word: 'person',
    act: 'actionP',
    score: 'personScore',
  },
  {
    role: 'thing',
    img: 'objectImg',
    word: 'object',
    act: 'actionO',
    score: 'objectScore',
  },
  { role: 'action', img: 'actionImg', word: 'action', score: 'actionScore' },
]

/** 区分の中で代表の順位が一番高い項目。代表が無ければ undefined */
function pickedItem(symbol, own) {
  return (symbol.rep?.picks ?? [])
    .map((p) =>
      own.find((i) =>
        p.wordId
          ? i.links.some((l) => l.wordId === p.wordId)
          : i.notation === p.w && (i.kana ?? '') === p.k
      )
    )
    .find(Boolean)
}

export function toCard(symbol, wordsById) {
  const items = itemsOfSymbol(symbol, wordsById)
  const [, suit, rank] = symbol.id.match(/^card:([SHCD])(.+)$/)
  const fields = CARD_FIELDS.flatMap((f) => {
    const own = items.filter((i) => i.role === f.role)
    const picked = pickedItem(symbol, own)
    const item = picked ?? own[0]
    if (!item) return []
    const first = item.links[0]
    // 行動の語は 2 つ以上あり得る (新しい表)。代表が無ければ 1 つの欄につないで出す
    const notation =
      f.role === 'action' && !picked
        ? own.map((i) => i.notation).join(',')
        : item.notation
    return [
      [f.word, notation],
      ...(f.act ? [[f.act, first.act ?? '']] : []),
      [f.score, first.rating ?? null],
      ...(first.imageUrl ? [[f.img, first.imageUrl]] : []),
    ]
  })
  return { suit, rank, ...symbol.extras, ...Object.fromEntries(fields) }
}

/** 語の一覧の編集画面の形 (区分ごとの語と、代表の {k, w}) */
export function toCardWords(symbol, wordsById) {
  const items = itemsOfSymbol(symbol, wordsById)
  const words = Object.fromEntries(
    CARD_FIELDS.map((f) => [
      f.role,
      items
        .filter((i) => i.role === f.role)
        .sort((a, b) => a.order - b.order)
        .map((i) => ({
          word: i.notation,
          kana: i.kana ?? '',
          rating: i.links[0].rating ?? null,
          imageUrl: i.links[0].imageUrl ?? '',
        })),
    ])
  )
  const picks = (symbol.rep?.picks ?? [])
    .map((p) => (p.wordId ? refOf(items, p.wordId, wordsById) : p))
    .filter(Boolean)
  return { words, picks, updatedAt: symbol.updatedAt ?? null }
}

export function toFf(symbol, wordsById) {
  const [item] = itemsOfSymbol(symbol, wordsById)
  return {
    hex: symbol.id.slice('hex:'.length),
    ...(item ? { word: item.notation, kana: item.kana } : { word: '' }),
    ...symbol.extras,
  }
}
