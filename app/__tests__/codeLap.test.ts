import { describe, expect, it } from 'vitest'
import { centuryLapItems, lapOrder, monthLapItems } from '../lib/codeLap'
import { CENTURY_CODES, MONTH_CODES } from '../lib/weekday'

describe('上2桁・月コードの 1 周テスト', () => {
  it('上2桁は世紀コードの表の 11 個を 1 回ずつ持つ', () => {
    const items = centuryLapItems()
    expect(items).toHaveLength(Object.keys(CENTURY_CODES).length)
    expect(new Set(items.map((item) => item.prompt)).size).toBe(items.length)
    expect(items).toContainEqual({
      prompt: '上2桁 19',
      answer: String(CENTURY_CODES[1900]),
    })
  })

  it('月コードは 12 か月を 1 回ずつ持ち、上2桁とは混ざらない', () => {
    const items = monthLapItems()
    expect(items).toHaveLength(12)
    expect(items).toContainEqual({
      prompt: '4月',
      answer: String(MONTH_CODES[4]),
    })
    expect(items.some((item) => item.prompt.startsWith('上2桁'))).toBe(false)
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
