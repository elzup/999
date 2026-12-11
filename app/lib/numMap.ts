import type { NumberEntry } from '../data/schema'
import {
  assignToLayout,
  buildYearMap,
  tileFromNum,
  getMapBounds,
  type LayoutCell,
  type RenderedCell,
} from './yearMap'
import type { ImageStoreState } from './imageStore'
import type { Slot } from './choice'

/** X00 系マップ: 各百の位を 10 枚のマップで扱う (0..9)。 */
export const HUNDREDS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const

/**
 * 百の位ごとのレイアウト。group ラベルは tens base (例 "110")。
 * 各 tens グループは下1桁 0-9 の 10 個を持つ。未設計の百は未定義。
 */
export const HUNDRED_LAYOUTS: Record<number, LayoutCell[]> = {
  1: [
    { label: '110-', x: 10, y: 15, w: 5, h: 2, color: '#4ecdc4' },
    { label: '120-', x: 6, y: 13, w: 3, h: 4, color: '#ffbe3d' },
    { label: '100-', x: 6, y: 17, w: 5, h: 2, color: '#5b8def' },
    { label: '130-', x: 9, y: 13, w: 5, h: 2, color: '#ea580c' },
    { label: '140-', x: 6, y: 11, w: 5, h: 2, color: '#f97316' },
    { label: '150-', x: 11, y: 11, w: 5, h: 2, color: '#f59e0b' },
    { label: '170-', x: 8, y: 9, w: 5, h: 2, color: '#d97706' },
    { label: '180', x: 7, y: 7, w: 5, h: 2, color: '#eab308' },
    { label: '190', x: 11, y: 5, w: 5, h: 2, color: '#facc15' },
    { label: '160', x: 13, y: 7, w: 3, h: 4, color: '#16a34a' },
  ],
  2: [
    { label: '220-', x: 9, y: 13, w: 4, h: 3, color: '#4ecdc4' },
    { label: '200-', x: 14, y: 16, w: 5, h: 2, color: '#ffbe3d' },
    { label: '210-', x: 9, y: 16, w: 5, h: 2, color: '#5b8def' },
    { label: '230-', x: 13, y: 14, w: 5, h: 2, color: '#86cd4c' },
    { label: '240-', x: 15, y: 11, w: 4, h: 3, color: '#a04bcd' },
    { label: '250-', x: 12, y: 9, w: 3, h: 4, color: '#cd4c4c' },
    { label: '260-', x: 9, y: 9, w: 3, h: 4, color: '#a04ccd' },
    { label: '290-', x: 15, y: 8, w: 4, h: 3, color: '#4ecdc4' },
    { label: '270-', x: 9, y: 7, w: 5, h: 2, color: '#ffbf3d' },
    { label: '280-', x: 14, y: 6, w: 5, h: 2, color: '#5b8def' },
  ],
  3: [
    { label: '300-', x: 4, y: 16, w: 5, h: 2, color: '#ffbe3d' },
    { label: '310-', x: 5, y: 14, w: 5, h: 2, color: '#5b8def' },
    { label: '320-', x: 9, y: 16, w: 5, h: 2, color: '#4ecdc4' },
    { label: '330-', x: 10, y: 13, w: 4, h: 3, color: '#86cd4c' },
    { label: '340-', x: 6, y: 11, w: 4, h: 3, color: '#a04bcd' },
    { label: '350-', x: 4, y: 9, w: 2, h: 5, color: '#cd4c4c' },
    { label: '360-', x: 7, y: 8, w: 4, h: 3, color: '#a04ccd' },
    { label: '370-', x: 11, y: 7, w: 2, h: 5, color: '#ffbf3d' },
    { label: '380-', x: 8, y: 5, w: 5, h: 2, color: '#5b8def' },
    { label: '390-', x: 4, y: 5, w: 3, h: 4, color: '#4ecdc4' },
  ],
  4: [
    { label: '400-', x: 5, y: 20, w: 5, h: 2, color: '#ffbe3d' },
    { label: '410-', x: 3, y: 16, w: 3, h: 4, color: '#5b8def' },
    { label: '420-', x: 6, y: 17, w: 4, h: 3, color: '#4ecdc4' },
    { label: '430-', x: 10, y: 16, w: 2, h: 5, color: '#86cd4c' },
    { label: '440-', x: 7, y: 14, w: 5, h: 2, color: '#a04bcd' },
    { label: '450-', x: 3, y: 13, w: 4, h: 3, color: '#cd4c4c' },
    { label: '460-', x: 3, y: 10, w: 4, h: 3, color: '#a04ccd' },
    { label: '470-', x: 7, y: 10, w: 3, h: 4, color: '#ffbf3d' },
    { label: '480-', x: 10, y: 8, w: 2, h: 5, color: '#5b8def' },
    { label: '490-', x: 5, y: 8, w: 5, h: 2, color: '#4ecdc4' },
  ],
}

/**
 * 000〜099 は年マップ (年コード) のレイアウトをそのまま使う。0XY の 100 個は
 * 年コードと同じ番号なので、別の配置を作ると同じ番号が 2 通りの場所に出てしまう
 */
export const YEAR_MAP_HUNDRED = 0

export function hasHundredLayout(hundred: number): boolean {
  return hundred === YEAR_MAP_HUNDRED || HUNDRED_LAYOUTS[hundred] !== undefined
}

/** tens base (3桁, 末尾0) からその 10 個の 3桁番号を昇順で返す */
function tensMembers(base: string): string[] {
  const n = Number(base)
  return Array.from({ length: 10 }, (_, i) => String(n + i).padStart(3, '0'))
}

export function getNumMapBounds(hundred: number) {
  if (hundred === YEAR_MAP_HUNDRED) return getMapBounds()
  const layout = HUNDRED_LAYOUTS[hundred]
  return layout ? getMapBounds(layout) : null
}

/** X00 マップ (tens グループ) を組む。未設計の百は null。 */
export function buildNumMap(
  numbers: NumberEntry[],
  hundred: number,
  overrides: Record<string, Slot> = {},
  images?: ImageStoreState
): RenderedCell[] | null {
  if (hundred === YEAR_MAP_HUNDRED) return buildYearMap(numbers, overrides)
  const layout = HUNDRED_LAYOUTS[hundred]
  if (!layout) return null
  const byNum = new Map(numbers.map((n) => [n.num, n]))
  return assignToLayout(layout, (base) =>
    tensMembers(base).map((num) => tileFromNum(num, byNum, overrides, images))
  )
}
