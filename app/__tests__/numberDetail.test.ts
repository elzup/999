import { describe, expect, it } from 'vitest'
import { headingOf } from '../lib/dateKeys'
import type { NumberDoc } from '../lib/numberApi'
import {
  applyDraftEdit,
  applyFailure,
  applySaved,
  changedSlots,
  withDeliveredImages,
  nextFreeSlot,
  mergeDraftRows,
  moveItem,
  nextRatingValue,
  ratedCount,
  ratingOf,
  repRankOf,
  slotRows,
  switchSideSlots,
  slotsFromRows,
  swapRepPicks,
  setRepPick,
  repPickOp,
  livePicks,
  planMove,
  repStatus,
  carryOverOps,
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

  it('未評価は null。0 (普通) と別状態', () => {
    expect(ratingOf(doc, 'wm1')).toBeNull()
    expect(ratedCount(doc)).toBe(2)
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

  it('② を押すとその語が ② になる', () => {
    expect(setRepPick(doc, 'wh2', 2)).toEqual([
      { k: 'こい', w: '鯉' },
      { k: 'こい', w: '恋' },
    ])
  })

  it('① にいる語の ① を押すと外す', () => {
    expect(setRepPick(doc, 'wh1', 1)).toEqual([])
  })

  it('① が空のまま ② を押すと ① に詰まる', () => {
    const empty: NumberDoc = { ...doc, rep: { picks: [], confirmed: false } }
    expect(setRepPick(empty, 'wh2', 2)).toEqual([{ k: 'こい', w: '恋' }])
  })

  it('ラジオ: 別の語の ① を押すと入れ替わり、同じ語は ①② を兼ねない', () => {
    const two: NumberDoc = {
      ...doc,
      rep: {
        picks: [
          { k: 'こい', w: '鯉' },
          { k: 'こい', w: '恋' },
        ],
        confirmed: false,
      },
    }
    // ① を別の語へ: ② はそのまま
    expect(setRepPick(two, 'wm1', 1)).toEqual([
      { k: 'こいん', w: 'コイン' },
      { k: 'こい', w: '恋' },
    ])
    // ② の語を ① へ: ② から抜けて ① に上がる
    expect(setRepPick(two, 'wh2', 1)).toEqual([{ k: 'こい', w: '恋' }])
    // ① を外すと ② が繰り上がる
    expect(setRepPick(two, 'wh1', 1)).toEqual([{ k: 'こい', w: '恋' }])
  })

  it('代表を選んだら即確定する。代表が残らなければ確定も外す', () => {
    expect(repPickOp(doc, 'wh2', 2)).toEqual({
      op: 'rep',
      picks: [
        { k: 'こい', w: '鯉' },
        { k: 'こい', w: '恋' },
      ],
      confirmed: true,
    })
    expect(repPickOp(doc, 'wh1', 1)).toEqual({
      op: 'rep',
      picks: [],
      confirmed: false,
    })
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

  it('入替は 2 件揃っているときだけ効く', () => {
    const picks = [
      { k: 'こい', w: '鯉' },
      { k: 'こい', w: '恋' },
    ]
    expect(swapRepPicks(picks)).toEqual([picks[1], picks[0]])
    expect(swapRepPicks([picks[0]])).toEqual([picks[0]])
  })
})

describe('並べ替え・追加・削除 (REQ-NDV-002 / 010 / 011)', () => {
  it('ドラッグの結果は配列の移動そのもの', () => {
    expect(moveItem(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b'])
    expect(moveItem(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a'])
    expect(moveItem(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'b', 'c'])
  })

  it('並べ替えると wh 系・wm 系それぞれ先頭から詰め直される', () => {
    const rows = slotRows(doc)
    const moved = moveItem(rows, 1, 0) // wh2(恋) を先頭へ
    const slots = slotsFromRows(moved, doc)

    expect(slots.wh1.word).toBe('恋')
    expect(slots.wh2.word).toBe('鯉')
    expect(slots.wm1.word).toBe('コイン')
  })

  it('画像と確定時点の語は語に付いて回る', () => {
    const rows = slotRows(doc)
    const slots = slotsFromRows(moveItem(rows, 1, 0), doc)

    // 鯉 は wh1 → wh2 へ移ったが、鯉の画像がそのまま付いている
    expect(slots.wh2.imageUrl).toBe('a.jpg')
    expect(slots.wh2.confirmedFor).toBe('鯉')
    expect(slots.wh1.imageUrl).toBe('')
  })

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

  it('追加した空スロットの draft も表示行に出る (候補を追加が効かない原因)', () => {
    const saved = slotRows(doc)
    const draft = {
      wh3: {
        key: 'wh3',
        slot: 'wh3',
        word: '',
        kana: '',
        imageStale: false,
        rating: null,
        repRank: 0,
      },
    }

    const merged = mergeDraftRows(saved, draft)

    // 保存済みスロットだけを走査すると wh3 が落ちる
    expect(merged.map((row) => row.slot)).toEqual(['wh1', 'wh2', 'wh3', 'wm1'])
  })

  it('下書きの無い保存済みの行を編集しても slot・kana が残る (語が入力できない原因)', () => {
    const saved = slotRows(doc)
    const first = applyDraftEdit({}, saved[0], { word: 'あ' })
    const second = applyDraftEdit(first, mergeDraftRows(saved, first)[0], {
      word: 'あい',
    })

    expect(second[saved[0].slot]).toEqual({ ...saved[0], word: 'あい' })
    expect(Object.keys(second)).toEqual([saved[0].slot])
  })

  it('既存スロットの draft は保存済みの行を置き換える', () => {
    const saved = slotRows(doc)
    const draft = { wh1: { ...saved[0], word: '鯉のぼり' } }

    const merged = mergeDraftRows(saved, draft)

    expect(merged).toHaveLength(saved.length)
    expect(merged[0].word).toBe('鯉のぼり')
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

describe('保存の反映 (REQ-NDV-007)', () => {
  const state = { doc, status: '', saving: true }

  it('成功したときだけ文書を差し替える', () => {
    const saved = { ...doc, updatedAt: '2026-08-29T01:00:00.000Z' }
    const next = applySaved(state, saved)

    expect(next.doc?.updatedAt).toBe('2026-08-29T01:00:00.000Z')
    expect(next.saving).toBe(false)
  })

  it('保存結果が無ければ state を変えない', () => {
    expect(applySaved(state, null)).toBe(state)
  })

  it('失敗しても文書は元のまま、理由だけ出す', () => {
    const next = applyFailure(state, new Error('他の画面が先に保存しました'))

    expect(next.doc).toBe(doc)
    expect(next.status).toBe('他の画面が先に保存しました')
    expect(next.saving).toBe(false)
    expect(next.failed).toBe(true)
  })
})

describe('未保存の変更', () => {
  const blank = {
    word: '',
    kana: '',
    imageStale: false,
    rating: null,
    repRank: 0,
  }

  it('保存済みと違う枠だけを数える。書き戻した枠は数えない', () => {
    const [wh1, wh2] = slotRows(doc)
    const drafts = {
      wh1: { ...wh1, word: '濃い' },
      wh2: { ...wh2 },
    }
    expect(changedSlots(doc, drafts)).toEqual(['wh1'])
  })

  it('足したばかりの空の枠は、語かかなが入るまで数えない', () => {
    expect(
      changedSlots(doc, { wh3: { ...blank, key: 'wh3', slot: 'wh3' } })
    ).toEqual([])
    expect(
      changedSlots(doc, {
        wh3: { ...blank, key: 'wh3', slot: 'wh3', word: '来い' },
      })
    ).toEqual(['wh3'])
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

describe('repStatus', () => {
  const slots = {
    wh1: { word: '鯉', kana: 'こい' },
    wm1: { word: 'コイン', kana: 'こいん' },
  }
  it.each([
    ['代表なし', { num: '051', slots }, 'open'],
    [
      '選んで確定',
      {
        num: '051',
        slots,
        rep: { picks: [{ k: 'こい', w: '鯉' }], confirmed: true },
      },
      'confirmed',
    ],
    [
      '代表はあるが未確定',
      {
        num: '051',
        slots,
        rep: { picks: [{ k: 'こい', w: '鯉' }], confirmed: false },
      },
      'held',
    ],
    [
      '代表の語を書き換えた',
      {
        num: '051',
        slots,
        rep: { picks: [{ k: 'こい', w: '恋' }], confirmed: true },
      },
      'stale',
    ],
  ])('%s', (_, doc, expected) => {
    expect(repStatus(doc as NumberDoc)).toBe(expected)
  })
})

describe('carryOverOps', () => {
  const base: NumberDoc = {
    num: '051',
    slots: {
      wh1: { word: '鯉', kana: 'こい' },
      wh2: { word: '恋', kana: 'こい' },
    },
    rep: {
      picks: [
        { k: 'こい', w: '鯉' },
        { k: 'こい', w: '恋' },
      ],
      confirmed: true,
    },
    ratings: [{ k: 'こい', w: '鯉', v: 2 }],
  }
  const rows = (w1: string, k1 = 'こい') => [
    { slot: 'wh1', word: w1, kana: k1 },
    { slot: 'wh2', word: '恋', kana: 'こい' },
  ]

  it('タグを足しただけなら代表と評価を付け直す', () => {
    expect(carryOverOps(base, rows('鯉#g -x'))).toEqual([
      {
        op: 'rep',
        picks: [
          { k: 'こい', w: '鯉#g -x' },
          { k: 'こい', w: '恋' },
        ],
        confirmed: true,
      },
      { op: 'rating', k: 'こい', w: '鯉#g -x', v: 2 },
    ])
  })

  it('並べ替えても行の元の枠で対応を取る', () => {
    const ops = carryOverOps(base, [
      { slot: 'wh2', word: '恋', kana: 'こい' },
      { slot: 'wh1', word: '鯉#g', kana: 'こい' },
    ])
    expect(ops[0]).toMatchObject({ op: 'rep' })
  })

  it('本体やかなを書き換えたときは付け直さない', () => {
    expect(carryOverOps(base, rows('濃い'))).toEqual([])
    expect(carryOverOps(base, rows('鯉', 'こいい'))).toEqual([])
  })

  it('変えていなければ何も送らない', () => {
    expect(carryOverOps(base, rows('鯉'))).toEqual([])
  })
})

describe('switchSideSlots (人 ⇄ 物)', () => {
  const doc = {
    num: '100',
    slots: {
      wh1: { word: 'トマス', kana: 'とます', imageUrl: 'u1' },
      wh2: { word: 'いま', kana: 'いま', imageUrl: '' },
      wm1: { word: 'イオン', kana: 'いおん', imageUrl: 'u3' },
    },
  }

  it('反対の側の末尾へ画像ごと移し、元の側は詰める', () => {
    expect(switchSideSlots(slotRows(doc), doc, 'wh1')).toEqual({
      wh1: { word: 'いま', kana: 'いま', imageUrl: '' },
      wm1: { word: 'イオン', kana: 'いおん', imageUrl: 'u3' },
      wm2: { word: 'トマス', kana: 'とます', imageUrl: 'u1' },
    })
  })

  it('反対の側が 3 つ埋まっていても 4 つ目に移す (D-0264)', () => {
    const full = {
      num: '100',
      slots: {
        ...doc.slots,
        wm2: { word: 'b', kana: 'b', imageUrl: '' },
        wm3: { word: 'c', kana: 'c', imageUrl: '' },
      },
    }
    expect(switchSideSlots(slotRows(full), full, 'wh1')?.wm4).toEqual({
      word: 'トマス',
      kana: 'とます',
      imageUrl: 'u1',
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
