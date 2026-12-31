import { describe, expect, it } from 'vitest'
import {
  detailOps,
  NO_TAGS,
  numberOfCard,
  pickRank,
  placeOps,
  tagOps,
  toDraft,
  type PegItem,
} from '../lib/cardWords'

const item = (id: string, text: string, repRank: number | null = null) =>
  ({
    id,
    word: { id: `w-${id}`, text, role: 'person', work: null, marks: [] },
    kana: '',
    rating: null,
    repRank,
    imageUrl: null,
    marks: [],
  }) as PegItem

describe('placeOps', () => {
  it('書き換えは消して足し、流用する語は ID で指す', () => {
    const items = [item('a1', 'ニス'), item('a2', '王')]
    const { rows } = toDraft(items)
    const next = [
      { ...rows[0], text: 'ミス' },
      rows[1],
      {
        key: 'n',
        wordId: 'w-num',
        role: 'object' as const,
        text: '斧',
        kana: '',
        rating: null,
        tags: NO_TAGS,
      },
    ]
    expect(placeOps('card:S2', items, next)).toMatchObject([
      { op: 'remove', id: 'a1' },
      { op: 'add', newWord: { text: 'ミス', role: 'person' } },
      { op: 'add', wordId: 'w-num' },
    ])
  })
})

describe('tagOps', () => {
  const row = { id: 'a1', wordId: 'w-a1' }
  it('タグと word の印は word へ、assignment の印は update へ分けて送る', () => {
    expect(
      tagOps('card:D6', row, NO_TAGS, {
        work: 'mei',
        wordMarks: ['u'],
        marks: ['r'],
      })
    ).toEqual([
      { op: 'word', wordId: 'w-a1', work: 'mei', marks: ['u'] },
      { op: 'update', pegId: 'card:D6', id: 'a1', marks: ['r'] },
    ])
  })
  it('変わらない側は送らない。保存していない行は何も送らない', () => {
    const prev = { work: 'mei', wordMarks: ['u'], marks: [] }
    expect(tagOps('card:D6', row, prev, { ...prev, marks: ['x'] })).toEqual([
      { op: 'update', pegId: 'card:D6', id: 'a1', marks: ['x'] },
    ])
    expect(tagOps('card:D6', {}, prev, NO_TAGS)).toEqual([])
  })
})

describe('detailOps', () => {
  it('変わった評価と代表だけを送る', () => {
    const items = [item('a1', '王', 1), item('a2', '姫')]
    const draft = toDraft(items)
    expect(detailOps('card:S2', items, draft)).toEqual([])
    const rows = [draft.rows[0], { ...draft.rows[1], rating: 2 }]
    expect(
      detailOps('card:S2', items, {
        rows,
        picks: pickRank(draft.picks, 'a2', 1),
      })
    ).toMatchObject([
      { op: 'update', id: 'a2', rating: 2 },
      { op: 'reps', ids: ['a2', 'a1'] },
    ])
  })
})

describe('numberOfCard', () => {
  it('読みが 3 桁になる札だけ数字を返す', () => {
    expect(numberOfCard({ suit: 'S', rank: '2' })).toBe('233')
    expect(numberOfCard({ suit: 'H', rank: 'J' })).toBe('618')
    expect(numberOfCard({ suit: 'C', rank: '10' })).toBe('109')
    expect(numberOfCard({ suit: 'H', rank: '2' })).toBeNull()
    expect(numberOfCard({ suit: 'D', rank: 'K' })).toBeNull()
  })
})
