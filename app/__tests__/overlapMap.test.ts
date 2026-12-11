import { describe, it, expect } from 'vitest'
import {
  GRID_CELLS,
  buildCardMarks,
  buildCells,
  buildHexMarks,
  buildOverlapData,
  describeCell,
} from '../lib/overlapMap'
import {
  LAYOUTS,
  LAYOUT_OPTIONS,
  axisLabels,
  geometryOf,
} from '../lib/overlapLayout'

describe('buildCells (カテゴリの所属は ER の定義から)', () => {
  const cells = buildCells()
  const count = (code: string) =>
    cells.filter((c) => c.categories.includes(code)).length

  it('000〜1299 の 1300 マス', () => {
    expect(cells).toHaveLength(GRID_CELLS)
  })

  it('番号 1000・日付 365・時刻 720・保管 31', () => {
    expect(count('number')).toBe(1000)
    expect(count('date')).toBe(365)
    expect(count('time')).toBe(720)
    expect(count('archive')).toBe(31)
  })

  it('10 月の日付と 10 時台は 0xx の行に乗る (D-0218)', () => {
    expect(cells[31].date).toBe('10/31')
    expect(cells[59].time).toBe('10:59')
    expect(cells[1001].categories).toEqual(['archive'])
    expect(cells[1060].categories).toEqual([])
  })

  it('1231 は日付と時刻の両方、1259 は時刻だけ', () => {
    expect(cells[1231].categories).toEqual(['date', 'time'])
    expect(cells[1259].categories).toEqual(['time'])
  })
})

describe('読み → 番号', () => {
  it('HEX はキーの 10 進展開 (FF のデータの exp)。数字だけのキーは 0XY', () => {
    const hex = new Map(buildHexMarks().map((m) => [m.label, m]))
    expect(hex.size).toBe(256)
    expect(hex.get('83')?.n).toBe(83)
    expect(hex.get('B3')).toMatchObject({ digits: '113', n: 113 })
    expect(hex.get('0A')).toMatchObject({ digits: '010', n: 10 })
    expect(hex.get('AB')?.n).toBe(1011)
    expect(hex.get('FF')).toMatchObject({ digits: '1515', n: null })
    expect([...hex.values()].filter((m) => m.n !== null)).toHaveLength(238)
  })

  it('カードは 1 拍目がランク、2 拍目がスート (8♠ はす = 833)', () => {
    const main = new Map(
      buildCardMarks()
        .filter((m) => !m.isSub)
        .map((m) => [m.label, m])
    )
    expect(main.get('8♠')).toMatchObject({ kana: 'はす', n: 833 })
    expect(main.get('A♠')?.n).toBe(833)
    expect(main.get('K♥')?.n).toBe(998)
    expect(main.get('K♣')?.n).toBe(999)
    expect(main.get('K♠')?.n).toBeNull()
  })
})

describe('describeCell', () => {
  it('所属・HEX・カードを並べる', () => {
    const data = buildOverlapData()
    const parts = describeCell(data, 833)
    expect(parts[0]).toBe('番号')
    expect(parts.join(' ')).toContain('8♠ はす')
  })
})

describe('並べ方', () => {
  for (const { id } of LAYOUT_OPTIONS) {
    it(`${id}: 1300 マスが重ならずに枠の中に入り、座標から番号に戻せる`, () => {
      const layout = LAYOUTS[id]
      const geo = geometryOf(layout)
      const spots = new Set<string>()
      for (let n = 0; n < GRID_CELLS; n++) {
        const [col, row] = layout.pos(n)
        expect(col).toBeGreaterThanOrEqual(0)
        expect(col).toBeLessThan(layout.cols)
        expect(row).toBeGreaterThanOrEqual(0)
        expect(row).toBeLessThan(layout.rows)
        spots.add(`${col},${row}`)
        const [left, top] = geo.cornerOf(n)
        expect(geo.numberAt(left + layout.cw / 2, top + layout.ch / 2)).toBe(n)
      }
      expect(spots.size).toBe(GRID_CELLS)
    })

    it(`${id}: 目盛りは図の中に収まる`, () => {
      const geo = geometryOf(LAYOUTS[id])
      for (const label of axisLabels(geo)) {
        expect(label.x).toBeGreaterThanOrEqual(0)
        expect(label.x).toBeLessThanOrEqual(geo.width)
        expect(label.y).toBeLessThanOrEqual(geo.height)
      }
    })
  }
})
