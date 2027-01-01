import { describe, expect, it } from 'vitest'
import { headingOf } from '../lib/dateKeys'
import type { NumberDoc } from '../lib/numberApi'
import {
  withDeliveredImages,
  nextFreeSlot,
  nextRatingValue,
  ratingOf,
  repRankOf,
  slotRows,
  slotsFromRows,
  livePicks,
  planMove,
  repStatus,
} from '../lib/numberDetail'

const doc: NumberDoc = {
  num: '051',
  slots: {
    wh1: { word: '鯉', kana: 'こい', imageUrl: 'a.jpg', confirmedFor: '鯉' },
    wh2: { word: '恋', kana: 'こい' },
    wm1: {
      word: 'コイン',
      kana: 'こいん',
      imageUrl: 'b.jpg',
      confirmedFor: '故意',
    },
  },
  rep: { picks: [{ k: 'こい', w: '鯉' }], confirmed: false },
  ratings: [
    { k: 'こい', w: '鯉', v: 2 },
    { k: 'こい', w: '恋', v: 0 },
  ],
  derived: {
    ptBySlot: { wh1: 8.2, wh2: 7.0 },
  },
  updatedAt: '2026-08-29T00:00:00.000Z',
}

describe('slotRows', () => {
  it('語のあるスロットだけを 人 → 物 の番号順に出す (REQ-NDV-001)', () => {
    expect(slotRows(doc).map((row) => row.slot)).toEqual(['wh1', 'wh2', 'wm1'])
  })

  it('rankey と pt を候補ごとに載せる (REQ-NDV-001)', () => {
    const [first] = slotRows(doc)
    // rankey は保存値ではなく、かな・番号・語からその場で計算する (D-0045)
    expect(first.rankey).toBe('_AA|')
    expect(first.pt).toBe(8.2)
  })

  it('確定時点の語とずれた画像だけ stale にする (REQ-CON-005)', () => {
    const rows = slotRows(doc)
    expect(rows.find((row) => row.slot === 'wh1')?.imageStale).toBe(false)
    expect(rows.find((row) => row.slot === 'wm1')?.imageStale).toBe(true)
  })

  it('タグが付いただけの語は stale にしない', () => {
    const tagged: NumberDoc = {
      ...doc,
      slots: {
        wh1: {
          word: '鯉#g',
          kana: 'こい',
          imageUrl: 'a.jpg',
          confirmedFor: '鯉',
        },
      },
    }
    expect(slotRows(tagged)[0].imageStale).toBe(false)
  })
})

describe('ratings', () => {
  it('評価は値 (読み+語) で引く。スロット位置では引かない', () => {
    expect(ratingOf(doc, 'wh1')).toBe(2)
    expect(ratingOf(doc, 'wh2')).toBe(0)
  })

  it('同じ値をもう一度押すと未評価に戻す (0 にはしない)', () => {
    expect(nextRatingValue(2, 2)).toBeNull()
    expect(nextRatingValue(0, 0)).toBeNull()
    expect(nextRatingValue(null, 0)).toBe(0)
    expect(nextRatingValue(2, -1)).toBe(-1)
  })
})

describe('rep picks', () => {
  it('代表は値で解決する。順位は 1 始まり', () => {
    expect(repRankOf(doc, 'wh1')).toBe(1)
    expect(repRankOf(doc, 'wh2')).toBe(0)
  })

  it('今ある枠に当たらなくなった代表は数えない', () => {
    const edited: NumberDoc = {
      ...doc,
      slots: { ...doc.slots, wh1: { word: '濃い', kana: 'こい' } },
      rep: { picks: [{ k: 'こい', w: '鯉' }], confirmed: true },
    }
    expect(livePicks(doc)).toEqual([{ k: 'こい', w: '鯉' }])
    expect(livePicks(edited)).toEqual([])
  })
})

