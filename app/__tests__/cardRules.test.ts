import { describe, expect, it } from 'vitest'
import {
  CARD_PATTERNS,
  cardOf,
  cardRankey,
  cardShort,
} from '../../src/card-rules.js'
import { PATTERN_ORDER, PATTERN_SHORT, type PatternId } from '../lib/worstRank'

const ORDER_IDS = PATTERN_ORDER.map(([id]) => id as string)
const shared = CARD_PATTERNS.filter((p) => ORDER_IDS.includes(p.id))

describe('カードの規則 (src/card-rules.js)', () => {
  it('999 と同じ型は、999 の格記号・順位・並びのまま', () => {
    for (const p of shared) {
      expect(p.short).toBe(PATTERN_SHORT[p.id as PatternId])
      expect(p.colorAt).toBe(ORDER_IDS.indexOf(p.id) + 1)
    }
    const positions = shared.map((p) => ORDER_IDS.indexOf(p.id))
    expect(positions).toEqual([...positions].sort((a, b) => a - b))
  })

  it('1 拍目がランク、2 拍目がスート。K♣ の き だけ bad で読む', () => {
    expect(cardOf('けき')?.key).toBe('CK')
    expect(cardOf('けき')?.ids.map(cardShort)).toEqual(['直', 'bad'])
    expect(cardOf('きき')).toBeNull()
    expect(cardOf('ろだ')?.key).toBe('D6')
    expect(cardOf('ろだん')?.ids.map(cardShort)).toEqual(['直', '濁', '余ン'])
  })

  it('rankey は 999 の記号だけ。濁 と 抜促 は書かず格で見る (D-0365)', () => {
    expect(cardRankey('ろだ')).toBe('AA|')
    expect(cardRankey('えだ')).toBe('BA|')
    expect(cardRankey('けき')).toBe('AC|')
    expect(cardRankey('よぶん')).toBe('AB|n')
    expect(cardRankey('ぶーばー')).toBe('A!A|-')
    expect(cardRankey('ろっく')).toBe('A!A|')
    expect(cardRankey('こすぷれ')).toBe('AA|..')
    expect(cardRankey('らくば')).toBe('AA|.')
    expect(cardRankey('てぃす')).toBe('AxA|')
    expect(cardRankey('きき')).toBeNull()
  })
})
