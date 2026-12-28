import { describe, expect, it } from 'vitest'
import { fromDraft, pickRank, toDraft } from '../lib/cardWords'

const w = (word: string) => ({
  word,
  kana: '',
  rating: null,
})
const doc = {
  words: { person: [w('a'), w('b')], thing: [w('c')], action: [] },
  picks: [{ k: '', w: 'c' }],
  updatedAt: null,
}

describe('cardWords', () => {
  it('読んで戻すと同じ一覧と代表になる', () => {
    expect(fromDraft(toDraft(doc), (s) => s)).toEqual({
      words: doc.words,
      picks: doc.picks,
    })
  })

  it('順位は入れ直し、同じ順位をもう一度押すと外れる', () => {
    expect(pickRank(['x', 'y'], 'y', 1)).toEqual(['y', 'x'])
    expect(pickRank(['x', 'y'], 'y', 2)).toEqual(['x'])
  })
})
