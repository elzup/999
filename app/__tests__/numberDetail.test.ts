import { describe, expect, it } from 'vitest'
import { headingOf } from '../lib/dateKeys'
import { nameOf, nextRatingValue } from '../lib/numberDetail'

describe('nextRatingValue', () => {
  it('同じ値をもう一度押すと未評価に戻す (0 にはしない)', () => {
    expect(nextRatingValue(2, 2)).toBeNull()
    expect(nextRatingValue(0, 0)).toBeNull()
    expect(nextRatingValue(null, 0)).toBe(0)
    expect(nextRatingValue(2, -1)).toBe(-1)
  })
})

describe('nameOf (配信データの語の本体)', () => {
  it('タグ・ラベル・括弧・空白を落とす', () => {
    expect(nameOf('ハブ#ｳｼｼﾞﾏ')).toBe('ハブ')
    expect(nameOf('鯉#g -n')).toBe('鯉')
    expect(nameOf('信長(織田), 空海')).toBe('信長')
    expect(nameOf(undefined)).toBe('')
  })
})

describe('headingOf (番号の見出し)', () => {
  it('指定が無ければ数字、日付は MM-DD、時刻は HH:mm', () => {
    expect(headingOf('123')).toBe('123')
    expect(headingOf('123', 'date')).toBe('01-23')
    expect(headingOf('1230', 'date')).toBe('12-30')
    expect(headingOf('123', 'time')).toBe('01:23')
    expect(headingOf('1105', 'time')).toBe('11:05')
  })
})
