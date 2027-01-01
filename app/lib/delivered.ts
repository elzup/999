// 配信データ (/api/app/data) の db: DB の語と割り当てを構造化した形 (src/db/delivered.js が作る)。
// word と割り当てを別に持って届くので、端末で peg ごとの見え方 (PegView) に組み立てる。
// タグと印は別の欄のまま。語の文字列につながない (D-0367)
import { z } from 'zod'
import type { PegCategory, PegItem, PegRole, PegView, PegWork } from './pegOps'
import { decPegId, pegKeyOf } from './pegOps'
import type { DateEntry, NumberEntry } from '../data/schema'

const DeliveredWordSchema = z.object({
  text: z.string(),
  role: z.enum(['person', 'object', 'action']),
  work: z.string().nullable(),
  marks: z.array(z.string()),
  imageUrl: z.string().nullable(),
})

const DeliveredItemSchema = z.object({
  id: z.string(),
  wordId: z.string(),
  kana: z.string(),
  rating: z.number().nullable(),
  repRank: z.number().nullable(),
  marks: z.array(z.string()),
  /** 画像の口の置き場の位置 (w1 / w1_2 / P …)。画像をまだ位置で引く画面のため (段 5 で消す) */
  imageSlot: z.string().nullable().default(null),
})

const DeliveredPegSchema = z.object({
  repConfirmed: z.boolean(),
  items: z.array(DeliveredItemSchema),
})

const CATEGORIES = ['number', 'date', 'time', 'hex', 'card'] as const

export const DeliveredSchema = z.object({
  words: z.record(z.string(), DeliveredWordSchema),
  pegs: z.object(
    Object.fromEntries(
      CATEGORIES.map((c) => [
        c,
        z.record(z.string(), DeliveredPegSchema).default({}),
      ])
    ) as Record<
      (typeof CATEGORIES)[number],
      z.ZodDefault<z.ZodRecord<z.ZodString, typeof DeliveredPegSchema>>
    >
  ),
})

export type Delivered = z.infer<typeof DeliveredSchema>

/** タグの code → 読む形。名前は配信データのタグ名から引く */
export type WorkOf = (code: string) => PegWork

/** 配信データのタグ名 (表示名 / 正式名) から WorkOf を作る。名前の無いタグは空の名前 */
export function workOfNames(
  names: Record<string, string> = {},
  titles: Record<string, string> = {}
): WorkOf {
  return (code) => ({
    code,
    title: titles[code] ?? '',
    short: names[code] ?? '',
  })
}

/**
 * 届いた db を、peg とカテゴリごとの見え方 (保存キューの key → PegView) にする。
 * 割り当てが指す word が無ければ、その割り当ては出さない (写しの作り直しの途中など)
 */
export function viewsFromDelivered(
  db: Delivered,
  workOf: WorkOf
): Record<string, PegView> {
  const words = new Map(
    Object.entries(db.words).map(([id, w]) => [
      id,
      {
        word: {
          id,
          text: w.text,
          role: w.role as PegRole,
          work: w.work ? workOf(w.work) : null,
          marks: w.marks,
        },
        imageUrl: w.imageUrl,
      },
    ])
  )
  const views: Record<string, PegView> = {}
  for (const category of CATEGORIES) {
    for (const [pegId, peg] of Object.entries(db.pegs[category] ?? {})) {
      const items = peg.items.flatMap((item): PegItem[] => {
        const hit = words.get(item.wordId)
        if (!hit) return []
        return [
          {
            id: item.id,
            word: hit.word,
            kana: item.kana,
            rating: item.rating,
            repRank: item.repRank,
            imageUrl: hit.imageUrl,
            marks: item.marks,
            imageSlot: item.imageSlot ?? undefined,
          },
        ]
      })
      views[pegKeyOf(pegId, category as PegCategory)] = {
        category: category as PegCategory,
        source: category as PegCategory,
        repConfirmed: peg.repConfirmed,
        items,
      }
    }
  }
  return views
}

const NUMBER_COUNT = 1000

// 見え方が変わっていない番号は同じ entry を返す (1 つ保存するたびに 1000 件の画面を描き直さない)。
// 見え方 1 つは peg 1 つ × カテゴリ 1 つなので、見え方で引けば番号も決まる
const entries = new WeakMap<PegView, NumberEntry>()
const empties = new Map<string, NumberEntry>()

function entryOf(num: string, view: PegView | undefined): NumberEntry {
  const cache = view ? entries.get(view) : empties.get(num)
  if (cache) return cache
  const entry = {
    num,
    repConfirmed: view?.repConfirmed ?? false,
    items: view?.items ?? [],
  }
  if (view) entries.set(view, entry)
  else empties.set(num, entry)
  return entry
}

/** 000〜999 の番号。DB に割り当てが無い番号は items が空 */
export function numbersFromViews(
  views: Record<string, PegView>
): NumberEntry[] {
  return Array.from({ length: NUMBER_COUNT }, (_, n) => {
    const num = String(n).padStart(3, '0')
    return entryOf(num, views[pegKeyOf(decPegId(num), 'number')])
  })
}

/**
 * 日付のカテゴリに割り当てがある日 (今は 10〜12 月の 4 桁だけ)。無い日は番号の割り当てを使う (dateKeys.ts の buildDateEntries)。
 * 番号へ落として読んだ見え方 (source が number) は入れない
 */
export function datesFromViews(views: Record<string, PegView>): DateEntry[] {
  return Object.entries(views)
    .filter(([key, view]) => key.endsWith('|date') && view.source === 'date')
    .map(([key, view]) =>
      entryOf(key.slice('dec:'.length, key.indexOf('|')), view)
    )
    .sort((a, b) => Number(a.num) - Number(b.num))
}
