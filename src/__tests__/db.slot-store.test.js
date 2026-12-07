// 画像の置き場の口が合意した ER の表を通ること
import { describe, expect, it } from 'vitest'
import { applyImage } from '../images/slot-docs.js'
import { convert } from '../db/convert.js'
import {
  createTableSlotStore,
  SLOT_VIEWS,
  slotViews,
} from '../db/slot-store.js'
import { writeAll } from '../db/store.js'
import { fakeDb } from './db.fake-firestore.js'

const word = (docId, text) => ({ docId, text, labels: [] })
const source = {
  tags: [],
  words: [word('w_mmmmmmmmmm', '真姫'), word('w_kkkkkkkkkk', '木')],
  symbols: [
    {
      docId: 'num:009',
      kind: 'num',
      extras: {},
      links: [
        { wordId: 'w_mmmmmmmmmm', role: 'person', order: 0 },
        { wordId: 'w_kkkkkkkkkk', role: 'thing', order: 0 },
      ],
    },
  ],
  imageSlots: [
    {
      docId: '009:w1',
      id: '009',
      slot: 'w1',
      keep: false,
      image: { url: 'u1', hash: 'h1' },
      candidate: { word: '真姫', query: '真姫' },
    },
  ],
}
const now = '2026-11-30T00:00:00.000Z'

async function setup() {
  const db = fakeDb()
  const { tables } = convert(source)
  await writeAll(db, tables)
  for (const view of slotViews(tables, now))
    await db.collection(SLOT_VIEWS).doc(view.id).set(view)
  return { db, slots: createTableSlotStore({ db }) }
}

describe('表の上の画像の置き場', () => {
  it('今の位置の語の画像が置き場として読める', async () => {
    const { slots } = await setup()
    const docs = await slots.listSlots({ now })
    expect(docs['009:w1']).toMatchObject({
      image: { url: 'u1', hash: 'h1' },
      keep: false,
      candidate: { word: '真姫', query: '真姫' },
    })
    expect(docs['009:w2']).toBeUndefined()
  })

  it('差し替えると前の画像は残さない (履歴は持たない: D-0259)', async () => {
    const { db, slots } = await setup()
    await slots.update('009', 'w1', (doc) =>
      applyImage(doc, {
        id: '009',
        slot: 'w1',
        image: { url: 'u2', hash: 'h2' },
        now,
      })
    )
    const rows = [...db.data.get('word_images').values()]
    expect(rows.map((r) => [r.image_hash, r.state]).sort()).toEqual([
      ['h2', 'current'],
    ])
    const again = await createTableSlotStore({ db }).listSlots({ now })
    expect(again['009:w1'].image.url).toBe('u2')
    expect(again['009:w1'].history).toBeUndefined()
  })

  it('wordId を渡すと位置ではなくその word に書く', async () => {
    const { db, slots } = await setup()
    // 位置 w1 (人の 1 番目) は真姫。wordId で木を指せば、木に書く
    await slots.update(
      '009',
      'w1',
      (doc) =>
        applyImage(doc, {
          id: '009',
          slot: 'w1',
          image: { url: 'u3', hash: 'h3' },
          now,
        }),
      { wordId: 'w_kkkkkkkkkk' }
    )
    const rows = [...db.data.get('word_images').values()]
    expect(rows.map((r) => [r.word_id, r.image_hash, r.state]).sort()).toEqual([
      ['w_kkkkkkkkkk', 'h3', 'current'],
      ['w_mmmmmmmmmm', 'h1', 'current'],
    ])
    const docs = await slots.listSlots({ now })
    expect(docs['009:w1'].wordId).toBe('w_mmmmmmmmmm')
    expect(docs['009:w2']).toMatchObject({ wordId: 'w_kkkkkkkkkk' })
  })

  it('wordId の word がその peg に無ければ書かない', async () => {
    const { slots } = await setup()
    const result = await slots.update('009', 'w1', (doc) => ({ doc }), {
      wordId: 'w_nonexistent',
    })
    expect(result).toEqual({ error: 'no_word' })
  })

  it('ロックと撮り直しの印が往復する', async () => {
    const { db, slots } = await setup()
    await slots.setMark({ id: '009', slot: 'w1', op: 'keep', on: true, now })
    const again = await createTableSlotStore({ db }).listSlots({ now })
    expect(again['009:w1'].keep).toBe(true)
  })

  it('日付 (12 月 dec:1212・10 月は保管の dec:1001) の置き場にも書けて、一覧に出る', async () => {
    const db = fakeDb()
    const dated = {
      tags: [],
      words: [word('w_tttttttttt', 'ティティ'), word('w_oooooooooo', '十月')],
      symbols: [
        {
          docId: 'date:1212',
          kind: 'date',
          extras: {},
          links: [{ wordId: 'w_tttttttttt', role: 'person', order: 0 }],
        },
        {
          docId: 'date:1001',
          kind: 'date',
          extras: {},
          links: [{ wordId: 'w_oooooooooo', role: 'person', order: 0 }],
        },
      ],
      imageSlots: [],
    }
    await writeAll(db, convert(dated).tables)
    const slots = createTableSlotStore({ db })
    for (const id of ['1212', '1001']) {
      const result = await slots.update(id, 'w1', (doc) =>
        applyImage(doc, {
          id,
          slot: 'w1',
          image: { url: `u${id}`, hash: `h${id}` },
          now,
        })
      )
      expect(result.error).toBeUndefined()
    }
    const docs = await createTableSlotStore({ db }).listSlots({ now })
    expect(docs['1212:w1']).toMatchObject({ image: { hash: 'h1212' } })
    expect(docs['1001:w1']).toMatchObject({ image: { hash: 'h1001' } })
  })

  it('語の無い位置には書かない', async () => {
    const { slots } = await setup()
    const result = await slots.setMark({
      id: '009',
      slot: 'w1_2',
      op: 'keep',
      on: true,
      now,
    })
    expect(result.error).toBe('no_word')
  })
})