describe('並べ替え・追加・削除 (REQ-NDV-002 / 010 / 011)', () => {
  it('行を除くと保存対象から消える (削除)', () => {
    const rows = slotRows(doc).filter((row) => row.slot !== 'wh2')
    const slots = slotsFromRows(rows, doc)

    expect(Object.keys(slots)).toEqual(['wh1', 'wm1'])
  })

  it('語もかなも空の行は保存しない', () => {
    const rows = [
      ...slotRows(doc),
      { slot: 'wh3', word: '  ', kana: '', imageUrl: '' },
    ]
    expect(Object.keys(slotsFromRows(rows as never, doc))).toEqual([
      'wh1',
      'wh2',
      'wm1',
    ])
  })

  it('人 / 物 それぞれ空いている番号を返す。数に上限は無い (D-0264)', () => {
    expect(nextFreeSlot(slotRows(doc), 'wm')).not.toBeNull()

    const full = {
      ...doc,
      slots: Object.fromEntries(
        ['wh1', 'wh2', 'wh3', 'wm1', 'wm2'].map((slot) => [
          slot,
          { word: 'x', kana: 'えっくす' },
        ])
      ),
    }
    expect(nextFreeSlot(slotRows(full), 'wh')).toBe('wh4')
    expect(nextFreeSlot(slotRows(full), 'wm')).toBe('wm3')

    const packed = {
      ...doc,
      slots: Object.fromEntries(
        ['wh1', 'wh2', 'wh3', 'wm1', 'wm2', 'wm3'].map((slot) => [
          slot,
          { word: 'x', kana: 'えっくす' },
        ])
      ),
    }
    expect(nextFreeSlot(slotRows(packed), 'wm')).toBe('wm4')
  })

  it('4 つ目以降の枠も 人 → 物、番号の順に並べる', () => {
    const many = {
      ...doc,
      slots: Object.fromEntries(
        ['wm1', 'wh10', 'wh2', 'wh1', 'wm4', 'wh4', 'wh3'].map((slot) => [
          slot,
          { word: slot, kana: 'えっくす' },
        ])
      ),
    }
    expect(slotRows(many).map((row) => row.slot)).toEqual([
      'wh1',
      'wh2',
      'wh3',
      'wh4',
      'wh10',
      'wm1',
      'wm4',
    ])
  })

  it('歯抜けの番号を埋める (件数 + 1 だと既存と衝突する)', () => {
    const gap = {
      ...doc,
      slots: {
        wh1: { word: 'x', kana: 'えっくす' },
        wh3: { word: 'y', kana: 'わい' },
      },
    }
    expect(nextFreeSlot(slotRows(gap), 'wh')).toBe('wh2')
  })
})

describe('画像の補完', () => {
  const entry = {
    num: '051',
    w1: '恋',
    w1Img: 'koi.webp',
    wm1: 'コイン',
    wm1Img: 'coin.webp',
  } as never

  it('imageUrl の無い枠に、語が一致する配信データの画像を付ける', () => {
    const rows = withDeliveredImages(slotRows(doc), entry)
    const bySlot = Object.fromEntries(rows.map((row) => [row.slot, row]))
    // wh1 (鯉) は自前の画像を持つので触らない
    expect(bySlot.wh1.imageUrl).toBe('a.jpg')
    // 配信データでは w1 枠の語だが、ここでは wh2 にいる。位置ではなく語で当てる
    expect(bySlot.wh2.imageUrl).toBe('koi.webp')
  })

  it('補った画像は保存する slots に載せない', () => {
    const rows = withDeliveredImages(slotRows(doc), entry)
    expect(slotsFromRows(rows, doc).wh2.imageUrl).toBe('')
    expect(slotsFromRows(rows, doc).wh1.imageUrl).toBe('a.jpg')
  })

  it('タグだけ違う語には、それぞれの画像を付ける (082 の ハブ#ｳｼｼﾞﾏ / ハブ)', () => {
    const hub: NumberDoc = {
      num: '082',
      slots: {
        wh1: { word: 'ハブ#ｳｼｼﾞﾏ', kana: 'はぶ' },
        wm1: { word: 'ハブ', kana: 'はぶ' },
      },
    }
    const rows = withDeliveredImages(slotRows(hub), {
      num: '082',
      w1: 'ハブ#ｳｼｼﾞﾏ',
      w1Img: 'ushijima.webp',
      w2: 'ハブ',
      w2Img: 'lan.webp',
    } as never)
    const bySlot = Object.fromEntries(rows.map((row) => [row.slot, row]))
    expect(bySlot.wh1.imageUrl).toBe('ushijima.webp')
    expect(bySlot.wm1.imageUrl).toBe('lan.webp')
  })

  it('タグを付け替えた語は本体で当てるが、本体の画像が 1 つに決まらなければ付けない', () => {
    const retagged: NumberDoc = {
      num: '082',
      slots: { wh1: { word: 'ハブ#沖縄', kana: 'はぶ' } },
    }
    const one = withDeliveredImages(slotRows(retagged), {
      num: '082',
      w1: 'ハブ#ｳｼｼﾞﾏ',
      w1Img: 'ushijima.webp',
    } as never)
    expect(one[0].imageUrl).toBe('ushijima.webp')

    const two = withDeliveredImages(slotRows(retagged), {
      num: '082',
      w1: 'ハブ#ｳｼｼﾞﾏ',
      w1Img: 'ushijima.webp',
      w2: 'ハブ',
      w2Img: 'lan.webp',
    } as never)
    expect(two[0].imageUrl).toBeUndefined()
  })

  it('一致する語が無ければ付けない', () => {
    const rows = withDeliveredImages(slotRows(doc), {
      num: '051',
      w1: '濃い',
      w1Img: 'x.webp',
    } as never)
    expect(rows.find((row) => row.slot === 'wh2')?.imageUrl).toBeUndefined()
  })
})

