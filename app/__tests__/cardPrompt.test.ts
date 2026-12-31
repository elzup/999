import { describe, expect, it } from 'vitest'
import { pickCardPrompt } from '../data/cards'
import { CardEntrySchema } from '../data/schema'

const card = (patch: Record<string, unknown>) =>
  CardEntrySchema.parse({ suit: 'C', rank: 'K', ...patch })

describe('pickCardPrompt の画像', () => {
  it('答えに出す word の画像だけを返す (評価が下の word の画像は入れない)', () => {
    const prompt = pickCardPrompt(
      card({
        person: 'クック',
        personScore: 1,
        personImg: 'https://example.com/p.webp',
        object: 'ケーキ',
        objectScore: 2,
        objectImg: 'https://example.com/o.webp',
      })
    )
    expect(prompt?.value).toBe('ケーキ')
    expect(prompt?.images).toEqual([
      { url: 'https://example.com/o.webp', word: 'ケーキ' },
    ])
  })

  it('同点で並ぶ word は画像も並べ、画像の無い word は飛ばす', () => {
    const prompt = pickCardPrompt(
      card({
        person: 'クック',
        personScore: 2,
        personImg: '',
        object: 'ケーキ',
        objectScore: 2,
        objectImg: 'https://example.com/o.webp',
      })
    )
    expect(prompt?.value).toBe('クック, ケーキ')
    expect(prompt?.images).toEqual([
      { url: 'https://example.com/o.webp', word: 'ケーキ' },
    ])
  })
})
