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

describe('出典だけ違う同じ表記の語', () => {
  // 079 の形: 凪#akiba と、後から足した 凪#シノネク (よみが空)
  const build = (kana2) =>
    convert({
      tags: [
        { docId: 't_ak', code: 'akiba', title: 'アキバ冥途戦争', short: '' },
        { docId: 't_sn', code: 'シノネク', title: 'シノネク', short: '' },
      ],
      words: [
        word('w_a', 'ナギ'),
        word('w_n1', '凪', { sourceId: 't_ak' }),
        word('w_n2', '凪', { sourceId: 't_sn' }),
      ],
      symbols: [
        {
          docId: 'num:079',
          kind: 'num',
          extras: {},
          links: [
            { wordId: 'w_a', role: 'person', order: 0, kana: 'なぎ' },
            { wordId: 'w_n1', role: 'person', order: 1, kana: 'なぎ' },
            {
              wordId: 'w_n2',
              role: 'person',
              order: 2,
              ...(kana2 ? { kana: kana2 } : {}),
            },
          ],
        },
      ],
      imageSlots: [],
    }).tables
  const docOf = (t) => {
    const { symbols, words } = toLegacySymbols(t)
    return toNumberDoc(
      symbols.find((s) => s.id === 'num:079'),
      words
    )
  }
  it.each([
    ['よみが空', ''],
    ['よみが同じ', 'なぎ'],
  ])('%s でも別の欄にする (同じ欄だと画像の置き場を取り違える)', (_, kana2) => {
    const doc = docOf(build(kana2))
    expect(doc.slots.wh2.word).toBe('凪#akiba')
    expect(doc.slots.wh3.word).toBe('凪#シノネク')
  })
})
