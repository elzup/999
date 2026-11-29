// 合意した ER (db5) の API
import { describe, expect, it } from 'vitest'
import { handleV5Request } from '../../functions/v5-route.js'
import { convert } from '../db5/convert.js'
import * as ops from '../db5/ops.js'
import * as store from '../db5/store.js'
import * as view from '../db5/view.js'
import { fakeDb } from './db5.fake-firestore.js'

const lib = { ops, store, view }
const source = {
  tags: [],
  words: [{ docId: 'w_a', text: '薪', labels: [] }],
  symbols: [
    {
      docId: 'num:009',
      kind: 'num',
      extras: {},
      links: [{ wordId: 'w_a', role: 'thing', order: 0, kana: 'まき' }],
    },
  ],
  imageSlots: [],
}

async function setup() {
  const db = fakeDb()
  await store.writeAll(db, convert(source).tables)
  const call = (method, path, extra = {}) =>
    handleV5Request({
      method,
      path,
      query: {},
      body: {},
      db,
      now: '2026-11-29T00:00:00.000Z',
      lib,
      ...extra,
    })
  const post = (body) => call('POST', '/v5/ops', { body })
  const get = async (peg, category = 'number') =>
    (await call('GET', `/v5/pegs/${peg}`, { query: { category } })).payload.view
  return { call, post, get }
}

describe('/v5', () => {
  it('peg をカテゴリで読む。無い peg は 404、形の違うキーは 400', async () => {
    const { call, get } = await setup()
    expect((await get('dec:009', 'date')).source).toBe('number')
    expect((await call('GET', '/v5/pegs/dec:9999')).status).toBe(404)
    expect((await call('GET', '/v5/pegs/abc')).status).toBe(400)
  })

  it('語を足し、別の peg へ移し、ブックマークする', async () => {
    const { post, get } = await setup()
    const added = await post({
      op: 'add',
      pegId: 'dec:009',
      category: 'number',
      newWord: { text: '牧', role: 'person', work_id: null },
      kana: 'まき',
    })
    expect(added.status).toBe(200)
    const item = (await get('dec:009')).items.find((i) => i.word.text === '牧')
    expect(
      (
        await post({
          op: 'move',
          pegId: 'dec:009',
          id: item.id,
          toPegId: 'dec:109',
        })
      ).status
    ).toBe(200)
    expect((await get('dec:109')).items.map((i) => i.word.text)).toEqual(['牧'])
    await post({ op: 'bookmark', pegId: 'dec:109', on: true })
    expect((await get('dec:109')).bookmarked).toBe(true)
  })

  it('人 / 物の切り替えは、その語を使う他の peg の区分も検査する', async () => {
    const { post, get } = await setup()
    expect(
      (
        await post({
          op: 'role',
          pegId: 'dec:009',
          wordId: 'w_a',
          role: 'action',
        })
      ).status
    ).toBe(400)
    expect(
      (
        await post({
          op: 'role',
          pegId: 'dec:009',
          wordId: 'w_a',
          role: 'person',
        })
      ).status
    ).toBe(200)
    expect((await get('dec:009')).items[0].word.role).toBe('person')
  })

  it('知らない操作と余分な欄は受け付けない', async () => {
    const { post } = await setup()
    expect((await post({ op: 'drop' })).status).toBe(400)
    expect(
      (await post({ op: 'remove', pegId: 'dec:009', id: 'x', extra: 1 })).status
    ).toBe(400)
  })
})
