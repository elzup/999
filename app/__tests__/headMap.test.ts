import { describe, expect, it } from 'vitest'
import { XY_TO_Z } from '../data/constants'
import {
  HEAD_ADD,
  HEAD_LIST,
  classifyHead,
  headCode,
  headOf,
} from '../lib/headMap'
import { groupByEdge } from '../lib/yearMap'
import { calculateWeekday, MONTH_CODES } from '../lib/weekday'

const pad2 = (n: number) => String(n).padStart(2, '0')

describe('400 マップ (頭 1〜4 + 年足)', () => {
  it('頭は年頭を 4 で割った余りで、余り 0 は 4', () => {
    expect([19, 20, 21, 22, 23].map(headOf)).toEqual([3, 4, 1, 2, 3])
    expect(HEAD_ADD).toEqual({ 1: 4, 2: 2, 3: 0, 4: 6 })
  })

  it('1500〜2500 年のどの年でも、頭 + 年足のコードだけで曜日が合う', () => {
    for (let year = 1500; year <= 2500; year++) {
      const hxy = `${headOf(Math.floor(year / 100))}${pad2(year % 100)}`
      // 3 月 1 日は閏年の補正がかからない
      const expected = (Number(headCode(hxy)) + MONTH_CODES[3] + 1) % 7
      expect(calculateWeekday(`${year}/03/01`)?.weekdayIndex, `${year}`).toBe(
        expected
      )
    }
  })

  it('3XY のコードは今の年コード (0XY) と同じ', () => {
    for (let n = 0; n < 100; n++) {
      expect(headCode(`3${pad2(n)}`)).toBe(XY_TO_Z[pad2(n)])
    }
  })

  it('末尾の組は 100〜499 を 1 回ずつ持ち、up は 頭=Z・mid は X=Z・down は Y=Z (先に当たった組)', () => {
    const groups = groupByEdge(HEAD_LIST, classifyHead)
    const all = groups.flatMap(([, items]) => items)
    expect(all).toHaveLength(400)
    expect(new Set(all).size).toBe(400)
    for (const [group, items] of groups) {
      for (const hxy of items) {
        const code = headCode(hxy)
        if (group === 'up') expect(hxy[0]).toBe(code)
        else if (group === 'mid') {
          expect(hxy[0]).not.toBe(code)
          expect(hxy[1]).toBe(code)
        } else if (group === 'down') {
          expect(hxy[0]).not.toBe(code)
          expect(hxy[1]).not.toBe(code)
          expect(hxy[2]).toBe(code)
        } else expect(group).toBe(code)
      }
    }
  })

  it('組の大きさ: up 57・mid 36・down 32 (頭は 1〜4 なので up はコード 1〜4 からだけ抜ける)', () => {
    const size = Object.fromEntries(
      groupByEdge(HEAD_LIST, classifyHead).map(([g, items]) => [
        g,
        items.length,
      ])
    )
    expect(size).toMatchObject({ up: 57, mid: 36, down: 32, '0': 46, '5': 48 })
  })
})
