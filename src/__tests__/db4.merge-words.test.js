import { describe, expect, it } from 'vitest'
import { applyMerge, mergePlan } from '../db4/merge-words.js'
import { checkIntegrity } from '../db4/integrity.js'
import { syncNumber } from '../db4/sync-number.js'

const w = (id, text, source) => ({
  id,
  text,
  labels: [],
  ...(source ? { source } : {}),
})
const sym = (id, kind, links) => ({
  id,
  kind,
  links,
  wordIds: [...new Set(links.map((l) => l.wordId))],
})
const link = (wordId, role, order = 0) => ({ wordId, role, order })

describe('syncNumber: 他の記号の同じ表記の語に結び付ける', () => {
  it('足した語は hex の同じ表記の語と共有し、その語のタグを消さない', () => {
    const near = [w('w_hexword', 'ジーク', 'aot')]
    const nearUsage = new Map([
      ['w_hexword', [{ id: 'hex:41', kind: 'hex', roles: ['hex'] }]],
    ])
    const result = syncNumber({
      nextDoc: {
        num: '419',
        slots: { wh1: { word: 'ジーク', kana: 'じーく' } },
      },
      near,
      nearUsage,
      issue: () => 'w_new0000000',
    })
    expect(result.symbol.wordIds).toEqual(['w_hexword'])
    expect(result.upsertWords).toEqual([])
  })

  it('消した語の位置に足した語は、前の語の画像を引き継がない', () => {
    const prevSymbol = sym('num:419', 'num', [link('w_old', 'person')])
    const prevWords = [{ ...w('w_old', 'エレン'), imageUrl: 'https://x/old' }]
    const result = syncNumber({
      prevSymbol,
      prevWords,
      nextDoc: {
        num: '419',
        slots: { wh1: { word: 'ジーク', kana: 'じーく' } },
      },
      issue: () => 'w_new0000000',
    })
    expect(result.upsertWords).toHaveLength(1)
    expect(result.upsertWords[0].text).toBe('ジーク')
    expect(result.upsertWords[0].imageUrl).toBeUndefined()
  })

  it('同じ kind の別の記号の語には結び付けない (C9)', () => {
    const near = [w('w_other', 'ジーク')]
    const nearUsage = new Map([
      ['w_other', [{ id: 'num:420', kind: 'num', roles: ['person'] }]],
    ])
    const result = syncNumber({
      nextDoc: {
        num: '419',
        slots: { wh1: { word: 'ジーク', kana: 'じーく' } },
      },
      near,
      nearUsage,
      issue: () => 'w_new0000000',
    })
    expect(result.symbol.wordIds).toEqual(['w_new0000000'])
  })
})
