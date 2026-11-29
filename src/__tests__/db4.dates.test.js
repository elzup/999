// 日付 (10〜12 月の 4 桁) を番号と同じ経路で扱う (.metarc/db-design-dates.md 段 1)
import { describe, expect, it } from 'vitest'
import { NUM_PATTERN } from '../../functions/numbers-route.js'
import { fromLegacy } from '../db4/from-legacy.js'
import { symbolIdOf } from '../db4/ids.js'
import { createDb4Reader } from '../db4/reader.js'
import { shapeErrors } from '../db4/schema.js'
import {
  buildSnapshots,
  DATES_SNAPSHOT,
  snapshotEntryOf,
  snapshotIdOf,
} from '../db4/snapshot.js'
import { SYMBOLS, WORDS } from '../db4/write-layer.js'
import { DateEntrySchema } from '../../app/data/schema'
import { dateEntriesFromDocs } from '../firestore/app-entry.js'
import { computeDerived } from '../firestore/derived.js'
import { writeNumber } from '../firestore/write.js'

const dateDoc = {
  num: '1101',
  hito: 'ヒドイデ',
  mono: '酷い',
  slots: {
    wh1: { word: 'ヒドイデ', kana: 'ひどい', imageUrl: '' },
    wm1: { word: '酷い', kana: 'ひどい', imageUrl: '' },
  },
  ratings: [{ k: 'ひどい', w: 'ヒドイデ', v: -1 }],
  updatedAt: '2026-11-29T00:00:00.000Z',
}
const numberDoc = {
  num: '106',
  hito: 'トロ',
  mono: '',
  slots: { wh1: { word: 'トロ', kana: 'とろ', imageUrl: '' } },
  updatedAt: '2026-11-29T00:00:00.000Z',
}

const built = () => fromLegacy({ numbers: [numberDoc, dateDoc] })

/** reader が使う口だけを持つ偽物 */
function fakeStore({ symbols, words }) {
  const collections = {
    [SYMBOLS]: Object.fromEntries(symbols.map(({ id, ...d }) => [id, d])),
    [WORDS]: Object.fromEntries(words.map(({ id, ...d }) => [id, d])),
  }
  const snapOf = (col, id) => {
    const data = collections[col]?.[id]
    return { id, exists: data !== undefined, data: () => data }
  }
  const all = (col) =>
    Object.keys(collections[col] ?? {}).map((id) => snapOf(col, id))
  return {
    collection: (col) => ({
      get: async () => ({ docs: all(col) }),
      doc: (id) => ({ col, id }),
      where: (field, op, value) => ({
        get: async () => ({
          docs: all(col).filter((snap) =>
            op === '=='
              ? snap.data()[field] === value
              : snap.data()[field] > value
          ),
        }),
      }),
    }),
    getAll: async (...refs) => refs.map((ref) => snapOf(ref.col, ref.id)),
  }
}

describe('日付の記号', () => {
  it('4 桁は date:、3 桁は num: の ID になる', () => {
    expect(symbolIdOf.entry('1101')).toBe('date:1101')
    expect(symbolIdOf.entry('106')).toBe('num:106')
  })

  it('旧の形から date の記号を作り、形の検査を通る', () => {
    const { symbols, words } = built()
    const date = symbols.find((s) => s.id === 'date:1101')
    expect(date.kind).toBe('date')
    // 語の source は保存の直前にタグ ID へ置き換わる (tag-codec) ので、記号だけを見る
    expect(shapeErrors({ symbols })).toEqual([])
  })

  it('写しは snapshots/dates の 1 文書に、番号と同じ形で入る', () => {
    const { symbols, words } = built()
    expect(snapshotIdOf('date:1101')).toBe(DATES_SNAPSHOT)
    const snapshots = buildSnapshots({ symbols, words })
    expect(snapshots[DATES_SNAPSHOT].docs['1101'].slots.wm1.word).toBe('酷い')
    expect(Object.keys(snapshots.num_1.docs)).toEqual(['106'])
    const byId = Object.fromEntries(words.map((w) => [w.id, w]))
    const [key] = snapshotEntryOf(
      symbols.find((s) => s.id === 'date:1101'),
      byId
    )
    expect(key).toBe('1101')
  })

  it('指定して読めば日付が返り、番号の一覧と差分読みには混ざらない', async () => {
    const reader = createDb4Reader(fakeStore(built()))
    const read = await reader.readNumbers(['1101'])
    expect(read['1101'].num).toBe('1101')
    expect(read['1101'].ratings).toEqual(dateDoc.ratings)
    expect(Object.keys(await reader.readChangedSince(null))).toEqual(['106'])
    expect(
      Object.keys(await reader.readChangedSince('2000-01-01T00:00:00.000Z'))
    ).toEqual(['106'])
  })

  it('派生値は 4 桁の日付にも付く', () => {
    expect(computeDerived(dateDoc).ptBySlot).toHaveProperty('wh1')
    expect(() => computeDerived({ num: '11011' })).toThrow()
  })

  it('API は 3 桁の番号と 10〜12 月の 4 桁を受ける', () => {
    for (const ok of ['000', '999', '1001', '1130', '1231'])
      expect(NUM_PATTERN.test(ok)).toBe(true)
    for (const ng of ['99', '0101', '1301', '1100', '1232', '10000'])
      expect(NUM_PATTERN.test(ng)).toBe(false)
  })
})

describe('配信データの日付', () => {
  it('語のある日だけを、番号の 1 件と同じ形で日付順に起こす', () => {
    const entries = dateEntriesFromDocs({
      1231: { num: '1231', slots: {} },
      1101: dateDoc,
    })
    expect(entries.map((e) => e.num)).toEqual(['1101'])
    expect(entries[0]).toMatchObject({ wh1: 'ヒドイデ', wm1: '酷い' })
    expect(DateEntrySchema.safeParse(entries[0]).success).toBe(true)
  })
})

describe('日付の保存', () => {
  it('番号と同じ書き込み口で 4 桁の日付を保存できる', async () => {
    const docs = {}
    const db = {
      runTransaction: (fn) =>
        fn({
          get: async (num) => docs[num],
          set: async (num, doc) => {
            docs[num] = doc
          },
        }),
    }
    const { ratings: _r, ...doc } = dateDoc
    const saved = await writeNumber(db, {
      num: '1101',
      doc: { ...doc, source: 'sheet' },
    })
    expect(saved.ok).toBe(true)
    expect(docs['1101'].slots.wm1.word).toBe('酷い')
  })
})
