import { describe, expect, it } from 'vitest'
import { cardValues, pickCardPrompt } from '../data/cards'
import type { CardEntry } from '../lib/cardView'
import { item } from './numberViewFixture'

const card = (items: CardEntry['items']): CardEntry => ({
  suit: 'C',
  rank: 'K',
  repConfirmed: false,
  items,
})

describe('pickCardPrompt の画像', () => {
  it('答えに出す word の画像だけを返す (評価が下の word の画像は入れない)', () => {
    const prompt = pickCardPrompt(
      card([
        item('クック', 'くっく', {
          rating: 1,
          imageUrl: 'https://example.com/p.webp',
        }),
        item('ケーキ', 'けーき', {
          role: 'object',
          rating: 2,
          imageUrl: 'https://example.com/o.webp',
        }),
      ])
    )
    expect(prompt?.value).toBe('ケーキ')
    expect(prompt?.images).toEqual([
      { url: 'https://example.com/o.webp', word: 'ケーキ', concept: false },
    ])
  })

  it('同点で並ぶ word は画像も並べ、画像の無い word は飛ばす', () => {
    const prompt = pickCardPrompt(
      card([
        item('クック', 'くっく', { rating: 2 }),
        item('ケーキ', 'けーき', {
          role: 'object',
          rating: 2,
          work: 'g',
          imageUrl: 'https://example.com/o.webp',
        }),
      ])
    )
    expect(prompt?.value).toBe('クック, ケーキ')
    expect(prompt?.images).toEqual([
      { url: 'https://example.com/o.webp', word: 'ケーキ', concept: true },
    ])
  })

  it('割り当ての無い札は出題しない', () => {
    expect(pickCardPrompt(card([]))).toBeNull()
  })
})

describe('cardValues', () => {
  it('役ごとの先頭を、スコアの高い順に並べる。動作は半分に数える', () => {
    const values = cardValues(
      card([
        item('クック', 'くっく', { rating: 1 }),
        item('コック', 'こっく', { rating: 2 }),
        item('蹴る', 'ける', { role: 'action', rating: 2 }),
      ])
    )
    expect(
      values.map(([label, value, score]) => [label, value, score])
    ).toEqual([
      ['人', 'クック', 1],
      ['動作', '蹴る', 1],
    ])
  })
})
