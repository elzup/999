import { describe, expect, it } from 'vitest'
import {
  confirmOp,
  decadeBreakdown,
  defaultPickIds,
  matchesFilter,
  pickedIds,
  pickOp,
  repLevel,
  togglePick,
} from '../lib/repPicker'
import { item, viewOf } from './numberViewFixture'

const KOITARO = 'a_鯉太郎'
const KOINMARU = 'a_小犬丸'
const KOI = 'a_鯉'

/** 051: 人 鯉太郎・小犬丸、物 鯉。ranks は [鯉太郎, 小犬丸, 鯉] の代表の順位 */
const view051 = (
  ranks: [number, number, number] = [0, 0, 0],
  confirmed = false
) =>
  viewOf(
    '051',
    [
      item('鯉太郎', 'こい', { repRank: ranks[0] || null }),
      item('小犬丸', 'こいん', { repRank: ranks[1] || null }),
      item('鯉', 'こい', { role: 'object', repRank: ranks[2] || null }),
    ],
    confirmed
  )

describe('togglePick', () => {
  it('空なら ①、次は ② に入る', () => {
    expect(togglePick(view051(), KOI)).toEqual([KOI])
    expect(togglePick(view051([0, 0, 1], true), KOITARO)).toEqual([
      KOI,
      KOITARO,
    ])
  })

  it('①② が埋まっていても後ろに足す (上限なし: D-0170)', () => {
    expect(togglePick(view051([2, 0, 1], true), KOINMARU)).toEqual([
      KOI,
      KOITARO,
      KOINMARU,
    ])
  })

  it('選ばれている候補は外し、① を外すと ② が繰り上がる', () => {
    expect(togglePick(view051([2, 0, 1], true), KOI)).toEqual([KOITARO])
  })

  it('この番号に無い割り当ては代表を変えない', () => {
    expect(togglePick(view051([0, 0, 1], true), 'a_碁石')).toEqual([KOI])
  })
})

describe('pickOp', () => {
  it('選ぶと確定、全部外すと未確定に戻す reps 操作', () => {
    expect(pickOp(view051(), KOI)).toEqual({
      op: 'reps',
      pegId: 'dec:051',
      category: 'number',
      ids: [KOI],
      confirmed: true,
    })
    expect(pickOp(view051([0, 0, 1], true), KOI)).toMatchObject({
      ids: [],
      confirmed: false,
    })
  })
})

describe('pickedIds', () => {
  it('①② の順に割り当ての ID を返す', () => {
    expect(pickedIds(view051([0, 2, 1], true))).toEqual([KOI, KOINMARU])
  })
})

describe('matchesFilter', () => {
  it('未確定', () => {
    expect(matchesFilter(view051(), 'open')).toBe(true)
    expect(matchesFilter(view051([0, 0, 1], true), 'open')).toBe(false)
  })

  it('同種ペアは ①② が両方人か両方物', () => {
    expect(matchesFilter(view051([1, 2, 0], true), 'sameKind')).toBe(true)
    expect(matchesFilter(view051([1, 0, 2], true), 'sameKind')).toBe(false)
  })

  it('物優先は ① が物', () => {
    expect(matchesFilter(view051([2, 0, 1], true), 'mono1')).toBe(true)
    expect(matchesFilter(view051([1, 0, 0], true), 'mono1')).toBe(false)
  })

  it('②未定は ② を選べるのに ① だけ (確定済みも含む)', () => {
    expect(matchesFilter(view051([1, 0, 0], true), 'second')).toBe(true)
    expect(matchesFilter(view051(), 'second')).toBe(true)
    expect(matchesFilter(view051([1, 0, 2], true), 'second')).toBe(false)
    // 候補が 1 つしか無ければ ② は選べないので出さない
    const single = viewOf('051', [item('鯉太郎', 'こい')])
    expect(matchesFilter(single, 'second')).toBe(false)
  })

  it('2択+ は候補が 2 つ以上', () => {
    expect(matchesFilter(view051(), 'multi')).toBe(true)
    expect(
      matchesFilter(viewOf('051', [item('鯉太郎', 'こい')]), 'multi')
    ).toBe(false)
  })
})

describe('repLevel', () => {
  it('確定済みの代表の数。未確定は 0', () => {
    expect(repLevel(view051([2, 0, 1], false))).toBe(0)
    expect(repLevel(view051([0, 0, 1], true))).toBe(1)
    expect(repLevel(view051([2, 0, 1], true))).toBe(2)
    // 確定でも代表が無ければ 0
    expect(repLevel(view051([0, 0, 0], true))).toBe(0)
  })
})

describe('decadeBreakdown', () => {
  it('十の位ごとに 未確定 / ① だけ / ①② の数を出す', () => {
    const at = (
      num: string,
      ranks: [number, number, number],
      confirmed: boolean
    ) => ({
      ...view051(ranks, confirmed),
      num,
    })
    const progress = decadeBreakdown([
      at('001', [0, 0, 1], true),
      at('002', [0, 0, 0], false),
      at('003', [2, 0, 1], true),
      at('095', [2, 0, 1], true),
    ])
    expect(progress).toHaveLength(10)
    expect(progress[0]).toEqual({ total: 3, counts: [1, 1, 1] })
    expect(progress[9]).toEqual({ total: 1, counts: [0, 0, 1] })
    expect(progress[5]).toEqual({ total: 0, counts: [0, 0, 0] })
  })
})

describe('confirmOp (次々と確定)', () => {
  it('代表があって未確定なら、その代表のまま確定する', () => {
    expect(confirmOp(view051([0, 0, 1], false))).toEqual({
      op: 'reps',
      pegId: 'dec:051',
      category: 'number',
      ids: [KOI],
      confirmed: true,
    })
  })

  it('代表が空なら 人の 1 番手 ① と 物の 1 番手 ② で確定する', () => {
    expect(defaultPickIds(view051())).toEqual([KOITARO, KOI])
    expect(confirmOp(view051())).toMatchObject({ ids: [KOITARO, KOI] })
  })

  it('片方しか無ければその側の 2 番手まで', () => {
    const people = viewOf('051', [
      item('鯉太郎', 'こい'),
      item('小犬丸', 'こいん'),
    ])
    expect(defaultPickIds(people)).toEqual([KOITARO, KOINMARU])
  })

  it('確定済みと候補なしは送らない', () => {
    expect(confirmOp(view051([0, 0, 1], true))).toBeNull()
    expect(confirmOp(viewOf('051', []))).toBeNull()
  })
})
