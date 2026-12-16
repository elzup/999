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
  ymWeekdayOf,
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

  it('MYコードと同じ月・同じ余りなら、3〜12 月は同じコードで 1・2 月は 1 大きい', () => {
    for (const num of MY_LIST) {
      const my = myCodeOf(num)
      if (!my) throw new Error(num)
      const ym = ymCodeOf(String(ymNumberOf(residueOf(my.head), my.month)))
      // 1・2 月は前の年で引くぶん、年足が 1 (閏年なら 2) 小さくなるのを YM の側で 1 足しておく
      const shift = my.month <= 2 ? 1 : 0
      expect(ym?.code).toBe((my.code + shift) % 7)
    }
  })

  it('末尾の組: X (余り) = コードは up、Z (月の一の位) = コードは down', () => {
    expect(classifyYm('409')).toBe('up')
    expect(classifyYm('301')).toBe('down')
    expect(classifyYm('402')).toBe('3')
    expect(classifyYm('405')).toBe('0')
    const count: Record<string, number> = {}
    for (const num of YM_LIST) {
      const group = classifyYm(num)
      count[group] = (count[group] ?? 0) + 1
    }
    expect(count).toEqual({
      up: 7,
      down: 5,
      '0': 6,
      '1': 4,
      '2': 4,
      '3': 6,
      '4': 4,
      '5': 7,
      '6': 5,
    })
  })
})

describe('YMマップ (Y-2、横 6 × 縦 8)', () => {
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

  it('横 6 × 縦 8 で、帯でない区画に空きマスが無い', () => {
    const bounds = getMapBounds(YM_MAP_LAYOUT)
    expect(bounds).toMatchObject({ cols: 6, rows: 8 })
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
    // 1 は 7 枚。下の行 (y=7) に 4 枚、上の行 (y=6) の左から 3 枚
    const at = (gx: number, gy: number) =>
      units.find((unit) => unit.gx === gx && unit.gy === gy)?.tile?.num ?? null
    expect([2, 3, 4, 5].map((gx) => at(gx, 7))).toEqual([
      '102',
      '106',
      '204',
      '207',
    ])
    expect([2, 3, 4, 5].map((gx) => at(gx, 6))).toEqual([
      '301',
      '305',
      '408',
      null,
    ])
  })
})

describe('YM で曜日を引く (1・2 月は前の年、閏の判定なし)', () => {
  it('1500〜2500 年の毎日で、YM + 年足 + 日 が Date の曜日と一致する', () => {
    const DAY_MS = 24 * 60 * 60 * 1000
    const end = Date.UTC(2500, 11, 31)
    for (let t = Date.UTC(1500, 0, 1); t <= end; t += DAY_MS) {
      const d = new Date(t)
      const w = ymWeekdayOf(
        d.getUTCFullYear(),
        d.getUTCMonth() + 1,
        d.getUTCDate()
      )
      if (w.weekday !== d.getUTCDay()) throw new Error(d.toISOString())
    }
  })

  it('1・2 月は年頭も年足も前の年で読む (2000/1 → 1999 → YM 301 と 99)', () => {
    expect(ymWeekdayOf(2000, 1, 1)).toMatchObject({
      year: 1999,
      ymNum: 301,
      tail: 99,
      weekday: 6,
    })
    expect(ymWeekdayOf(2000, 3, 1)).toMatchObject({ ymNum: 403, tail: 0 })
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
    // 1・2 月は前の年の YM と年足 (2024/02/29 → 2023 → 402 と 23)
    const leapDay = calculateWeekday('2024/02/29')
    if (!leapDay) throw new Error('2024/02/29')
    const leapPairs = pairsOf(leapDay, true)
    expect(leapPairs.map((p) => p.input)).toEqual(['402', '23', '29'])
    expect(leapPairs.reduce((sum, p) => sum + p.code, 0) % 7).toBe(
      leapDay.weekdayIndex
    )
    expect(pairsOf(result, false).map((p) => p.label)).toEqual([
      '年頭',
      '年足',
      '月',
      '日',
    ])
  })
})
