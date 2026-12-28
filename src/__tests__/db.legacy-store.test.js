// 今のコードの読み書きが、そのまま合意した ER の表を通ること
import { describe, expect, it } from 'vitest'
import { readCardWords, saveCardWords } from '../db4/cards.js'
import { createDb4Reader } from '../db4/reader.js'
import { checkTables } from '../db/check.js'
import { convert } from '../db/convert.js'
import { legacyStore } from '../db/legacy-store.js'
import { writeAll } from '../db/store.js'
import { fakeDb } from './db.fake-firestore.js'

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
    const rows = (name) => [...db.data.get(name).values()]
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
    const words = [...db.data.get('words').values()]
    return [...db.data.get('assignments').values()]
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
    return { db, store, runDb4Transaction }
  }

  const w = (word, kana = '', rating = null) => ({ word, kana, rating })
  const save = async (run, store, words, picks = []) => {
    const { card } = await readCardWords(store, 'C3')
    return saveCardWords(run, 'C3', {
      words,
      picks,
      expected: card.updatedAt,
    })
  }
  const read = async (store) => (await readCardWords(store, 'C3')).card
  const texts = (card, role) => card.words[role].map((x) => x.word)

  it('区分ごとに複数の語を足した順で保存し、よみと評価も残る', async () => {
    const { store, runDb4Transaction } = await open()
    const result = await save(runDb4Transaction, store, {
      person: [w('ドク'), w('王', 'おう', 2), w('姫')],
      thing: [w('斧'), w('盾')],
      action: [w('咲く', 'さく', 1)],
    })
    expect(result.problems ?? result.error).toBeUndefined()
    const card = await read(store)
    expect(texts(card, 'person')).toEqual(['ドク', '王', '姫'])
    expect(texts(card, 'thing')).toEqual(['斧', '盾'])
    expect(card.words.person[1]).toMatchObject({ kana: 'おう', rating: 2 })
    expect(card.words.action).toMatchObject([{ kana: 'さく', rating: 1 }])
  })

  it('代表は順位のまま残り、各区分で一番上の語を出す', async () => {
    const { store, runDb4Transaction } = await open()
    const picks = [
      { k: '', w: '姫' },
      { k: '', w: '盾' },
    ]
    const result = await save(
      runDb4Transaction,
      store,
      {
        person: [w('ドク'), w('姫')],
        thing: [w('斧'), w('盾')],
        action: [],
      },
      picks
    )
    expect((await read(store)).picks).toEqual(picks)
    expect(result.entry).toMatchObject({
      person: '姫',
      object: '盾',
      action: '',
    })
  })

  it('タグと印は語の表記に残り、保存し直しても語が増えない', async () => {
    const { db, store, runDb4Transaction } = await open()
    const words = {
      person: [w('王#i -j -u -f -r')],
      thing: [],
      action: [],
    }
    await save(runDb4Transaction, store, words)
    const first = await read(store)
    const count = db.data.get('words').size
    await save(runDb4Transaction, store, {
      ...words,
      person: first.words.person.map(({ word, kana, rating }) =>
        w(word, kana, rating)
      ),
    })
    expect(texts(await read(store), 'person')).toEqual(['王#i -j -u -f -r'])
    expect(db.data.get('words').size).toBe(count)
  })

  it('消した語は消え、古い内容からの保存は書かない', async () => {
    const { db, store, runDb4Transaction } = await open()
    const words = { person: [w('ドク')], thing: [], action: [] }
    await save(runDb4Transaction, store, words)
    expect(actionsOf(db)).toEqual([])
    expect(
      await saveCardWords(runDb4Transaction, 'C3', {
        words,
        picks: [],
        expected: null,
      })
    ).toEqual({ error: 'conflict' })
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
