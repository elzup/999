// 新しい表の読み (pegView) と操作 (ops)
import { describe, expect, it } from 'vitest'
import { checkTables } from '../db/check.js'
import { CATEGORY_ROLES } from '../db/model.js'
import * as ops from '../db/ops.js'
import { applyChanges } from '../db/tables.js'
import { pegView } from '../db/view.js'

const assignment = (id, category, word_id, extra = {}) => ({
  id,
  peg_id: 'dec:123',
  category,
  word_id,
  kana: '',
  rating: null,
  rep_rank: null,
  created_at: `2026-01-01T00:00:0${id.slice(-1)}Z`,
  ...extra,
})

const base = {
  category_roles: [...CATEGORY_ROLES],
  pegs: [
    { id: 'dec:123', space: 'dec', key: '123' },
    { id: 'dec:124', space: 'dec', key: '124' },
  ],
  peg_categories: ['dec:123', 'dec:124'].flatMap((peg_id) =>
    ['number', 'date', 'time'].map((category) => ({ peg_id, category }))
  ),
  works: [],
  words: [
    { id: 'w1', text: 'ひふみん', role: 'person', work_id: null },
    { id: 'w2', text: 'ヒフミ', role: 'person', work_id: null },
    { id: 'w3', text: '踏み', role: 'object', work_id: null },
  ],
  assignments: [
    assignment('a1', 'number', 'w1', { rep_rank: 1 }),
    assignment('a2', 'number', 'w2', { rep_rank: 2, rating: 2 }),
    assignment('a3', 'number', 'w3'),
  ],
  word_marks: [],
  assignment_marks: [{ assignment_id: 'a1', mark: 'r' }],
  images: [{ hash: 'h', url: 'u' }],
  word_images: [{ word_id: 'w1', image_hash: 'h', state: 'current' }],
  image_searches: [],
  marks: [],
}

const run = (tables, result) => {
  expect(result.error).toBeUndefined()
  const next = applyChanges(tables, result.changes)
  expect(checkTables(next)).toEqual([])
  return next
}
const texts = (tables, peg, category) =>
  pegView(tables, peg, category).items.map((i) => i.word.text)

describe('pegView', () => {
  it('代表の順位 → 評価 → 登録順で並び、画像と印は語と割り当てから付く', () => {
    const view = pegView(base, 'dec:123', 'number')
    expect(view.items.map((i) => i.word.text)).toEqual([
      'ひふみん',
      'ヒフミ',
      '踏み',
    ])
    expect(view.items[0]).toMatchObject({ imageUrl: 'u', marks: ['r'] })
  })
  it('日付・時刻は割り当てが無ければ番号の語、1 つでもあればそれだけ', () => {
    expect(pegView(base, 'dec:123', 'date').source).toBe('number')
    const added = run(
      base,
      ops.addAssignment(base, {
        id: 'a4',
        pegId: 'dec:123',
        category: 'date',
        wordId: 'w1',
        now: 'n',
      })
    )
    expect(texts(added, 'dec:123', 'date')).toEqual(['ひふみん'])
    expect(texts(added, 'dec:123', 'time')).toHaveLength(3)
  })
})

describe('ops', () => {
  it('同じ語を 2 回は割り当てられず、片側 3 語の上限は無い', () => {
    expect(
      ops.addAssignment(base, {
        id: 'a4',
        pegId: 'dec:123',
        category: 'number',
        wordId: 'w1',
        now: 'n',
      }).error
    ).toBeTruthy()
    const more = ['ア', 'イ', 'ウ'].reduce(
      (t, text, i) =>
        run(
          t,
          ops.addAssignment(t, {
            id: `b${i}`,
            pegId: 'dec:123',
            category: 'number',
            newWord: { id: `n${i}`, text, role: 'person', work_id: null },
            now: 'n',
          })
        ),
      base
    )
    expect(texts(more, 'dec:123', 'number')).toHaveLength(6)
  })
  it('代表を外すと順位が詰まり、語は残る', () => {
    const next = run(base, ops.removeAssignment(base, { id: 'a1' }))
    expect(next.assignments.find((a) => a.id === 'a2').rep_rank).toBe(1)
    expect(next.words.map((w) => w.id)).toContain('w1')
    expect(next.assignment_marks).toEqual([])
  })
  it('人 / 物 / 行動は語の区分の書き換えだけで切り替わる。カテゴリに無い区分は拒む', () => {
    const next = run(
      base,
      ops.setWordRole(base, { wordId: 'w1', role: 'object' })
    )
    expect(next.words.find((w) => w.id === 'w1').role).toBe('object')
    expect(
      ops.setWordRole(base, { wordId: 'w1', role: 'action' }).error
    ).toBeUndefined()
    const noAction = {
      ...base,
      category_roles: base.category_roles.filter((r) => r.role !== 'action'),
    }
    expect(
      ops.setWordRole(noAction, { wordId: 'w1', role: 'action' }).error
    ).toBeTruthy()
  })
  it('移すと よみ・評価・印 は付いて回り、元の代表は詰まる', () => {
    const next = run(
      base,
      ops.moveAssignment(base, { id: 'a1', toPegId: 'dec:124', newId: 'm1' })
    )
    expect(texts(next, 'dec:124', 'number')).toEqual(['ひふみん'])
    expect(next.assignment_marks).toEqual([{ assignment_id: 'm1', mark: 'r' }])
    expect(next.assignments.find((a) => a.id === 'a2').rep_rank).toBe(1)
  })
  it('代表は指定した並びが順位になる', () => {
    const next = run(
      base,
      ops.setReps(base, {
        pegId: 'dec:123',
        category: 'number',
        ids: ['a3', 'a1'],
      })
    )
    expect(texts(next, 'dec:123', 'number')).toEqual([
      '踏み',
      'ひふみん',
      'ヒフミ',
    ])
  })
})
