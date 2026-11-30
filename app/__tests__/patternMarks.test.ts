import { describe, expect, it } from 'vitest'
import { charOwners, patternRanges } from '../lib/patternMarks'
import { grade, patternName, patternShort, worstIdOf } from '../lib/worstRank'

describe('patternRanges (rankey の当たる所)', () => {
  it('本体の 1 桁の拍と接尾の余りを分ける (梨原 なしは+ら AAA|.)', () => {
    const g = grade('748', 'なしは+ら', 'AAA|.')
    expect(patternRanges(g)).toEqual({
      regular3: [
        [0, 1],
        [1, 2],
        [2, 3],
      ],
      rest1: [[4, 5]],
    })
  })

  it('2 文字の印 (拗音 x) と境界またぎの内側・外側を拾う (キャストリス Axv|v..)', () => {
    const g = grade('983', 'きゃす+とり', 'Axv|v..')
    expect(patternRanges(g)).toMatchObject({
      youon: [[0, 2]],
      halfOverflow: [
        [2, 3],
        [4, 5],
      ],
      rest2: [
        [5, 6],
        [6, 7],
      ],
    })
  })

  it('番号の形でしか分かれない型も rankey の記号に当てる (レミ 003 _CB| = 00 の片方だけ省く)', () => {
    const g = grade('003', 'れみ', '_CB|')
    expect(g.ids).toEqual(['zeroHalf'])
    expect(patternRanges(g)).toEqual({ zeroHalf: [[0, 1]] })
  })

  it('概念は rankey に印が無いので塗らない', () => {
    const g = grade('201', 'にんい', 'AAA|', true)
    expect(patternRanges(g).concept).toEqual([])
  })
})

describe('charOwners (文字ごとの型)', () => {
  it('同じ文字に複数の型が当たるときは悪い方を残す (オンキ 009 BAA|m)', () => {
    const g = grade('009', 'おんき', 'BAA|m')
    expect(g.ids).toEqual(['mix', 'zeroRead'])
    expect(charOwners(g)).toEqual(['zeroRead', null, null, null, 'mix'])
  })
})

describe('呼び名と短い名前 (D-0233 / D-0236)', () => {
  it('順位の番号を出さず、呼び名と説明で書く', () => {
    expect(patternName('rest1')).toBe('[|.] 語末の余り: 1 拍')
    expect(patternName('zeroRead')).toBe('[先頭桁 0 読み] 先頭桁の 0 を読む')
  })

  it('バッジは一番悪い型の短い名前', () => {
    const g = grade('748', 'なしは+ら', 'AAA|.')
    expect(patternShort(worstIdOf(g))).toBe('余')
  })
})
