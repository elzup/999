// 番号の文書 → 配信データの形 (hito / mono の一覧 + かな)。段 4 で配信データを PegItem の形にしたら消す
import { describe, expect, it } from 'vitest'
import { sheetFormOfDoc } from '../firestore/sheet-bisync.js'

const NOW = '2026-10-20T00:00:00.000Z'

const doc = (over = {}) => ({
  num: '001',
  hito: '麻衣(先輩),まい#日常,レイ#pr',
  mono: '火,帯',
  gainen: '',
  slots: {
    wh1: { word: '麻衣(先輩)', kana: 'まい', imageUrl: 'img-mai' },
    wh2: { word: 'まい#日常', kana: 'まい', imageUrl: '' },
    wh3: { word: 'レイ#pr', kana: 'れい', imageUrl: 'img-rei' },
    wm1: { word: '火', kana: 'ひ', imageUrl: '' },
    wm2: { word: '帯', kana: 'おび', imageUrl: '' },
  },
  rep: { picks: [{ k: 'まい', w: '麻衣(先輩)' }], confirmed: true },
  ratings: [{ k: 'ひ', w: '火', v: 2 }],
  updatedAt: NOW,
  ...over,
})

describe('配信データの形', () => {
  it('スロットの語を一覧に、かなを枠ごとに出す', () => {
    expect(sheetFormOfDoc(doc())).toEqual({
      hito: '麻衣(先輩),まい#日常,レイ#pr',
      mono: '火,帯',
      wh1k: 'まい',
      wh2k: 'まい',
      wh3k: 'れい',
      wm1k: 'ひ',
      wm2k: 'おび',
      wm3k: '',
    })
  })

  it('4 番目以降の項目は hito から引き継ぐ', () => {
    const d = doc({ hito: '麻衣(先輩),まい#日常,レイ#pr,舞' })
    expect(sheetFormOfDoc(d).hito).toBe('麻衣(先輩),まい#日常,レイ#pr,舞')
  })

  it('アプリで消した中抜けの枠は詰め、かなも一緒に詰める', () => {
    const { wh2: _drop, ...slots } = doc().slots
    const form = sheetFormOfDoc(doc({ slots }))
    expect(form.hito).toBe('麻衣(先輩),レイ#pr')
    expect([form.wh1k, form.wh2k, form.wh3k]).toEqual(['まい', 'れい', ''])
  })
})
