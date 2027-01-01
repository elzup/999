import { describe, it, expect } from 'vitest'
import { buildAllocation } from '../lib/allocation'
import { item, viewOf } from './numberViewFixture'

// 語呂の切り出し (src/goro-extract.js の classify) は語のよみから読む。人①・物①だけを数える
const numbers = [
  // 下 2 桁 00: ま (double) / れん・おん (同じ数字の別のかな = mix)
  viewOf('100', [item('いまま', 'いまま')]),
  viewOf('300', [
    item('されん', 'されん'),
    item('さおん', 'さおん', { role: 'object' }),
  ]),
  viewOf('200', []),
  // 上 2 桁 20 (XY_ の確かめ)
  viewOf('201', [item('ふんい', 'ふんい')]),
]

describe('buildAllocation', () => {
  const alloc = buildAllocation(numbers)

  it('produces all 100 groups for each mode', () => {
    expect(Object.keys(alloc._YZ)).toHaveLength(100)
    expect(Object.keys(alloc.XY_)).toHaveLength(100)
    expect(Object.keys(alloc['XY+YZ'])).toHaveLength(100)
  })

  it('aggregates w1+w2 readings for the tail mode', () => {
    const yz00 = alloc._YZ['00']
    const byKey = Object.fromEntries(yz00.map((i) => [i.key, i]))
    expect(byKey['ま'].count).toBe(1)
    expect(byKey['れん'].count).toBe(1)
    expect(byKey['おん'].count).toBe(1)
  })

  it('marks same-digit different-kana readings as mix', () => {
    const yz00 = alloc._YZ['00']
    const ren = yz00.find((i) => i.key === 'れん')!
    expect(ren.kind).toBe('mix')
    const ma = yz00.find((i) => i.key === 'ま')!
    expect(ma.kind).toBe('double')
  })

  it('counts fully unregistered numbers as (none)', () => {
    const none = alloc._YZ['00'].find((i) => i.key === '(none)')!
    expect(none.count).toBe(1) // 200
  })

  it('人②・物②は予備を含めるときだけ数える', () => {
    const extra = [
      viewOf('100', [item('いまま', 'いまま'), item('いれん', 'いれん')]),
    ]
    const keysOf = (includeExtras: boolean) =>
      buildAllocation(extra, includeExtras)._YZ['00'].map((i) => i.key)
    expect(keysOf(false)).toEqual(['ま'])
    expect(keysOf(true).sort()).toEqual(['ま', 'れん'])
  })

  it('uses head positions for XY_ mode', () => {
    const xy20 = alloc.XY_['20']
    const fun = xy20.find((i) => i.key === 'ふん')!
    expect(fun.count).toBe(1)
  })
})
