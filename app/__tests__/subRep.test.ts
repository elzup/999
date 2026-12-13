import { describe, it, expect } from 'vitest'
import type { NumberEntry } from '../data/schema'
import { subSlotOf, withSubReps } from '../lib/subRep'
import type { RenderedCell } from '../lib/yearMap'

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

const full = entry('116', {
  wh1: 'いいろ',
  wh1k: 'いいろ',
  wh1Img: 'h1',
  wh2: 'いろは',
  wh2k: 'いろは',
  wh2Img: 'h2',
  wm1: 'いろ',
  wm1k: 'いろ',
  wm1Img: 'm1',
})

describe('subSlotOf (代表②、R-1)', () => {
  it('代表②があればその枠', () => {
    expect(subSlotOf(full, 'wh1', { '116': 'wh2' })).toBe('wh2')
  })

  it('代表②が無ければ ① と反対側 (人 ↔ 物) の 1 番手', () => {
    expect(subSlotOf(full, 'wh1', {})).toBe('wm1')
    expect(subSlotOf(full, 'wm1', {})).toBe('wh1')
  })

  it('反対側が無ければ ① 以外の 1 番手、ほかに無ければ null', () => {
    const humans = entry('116', { wh1: 'a', wh1k: 'a', wh2: 'b', wh2k: 'b' })
    expect(subSlotOf(humans, 'wh1', {})).toBe('wh2')
    const one = entry('116', { wh1: 'a', wh1k: 'a' })
    expect(subSlotOf(one, 'wh1', {})).toBeNull()
  })
})

describe('withSubReps', () => {
  it('区画の全部のマスに代表②の絵と語を足す', () => {
    const cells = [
      {
        label: '3',
        x: 0,
        y: 0,
        w: 1,
        h: 1,
        color: '#fff',
        group: '3',
        order: null,
        tiles: [
          { xy: '16', z: '3', num: '116', slot: 'wh1', img: 'h1' },
          { xy: '99', z: '3', num: '199', slot: null },
        ],
      },
    ] as RenderedCell[]
    const [cell] = withSubReps(cells, new Map([['116', full]]), {})
    expect(cell.tiles[0].sub).toEqual({ img: 'm1', word: 'いろ' })
    // 辞書に無い番号も «sub» を持たせて上下に割る (下半分は絵なし)
    expect(cell.tiles[1].sub).toEqual({})
  })
})
