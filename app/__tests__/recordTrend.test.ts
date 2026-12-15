import { describe, it, expect } from 'vitest'
import { buildTrend, TREND_LIMIT } from '../lib/recordTrend'
import type { Record as TestRecord } from '../data/schema'

const rec = (
  score: number,
  total: number,
  time: number,
  mode?: 'train'
): TestRecord => ({
  date: '2026-12-15T10:00:00.000Z',
  score,
  total,
  time,
  ...(mode ? { mode } : {}),
})

describe('buildTrend', () => {
  // 新しい順 (records[0] が今回)
  const records = [
    rec(9, 10, 40),
    rec(5, 10, 70),
    rec(10, 0, 3, 'train'),
    rec(7, 10, 55),
  ]

  it('orders oldest → newest and marks the latest', () => {
    const { points } = buildTrend(records, 'rate')
    expect(points.map((p) => p.value)).toEqual([70, 50, 90])
    expect(points.map((p) => p.isLatest)).toEqual([false, false, true])
  })

  it('skips train records (no accuracy)', () => {
    expect(buildTrend(records, 'time').points).toHaveLength(3)
  })

  it('fixes rate max at 100 and rounds time max up', () => {
    expect(buildTrend(records, 'rate').max).toBe(100)
    expect(buildTrend(records, 'time').max).toBe(90)
  })

  it('keeps only the most recent records', () => {
    const many = Array.from({ length: 30 }, (_, i) => rec(i % 10, 10, 30))
    const { points } = buildTrend(many, 'rate')
    expect(points).toHaveLength(TREND_LIMIT)
    expect(points.at(-1)?.record).toBe(many[0])
  })
})
