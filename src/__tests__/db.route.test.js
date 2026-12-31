// 合意した ER の API
import { describe, expect, it } from 'vitest'
import { handleDbRequest } from '../../functions/db-route.js'
import { convert } from '../db/convert.js'
import { WORD_ID_RE } from '../db4/ids.js'
import * as ops from '../db/ops.js'
import * as store from '../db/store.js'
import * as view from '../db/view.js'
import { fakeDb } from './db.fake-firestore.js'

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

async function setup({ noAction = false, works = [] } = {}) {
  const db = fakeDb()
  const { tables } = convert(source)
  // 行動はどのカテゴリにも置けるので、区分の検査は行動を置けない表で確かめる
  const category_roles = noAction
    ? tables.category_roles.filter((r) => r.role !== 'action')
    : tables.category_roles
  await store.writeAll(db, {
    ...tables,
    category_roles,
    works: [...tables.works, ...works],
  })
  const call = (method, path, extra = {}) =>
    handleDbRequest({
      method,
      path,
      query: {},
      body: {},
      db,
      now: '2026-11-29T00:00:00.000Z',
      lib,
      ...extra,
    })
  const post = (body) => call('POST', '/db/ops', { body })
  const get = async (peg, category = 'number') =>
    (await call('GET', `/db/pegs/${peg}`, { query: { category } })).payload.view
  return { call, post, get }
}

describe('/db', () => {
  it('peg をカテゴリで読む。無い peg は 404、形の違うキーは 400', async () => {
    const { call, get } = await setup()
    expect((await get('dec:009', 'date')).source).toBe('number')
    expect((await call('GET', '/db/pegs/dec:9999')).status).toBe(404)
    expect((await call('GET', '/db/pegs/abc')).status).toBe(400)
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
    // 新しい語の ID は今の形。旧形 (w_ + 16 進 12 字) だと記号が C8 で保存できなくなる
    expect(item.word.id).toMatch(WORD_ID_RE)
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
    const { post, get } = await setup({ noAction: true })
    expect(
      (
        await post({
          op: 'word',
          wordId: 'w_a',
          role: 'action',
        })
      ).status
    ).toBe(400)
    expect(
      (
        await post({
          op: 'word',
          wordId: 'w_a',
          role: 'person',
        })
      ).status
    ).toBe(200)
    expect((await get('dec:009')).items[0].word.role).toBe('person')
  })

  it('タグは works の code で付け外しし、word の中に出る', async () => {
    const { post, get } = await setup({
      works: [{ id: 't_mei', code: 'mei', title: '鳴潮', short: '鳴潮' }],
    })
    const tag = await post({
      op: 'word',
      wordId: 'w_a',
      work: 'mei',
      marks: ['u'],
    })
    expect(tag.status).toBe(200)
    const [item] = (await get('dec:009')).items
    expect(item.word).toMatchObject({ work: { code: 'mei' }, marks: ['u'] })
    expect(
      (await post({ op: 'word', wordId: 'w_a', work: 'nope' })).payload.error
    ).toBe('works に無いタグ: nope')
    await post({ op: 'word', wordId: 'w_a', work: null })
    expect((await get('dec:009')).items[0].word.work).toBeNull()
    await post({ op: 'update', pegId: 'dec:009', id: item.id, marks: ['r'] })
    expect((await get('dec:009')).items[0].marks).toEqual(['r'])
  })

  it('知らない操作と余分な欄は受け付けない', async () => {
    const { post } = await setup()
    expect((await post({ op: 'drop' })).status).toBe(400)
    expect(
      (await post({ op: 'remove', pegId: 'dec:009', id: 'x', extra: 1 })).status
    ).toBe(400)
  })
})
