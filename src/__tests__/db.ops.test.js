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
  it('タグと word の印は word の中に、assignment の印は外に分けて出す', () => {
    const tables = {
      ...base,
      works: [{ id: 't1', code: 'mei', title: '鳴潮', short: '鳴潮' }],
      words: base.words.map((w) =>
        w.id === 'w1' ? { ...w, work_id: 't1' } : w
      ),
      word_marks: [{ word_id: 'w1', mark: 'u' }],
    }
    const [first] = pegView(tables, 'dec:123', 'number').items
    expect(first.word).toEqual({
      id: 'w1',
      text: 'ひふみん',
      role: 'person',
      work: { code: 'mei', title: '鳴潮', short: '鳴潮' },
      marks: ['u'],
    })
    expect(first.marks).toEqual(['r'])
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
    const next = run(base, ops.setWord(base, { wordId: 'w1', role: 'object' }))
    expect(next.words.find((w) => w.id === 'w1').role).toBe('object')
    expect(
      ops.setWord(base, { wordId: 'w1', role: 'action' }).error
    ).toBeUndefined()
    const noAction = {
      ...base,
      category_roles: base.category_roles.filter((r) => r.role !== 'action'),
    }
    expect(
      ops.setWord(noAction, { wordId: 'w1', role: 'action' }).error
    ).toBeTruthy()
  })
  it('word のタグ・表記・印を書き換える。word は同じまま (画像も残る)', () => {
    const tables = {
      ...base,
      works: [{ id: 't1', code: 'mei', title: '鳴潮', short: '鳴潮' }],
    }
    const tagged = run(
      tables,
      ops.setWord(tables, {
        wordId: 'w1',
        text: ' ひふみ ',
        work: 'mei',
        marks: ['u', 'f'],
      })
    )
    expect(tagged.words.find((w) => w.id === 'w1')).toMatchObject({
      text: 'ひふみ',
      work_id: 't1',
    })
    expect(tagged.word_marks).toEqual([
      { word_id: 'w1', mark: 'u' },
      { word_id: 'w1', mark: 'f' },
    ])
    expect(tagged.word_images.map((r) => r.word_id)).toEqual(['w1'])

    const cleared = run(
      tagged,
      ops.setWord(tagged, { wordId: 'w1', work: null, marks: ['f'] })
    )
    expect(cleared.words.find((w) => w.id === 'w1').work_id).toBeNull()
    expect(cleared.word_marks).toEqual([{ word_id: 'w1', mark: 'f' }])
  })
  it('word に付けない印・無いタグ・空の表記は拒む', () => {
    expect(ops.setWord(base, { wordId: 'w1', marks: ['r'] }).error).toBe(
      'word に付けない印: r'
    )
    expect(ops.setWord(base, { wordId: 'w1', work: 'nope' }).error).toBe(
      'works に無いタグ: nope'
    )
    expect(ops.setWord(base, { wordId: 'w1', text: ' ' }).error).toBe(
      '表記が空'
    )
  })
  it('assignment の印 (x・r) は update で書き、word の印は拒む', () => {
    const next = run(
      base,
      ops.updateAssignment(base, { id: 'a1', marks: ['x'] })
    )
    expect(next.assignment_marks).toEqual([{ assignment_id: 'a1', mark: 'x' }])
    expect(ops.updateAssignment(base, { id: 'a1', marks: ['u'] }).error).toBe(
      'assignment に付けない印: u'
    )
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
