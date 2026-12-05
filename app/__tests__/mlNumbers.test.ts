import { describe, expect, it } from 'vitest'
import {
  backspace,
  chunksOf,
  diffChunks,
  emptyAnswer,
  genDigits,
  layoutRows,
  ML_DIGITS,
  moveCaret,
  scoreAnswer,
  typeDigit,
} from '../lib/mlNumbers'

const DIGITS = '0123456789'.repeat(8)

describe('出題', () => {
  it('80 桁の 0-9 を作る', () => {
    const digits = genDigits()
    expect(digits).toHaveLength(ML_DIGITS)
    expect(digits).toMatch(/^\d+$/)
  })
})

describe('3 桁の塊と 6 桁の組', () => {
  it('80 桁は 27 塊で、最後だけ 2 桁', () => {
    const chunks = chunksOf(DIGITS)
    expect(chunks).toHaveLength(27)
    expect(chunks[0]).toEqual({ index: 0, start: 0, pair: 0, digits: '012' })
    expect(chunks[1].pair).toBe(0)
    expect(chunks[2].pair).toBe(1)
    expect(chunks[26]).toMatchObject({ start: 78, pair: 13, digits: '89' })
  })

  it('1 行 = 2 組 (12 桁)。最終行は 8 桁で組が欠ける', () => {
    const rows = layoutRows(chunksOf(DIGITS))
    expect(rows).toHaveLength(7)
    expect(rows[0].map((pair) => pair.map((c) => c.digits))).toEqual([
      ['012', '345'],
      ['678', '901'],
    ])
    expect(rows[6].map((pair) => pair.map((c) => c.digits))).toEqual([
      ['234', '567'],
      ['89'],
    ])
  })
})

describe('採点 (1 桁 1 点・減点なし)', () => {
  it('合っている桁だけ数える。空欄・間違いは 0 点', () => {
    const cells = emptyAnswer()
    const answer = cells.map((_, i) => (i < 10 ? DIGITS[i] : ''))
    expect(scoreAnswer(answer, DIGITS)).toBe(10)
    const withMiss = answer.map((d, i) => (i === 3 ? '9' : d))
    expect(scoreAnswer(withMiss, DIGITS)).toBe(9)
  })

  it('全部正解で 80 点', () => {
    expect(scoreAnswer([...DIGITS], DIGITS)).toBe(80)
  })

  it('塊ごとに match / miss / blank を付ける', () => {
    const cells = emptyAnswer().map((_, i) =>
      i < 3 ? DIGITS[i] : i === 3 ? '0' : i === 4 ? '4' : ''
    )
    const [first, second, third] = diffChunks(cells, DIGITS)
    expect(first).toMatchObject({ state: 'match', points: 3 })
    expect(second).toMatchObject({
      state: 'miss',
      points: 1,
      user: ['0', '4', ''],
    })
    expect(third).toMatchObject({ state: 'blank', points: 0 })
  })
})

describe('回答の入力', () => {
  const start = { cells: emptyAnswer(5), caret: 0 }

  it('カーソルの桁に書いて 1 つ進む', () => {
    const next = typeDigit(typeDigit(start, '1'), '2')
    expect(next).toEqual({ cells: ['1', '2', '', '', ''], caret: 2 })
  })

  it('空欄を残して先へ飛び、あとから戻って埋められる', () => {
    const skipped = typeDigit(moveCaret(start, 3), '7')
    expect(skipped).toEqual({ cells: ['', '', '', '7', ''], caret: 4 })
    const filled = typeDigit(moveCaret(skipped, 0), '5')
    expect(filled.cells).toEqual(['5', '', '', '7', ''])
  })

  it('末尾の先では書けない', () => {
    const atEnd = moveCaret(start, 99)
    expect(atEnd.caret).toBe(5)
    expect(typeDigit(atEnd, '1')).toBe(atEnd)
  })

  it('⌫ は 1 つ戻ってその桁を消す。先頭では何もしない', () => {
    const typed = typeDigit(typeDigit(start, '1'), '2')
    expect(backspace(typed)).toEqual({ cells: ['1', '', '', '', ''], caret: 1 })
    expect(backspace(start)).toBe(start)
  })
})
