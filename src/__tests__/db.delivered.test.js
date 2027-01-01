// 配信データの構造化した写し (collection delivered)。表から作り、/db/ops が同じ transaction で直す
import { describe, expect, it } from 'vitest'
import { handleDbRequest } from '../../functions/db-route.js'
import { convert } from '../db/convert.js'
import * as delivered from '../db/delivered.js'
import * as ops from '../db/ops.js'
import * as store from '../db/store.js'
import * as view from '../db/view.js'
import { fakeDb } from './db.fake-firestore.js'

// 009 と 6♦ に同じ word «薪» が出ている
const source = {
  tags: [],
  words: [
    { docId: 'w_a', text: '薪', labels: [] },
    { docId: 'w_b', text: '牧', labels: [] },
  ],
  symbols: [
    {
      docId: 'num:009',
      kind: 'num',
      extras: {},
      links: [
        { wordId: 'w_a', role: 'thing', order: 0, kana: 'まき' },
        { wordId: 'w_b', role: 'person', order: 1, kana: 'まき' },
      ],
    },
    {
      docId: 'card:D6',
      kind: 'card',
      extras: {},
      links: [{ wordId: 'w_a', role: 'thing', order: 0, kana: 'まき' }],
    },
  ],
  imageSlots: [],
}
const works = [{ id: 't_mei', code: 'mei', title: '鳴潮', short: '鳴潮' }]

async function setup({ build = true } = {}) {
  const db = fakeDb()
  const { tables } = convert(source)
  await store.writeAll(db, { ...tables, works: [...tables.works, ...works] })
  if (build) await delivered.readDelivered(db, store.readAllTables)
  const post = (body) =>
    handleDbRequest({
      method: 'POST',
      path: '/db/ops',
      query: {},
      body,
      db,
      now: '2027-01-02T00:00:00.000Z',
      lib: { ops, store, view, delivered },
    })
  const read = () => delivered.readDelivered(db, store.readAllTables)
  return { db, post, read }
}

const itemsOf = (data, category, pegId) => data.pegs[category][pegId].items

describe('buildDelivered / readDelivered', () => {
  it('割り当てに画像の置き場の位置を添える (人は w1・物は w2、カードは役の頭文字)', async () => {
    const { read } = await setup()
    const data = await read()
    const slotOf = (category, pegId, text) =>
      itemsOf(data, category, pegId).find(
        (i) => data.words[i.wordId].text === text
      ).imageSlot
    expect(slotOf('number', 'dec:009', '牧')).toBe('w1')
    expect(slotOf('number', 'dec:009', '薪')).toBe('w2')
    expect(slotOf('card', 'card:D6', '薪')).toBe('O')
  })

  it('写しが無ければ表から作って書き、word と割り当てを分けて返す', async () => {
    const { db, read } = await setup({ build: false })
    const data = await read()
    const [first] = itemsOf(data, 'number', 'dec:009')
    expect(first).toMatchObject({ kana: 'まき', rating: null, marks: [] })
    expect(data.words[first.wordId]).toMatchObject({
      role: 'object',
      work: null,
      marks: [],
      imageUrl: null,
    })
    // 同じ word を 2 つの peg が指す (語を埋め込まない)
    const [card] = itemsOf(data, 'card', 'card:D6')
    expect(card.wordId).toBe(
      itemsOf(data, 'number', 'dec:009').find(
        (i) => data.words[i.wordId].text === '薪'
      ).wordId
    )
    expect(db.data.get('delivered').size).toBe(
      delivered.allDeliveredDocIds().length
    )
  })
})

describe('/db/ops と写し', () => {
  it('word にタグと印を付けると、その word を出す peg のどれから見ても変わる', async () => {
    const { post, read } = await setup()
    const before = await read()
    const wordId = itemsOf(before, 'card', 'card:D6')[0].wordId
    const res = await post({ op: 'word', wordId, work: 'mei', marks: ['u'] })
    expect(res.status).toBe(200)
    const after = await read()
    expect(after.words[wordId]).toMatchObject({ work: 'mei', marks: ['u'] })
    // 6♦ と 009 は同じ word の行を指したまま
    expect(itemsOf(after, 'number', 'dec:009').map((i) => i.wordId)).toContain(
      wordId
    )
  })

  it('代表と評価と割り当ての印は、その peg の写しに入る', async () => {
    const { post, read } = await setup()
    const items = itemsOf(await read(), 'number', 'dec:009')
    const [a, b] = items.map((i) => i.id)
    await post({
      op: 'reps',
      pegId: 'dec:009',
      category: 'number',
      ids: [b, a],
      confirmed: true,
    })
    await post({
      op: 'update',
      pegId: 'dec:009',
      id: a,
      rating: 2,
      marks: ['r'],
    })
    const peg = (await read()).pegs.number['dec:009']
    expect(peg.repConfirmed).toBe(true)
    expect(peg.items.map((i) => [i.id, i.repRank])).toEqual([
      [b, 1],
      [a, 2],
    ])
    expect(peg.items.find((i) => i.id === a)).toMatchObject({
      rating: 2,
      marks: ['r'],
    })
  })

  it('足した割り当てと新しい word が写しに入り、消すと抜ける', async () => {
    const { post, read } = await setup()
    await post({
      op: 'add',
      pegId: 'dec:009',
      category: 'number',
      id: 'a_0123456789ab',
      newWord: { id: 'w_23456789ab', text: '巻', role: 'object' },
      kana: 'まき',
    })
    const added = await read()
    expect(itemsOf(added, 'number', 'dec:009').map((i) => i.id)).toContain(
      'a_0123456789ab'
    )
    expect(added.words.w_23456789ab).toMatchObject({ text: '巻' })
    await post({ op: 'remove', pegId: 'dec:009', id: 'a_0123456789ab' })
    expect(
      itemsOf(await read(), 'number', 'dec:009').map((i) => i.id)
    ).not.toContain('a_0123456789ab')
  })

  it('写しがまだ無ければ、操作では作らない (作るのは readDelivered だけ)', async () => {
    const { db, post } = await setup({ build: false })
    const [row] = [...db.data.get('assignments').values()]
    await post({ op: 'update', pegId: row.peg_id, id: row.id, rating: 1 })
    // 偽物は読んだだけで空の集まりを作るので、文書の数で見る
    expect(db.data.get('delivered')?.size ?? 0).toBe(0)
  })
})
