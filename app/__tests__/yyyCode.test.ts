import { describe, expect, it } from 'vitest'
import { XY_TO_Z } from '../data/constants'
import {
  THOUSAND_CODES,
  YEAR_MAX,
  YEAR_MIN,
  YYY_GROUPS,
  yyyCode,
} from '../lib/yyyCode'
import { calculateWeekday, MONTH_CODES } from '../lib/weekday'

describe('.YYY 辞書 (千の位 + 下3桁)', () => {
  it('1500〜2500 年のどの年でも、千の位 + YYY のコードで曜日が合う', () => {
    for (let year = YEAR_MIN; year <= YEAR_MAX; year++) {
      const thousand = Math.floor(year / 1000)
      const code = THOUSAND_CODES[thousand] + yyyCode(year % 1000)
      // 3 月 1 日は閏年の補正がかからない
      const expected = (code + MONTH_CODES[3] + 1) % 7
      expect(calculateWeekday(`${year}/03/01`)?.weekdayIndex, `${year}`).toBe(
        expected
      )
    }
  })

  it('YYY 000〜099 のコードは今の年コード (下2桁 XY → Z) と同じ', () => {
    for (let yyy = 0; yyy < 100; yyy++) {
      const xy = String(yyy).padStart(2, '0')
      expect(String(yyyCode(yyy))).toBe(XY_TO_Z[xy])
    }
  })

  it('コードごとの組は 000〜999 を 1 回ずつ持つ', () => {
    const all = YYY_GROUPS.flatMap(([, items]) => items)
    expect(all).toHaveLength(1000)
    expect(new Set(all).size).toBe(1000)
  })
})
