import { describe, it, expect } from 'vitest'
import type { NumberEntry } from '../data/schema'
import { tablesFromRules } from '../lib/reading'
import { buildReadingWarns, slotLabelOf } from '../lib/readingWarn'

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

// 1 かな = 1 桁の表だけで足りる (い = 1・こ = 5・ろ = 6 の組み合わせしか使わない)
function singleRules() {
  const singleByDigit: Record<
    string,
    { core: string[]; sub: string[]; bad: string[] }
  > = {}
  for (let d = 0; d <= 9; d++) singleByDigit[d] = { core: [], sub: [], bad: [] }
  singleByDigit[1].core.push('い')
  singleByDigit[5].core.push('こ')
  singleByDigit[6].core.push('ろ')
  const empty = () =>
    Array.from({ length: 10 }, () =>
      Array.from({ length: 10 }, () => [] as string[])
    )
  return {
    singleByDigit,
    doubleMatrix: empty(),
    longMatrix: empty(),
    weights: {},
  }
}

const tables = tablesFromRules(singleRules())

describe('buildReadingWarns (設定 › 読み、W-2)', () => {
  it('読みで別の番号になる語を、読んだ番号ごとにまとめる', () => {
    const numbers = [
      entry('116', { wh1: 'いいろ', wh1k: 'いいろ', wm1: 'X', wm1k: 'いいこ' }),
      entry('117', { wh1: 'Y', wh1k: 'いいこ' }),
    ]
    const groups = buildReadingWarns(tables, numbers)
    expect(groups).toEqual([
      {
        read: '115',
        items: [
          { num: '116', slot: 'wm1', word: 'X', kana: 'いいこ', isDate: false },
          { num: '117', slot: 'wh1', word: 'Y', kana: 'いいこ', isDate: false },
        ],
      },
    ])
  })

  it('日付の辞書は番号と同じ番号を数えず、4 桁は 4 桁で読む', () => {
    const numbers = [entry('115', { wh1: 'A', wh1k: 'いいこ' })]
    const dates = [
      entry('115', { wh1: 'A', wh1k: 'いいこ' }),
      entry('1115', { wh1: 'B', wh1k: 'いいいこ' }),
      entry('1116', { wh1: 'C', wh1k: 'いいいこ' }),
    ]
    const groups = buildReadingWarns(tables, numbers, dates)
    expect(groups).toEqual([
      {
        read: '1115',
        items: [
          {
            num: '1116',
            slot: 'wh1',
            word: 'C',
            kana: 'いいいこ',
            isDate: true,
          },
        ],
      },
    ])
  })

  it('枠の短い名前', () => {
    expect(slotLabelOf('wh1')).toBe('人1')
    expect(slotLabelOf('wm3')).toBe('物3')
  })
})
