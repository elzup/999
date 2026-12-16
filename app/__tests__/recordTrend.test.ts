import { describe, it, expect } from 'vitest'
import { buildTrend, timeAxisOf, TREND_LIMIT } from '../lib/recordTrend'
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

  it('orders oldest → newest with time and rate, marking the latest', () => {
    const { points } = buildTrend(records)
    expect(points.map((p) => p.time)).toEqual([55, 70, 40])
    expect(points.map((p) => p.rate)).toEqual([70, 50, 90])
    expect(points.map((p) => p.isLatest)).toEqual([false, false, true])
  })

  it('skips train records (no accuracy)', () => {
    expect(buildTrend(records).points).toHaveLength(3)
  })

  it('rounds the time axis up', () => {
    expect(buildTrend(records).timeMax).toBe(90)
  })

  it('drops runs quit before answering a tenth of the fullest run', () => {
    const withQuit = [rec(3, 9, 30), rec(1, 99, 400), rec(80, 100, 500)]
    const { points, skipped } = buildTrend(withQuit)
    expect(points.map((p) => p.record.total)).toEqual([100, 99])
    expect(skipped).toBe(1)
  })

  it('uses seconds per question when runs answered different counts', () => {
    expect(buildTrend(records).perQuestion).toBe(false)
    const endless = buildTrend([rec(18, 20, 60), rec(9, 10, 40)])
    expect(endless.perQuestion).toBe(true)
    expect(endless.points.map((p) => p.time)).toEqual([4, 3])
  })

  it('keeps only the most recent records', () => {
    const many = Array.from({ length: 30 }, (_, i) => rec(i % 10, 10, 30))
    const { points } = buildTrend(many)
    expect(points).toHaveLength(TREND_LIMIT)
    expect(points.at(-1)?.record).toBe(many[0])
  })
})

describe('timeAxisOf', () => {
  const points = buildTrend([
    rec(9, 10, 40),
    rec(5, 10, 70),
    rec(7, 10, 12),
  ]).points

  it('linear runs 0 → timeMax', () => {
    const axis = timeAxisOf(points, 90, 'linear')
    expect(axis.position(0)).toBe(0)
    expect(axis.position(90)).toBe(1)
    expect(axis.ticks).toEqual([0, 45, 90])
  })

  it('log spans the records with 1-2-5 ticks', () => {
    const axis = timeAxisOf(points, 90, 'log')
    expect(axis.ticks).toEqual([10, 20, 50, 100])
    expect(axis.position(10)).toBeCloseTo(0)
    expect(axis.position(100)).toBeCloseTo(1)
    // 対数なので 10→20 と 50→100 は同じ高さだけ上がる
    expect(axis.position(20) - axis.position(10)).toBeCloseTo(
      axis.position(100) - axis.position(50)
    )
  })

  it('log keeps zero-second runs on the chart', () => {
    const zero = buildTrend([rec(1, 1, 0), rec(1, 1, 3)]).points
    const axis = timeAxisOf(zero, 5, 'log')
    expect(axis.position(0)).toBeCloseTo(0)
    expect(axis.position(3)).toBeLessThanOrEqual(1)
  })
})