describe('planMove', () => {
  const source: NumberDoc = {
    num: '051',
    slots: {
      wh1: { word: '鯉', kana: 'こい', imageUrl: 'a.jpg', confirmedFor: '鯉' },
      wh2: { word: '恋', kana: 'こい' },
      wm1: { word: 'コイン', kana: 'こいん' },
    },
    rep: {
      picks: [
        { k: 'こい', w: '鯉' },
        { k: 'こいん', w: 'コイン' },
      ],
      confirmed: true,
    },
    ratings: [{ k: 'こい', w: '鯉', v: 2 }],
  }
  const target: NumberDoc = {
    num: '510',
    slots: {
      wh1: { word: '濃い', kana: 'こい' },
      wh3: { word: 'x', kana: 'x' },
    },
  }

  it('移動先の同じ側の空き枠に、画像と確定時点の語ごと足す', () => {
    const plan = planMove(source, { slot: 'wh1' }, target)
    if (!plan.ok) throw new Error(plan.error)
    expect(plan.targetSlot).toBe('wh2')
    expect(plan.targetSlots.wh2).toEqual({
      word: '鯉',
      kana: 'こい',
      imageUrl: 'a.jpg',
      confirmedFor: '鯉',
    })
    expect(plan.targetSlots.wh1).toEqual(target.slots!.wh1)
  })

  it('移動元からは抜いて詰め直す', () => {
    const plan = planMove(source, { slot: 'wh1' }, target)
    if (!plan.ok) throw new Error(plan.error)
    expect(Object.keys(plan.sourceSlots).sort()).toEqual(['wh1', 'wm1'])
    expect(plan.sourceSlots.wh1.word).toBe('恋')
  })

  it('評価は語に付いて運び、代表は移動元から外す', () => {
    const plan = planMove(source, { slot: 'wh1' }, target)
    if (!plan.ok) throw new Error(plan.error)
    expect(plan.rating).toEqual({ k: 'こい', w: '鯉', v: 2 })
    expect(plan.sourceRep).toEqual({
      picks: [{ k: 'こいん', w: 'コイン' }],
      confirmed: true,
    })
  })

  it('代表でも評価済みでもない語は、付け直しを出さない', () => {
    const plan = planMove(source, { slot: 'wh2' }, target)
    if (!plan.ok) throw new Error(plan.error)
    expect(plan.rating).toBeNull()
    expect(plan.sourceRep).toBeNull()
  })

  it('代表が 1 つも残らなければ確定も外す', () => {
    const only: NumberDoc = {
      ...source,
      rep: { picks: [{ k: 'こい', w: '鯉' }], confirmed: true },
    }
    const plan = planMove(only, { slot: 'wh1' }, target)
    if (!plan.ok) throw new Error(plan.error)
    expect(plan.sourceRep).toEqual({ picks: [], confirmed: false })
  })

  it('配信データから補った画像も移動先に保存する', () => {
    const plan = planMove(source, { slot: 'wm1', imageUrl: 'd.jpg' }, target)
    if (!plan.ok) throw new Error(plan.error)
    expect(plan.targetSlots.wm1.imageUrl).toBe('d.jpg')
  })

  it.each([
    [
      '同じ語がある',
      { num: '510', slots: { wm2: { word: '鯉', kana: 'こい' } } },
      '510 に同じ語があります',
    ],
    ['同じ番号', { num: '051' }, '同じ番号には移せません'],
  ])('%s ときは書かない', (_, to, error) => {
    expect(planMove(source, { slot: 'wh1' }, to as NumberDoc)).toEqual({
      ok: false,
      error,
    })
  })
})

describe('headingOf (番号の見出し)', () => {
  it('指定が無ければ数字、日付は MM-DD、時刻は HH:mm', () => {
    expect(headingOf('123')).toBe('123')
    expect(headingOf('123', 'date')).toBe('01-23')
    expect(headingOf('1230', 'date')).toBe('12-30')
    expect(headingOf('123', 'time')).toBe('01:23')
    expect(headingOf('1105', 'time')).toBe('11:05')
  })
})
