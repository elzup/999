import { describe, expect, it } from 'vitest'
import { addAnswer, addRecall, averageMs } from '../lib/cardStats'

describe('addAnswer', () => {
  it('10 秒以上は回数と誤答だけ数え、平均に入れない', () => {
    const a = addAnswer(undefined, { correct: true, time: 2000 })
    const b = addAnswer(a, { correct: false, time: 10_000 })
    expect(b).toMatchObject({ attempts: 2, wrong: 1 })
    expect(averageMs(b)).toBe(2000)
  })

  it('以前の記録の平均を引き継ぐ', () => {
    const old = { attempts: 2, wrong: 0, totalTime: 6000 }
    expect(averageMs(addAnswer(old, { correct: true, time: 3000 }))).toBe(3000)
  })
})

describe('addRecall', () => {
  it('グループの時間を枚数で等分し、答えを見た札は除く', () => {
    const next = addRecall({}, ['S1', 'S2'], 6000, new Set(['S2']))
    expect(averageMs(next.S1)).toBe(3000)
    expect(next.S2).toBeUndefined()
    expect(next.S1.attempts).toBe(0)
  })

  it('1 枚あたり 10 秒以上は記録しない', () => {
    expect(addRecall({}, ['S1', 'S2'], 20_000, new Set())).toEqual({})
  })
})
