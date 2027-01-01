// 配信データの番号 1 件の枠 (wh1〜wm3) の並び。シートの列構成から来た名前が残っている (段 4 で配信データごと作り直す)
//
// 枠の順は wh1, wm1, wh2, wm2, wh3, wm3 (人 / 物 の n 番目を交互に)

export const SLOT_ORDER = [
  { key: 'wh1', side: 'hito', nth: 1 },
  { key: 'wm1', side: 'mono', nth: 1 },
  { key: 'wh2', side: 'hito', nth: 2 },
  { key: 'wm2', side: 'mono', nth: 2 },
  { key: 'wh3', side: 'hito', nth: 3 },
  { key: 'wm3', side: 'mono', nth: 3 },
]

/** 人 / 物 ごとのスロット (一覧の 1〜3 番目に対応) */
export const SIDE_SLOTS = {
  hito: SLOT_ORDER.filter((s) => s.side === 'hito').map((s) => s.key),
  mono: SLOT_ORDER.filter((s) => s.side === 'mono').map((s) => s.key),
}

/** 人→物でまとめた並び (wh1, wh2, wh3, wm1, wm2, wm3) */
export const SLOT_KEYS = [...SIDE_SLOTS.hito, ...SIDE_SLOTS.mono]
