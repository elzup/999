// 今のコードの読み書きが、そのまま v5_ の表を通ること
import { describe, expect, it } from 'vitest'
import { saveCard } from '../db4/cards.js'
import { createDb4Reader } from '../db4/reader.js'
import { checkTables } from '../db5/check.js'
import { convert } from '../db5/convert.js'
import { legacyStore } from '../db5/legacy-store.js'
import { writeAll } from '../db5/store.js'
import { fakeDb } from './db5.fake-firestore.js'

const word = (docId, text, extra = {}) => ({
  docId,
  text,
  labels: [],
  ...extra,
})
const source = {
  tags: [{ docId: 't_ml', code: 'ml', title: 'ミリマス', short: 'ミリ' }],
  words: [word('w_maki', '真姫', { sourceId: 't_ml' }), word('w_ki', '木')],
  symbols: [
    {
      docId: 'num:009',
      kind: 'num',
      extras: {},
      links: [
        { wordId: 'w_maki', role: 'person', order: 0, kana: 'まき' },
        { wordId: 'w_ki', role: 'thing', order: 0, kana: 'き' },
      ],
    },
  ],
  imageSlots: [],
}

async function setup() {
  const db = fakeDb()
  await writeAll(db, convert(source).tables)
  return { db, store: legacyStore(db, { now: () => '2026-11-30T00:00:00Z' }) }
}

describe('読み', () => {
  it('番号の文書が今の形で読める', async () => {
    const { store } = await setup()
    const docs = await createDb4Reader(store).readNumbers(['009'])
    expect(docs['009']).toMatchObject({ hito: '真姫#ml', mono: '木' })
  })
  it('無い番号は無いと返る', async () => {
    const { store } = await setup()
    expect(await createDb4Reader(store).readNumbers(['500'])).toEqual({})
  })
})

describe('書き', () => {
  it('記号と語の書き込みが表の行になる', async () => {
    const { db, store } = await setup()
    await store.runTransaction(async (tx) => {
      const snap = await tx.get(store.collection('symbols').doc('num:009'))
      const symbol = snap.data()
      tx.set(store.collection('words').doc('w_new'), {
        text: '薪',
        labels: [],
      })
      tx.set(store.collection('symbols').doc('num:009'), {
        ...symbol,
        links: [
          ...symbol.links,
          { wordId: 'w_new', role: 'thing', order: 1, kana: 'まき' },
        ],
      })
    })
    const rows = (name) => [...db.data.get(`v5_${name}`).values()]
    expect(rows('words').find((w) => w.id === 'w_new')).toMatchObject({
      role: 'object',
      work_id: null,
    })
    expect(rows('assignments')).toHaveLength(3)
    const docs = await createDb4Reader(store).readNumbers(['009'])
    expect(docs['009'].mono.split(',').sort()).toEqual(['木', '薪'].sort())
  })
  it('今の形のコレクションには何も書かない', async () => {
    const { db } = await setup()
    expect(db.data.get('symbols')).toBeUndefined()
    expect(checkTables(convert(source).tables)).toEqual([])
  })
})
