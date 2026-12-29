import { describe, expect, it } from 'vitest'
import {
  RECENT_MAX,
  addKukuAnswer,
  addKukuAnswers,
  averageSec,
  danState,
  markOf,
  problemState,
} from '../lib/kukuStats'
import { OUTLIER_MS, SLOW_MS } from '../lib/cardStats'

describe('markOf', () => {
  it('誤答は ng、遅い正答は slow、時間の無い正答は ok', () => {
    expect(markOf(false, 1000)).toBe('ng')
    expect(markOf(true, SLOW_MS)).toBe('slow')
    expect(markOf(true, 1000)).toBe('ok')
    expect(markOf(true)).toBe('ok')
  })
})

describe('addKukuAnswer', () => {
  it('回数・誤答・時間を足し、直近の答えは RECENT_MAX まで', () => {
    const answers = Array.from({ length: RECENT_MAX + 2 }, (_, i) => ({
      correct: i !== 0,
      ms: 1500,
    }))
    const stat = answers.reduce(
      (acc, answer) => addKukuAnswer(acc, answer),
      addKukuAnswer(undefined, { correct: true, ms: 2000 })
    )
    expect(stat.attempts).toBe(RECENT_MAX + 3)
    expect(stat.wrong).toBe(1)
    expect(stat.timed).toBe(RECENT_MAX + 3)
    expect(stat.recent).toHaveLength(RECENT_MAX)
    expect(stat.recent.every((mark) => mark === 'ok')).toBe(true)
  })

  it('ハズレ値と時間の無い答えは時間に入れない', () => {
    const outlier = addKukuAnswer(undefined, { correct: true, ms: OUTLIER_MS })
    const untimed = addKukuAnswer(outlier, { correct: false })
    expect(untimed).toMatchObject({
      attempts: 2,
      wrong: 1,
      totalTime: 0,
      timed: 0,
    })
    expect(averageSec(untimed)).toBeNull()
  })

  it('元の成績を書き換えない', () => {
    const before = addKukuAnswer(undefined, { correct: true, ms: 1000 })
    const snapshot = structuredClone(before)
    addKukuAnswer(before, { correct: false, ms: 1000 })
    expect(before).toEqual(snapshot)
  })
})

describe('addKukuAnswers', () => {
  it('キーごとにまとめて足す', () => {
    const stats = addKukuAnswers({}, [
      { key: '27x4', correct: true, ms: 1200 },
      { key: '27x4', correct: false, ms: 3000 },
      { key: '27x5', correct: true, ms: 800 },
    ])
    expect(stats['27x4']).toMatchObject({ attempts: 2, wrong: 1 })
    expect(stats['27x4'].recent).toEqual(['ok', 'ng'])
    expect(averageSec(stats['27x4'])).toBe(2.1)
    expect(stats['27x5'].attempts).toBe(1)
  })
})

describe('problemState', () => {
  it('答えていなければ none', () => {
    expect(problemState(undefined)).toBe('none')
  })

  it('直近の正答率が低ければ ng、平均が遅ければ slow', () => {
    const wrongMost = addKukuAnswers({}, [
      { key: 'a', correct: false, ms: 1000 },
      { key: 'a', correct: false, ms: 1000 },
      { key: 'a', correct: true, ms: 1000 },
    ]).a
    expect(problemState(wrongMost)).toBe('ng')
    const slow = addKukuAnswer(undefined, { correct: true, ms: SLOW_MS + 500 })
    expect(problemState(slow)).toBe('slow')
    const ok = addKukuAnswer(undefined, { correct: true, ms: 1000 })
    expect(problemState(ok)).toBe('ok')
  })
})

describe('danState', () => {
  it('答えた問題だけで段の色を決める', () => {
    expect(danState(['none', 'none'])).toBe('none')
    expect(danState(['ok', 'none', 'ok'])).toBe('ok')
    expect(danState(['ok', 'ng', 'ok'])).toBe('slow')
    expect(danState(['slow', 'slow', 'ok'])).toBe('slow')
    expect(danState(['ng', 'ng', 'ok'])).toBe('ng')
  })
})
