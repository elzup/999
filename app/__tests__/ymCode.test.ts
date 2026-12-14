import { describe, it, expect } from 'vitest'
import type { NumberEntry } from '../data/schema'
import { MY_LIST, myCodeOf } from '../lib/myCode'
import { buildUnits, getMapBounds } from '../lib/yearMap'
import {
  YM_LIST,
  YM_MAP_FLAT_LAYOUT,
  YM_MAP_LAYOUT,
  buildYmFlatMap,
  buildYmMap,
  buildYmTiles,
  classifyYm,
  classifyYmFlat,
  headsOfResidue,
  residueOf,
  ymCodeOf,
  ymNumberOf,
} from '../lib/ymCode'

const entry = (num: string, over: Partial<NumberEntry>): NumberEntry => ({
  num,
  w1: '',
  w1k: '',
  w2: '',
  w2k: '',
  hito: '',
  mono: '',
  gainen: '',
  catScore: null,
  w1Score: null,
  w2Score: null,
  ...over,
})

describe('YMコード (年頭 mod 4 × 月、D-0305)', () => {
  it('余りは 1〜4 で、割り切れる年頭 (16 / 20 / 24) は 4', () => {
    expect(residueOf(16)).toBe(4)
    expect(residueOf(17)).toBe(1)
    expect(residueOf(15)).toBe(3)
    expect(headsOfResidue(4)).toEqual([16, 20, 24])
    expect(headsOfResidue(3)).toEqual([15, 19, 23])
  })

  it('番号は 101〜412 の 48 個 (余り → 月の順)', () => {
    expect(YM_LIST).toHaveLength(48)
    expect(YM_LIST[0]).toBe('101')
    expect(YM_LIST.at(-1)).toBe('412')
    expect(ymNumberOf(4, 3)).toBe(403)
  })

  it('MYコードの 120 個と、同じ月・同じ余りなら同じコード', () => {
    for (const num of MY_LIST) {
      const my = myCodeOf(num)
      if (!my) throw new Error(num)
      const ym = ymCodeOf(String(ymNumberOf(residueOf(my.head), my.month)))
      expect(ym?.code).toBe(my.code)
    }
  })

  it('末尾の組: X (余り) = コードは up、Z (月の一の位) = コードは down', () => {
    expect(classifyYm('409')).toBe('up')
    expect(classifyYm('402')).toBe('down')
    expect(classifyYm('405')).toBe('0')
    const count: Record<string, number> = {}
    for (const num of YM_LIST) {
      const group = classifyYm(num)
      count[group] = (count[group] ?? 0) + 1
    }
    expect(count).toEqual({
      up: 8,
      down: 5,
      '0': 7,
      '1': 4,
      '2': 4,
      '3': 4,
      '4': 4,
      '5': 7,
      '6': 5,
    })
  })
})

describe('YMマップ (Y-2、横 7 × 縦 7)', () => {
  const numbers = [entry('403', { wh1: 'しまさ', wh1Img: 'p403' })]

  it('48 枚を組ごとの区画に割り当て、どの枚も自分の組の区画に入る', () => {
    const tiles = buildYmTiles(numbers)
    expect(tiles.find((tile) => tile.num === '403')).toMatchObject({
      code: 2,
      img: 'p403',
    })
    const cells = buildYmMap(tiles)
    const placed = cells.flatMap((cell) =>
      cell.tiles.map((tile) => ({ group: cell.group, num: tile.num }))
    )
    expect(placed).toHaveLength(48)
    for (const { group, num } of placed) expect(classifyYm(num)).toBe(group)
  })

  it('横 7 × 縦 7 で、帯でない区画に空きマスが無い', () => {
    const bounds = getMapBounds(YM_MAP_LAYOUT)
    expect(bounds).toMatchObject({ cols: 7, rows: 7 })
    for (const cell of buildYmMap(buildYmTiles([]))) {
      if (!cell.strip) expect(cell.tiles).toHaveLength(cell.w * cell.h)
    }
  })
})

describe('YMマップの «up/dw なし» (U-1、D-0313)', () => {
  const cells = buildYmFlatMap(buildYmTiles([]))

  it('48 枚をコード 0〜6 の区画に割り当て、あふれない', () => {
    const placed = cells.flatMap((cell) =>
      cell.tiles.map((tile) => ({ group: cell.group, num: tile.num }))
    )
    expect(placed).toHaveLength(48)
    for (const { group, num } of placed) expect(classifyYmFlat(num)).toBe(group)
    for (const cell of cells) {
      expect(cell.tiles.length).toBeLessThanOrEqual(cell.w * cell.h)
    }
    expect(getMapBounds(YM_MAP_FLAT_LAYOUT)).toMatchObject({ cols: 8, rows: 7 })
  })

  it('段は下から詰め、空きは一番上の行の右に残る', () => {
    const units = buildUnits(cells).filter((unit) => unit.group === '1')
    // 1 は 5 枚。下の行 (y=7) に 4 枚、上の行 (y=6) の左端に 1 枚
    const at = (gx: number, gy: number) =>
      units.find((unit) => unit.gx === gx && unit.gy === gy)?.tile?.num ?? null
    expect([2, 3, 4, 5].map((gx) => at(gx, 7))).toEqual([
      '106',
      '204',
      '207',
      '305',
    ])
    expect([2, 3, 4, 5].map((gx) => at(gx, 6))).toEqual([
      '408',
      null,
      null,
      null,
    ])
  })
})

describe('曜日テスト 分解 (YM) の YM の答え', () => {
  it('年頭 + 月 のコードが YM の表のコード (閏年の 1・2 月は −1) と同じ', async () => {
    const { calculateWeekday, isLeapYear, weekdayPartCodes } = await import(
      '../lib/weekday'
    )
    const { ymCodeOf } = await import('../lib/ymCode')
    for (const date of [
      '2061/10/28',
      '2000/01/15',
      '1900/02/03',
      '2024/02/29',
      '1582/10/15',
      '2399/12/31',
    ]) {
      const result = calculateWeekday(date)
      if (!result) throw new Error(date)
      const codes = weekdayPartCodes(result)
      const ym = residueOf(Math.floor(result.year / 100)) * 100 + result.month
      const leap = isLeapYear(result.year) && result.month <= 2 ? 1 : 0
      const table = ymCodeOf(String(ym))?.code ?? -1
      expect((codes.century + codes.month) % 7).toBe((table - leap + 7) % 7)
      // YM + 年足 + 日 で曜日になる
      expect((codes.century + codes.month + codes.year + codes.day) % 7).toBe(
        result.weekdayIndex
      )
    }
  })
})

describe('曜日の解説の分解 (YM、D-0316)', () => {
  it('YM では «YM / 年足 / 日» の 3 つで、YM の欄は番号、足すと曜日になる', async () => {
    const { calculateWeekday } = await import('../lib/weekday')
    const { pairsOf } = await import('../components/WeekdayCalcTab')
    const result = calculateWeekday('2061/10/28')
    if (!result) throw new Error('2061/10/28')
    const pairs = pairsOf(result, true)
    expect(pairs.map((p) => p.label)).toEqual(['YM', '年足', '日'])
    expect(pairs[0].input).toBe('410')
    const total = pairs.reduce((sum, p) => sum + p.code, 0)
    expect(total % 7).toBe(result.weekdayIndex)
    expect(pairsOf(result, false).map((p) => p.label)).toEqual([
      '年頭',
      '年足',
      '月',
      '日',
    ])
  })
})
