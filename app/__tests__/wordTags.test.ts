import { describe, expect, it } from 'vitest'
import {
  normalizeTag,
  parseWord,
  plainWord,
  suggestTags,
} from '../lib/wordTags'

describe('normalizeTag', () => {
  it('区切り文字はタグから落とす', () => {
    expect(normalizeTag('#a b,c')).toBe('abc')
  })
})

describe('suggestTags', () => {
  const known = [
    { tag: 'g', count: 50 },
    { tag: 'pr', count: 20 },
    { tag: 'gen', count: 10 },
    { tag: 'meme', count: 3 },
    { tag: 'ガンダム', count: 2 },
  ]
  it('前方一致を先に、回数順で出す', () => {
    expect(suggestTags(known, 'g', []).map((s) => s.tag)).toEqual(['g', 'gen'])
    expect(suggestTags(known, 'e', []).map((s) => s.tag)).toEqual([
      'gen',
      'meme',
    ])
  })
  it('付いているタグは除く', () => {
    expect(suggestTags(known, '', ['g'], 2).map((s) => s.tag)).toEqual([
      'pr',
      'gen',
    ])
  })
})

describe('suggestTags の表示名での検索', () => {
  const known = [
    { tag: 'res', count: 15, name: 'アトリエ' },
    { tag: 'splatoon', count: 16, name: 'スプラ' },
    { tag: 'ｺｰﾄﾞｷﾞｱｽ', count: 5 },
  ]
  it('表示名の前方一致・部分一致で出す', () => {
    expect(suggestTags(known, 'アトリ', []).map((s) => s.tag)).toEqual(['res'])
    expect(suggestTags(known, 'リエ', []).map((s) => s.tag)).toEqual(['res'])
  })
  it('半角カナ・全角の違いをそろえて当てる', () => {
    expect(suggestTags(known, 'ｽﾌﾟﾗ', []).map((s) => s.tag)).toEqual([
      'splatoon',
    ])
    expect(suggestTags(known, 'コード', []).map((s) => s.tag)).toEqual([
      'ｺｰﾄﾞｷﾞｱｽ',
    ])
  })
  it('id でも今までどおり当たる', () => {
    expect(suggestTags(known, 'spl', []).map((s) => s.tag)).toEqual([
      'splatoon',
    ])
  })
})

describe('plainWord', () => {
  it('# と id を出さず、タグを名前にして本体の後ろに並べる', () => {
    expect(plainWord('チャクチ#ｽﾌﾟﾗ#g', { ｽﾌﾟﾗ: 'スプラトゥーン' })).toBe(
      'チャクチ スプラトゥーン 概念'
    )
    expect(plainWord('鯉')).toBe('鯉')
  })
})
