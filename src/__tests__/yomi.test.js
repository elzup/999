import { describe, it, expect } from 'vitest'
import { TWO_CHAR_YOMI, toYomiKey, buildYomiUse } from '../yomi.js'

describe('TWO_CHAR_YOMI', () => {
  it('かな2文字の読みだけを集める', () => {
    expect(TWO_CHAR_YOMI.every((y) => [...y.kana].length === 2)).toBe(true)
    expect(TWO_CHAR_YOMI.every((y) => /^\d{2}$/.test(y.digits))).toBe(true)
  })

  it('拗音系と長音系の両方を含む', () => {
    const kinds = new Set(TWO_CHAR_YOMI.map((y) => y.kind))
    expect(kinds).toEqual(new Set(['youon', 'long']))
    expect(TWO_CHAR_YOMI.find((y) => y.kana === 'ちゃ')).toMatchObject({
      digits: '58',
      kind: 'youon',
    })
    expect(TWO_CHAR_YOMI.find((y) => y.kana === 'かー')).toMatchObject({
      digits: '98',
      kind: 'long',
    })
  })
})

describe('toYomiKey', () => {
  it('カタカナ・濁点を表のキーに寄せる', () => {
    expect(toYomiKey('チャ')).toBe('ちゃ')
    // ぢゃ行はジャ行と同じく 6 行 (68) なので ちゃ (58) に潰さない
    expect(toYomiKey('ヂャ')).toBe('ぢゃ')
    expect(toYomiKey('じゃ')).toBe('じゃ') // 濁音のまま別キー (68)
  })

  it('表に無いものは null', () => {
    expect(toYomiKey('あい')).toBe(null)
    expect(toYomiKey('か')).toBe(null)
  })
})

describe('buildYomiUse', () => {
  // 割り当て 1 つ = 番号・割り当ての ID・よみ
  const row = (num, id, kana) => ({ num, id, kana })

  it('よみに現れた読みの割り当てを集める', () => {
    const use = buildYomiUse([
      row('428', 'a_p428', 'ちゃんぴおん'),
      row('283', 'a_o283', 'ちゃぶだい'),
      row('058', 'a_p058', 'ふぁん'),
    ])
    expect(use['ちゃ']).toEqual([
      { num: '283', id: 'a_o283' },
      { num: '428', id: 'a_p428' },
    ])
    expect(use['ふぁ']).toEqual([{ num: '058', id: 'a_p058' }])
  })

  it('同じ割り当ては重複させない (同じ番号の別の割り当ては残す)', () => {
    const use = buildYomiUse([
      row('288', 'a_p', 'ちゃちゃ'),
      row('288', 'a_o', 'ちゃ'),
    ])
    expect(use['ちゃ']).toEqual([
      { num: '288', id: 'a_o' },
      { num: '288', id: 'a_p' },
    ])
  })

  it('全ての読みをキーに持ち、未使用は空配列', () => {
    const use = buildYomiUse([])
    expect(Object.keys(use)).toHaveLength(TWO_CHAR_YOMI.length)
    expect(Object.values(use).every((hits) => hits.length === 0)).toBe(true)
  })

  it('長音を母音でつづった語も長音の読みに数える (かあ = かー)', () => {
    const use = buildYomiUse([
      row('985', 'a_1', 'かあこ'),
      row('985', 'a_2', 'があこ'),
      row('506', 'a_3', 'こおろ'),
      row('111', 'a_4', 'いいい'),
    ])
    expect(use['かー']).toEqual([
      { num: '985', id: 'a_1' },
      { num: '985', id: 'a_2' },
    ])
    expect(use['こー']).toEqual([{ num: '506', id: 'a_3' }])
    expect(use['いー']).toEqual([{ num: '111', id: 'a_4' }])
  })

  it('母音でつづっても数字が長音と違えば数えない (すう は 337、すー は 37)', () => {
    const use = buildYomiUse([row('337', 'a_1', 'すう')])
    expect(use['すー']).toEqual([])
  })

  it('表に無いかなを含む語は飛ばす (throw しない)', () => {
    expect(() => buildYomiUse([row('000', 'a_1', 'abc')])).not.toThrow()
  })
})
