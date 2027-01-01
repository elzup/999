import { describe, expect, it } from 'vitest'
import {
  editRows,
  focusKeyOf,
  newDraft,
  repPickIds,
  repStateOf,
  saveOps,
} from '../lib/pegEditor'
import type { PegItem } from '../lib/pegOps'

const item = (
  id: string,
  text: string,
  role: PegItem['word']['role'],
  extra: Partial<PegItem> = {}
): PegItem => ({
  id,
  word: { id: `w-${id}`, text, role, work: null, marks: [] },
  kana: 'ろこ',
  rating: null,
  repRank: null,
  imageUrl: null,
  marks: [],
  ...extra,
})

// 655: ロココ (人・代表①)・ロダ (物)
const items = [
  item('a_rococo', 'ロココ', 'person', { repRank: 1 }),
  item('a_roda', 'ロダ', 'object'),
]

describe('saveOps', () => {
  it('表記は word の書き換え、よみは割り当ての書き換え。同じ word のまま', () => {
    const rows = editRows(items, {
      a_roda: { key: 'a_roda', role: 'object', text: 'ロダン', kana: 'ろだん' },
    })
    expect(saveOps('dec:655', 'number', rows).ops).toEqual([
      { op: 'word', wordId: 'w-a_roda', text: 'ロダン' },
      { op: 'update', pegId: 'dec:655', id: 'a_roda', kana: 'ろだん' },
    ])
  })

  it('足した行は新しい word と割り当て (ID はアプリが出す)。揃っていない行は残す', () => {
    const full = { ...newDraft('object', 0), text: ' 櫓 ', kana: 'ろ' }
    const half = { ...newDraft('person', 1), text: 'ロロ' }
    const empty = newDraft('person', 2)
    const { ops, keep } = saveOps(
      'dec:655',
      'number',
      editRows(items, {
        [full.key]: full,
        [half.key]: half,
        [empty.key]: empty,
      })
    )
    expect(ops).toHaveLength(1)
    expect(ops[0]).toMatchObject({
      op: 'add',
      pegId: 'dec:655',
      category: 'number',
      kana: 'ろ',
      newWord: { text: '櫓', role: 'object', work: null, marks: [] },
    })
    expect(Object.keys(keep)).toEqual([half.key])
  })
})

describe('代表', () => {
  it('押した順位に入れる。同じ順位を押すと外す', () => {
    expect(repPickIds(items, 'a_roda', 1)).toEqual(['a_roda', 'a_rococo'])
    expect(repPickIds(items, 'a_rococo', 1)).toEqual([])
    expect(repPickIds(items, 'a_roda', 2)).toEqual(['a_rococo', 'a_roda'])
  })

  it('代表があって未確定なら held', () => {
    const view = {
      category: 'number' as const,
      source: 'number' as const,
      repConfirmed: false,
      items,
    }
    expect(repStateOf(view)).toBe('held')
    expect(repStateOf({ ...view, repConfirmed: true })).toBe('confirmed')
    expect(repStateOf({ ...view, items: [items[1]] })).toBe('open')
  })
})

describe('focusKeyOf', () => {
  it('999 タブの枠 (人・物ごとの順番) を行に直す', () => {
    const rows = editRows(items, {})
    expect(focusKeyOf(rows, 'wm1')).toBe('a_roda')
    expect(focusKeyOf(rows, 'w1')).toBe('a_rococo')
    expect(focusKeyOf(rows, 'wh2')).toBeUndefined()
  })
})
