import { describe, expect, it } from 'vitest'
import { formatSeconds, rankRecords } from '../lib/recordTrend'

const rec = (score: number, time: number, total = 10) => ({
  date: '2026-12-01T00:00:00Z',
  score,
  total,
  time,
  mode: 'check' as const,
})

describe('rankRecords', () => {
  it('上位と今回を返し、問題数の違う回は比べない', () => {
    const latest = rec(8, 50)
    const rows = rankRecords(
      [latest, rec(10, 40), rec(10, 30), rec(9, 20), rec(5, 5, 5)],
      2
    )
    expect(rows.map((r) => [r.rank, r.record.time, r.isLatest])).toEqual([
      [1, 30, false],
      [2, 40, false],
      [4, 50, true],
    ])
  })

  it('1 分以上は分と秒', () => {
    expect(formatSeconds(65)).toBe('1分05秒')
  })
})
