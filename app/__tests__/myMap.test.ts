import { describe, it, expect } from 'vitest'
import { MY_MAP_LAYOUT, buildMyMap, buildMyTiles } from '../lib/myMap'
import { getMapBounds } from '../lib/yearMap'
import { MY_LIST, classifyMy, isLeapAffected, myCodeOf } from '../lib/myCode'

import { item, viewOf } from './numberViewFixture'

describe('buildMyTiles (曜日 › MYマップ)', () => {
  const numbers = [
    viewOf('319', [item('さいく', 'さいく', { imageUrl: 'p319' })]),
    viewOf('116', [
      item('いいろ', 'いいろ', { imageUrl: 'h116' }),
      item('いろ', 'いろ', { role: 'object', imageUrl: 'm116' }),
    ]),
  ]
  const dates = [
    viewOf('1115', [item('いいいこ', 'いいいこ', { imageUrl: 'd1115' })]),
  ]

  it('月 1〜12 × 年頭 15〜24 の 120 枚を、月の順・年頭の順で並べる', () => {
    const tiles = buildMyTiles(numbers, dates)
    expect(tiles).toHaveLength(120)
    expect(tiles[0]).toMatchObject({ num: '115', month: 1, head: 15 })
    expect(tiles[119]).toMatchObject({ num: '1224', month: 12, head: 24 })
  })

  it('1〜9 月は番号の辞書、10〜12 月は日付の辞書の絵を使う', () => {
    const byNum = new Map(
      buildMyTiles(numbers, dates).map((tile) => [tile.num, tile])
    )
    expect(byNum.get('319')).toMatchObject({ code: 3, img: 'p319' })
    expect(byNum.get('1115')).toMatchObject({ img: 'd1115' })
    expect(byNum.get('1015')).toMatchObject({ entry: null, id: null })
  })

  it('代表① (並びの先頭) の絵を出す', () => {
    const repIsObject = [
      viewOf('116', [
        item('いろ', 'いろ', { role: 'object', repRank: 1, imageUrl: 'm116' }),
        item('いいろ', 'いいろ', { imageUrl: 'h116' }),
      ]),
    ]
    const tiles = buildMyTiles(repIsObject, dates)
    expect(tiles.find((tile) => tile.num === '116')).toMatchObject({
      id: 'a_いろ',
      img: 'm116',
    })
  })
})

describe('classifyMy (MYコードの末尾の組、D-0300)', () => {
  it('X (月) がコードと同じなら up、Z (一の位) がコードと同じなら down、真ん中の桁は見ない', () => {
    expect(classifyMy('319')).toBe('up')
    expect(classifyMy('116')).toBe('down')
    expect(classifyMy('621')).toBe('down')
    expect(classifyMy('515')).toBe('1')
    expect(classifyMy('120')).toBe('6')
  })
  it('120 個をどれか 1 つの組に分ける', () => {
    expect(MY_LIST).toHaveLength(120)
    expect(MY_LIST.every((num) => classifyMy(num) !== '')).toBe(true)
  })
})

describe('isLeapAffected (うるう年に −1 するマス、D-0301)', () => {
  it('1・2 月の 20 個だけ', () => {
    const leap = MY_LIST.filter((num) => {
      const my = myCodeOf(num)
      return my !== undefined && isLeapAffected(my)
    })
    expect(leap).toHaveLength(20)
    expect(leap[0]).toBe('115')
    expect(leap.at(-1)).toBe('224')
  })
})

describe('buildMyMap (MYマップの配置 M-2)', () => {
  const cells = buildMyMap(buildMyTiles([], []))

  it('横 8 × 縦 14 に 120 枚がちょうど入り、空きマスもあふれも無い', () => {
    const bounds = getMapBounds(MY_MAP_LAYOUT)
    expect([bounds.cols, bounds.rows]).toEqual([8, 14])
    expect(cells.flatMap((c) => c.tiles)).toHaveLength(120)
    for (const cell of cells.filter((c) => !c.strip)) {
      expect(cell.tiles).toHaveLength(cell.w * cell.h)
    }
  })

  it('区画の番号は、その組の番号だけ', () => {
    for (const cell of cells) {
      const group = cell.group
      for (const tile of cell.tiles) expect(classifyMy(tile.num)).toBe(group)
    }
  })

  it('0 の帯は 9 枚ずつ、up は 10 枚、down は 12 枚', () => {
    const strip = (label: string) =>
      cells.find((c) => c.label === label)?.tiles.length
    expect([strip('0-1'), strip('0-2'), strip('up'), strip('down')]).toEqual([
      9, 9, 10, 12,
    ])
  })
})
