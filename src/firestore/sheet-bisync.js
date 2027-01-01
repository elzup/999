// 番号の文書を配信データの形 (hito / mono の一覧 + かな 6 つ) にする。シートの頃の形のまま配信しているため。
// 配信データを DB から PegItem の形で作るようになったら消す (.metarc/er/peg-api-design.md の段 4)。
// このモジュールは Function からも読み込む。fs 依存を持ち込まないこと。

import { SIDE_SLOTS, SLOT_KEYS } from '../sheet-layout.js'

/** スロットの並び。人 (wh) と 物 (wm) がそれぞれ一覧の 1〜3 番目に対応する */
const GROUPS = SIDE_SLOTS
const KANA_FIELDS = SLOT_KEYS.map((slot) => `${slot}k`)
export const SHEET_FIELDS = ['hito', 'mono', ...KANA_FIELDS]

const text = (value) =>
  value === null || value === undefined ? '' : String(value).trim()

/** 一覧セルの項目。空要素も位置として残す (中抜けの語を潰さないため) */
function itemsOf(list) {
  const raw = text(list)
  return raw === '' ? [] : raw.split(',').map((item) => item.trim())
}

/** 末尾の空要素だけ落として連結する。«A,» と «A» を同じ値として扱うため */
function joinItems(items) {
  const trimmed = [...items]
  while (trimmed.length > 0 && trimmed[trimmed.length - 1] === '') trimmed.pop()
  return trimmed.join(',')
}

/**
 * スロット 3 つを一覧の先頭 3 項目に戻す。語もかなも無い枠は詰める。
 * 詰めないと «A,,C» を書くことになり、PICK_FIRST の数え方次第で
 * かなと語の対応がずれる。
 */
function packGroup(slots, keys) {
  const filled = keys
    .map((slot) => slots?.[slot])
    .filter((value) => text(value?.word) !== '' || text(value?.kana) !== '')
  return keys.map((_, i) => ({
    word: text(filled[i]?.word),
    kana: text(filled[i]?.kana),
  }))
}

/**
 * DB の文書を比較用の形にする。
 * アプリの語編集は slots だけを書き hito / mono を更新しないので、
 * 1〜3 番目は slots から、4 番目以降だけを hito / mono から取る。
 */
export function sheetFormOfDoc(doc) {
  const form = {}
  for (const [group, keys] of Object.entries(GROUPS)) {
    const packed = packGroup(doc?.slots, keys)
    const extras = itemsOf(doc?.[group]).slice(keys.length)
    form[group] = joinItems([...packed.map((p) => p.word), ...extras])
    keys.forEach((slot, i) => {
      form[`${slot}k`] = packed[i].kana
    })
  }
  return Object.fromEntries(SHEET_FIELDS.map((field) => [field, form[field]]))
}
