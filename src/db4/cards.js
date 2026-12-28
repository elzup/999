// カードの読み書き (正本は DB の card:* 記号。D-0174: スプレッドシートは廃止の方向)
import { z } from 'zod'
import { decodeWords, TAGS } from './tag-codec.js'
import { toCard, toCardWords } from './to-legacy.js'
import {
  commitSymbolWrite,
  Db4WriteError,
  prepareSymbolWrite,
  SYMBOLS,
  WORDS,
} from './write-layer.js'

// 表が持てる欄だけ (語ごとの行動・画像・並び順は持たない)
const item = z
  .object({
    word: z.string().trim().min(1),
    kana: z.string().trim(),
    rating: z.number().min(-1).max(3).nullable(),
  })
  .strict()

/** 保存する中身は «一覧の最終形»。expected は読んだときの updatedAt (競合の検出) */
export const cardWordsSchema = z
  .object({
    words: z
      .object({
        person: z.array(item),
        thing: z.array(item),
        action: z.array(item),
      })
      .strict(),
    picks: z.array(z.object({ k: z.string(), w: z.string() }).strict()),
    expected: z.string().nullable(),
  })
  .strict()

export const CARD_ID_RE = /^([SHCD])(A|[2-9]|10|J|Q|K)$/

const ROLE_FIELDS = [
  { word: 'person', act: 'actionP', score: 'personScore', img: 'personImg' },
  { word: 'object', act: 'actionO', score: 'objectScore', img: 'objectImg' },
  { word: 'action', score: 'actionScore', img: 'actionImg' },
]

/**
 * 配信データのカードに DB の欄を重ねる。空になった欄は空にする (古い値が残らないように)。
 * 語が変わったのに DB に画像が無い欄は、前の語の画像を外す
 */
export function mergeLiveCard(card, live) {
  const empty = Object.fromEntries(
    ROLE_FIELDS.flatMap((f) => [
      [f.word, ''],
      ...(f.act ? [[f.act, '']] : []),
      [f.score, null],
    ])
  )
  const merged = { ...card, ...empty, ...live }
  const stale = ROLE_FIELDS.filter(
    (f) => !live[f.img] && card[f.img] && merged[f.word] !== card[f.word]
  )
  return { ...merged, ...Object.fromEntries(stale.map((f) => [f.img, ''])) }
}

/** DB のカードを全部、配信データと同じ形で。読み取りは記号 52 + 語 */
export async function readCards(store) {
  const snap = await store.collection(SYMBOLS).where('kind', '==', 'card').get()
  const symbols = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
  const ids = [...new Set(symbols.flatMap((s) => s.wordIds ?? []))]
  const wordSnaps = ids.length
    ? await store.getAll(...ids.map((id) => store.collection(WORDS).doc(id)))
    : []
  const tags = (await store.collection(TAGS).get()).docs.map((d) => ({
    id: d.id,
    ...d.data(),
  }))
  const wordsById = Object.fromEntries(
    decodeWords(
      wordSnaps.filter((w) => w.exists).map((w) => ({ id: w.id, ...w.data() })),
      tags
    ).map((w) => [w.id, w])
  )
  return symbols.map((s) => toCard(s, wordsById))
}

/** 1 枚の語の一覧。無いカードは空の一覧 */
export async function readCardWords(store, cardId) {
  if (!CARD_ID_RE.test(cardId)) return { error: 'invalid_card' }
  const snap = await store.collection(SYMBOLS).doc(`card:${cardId}`).get()
  if (!snap.exists)
    return {
      ok: true,
      card: {
        words: { person: [], thing: [], action: [] },
        picks: [],
        updatedAt: null,
      },
    }
  const symbol = { id: `card:${cardId}`, ...snap.data() }
  const ids = symbol.wordIds ?? []
  const wordSnaps = ids.length
    ? await store.getAll(...ids.map((id) => store.collection(WORDS).doc(id)))
    : []
  const tags = (await store.collection(TAGS).get()).docs.map((d) => ({
    id: d.id,
    ...d.data(),
  }))
  const wordsById = Object.fromEntries(
    decodeWords(
      wordSnaps.filter((w) => w.exists).map((w) => ({ id: w.id, ...w.data() })),
      tags
    ).map((w) => [w.id, w])
  )
  return { ok: true, card: toCardWords(symbol, wordsById) }
}

const hasDuplicate = (items) =>
  new Set(items.map((i) => i.word)).size !== items.length

/**
 * カード 1 枚の語の一覧と代表を保存する
 * @param runDb4Transaction db.js の口 (fn(io) を 1 transaction で)
 */
export async function saveCardWords(
  runDb4Transaction,
  cardId,
  body,
  now = new Date().toISOString()
) {
  const match = String(cardId).match(CARD_ID_RE)
  if (!match) return { error: 'invalid_card' }
  const parsed = cardWordsSchema.safeParse(body)
  if (!parsed.success) return { error: 'invalid_patch' }
  const { words, picks, expected } = parsed.data
  if (Object.values(words).some(hasDuplicate))
    return { error: 'duplicate_word' }
  const [, suit, rank] = match
  try {
    return await runDb4Transaction(async (io) => {
      const draft = { suit, rank, lists: words, rep: undefined }
      const plan = await prepareSymbolWrite(io, `card:${cardId}`, {
        cards: [draft],
      })
      const prev = plan.prevSymbol
      if ((prev?.updatedAt ?? null) !== expected) return { error: 'conflict' }
      const prevById = Object.fromEntries(plan.prevWords.map((w) => [w.id, w]))
      const before = prev ? toCard(prev, prevById) : {}
      const legacy = {
        cards: [
          {
            ...(prev?.extras ?? {}),
            ...draft,
            rep: { picks, confirmed: picks.length > 0 },
            updatedAt: now,
          },
        ],
      }
      const result = commitSymbolWrite(io, plan, legacy)
      const wordsById = {
        ...Object.fromEntries((plan.near ?? []).map((w) => [w.id, w])),
        ...prevById,
        ...Object.fromEntries(result.upsertWords.map((w) => [w.id, w])),
      }
      const entry = mergeLiveCard(
        { suit, rank, ...before },
        toCard(result.symbol, wordsById)
      )
      return { ok: true, card: toCardWords(result.symbol, wordsById), entry }
    })
  } catch (error) {
    // 形・整合の違反なら transaction ごと止まっている (何も書いていない)
    if (error instanceof Db4WriteError)
      return { error: 'db4_invalid', problems: error.problems }
    throw error
  }
}
