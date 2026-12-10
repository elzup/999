import { describe, expect, it } from 'vitest'
import { centuryLapItems, lapOrder, monthLapItems } from '../lib/codeLap'
import { CENTURY_CODES, MONTH_CODES } from '../lib/weekday'

describe('年頭・月コードの 1 周テスト', () => {
  it('年頭は 15〜24 の 10 個を 1 回ずつ持ち、2500 年だけの 25 は出さない', () => {
    const items = centuryLapItems()
    expect(items).toHaveLength(10)
    expect(items.some((item) => item.prompt === '年頭 25')).toBe(false)
    expect(new Set(items.map((item) => item.prompt)).size).toBe(items.length)
    expect(items).toContainEqual({
      prompt: '年頭 19',
      answer: String(CENTURY_CODES[1900]),
    })
  })

  it('月コードは 4 桁の年 (年足は偶数) を添えて出し、1・2 月だけ 2 問 (4 で割り切れる年足は閏年補正 -1)', () => {
    const items = monthLapItems()
    expect(items).toHaveLength(14)
    expect(items.some((item) => item.prompt.startsWith('年頭'))).toBe(false)
    const parse = (prompt: string) => {
      const m = prompt.match(/^(\d{2})(\d{2})年 (\d+)月$/)
      expect(m).not.toBeNull()
      return {
        head: Number(m![1]),
        foot: Number(m![2]),
        month: Number(m![3]),
      }
    }
    for (const item of items) {
      const { head, foot, month } = parse(item.prompt)
      expect(head).toBeGreaterThanOrEqual(15)
      expect(head).toBeLessThanOrEqual(24)
      expect(foot).toBeGreaterThan(0)
      expect(foot % 2).toBe(0)
      const leap = foot % 4 === 0 && month <= 2
      expect(item.answer).toBe(
        String((MONTH_CODES[month] + (leap ? 6 : 0)) % 7)
      )
    }
    for (const month of [1, 2]) {
      const feet = items
        .map((item) => parse(item.prompt))
        .filter((p) => p.month === month)
        .map((p) => p.foot % 4 === 0)
      expect(feet.sort()).toEqual([false, true])
    }
    const others = items.filter((item) => parse(item.prompt).month > 2)
    expect(others).toHaveLength(10)
  })

  it('並べ替えても同じ問題のまま', () => {
    let seed = 1
    const rng = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    const items = monthLapItems()
    const order = lapOrder(items, rng)
    const sortKey = (item: { prompt: string }) => item.prompt
    expect(order.map(sortKey).sort()).toEqual(items.map(sortKey).sort())
    expect(order.map(sortKey)).not.toEqual(items.map(sortKey))
  })
})
