import { describe, expect, it } from 'vitest'
import {
  formatTestDate,
  weekdayPartCodes,
  WEEKDAY_NAMES_JA,
  calculateWeekday,
  createWeekdayQuiz,
  isLeapYear,
} from '../lib/weekday'

describe('weekday helpers', () => {
  it('calculates known weekdays', () => {
    expect(calculateWeekday('2024/02/29')?.weekdayJa).toBe('木')
    expect(calculateWeekday('2000/01/01')?.weekdayJa).toBe('土')
    expect(calculateWeekday('2026/04/04')?.weekdayJa).toBe('土')
    expect(calculateWeekday('1500/01/01')?.weekdayJa).toBe('月')
  })

  it('uses sunday-first weekday ordering', () => {
    expect(WEEKDAY_NAMES_JA).toEqual(['日', '月', '火', '水', '木', '金', '土'])
  })

  it('applies leap year adjustment for january and february', () => {
    const feb = calculateWeekday('2024/02/29')
    const mar = calculateWeekday('2024/03/01')
    expect(feb?.isLeapYear).toBe(true)
    expect(feb?.leapAdjust).toBe(-1)
    expect(mar?.leapAdjust).toBe(0)
  })

  it('rejects invalid and out-of-range dates', () => {
    expect(calculateWeekday('2023/02/29')).toBeNull()
    expect(calculateWeekday('1499/12/31')).toBeNull()
    expect(calculateWeekday('2501/01/01')).toBeNull()
    expect(calculateWeekday('not-a-date')).toBeNull()
  })

  it('detects leap years correctly', () => {
    expect(isLeapYear(2000)).toBe(true)
    expect(isLeapYear(1900)).toBe(false)
    expect(isLeapYear(2024)).toBe(true)
    expect(isLeapYear(2025)).toBe(false)
  })

  it('creates a 10-question quiz within 1500-2500 and without duplicates', () => {
    let seed = 17
    const random = () => {
      seed = (seed * 48271) % 0x7fffffff
      return seed / 0x7fffffff
    }
    const quiz = createWeekdayQuiz(10, random)
    expect(quiz).toHaveLength(10)
    const dates = quiz.map((question) => question.date)
    expect(new Set(dates).size).toBe(10)
    for (const question of quiz) {
      const [year] = question.date.split('/').map(Number)
      expect(year).toBeGreaterThanOrEqual(1500)
      expect(year).toBeLessThanOrEqual(2500)
      expect(question.result.weekdayJa.length).toBe(1)
    }
  })

  // 解説の横 1 列 (世紀 + 年コード + 月コード + 日) を足して mod 7 すると曜日になる
  it('century + year code + month code + day gives the weekday', () => {
    for (const q of createWeekdayQuiz(500)) {
      const r = q.result
      const v = (name: string) => r.steps.find((s) => s.name === name)!.value
      const total = v('century') + v('yearCode') + v('month') + r.day
      expect(((total % 7) + 7) % 7).toBe(r.weekdayIndex)
    }
    for (const date of [
      '2024/01/15',
      '2024/02/29',
      '1600/02/01',
      '2100/03/01',
    ]) {
      const r = calculateWeekday(date)!
      const v = (name: string) => r.steps.find((s) => s.name === name)!.value
      const total = v('century') + v('yearCode') + v('month') + r.day
      expect(((total % 7) + 7) % 7).toBe(r.weekdayIndex)
    }
  })
})

describe('weekdayPartCodes', () => {
  it('4 つのコードの合計を 7 で割った余りが曜日になり、どれも 0〜6', () => {
    for (const q of createWeekdayQuiz(300)) {
      const c = weekdayPartCodes(q.result)
      for (const v of [c.century, c.year, c.month, c.day]) {
        expect(v).toBeGreaterThanOrEqual(0)
        expect(v).toBeLessThanOrEqual(6)
      }
      expect((c.century + c.year + c.month + c.day) % 7).toBe(
        q.result.weekdayIndex
      )
    }
  })
})

describe('formatTestDate', () => {
  it('YYYY-MMDD で出す', () => {
    expect(formatTestDate(calculateWeekday('1928/06/08')!)).toBe('1928-0608')
  })
})
