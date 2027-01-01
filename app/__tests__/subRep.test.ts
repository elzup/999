import { describe, it, expect } from 'vitest'
import { restRepsOf, withAllReps } from '../lib/subRep'
import type { RenderedCell } from '../lib/yearMap'
import { item, viewOf } from './numberViewFixture'

const full = viewOf('116', [
  item('いいろ', 'いいろ', { repRank: 1, imageUrl: 'h1' }),
  item('いろ', 'いろ', { role: 'object', repRank: 2, imageUrl: 'm1' }),
  item('いろは', 'いろは', { repRank: 3, imageUrl: 'h2', work: 'g' }),
  item('いろり', 'いろり', { role: 'object', imageUrl: 'm2' }),
])

describe('restRepsOf (代表②以降、D-0314)', () => {
  it('代表の順位の順に返す。代表でない語では埋めない', () => {
    expect(restRepsOf(full, 'a_いいろ').map((c) => c.word.text)).toEqual([
      'いろ',
      'いろは',
    ])
  })

  it('マスに出している候補は除く', () => {
    expect(restRepsOf(full, 'a_いろ').map((c) => c.word.text)).toEqual([
      'いろは',
    ])
  })

  it('代表②が無ければ空', () => {
    const one = viewOf('116', [item('いいろ', 'いいろ', { repRank: 1 })])
    expect(restRepsOf(one, 'a_いいろ')).toEqual([])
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
          { xy: '16', z: '3', num: '116', id: 'a_いいろ', img: 'h1' },
          { xy: '99', z: '3', num: '199', id: null },
        ],
      },
    ] as RenderedCell[]
    const [cell] = withAllReps(cells, new Map([['116', full]]))
    expect(cell.tiles[0].rest).toEqual([
      { img: 'm1', word: 'いろ', concept: false },
      { img: 'h2', word: 'いろは', concept: true },
    ])
    // 辞書に無い番号は割らない
    expect(cell.tiles[1].rest).toBeUndefined()
  })
})
