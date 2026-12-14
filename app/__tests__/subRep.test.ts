import { describe, it, expect } from 'vitest'
import type { NumberEntry } from '../data/schema'
import { restSlotsOf, withAllReps } from '../lib/subRep'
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

describe('restSlotsOf (代表②以降、D-0314)', () => {
  it('代表に付けた順に返す', () => {
    expect(restSlotsOf(full, 'wh1', { '116': ['wm1', 'wh2'] })).toEqual([
      'wm1',
      'wh2',
    ])
  })

  it('代表②が無ければ空 (代表でない語では埋めない)', () => {
    expect(restSlotsOf(full, 'wh1', {})).toEqual([])
  })

  it('① と同じ枠・今の候補に無い枠・重なりは除く', () => {
    expect(
      restSlotsOf(full, 'wh1', { '116': ['wh1', 'wm3', 'wm1', 'wm1'] })
    ).toEqual(['wm1'])
  })
})

describe('withAllReps', () => {
  it('代表②以降のある番号だけ ① の下に並べる', () => {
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
    const byNum = new Map([['116', full]])
    const [cell] = withAllReps(cells, byNum, { '116': ['wm1', 'wh2'] })
    expect(cell.tiles[0].rest).toEqual([
      { img: 'm1', word: 'いろ' },
      { img: 'h2', word: 'いろは' },
    ])
    // 辞書に無い番号・代表②の無い番号は割らない
    expect(cell.tiles[1].rest).toBeUndefined()
    const [plain] = withAllReps(cells, byNum, {})
    expect(plain.tiles[0].rest).toBeUndefined()
  })
})
