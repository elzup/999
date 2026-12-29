import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { danItems, danList, danQuestions, kukuKey } from '../lib/kukuDan'
import { makeRng, setKukuItems, type KukuItem } from '../lib/kukuQuiz'

// kuku.json と同じく、段の中は C の順に並んでいない
const ITEMS: KukuItem[] = [
  {
    tier: 'easy',
    expr: '34x5=170',
    label: 'JI',
    yomi: 'さしんこいなん',
    prob: 'さしんこ',
  },
  {
    tier: 'hard',
    expr: '34x3=102',
    label: 'jI+',
    yomi: 'みょんさとに',
    prob: 'みょんさ',
  },
  {
    tier: 'mid',
    expr: '34x7=238',
    label: 'JI',
    yomi: 'さしんなにさは',
    prob: 'さしんな',
  },
  {
    tier: 'mid',
    expr: '27x4=108',
    label: 'jI+',
    yomi: 'になんしとぱ',
    prob: 'になんし',
  },
  {
    tier: 'easy',
    expr: '12x9=108',
    label: 'jI',
    yomi: 'てぃんきとぱ',
    prob: 'てぃんき',
  },
]

beforeEach(() => setKukuItems(ITEMS))
afterEach(() => setKukuItems([]))

describe('danList / danItems', () => {
  it('段は AB の昇順', () => {
    expect(danList(ITEMS)).toEqual(['12', '27', '34'])
  })

  it('段の問題は C の順', () => {
    expect(danItems(ITEMS, '34').map((item) => item.expr)).toEqual([
      '34x3=102',
      '34x5=170',
      '34x7=238',
    ])
  })

  it('成績のキーは左辺', () => {
    expect(kukuKey(ITEMS[0])).toBe('34x5')
  })
})

describe('danQuestions', () => {
  it('順番は ×2 → ×9 で、成績のキーを持つ', () => {
    const qs = danQuestions('34', 'order', makeRng(1))
    expect(qs.map((q) => q.statKey)).toEqual(['34x3', '34x5', '34x7'])
    expect(qs.map((q) => q.answer)).toEqual([
      'みょんさ',
      'さしんこ',
      'さしんな',
    ])
    for (const q of qs) expect(q.choices).toContain(q.answer)
  })

  it('ランダムでも段の問題を 1 つずつ出す', () => {
    const qs = danQuestions('34', 'random', makeRng(7))
    expect(qs.map((q) => q.statKey).sort()).toEqual(['34x3', '34x5', '34x7'])
  })
})
