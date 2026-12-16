import { MY_LIST, classifyMy, myCodeOf } from '../lib/myCode'
import {
  MY_HUNDREDS,
  MY_MAP_LAYOUT,
  buildMyMap,
  buildMyTiles,
} from '../lib/myMap'
import {
  YM_HUNDREDS,
  YM_LIST,
  YM_FLAT_KEY,
  YM_MAP_FLAT_LAYOUT,
  YM_MAP_LAYOUT,
  buildYmFlatMap,
  buildYmMap,
  buildYmTiles,
  classifyYm,
  classifyYmFlat,
  headsOfResidue,
  ymCodeOf,
} from '../lib/ymCode'
import type { WeekCodeSpec } from './WeekCodeTab'
import type { WeekMapSpec } from './WeekMapTab'

// 曜日の MYコード / YMコード のタブと地図の違い (部品は WeekCodeTab / WeekMapTab で共通)

/** «M月 × 年頭»。カードは 1〜9 月が番号、10〜12 月 (4 桁) が日付の辞書 */
const myHeadOf = (num: string) => {
  const my = myCodeOf(num)
  return my ? `${my.month}月 × ${my.head}` : num
}
const myReadAs = (num: string) => (num.length === 4 ? 'date' : undefined)

/** «M月 × 年頭の一覧» (403 → 3月 × 16/20/24)。番号は全部 3 桁なので番号の辞書だけ */
const ymHeadOf = (num: string) => {
  const ym = ymCodeOf(num)
  if (!ym) return num
  const heads = headsOfResidue(ym.residue).join('/')
  // 1・2 月は前の年の年頭で引く (2000/1 → 1999 → 19)
  return `${ym.month}月 × ${heads}${ym.month <= 2 ? ' (前の年)' : ''}`
}
const noReadAs = () => undefined

export const MY_CODE_SPEC: WeekCodeSpec = {
  title: 'MYコード',
  sub: '月 × 年頭 → 1桁 (120)',
  list: MY_LIST,
  cols: 10,
  classify: classifyMy,
  codeOf: myCodeOf,
  headOf: myHeadOf,
  readAsOf: myReadAs,
  hundreds: MY_HUNDREDS,
  buildTiles: buildMyTiles,
  imagesKey: 'myCodeTab.images',
}

export const YM_CODE_SPEC: WeekCodeSpec = {
  title: 'YMコード',
  sub: '年頭 mod 4 (0→4) × 月 → 1桁 (48)',
  list: YM_LIST,
  cols: 12,
  classify: classifyYm,
  flat: { classify: classifyYmFlat, storageKey: YM_FLAT_KEY },
  codeOf: ymCodeOf,
  headOf: ymHeadOf,
  readAsOf: noReadAs,
  hundreds: YM_HUNDREDS,
  buildTiles: (numbers, _dates, overrides, images) =>
    buildYmTiles(numbers, overrides, images),
  imagesKey: 'ymCodeTab.images',
  janFebNote: '1・2 月は前の年で引く (閏の判定なし)',
}

export const MY_MAP_SPEC: WeekMapSpec = {
  layout: MY_MAP_LAYOUT,
  hundreds: MY_HUNDREDS,
  buildTiles: buildMyTiles,
  buildMap: (tiles) => buildMyMap(tiles),
  headOf: myHeadOf,
  readAsOf: myReadAs,
  hint: '区画 = MYコードの組 ・ 絵は代表① (10〜12 月は日付)',
}

export const YM_MAP_SPEC: WeekMapSpec = {
  layout: YM_MAP_LAYOUT,
  hundreds: YM_HUNDREDS,
  buildTiles: (numbers, _dates, overrides, images) =>
    buildYmTiles(numbers, overrides, images),
  buildMap: (tiles) => buildYmMap(tiles),
  headOf: ymHeadOf,
  readAsOf: noReadAs,
  hint: '区画 = YMコードの組 (配置は MYマップと同じ) ・ 絵は代表①',
  flat: {
    layout: YM_MAP_FLAT_LAYOUT,
    buildMap: (tiles) => buildYmFlatMap(tiles),
    storageKey: YM_FLAT_KEY,
  },
}
