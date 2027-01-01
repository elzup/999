// 代表を選ぶ面の候補 (candidateRows) は、出典タグが 2 つ以上ある旧形式の語をタグごとの行に分ける (D-0039)。
// 代表・評価・画像はタグ 1 つの語で引く。編集画面はタグを構造化した形で持つので分けない (D-0370)
import { describe, expect, it } from 'vitest'
import type { NumberDoc } from '../lib/numberApi'
import { slotRows, splitRows } from '../lib/numberDetail'

const doc: NumberDoc = {
  num: '339',
  slots: {
    wh1: {
      word: '美咲#bang#ml',
      kana: 'みさき',
      tagImages: { bang: 'b.webp', ml: 'm.webp' },
    },
    wh2: { word: 'ミサ', kana: 'みさ' },
  },
  rep: { picks: [{ k: 'みさき', w: '美咲#ml' }], confirmed: true },
  ratings: [{ k: 'みさき', w: '美咲#bang', v: 2 }],
}

describe('候補をタグごとの行に分ける (splitRows)', () => {
  it('保存済みの枠を出典タグごとに分け、評価・代表・画像はタグの語で引く', () => {
    const cards = splitRows(slotRows(doc), doc)
    expect(cards.map((c) => [c.key, c.word])).toEqual([
      ['wh1#bang', '美咲#bang'],
      ['wh1#ml', '美咲#ml'],
      ['wh2', 'ミサ'],
    ])
    expect(cards[0]).toMatchObject({
      rating: 2,
      repRank: 0,
      imageUrl: 'b.webp',
    })
    expect(cards[1]).toMatchObject({
      rating: null,
      repRank: 1,
      imageUrl: 'm.webp',
    })
  })
})
