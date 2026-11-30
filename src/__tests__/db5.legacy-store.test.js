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
  it('語の無い番号も空の文書として返る (語を足せるように)', async () => {
    const { store } = await setup()
    const docs = await createDb4Reader(store).readNumbers(['500'])
    expect(docs['500']).toMatchObject({ num: '500', hito: '', mono: '' })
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
  it('写し (snapshots) は送った並びでなく、表から読み直した並びで書く', async () => {
    const { db, store } = await setup()
    await store.runTransaction(async (tx) => {
      const snap = await tx.get(store.collection('symbols').doc('num:009'))
      const symbol = snap.data()
      tx.set(store.collection('words').doc('w_new'), { text: '薪', labels: [] })
      // 足した語を物の 1 番目に置いて送る (表は位置を持たないので、読むと後ろに来る)
      tx.set(store.collection('symbols').doc('num:009'), {
        ...symbol,
        links: [
          symbol.links[0],
          { wordId: 'w_new', role: 'thing', order: 0, kana: 'まき' },
          { ...symbol.links[1], order: 1 },
        ],
      })
      tx.set(store.collection('snapshots').doc('num_0'), {
        docs: { '009': { num: '009', mono: '薪,木' } },
      })
    })
    const read = (await createDb4Reader(store).readNumbers(['009']))['009']
    const written = db.data.get('snapshots').get('num_0').docs['009']
    expect(read.mono).toBe('木,薪')
    expect(written.mono).toBe(read.mono)
    expect(written.slots).toEqual(read.slots)
  })
  it('今の形のコレクションには何も書かない', async () => {
    const { db } = await setup()
    expect(db.data.get('symbols')).toBeUndefined()
    expect(checkTables(convert(source).tables)).toEqual([])
  })
})

describe('カード', () => {
  const card = {
    tags: [],
    words: [word('w_pppppppppp', 'ドク'), word('w_aaaaaaaaaa', '咲く')],
    symbols: [
      {
        docId: 'card:C3',
        kind: 'card',
        extras: {},
        links: [
          { wordId: 'w_pppppppppp', role: 'person', order: 0, act: '振る' },
          { wordId: 'w_aaaaaaaaaa', role: 'action', order: 0 },
        ],
      },
    ],
    imageSlots: [],
  }
  const actionsOf = (db) => {
    const words = [...db.data.get('v5_words').values()]
    return [...db.data.get('v5_assignments').values()]
      .map((a) => words.find((w) => w.id === a.word_id))
      .filter((w) => w.role === 'action')
      .map((w) => w.text)
      .sort()
  }
  const open = async () => {
    const db = fakeDb()
    await writeAll(db, convert(card).tables)
    const store = legacyStore(db)
    const runDb4Transaction = (fn) =>
      store.runTransaction((tx) => {
        const col = (name) => store.collection(name)
        return fn({
          getDocs: async (name, ids) =>
            (await tx.getAll(...ids.map((id) => col(name).doc(id)))).map((s) =>
              s.exists ? { id: s.id, ...s.data() } : undefined
            ),
          listTags: async () =>
            (await tx.get(col('tags'))).docs.map((d) => ({
              id: d.id,
              ...d.data(),
            })),
          findWordsByText: async () => [],
          findSymbolsUsing: async () => [],
          set: (name, id, data) => tx.set(col(name).doc(id), data),
          remove: (name, id) => tx.delete(col(name).doc(id)),
        })
      })
    return { db, runDb4Transaction }
  }

  it('人の欄だけを直しても、行動の語は変わらない', async () => {
    const { db, runDb4Transaction } = await open()
    const result = await saveCard(runDb4Transaction, 'C3', { personScore: 3 })
    expect(result.problems ?? result.error).toBeUndefined()
    expect(actionsOf(db)).toEqual(['咲く', '振る'])
  })
  it('行動の欄を書き換えると、その 1 語になる', async () => {
    const { db, runDb4Transaction } = await open()
    await saveCard(runDb4Transaction, 'C3', { action: '踊る' })
    expect(actionsOf(db)).toEqual(['踊る'])
  })
})

describe('全件の読み', () => {
  it('種類で絞って全部読め、語も全部読める', async () => {
    const { store } = await setup()
    const nums = await store
      .collection('symbols')
      .where('kind', '==', 'num')
      .get()
    // 語の無い番号も文書として出る
    expect(nums.docs).toHaveLength(1000)
    expect((await store.collection('words').get()).docs).toHaveLength(2)
    expect((await store.collection('tags').get()).docs).toHaveLength(1)
  })
})
