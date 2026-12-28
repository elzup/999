import { describe, expect, it } from 'vitest'
import { addAnswer, addRecall, averageMs, recallTimes } from '../lib/cardStats'

describe('addAnswer', () => {
  it('10 秒以上は回数と誤答だけ数え、平均に入れない', () => {
    const a = addAnswer(undefined, { correct: true, time: 2000 })
    const b = addAnswer(a, { correct: false, time: 10_000 })
    expect(b).toMatchObject({ attempts: 2, wrong: 1 })
    expect(averageMs(b)).toBe(2000)
  })

  it('以前の記録の平均が 10 秒以上なら、時間は取り直す', () => {
    const old = { attempts: 1, wrong: 0, totalTime: 37_600 }
    expect(averageMs(old)).toBeNull()
    expect(averageMs(addAnswer(old, { correct: true, time: 3000 }))).toBe(3000)
  })

  it('以前の記録の平均を引き継ぐ', () => {
    const old = { attempts: 2, wrong: 0, totalTime: 6000 }
    expect(averageMs(addAnswer(old, { correct: true, time: 3000 }))).toBe(3000)
  })
})

describe('recallTimes', () => {
  it('めくった札は直前のめくりからの時間、残りは等分する', () => {
    const flips = [
      { key: 'S3', at: 3000 },
      { key: 'S2', at: 4000 },
    ]
    expect(recallTimes(['S1', 'S2', 'S3', 'S4'], 1000, flips, 10_000)).toEqual([
      ['S3', 2000],
      ['S2', 1000],
      ['S1', 3000],
      ['S4', 3000],
    ])
  })
})

describe('addRecall', () => {
  it('10 秒以上の札だけ外し、選択テストの回数は増やさない', () => {
    const next = addRecall({}, [
      ['S1', 3000],
      ['S2', 10_000],
    ])
    expect(averageMs(next.S1)).toBe(3000)
    expect(next.S1.attempts).toBe(0)
    expect(next.S2).toBeUndefined()
  })
})
