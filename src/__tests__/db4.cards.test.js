// カードを DB で直す (D-0174)
import { describe, expect, it } from 'vitest'
import { saveCardWords } from '../db4/cards.js'
import { fromLegacy } from '../db4/from-legacy.js'
import { decodeWords } from '../db4/tag-codec.js'
import { toCard } from '../db4/to-legacy.js'
import { SYMBOLS, WORDS } from '../db4/write-layer.js'

const card = {
  suit: 'S',
  rank: 'A',
  person: 'エース',
  actionP: '走る',
  personScore: 2,
  object: '槍',
  actionO: '',
  objectScore: null,
  action: '投げる',
  actionScore: null,
}

function memory() {
  const built = fromLegacy({ cards: [card] })
  const cols = {
    [SYMBOLS]: new Map(built.symbols.map(({ id, ...s }) => [id, s])),
    [WORDS]: new Map(built.words.map(({ id, ...w }) => [id, w])),
    tags: new Map(),
    snapshots: new Map(),
    meta: new Map(),
  }
  const run = async (fn) => {
    const writes = []
    const io = {
      getDocs: async (col, ids) =>
        ids.map((id) =>
          cols[col].has(id) ? { id, ...cols[col].get(id) } : undefined
        ),
      findSymbolsUsing: async () => [],
      listTags: async () =>
        [...(cols.tags ?? new Map())].map(([id, t]) => ({ id, ...t })),
      set: (col, id, data) => writes.push(() => cols[col].set(id, data)),
      remove: (col, id) => writes.push(() => cols[col].delete(id)),
    }
    const result = await fn(io)
    for (const w of writes) w()
    return result
  }
  const read = () => {
    const tags = [...cols.tags].map(([id, t]) => ({ id, ...t }))
    const words = Object.fromEntries(
      decodeWords(
        [...cols[WORDS]].map(([id, w]) => ({ id, ...w })),
        tags
      ).map((w) => [w.id, w])
    )
    return toCard({ id: 'card:SA', ...cols[SYMBOLS].get('card:SA') }, words)
  }
  return { run, read, cols }
}

const word = (w, extra = {}) => ({
  word: w,
  kana: '',
  rating: null,
  ...extra,
})
const body = (over = {}) => ({
  words: {
    person: [word('エース', { rating: 2 }), word('王', { kana: 'おう' })],
    thing: [word('槍')],
    action: [word('投げる')],
  },
  picks: [],
  expected: null,
  ...over,
})

describe('saveCardWords', () => {
  it('区分ごとに複数の語を持て、代表が無ければ先頭を出す', async () => {
    const m = memory()
    const r = await saveCardWords(m.run, 'SA', body(), 't1')
    expect(r.ok).toBe(true)
    expect(r.card.words.person.map((w) => w.word)).toEqual(['エース', '王'])
    expect(m.read()).toMatchObject({ person: 'エース', personScore: 2 })
  })

  it('代表にした語を出し、読み直しても代表が残る', async () => {
    const m = memory()
    const r = await saveCardWords(
      m.run,
      'SA',
      body({ picks: [{ k: 'おう', w: '王' }] }),
      't1'
    )
    expect(r.card.picks).toEqual([{ k: 'おう', w: '王' }])
    expect(r.entry.person).toBe('王')
    expect(m.read().person).toBe('王')
  })

  it('消した語は消え、空の区分は空で返る', async () => {
    const m = memory()
    const r = await saveCardWords(
      m.run,
      'SA',
      body({ words: { person: [], thing: [word('盾')], action: [] } }),
      't1'
    )
    expect(r.entry).toMatchObject({ person: '', object: '盾', action: '' })
    expect([...m.cols[WORDS].values()].map((w) => w.text)).toEqual(['盾'])
  })

  it('古い内容からの保存・重複・知らないカードは書かない', async () => {
    const m = memory()
    expect(
      await saveCardWords(m.run, 'SA', body({ expected: 'old' }), 't1')
    ).toEqual({ error: 'conflict' })
    const twice = { person: [word('a'), word('a')], thing: [], action: [] }
    expect(await saveCardWords(m.run, 'SA', body({ words: twice }))).toEqual({
      error: 'duplicate_word',
    })
    expect(await saveCardWords(m.run, 'X1', body())).toEqual({
      error: 'invalid_card',
    })
    expect(m.read()).toEqual(card)
  })
})
