// 新しい表を Firestore に置く口 (偽の Firestore で確かめる)
import { describe, expect, it } from 'vitest'
import { convert } from '../db5/convert.js'
import * as ops from '../db5/ops.js'
import { collectionOf, loadPegs, runOperation, writeAll } from '../db5/store.js'
import { pegView } from '../db5/view.js'
import { fakeDb } from './db5.fake-firestore.js'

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

describe('db5 の store', () => {
  it('変換した表を書き、peg を読むと同じ中身になる', async () => {
    const db = fakeDb()
    await writeAll(db, convert(source).tables)
    const view = pegView(await loadPegs(db, ['dec:009']), 'dec:009', 'number')
    expect(view.items.map((i) => [i.word.text, i.kana])).toEqual([
      ['薪', 'まき'],
    ])
  })

  it('操作は読んだ peg の上で行い、変更だけを書く。失敗は何も書かない', async () => {
    const db = fakeDb()
    await writeAll(db, convert(source).tables)
    const toPerson = (t) =>
      ops.setWordRole(t, { wordId: 'w_a', role: 'person' })
    expect((await runOperation(db, ['dec:009'], toPerson)).ok).toBe(true)
    expect(db.data.get(collectionOf('words')).get('w_a').role).toBe('person')

    const toAction = (t) =>
      ops.setWordRole(t, { wordId: 'w_a', role: 'action' })
    expect((await runOperation(db, ['dec:009'], toAction)).error).toBeTruthy()
    expect(db.data.get(collectionOf('words')).get('w_a').role).toBe('person')
  })
})
