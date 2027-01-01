import { describe, it, expect } from 'vitest'
import { tablesFromRules } from '../lib/reading'
import { buildReadingWarns } from '../lib/readingWarn'
import { item, viewOf } from './numberViewFixture'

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
      viewOf('116', [
        item('いいろ', 'いいろ'),
        item('X', 'いいこ', { role: 'object' }),
      ]),
      viewOf('117', [item('Y', 'いいこ')]),
    ]
    const groups = buildReadingWarns(tables, numbers)
    expect(groups).toEqual([
      {
        read: '115',
        items: [
          {
            num: '116',
            id: 'a_X',
            label: '物1',
            word: 'X',
            kana: 'いいこ',
            isDate: false,
          },
          {
            num: '117',
            id: 'a_Y',
            label: '人1',
            word: 'Y',
            kana: 'いいこ',
            isDate: false,
          },
        ],
      },
    ])
  })

  it('日付の辞書は番号と同じ番号を数えず、4 桁は 4 桁で読む', () => {
    const numbers = [viewOf('115', [item('A', 'いいこ')])]
    const dates = [
      viewOf('115', [item('A', 'いいこ')]),
      viewOf('1115', [item('B', 'いいいこ')]),
      viewOf('1116', [item('C', 'いいいこ')]),
    ]
    const groups = buildReadingWarns(tables, numbers, dates)
    expect(groups).toEqual([
      {
        read: '1115',
        items: [
          {
            num: '1116',
            id: 'a_C',
            label: '人1',
            word: 'C',
            kana: 'いいいこ',
            isDate: true,
          },
        ],
      },
    ])
  })

  it('短い名前は人・物ごとの並びの順 (動作は物で数える)', () => {
    const numbers = [
      viewOf('116', [
        item('P', 'いいろ'),
        item('Q', 'いいこ', { role: 'action' }),
        item('R', 'いいこ'),
        item('S', 'いいこ', { role: 'object' }),
      ]),
    ]
    const [group] = buildReadingWarns(tables, numbers)
    expect(group.items.map((w) => w.label)).toEqual(['物1', '人2', '物2'])
  })
})
