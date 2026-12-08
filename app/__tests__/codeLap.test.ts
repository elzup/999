import { describe, expect, it } from 'vitest'
import { XY_TO_Z } from '../data/constants'
import { codeLapItems, codeLapOrder } from '../lib/codeLap'
import { MONTH_CODES } from '../lib/weekday'

describe('年コード・月コード 1周', () => {
  it('年コード 100 個と月コード 12 個を 1 回ずつ持つ', () => {
    const items = codeLapItems()
    const years = items.filter((item) => item.kind === 'year')
    const months = items.filter((item) => item.kind === 'month')
    expect(years).toHaveLength(100)
    expect(months).toHaveLength(12)
    expect(new Set(items.map((item) => item.prompt)).size).toBe(112)
  })

  it('答えは年コード表と月コード表のとおり', () => {
    const items = codeLapItems()
    expect(items).toContainEqual({
      kind: 'year',
      prompt: '下2桁 17',
      answer: XY_TO_Z['17'],
    })
    expect(items).toContainEqual({
      kind: 'month',
      prompt: '4月',
      answer: String(MONTH_CODES[4]),
    })
  })

  it('並べ替えても同じ 112 問のまま', () => {
    let seed = 1
    const rng = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    const order = codeLapOrder(rng)
    const sortKey = (item: { prompt: string }) => item.prompt
    expect(order.map(sortKey).sort()).toEqual(
      codeLapItems().map(sortKey).sort()
    )
    expect(order.map(sortKey)).not.toEqual(codeLapItems().map(sortKey))
  })
})
