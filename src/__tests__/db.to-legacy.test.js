// 新しい表 → 今の形 (画面と API が読む形)
import { describe, expect, it } from 'vitest'
import { toNumberDoc } from '../db4/to-legacy.js'
import { convert } from '../db/convert.js'
import { validateNumberDoc } from '../firestore/number-doc.js'
import { legacySymbolId, toLegacySymbols } from '../db/to-legacy.js'

const word = (docId, text, extra = {}) => ({
  docId,
  text,
  labels: [],
  ...extra,
})

const { tables } = convert({
  tags: [{ docId: 't_ml', code: 'ml', title: 'ミリマス', short: 'ミリ' }],
  words: [
    word('w_maki', '真姫', { sourceId: 't_ml' }),
    word('w_ki', '木'),
    word('w_maki2', '薪'),
  ],
  symbols: [
    {
      docId: 'num:009',
      kind: 'num',
      extras: {},
      rep: { picks: [{ wordId: 'w_maki2' }], confirmed: true },
      links: [
        { wordId: 'w_maki', role: 'person', order: 0, kana: 'まき' },
        { wordId: 'w_ki', role: 'thing', order: 0, kana: 'き' },
        { wordId: 'w_maki2', role: 'thing', order: 1, kana: 'まき' },
      ],
    },
  ],
  imageSlots: [],
})

describe('今の記号の ID', () => {
  it('10 月の peg は 1001〜1031 の日付に戻る', () => {
    expect(legacySymbolId('dec:005', 'date')).toBe('date:1005')
    expect(legacySymbolId('dec:005', 'number')).toBe('num:005')
    expect(legacySymbolId('dec:1005', 'archive')).toBe('date:1005')
  })
  it('時刻は今の形に置き場が無い', () => {
    expect(legacySymbolId('dec:005', 'time')).toBeNull()
  })
})

describe('番号の文書', () => {
  const { symbols, words } = toLegacySymbols(tables)
  const doc = toNumberDoc(
    symbols.find((s) => s.id === 'num:009'),
    words
  )
  it('作品タグ付きの表記と、登録順の並びになる (代表を選んでも枠は動かない)', () => {
    expect(doc.hito).toBe('真姫#ml')
    expect(doc.mono).toBe('木,薪')
    expect(doc.slots.wm2.word).toBe('薪')
  })
  it('代表と確定の印が残る', () => {
    expect(doc.rep.confirmed).toBe(true)
    expect(doc.rep.picks).toHaveLength(1)
    expect(doc.rep.picks[0].w).toBe('薪')
  })
  it('画像の無い語の枠も imageUrl を空文字で持ち、保存前の検証を通る', () => {
    expect(doc.slots.wm2.imageUrl).toBe('')
    expect(validateNumberDoc('009', { ...doc, source: 'console' })).toEqual({
      ok: true,
    })
  })
})

describe('出典だけ違う同じ語', () => {
  // 表では別の語になるが、今の形では 1 つの欄。別の欄にすると 3 つを超えた分が slots から落ちる
  const { tables: t } = convert({
    tags: [
      { docId: 't_cg', code: 'cg', title: 'コードギアス', short: '' },
      { docId: 't_tr', code: 'tr', title: 'トリッカル', short: '' },
    ],
    words: [
      word('w_k1', 'カレン', { sourceId: 't_cg' }),
      word('w_a', '花蓮'),
      word('w_b', '可憐'),
      word('w_k2', 'カレン', { sourceId: 't_tr' }),
    ],
    symbols: [
      {
        docId: 'num:009',
        kind: 'num',
        extras: {},
        links: [
          { wordId: 'w_k1', role: 'person', order: 0, kana: 'かれん' },
          { wordId: 'w_a', role: 'person', order: 1, kana: 'かれん' },
          { wordId: 'w_b', role: 'person', order: 2, kana: 'かれん' },
          { wordId: 'w_k2', role: 'person', order: 3, kana: 'かれん' },
        ],
      },
    ],
    imageSlots: [],
  })
  it('1 つの欄にまとまり、人の欄が 3 つに収まる', () => {
    const { symbols, words } = toLegacySymbols(t)
    const doc = toNumberDoc(
      symbols.find((s) => s.id === 'num:009'),
      words
    )
    expect(doc.slots.wh1.word).toBe('カレン#cg#tr')
    expect(doc.slots.wh3.word).toBe('可憐')
  })
})

describe('出典だけ違う同じ語を、よみを付けずに足した', () => {
  // 900 で起きた形: 後から足した カレン#ﾄﾘｯｶﾙ の assignment だけよみが空だった
  const build = (k2Kana) =>
    convert({
      tags: [
        { docId: 't_cg', code: 'cg', title: 'コードギアス', short: '' },
        { docId: 't_tr', code: 'tr', title: 'トリッカル', short: '' },
      ],
      words: [
        word('w_a', 'クマ'),
        word('w_k1', 'カレン', { sourceId: 't_cg' }),
        word('w_b', '紅蓮'),
        word('w_k2', 'カレン', { sourceId: 't_tr' }),
      ],
      symbols: [
        {
          docId: 'num:900',
          kind: 'num',
          extras: {},
          links: [
            { wordId: 'w_a', role: 'person', order: 0, kana: 'くま' },
            { wordId: 'w_k1', role: 'person', order: 1, kana: 'かれん' },
            { wordId: 'w_b', role: 'person', order: 2, kana: 'ぐれん' },
            {
              wordId: 'w_k2',
              role: 'person',
              order: 3,
              ...(k2Kana ? { kana: k2Kana } : {}),
            },
          ],
        },
      ],
      imageSlots: [],
    }).tables
  const docOf = (t) => {
    const { symbols, words } = toLegacySymbols(t)
    return toNumberDoc(
      symbols.find((s) => s.id === 'num:900'),
      words
    )
  }
  it('よみが空でも同じ表記の欄にまとまり、よみは先の語のもの', () => {
    const doc = docOf(build(''))
    expect(doc.slots.wh2).toMatchObject({
      word: 'カレン#cg#tr',
      kana: 'かれん',
    })
    expect(doc.slots.wh3.word).toBe('紅蓮')
  })
  it('よみが違えば別の語なのでまとめない', () => {
    const doc = docOf(build('かれ'))
    expect(doc.slots.wh2.word).toBe('カレン#cg')
  })
})
