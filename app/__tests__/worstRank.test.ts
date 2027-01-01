import { describe, expect, it } from 'vitest'
import { LEVEL, grade, worstRowOf, worstRows } from '../lib/worstRank'
import { item, viewOf } from './numberViewFixture'

describe('grade (型の判定)', () => {
  it('rankey から当たる型と一番悪い型の順位を出す', () => {
    expect(grade('101', 'とい', 'wwA|').ids).toEqual(['double'])
    expect(grade('131', 'いさい', 'AAA|')).toMatchObject({
      ids: ['regular3'],
      worst: 7,
      tier: 1,
    })
    expect(grade('269', 'ぶろｯく', 'BA!B|').ids).toContain('omitSokuon')
    expect(grade('143', 'いｰじす', 'A!Av|v').ids).toContain('omit')
    expect(grade('005', 'まご', 'wwA|', true).ids).toEqual([
      'zeroDouble',
      'concept',
    ])
  })
})

describe('worstRowOf (番号の良し悪しを決める語)', () => {
  const isai = (over = {}) => item('異才', 'いさい', over)
  const aegis = (over = {}) =>
    item('イージス', 'いｰじす', { role: 'object', ...over })

  it('代表があれば代表 ①② の良い方で決める (語全部の一番良い語ではなく)', () => {
    const row = worstRowOf(
      '131',
      viewOf('131', [aegis({ repRank: 1 }), isai()], true)
    )
    expect(row).toMatchObject({ level: LEVEL.graded, fromRep: true })
    expect(row.basis?.word).toBe('イージス')
  })

  it('代表が無ければ語全部の中で一番良い語', () => {
    const row = worstRowOf('131', viewOf('131', [isai(), aegis()]))
    expect(row.fromRep).toBe(false)
    expect(row.basis?.word).toBe('異才')
  })

  it('評価 -1 の語は数えず、-1 しか無ければ «語なし» の次', () => {
    const bad = viewOf('131', [isai({ rating: -1 }), aegis({ rating: -1 })])
    expect(worstRowOf('131', bad).level).toBe(LEVEL.onlyBad)
    expect(worstRowOf('131', undefined).level).toBe(LEVEL.none)
  })

  it('概念 (タグ g) の語は型を問わない', () => {
    const row = worstRowOf('131', viewOf('131', [isai({ work: 'g' })]))
    expect(row.basis?.ids).toContain('concept')
    expect(row.basis?.work).toBe('g')
  })
})

describe('worstRows (悪い順)', () => {
  it('語なし → -1 しか無い → 決めた語の型が悪い順', () => {
    const rows = worstRows([
      viewOf('101', [item('トイ', 'とい', { role: 'object' })]),
      viewOf('143', [item('イージス', 'いｰじす')]),
      viewOf('131', [item('異才', 'いさい', { rating: -1 })]),
    ])
    expect(rows).toHaveLength(1000)
    const nums = rows.map((row) => row.num)
    // 語なしの 997 番号が先、次に -1 しか無い 131、その後に型の悪い 143 → 良い 101
    expect(nums.slice(-3)).toEqual(['131', '143', '101'])
    expect(rows[0].level).toBe(LEVEL.none)
  })
})
