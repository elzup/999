import type { NumberEntry } from '../data/schema'
import { XY_TO_Z } from '../data/constants'
import { resolveSlot, candidateAt, type Candidate, type Slot } from './choice'
import { imageSlotOf } from './imagePicker'
import { imageStore, slotImageOf, type ImageStoreState } from './imageStore'

/** グループ番号(0-6) または up / down */
export type GroupKey = string

/** レイアウト上の 1 矩形 (グリッド座標, 1-based) */
export type LayoutCell = {
  /** 生ラベル。`group-order` 形式 (例 "1-2") か、単独セルは "6" のように order 無し */
  label: string
  x: number
  y: number
  w: number
  h: number
  color: string
  /**
   * 帯。w×h のマス目に縛らず、member を矩形いっぱいに等幅で 1 列に並べる
   * (up 12 件・down 9 件を地図と同じ幅の 1 列に収める)
   */
  strip?: boolean
  /**
   * 下から詰める (YMマップの «up/dw なし» U-1、D-0313)。番号を下の行から左→右に置くので、
   * 空きは一番上の行の右に残り、区画が下の 0 から上へ伸びて見える
   */
  up?: boolean
}

/**
 * 年コード 2次元マップのレイアウト定義。
 * x,y は左上のグリッド座標 (1-based), w/h はマス数。
 * label の `group` 部 (ダッシュ前) が同じ矩形は同一グループの飛び地。
 * `order` 部 (ダッシュ後) が member を詰める順序 (1 始まり)。
 */
export const YEAR_MAP_LAYOUT: LayoutCell[] = [
  // up は地図の上端、down は下端に 1 列の帯で置く
  { label: 'up', x: 4, y: 8, w: 8, h: 1, color: '#e5e7eb', strip: true },
  { label: '5', x: 4, y: 9, w: 4, h: 2, color: '#ea580c' },
  { label: '4-3', x: 8, y: 9, w: 1, h: 2, color: '#fb7185' },
  { label: '5', x: 9, y: 9, w: 3, h: 2, color: '#ea580c' },
  { label: '3-1', x: 4, y: 11, w: 3, h: 3, color: '#e11d48' },
  { label: '4-2', x: 7, y: 11, w: 4, h: 1, color: '#fb7185' },
  { label: '4-1', x: 11, y: 11, w: 1, h: 3, color: '#fb7185' },
  { label: '3-2', x: 7, y: 12, w: 2, h: 1, color: '#e11d48' },
  { label: '4-4', x: 9, y: 12, w: 2, h: 1, color: '#fb7185' },
  { label: '2-1', x: 7, y: 13, w: 4, h: 1, color: '#ffbe3d' },
  { label: '1-1', x: 4, y: 14, w: 1, h: 2, color: '#4ecdc4' },
  { label: '2-2', x: 5, y: 14, w: 7, h: 1, color: '#ffbe3d' },
  { label: '1-2', x: 5, y: 15, w: 4, h: 1, color: '#4ecdc4' },
  { label: '6-1', x: 9, y: 15, w: 3, h: 3, color: '#9ca3af' },
  { label: '0-1', x: 4, y: 16, w: 2, h: 3, color: '#5b8def' },
  { label: '1-3', x: 6, y: 16, w: 3, h: 1, color: '#4ecdc4' },
  { label: '0-2', x: 6, y: 17, w: 1, h: 2, color: '#5b8def' },
  { label: '1-4', x: 7, y: 17, w: 2, h: 1, color: '#4ecdc4' },
  { label: '0-3', x: 7, y: 18, w: 3, h: 1, color: '#5b8def' },
  { label: '6-2', x: 10, y: 18, w: 2, h: 1, color: '#9ca3af' },
  { label: 'down', x: 4, y: 19, w: 8, h: 1, color: '#6b7280', strip: true },
]

/** ラベルを group と order に分解する */
export function parseLabel(label: string): {
  group: GroupKey
  order: number | null
} {
  const dash = label.indexOf('-')
  if (dash < 0) return { group: label, order: null }
  const after = label.slice(dash + 1)
  return {
    group: label.slice(0, dash),
    order: /^\d+$/.test(after) ? Number(after) : null,
  }
}

/** マップ全体のグリッド範囲 (CSS grid の列数・行数算出に使う) */
export function getMapBounds(layout: LayoutCell[] = YEAR_MAP_LAYOUT) {
  const minX = Math.min(...layout.map((c) => c.x))
  const minY = Math.min(...layout.map((c) => c.y))
  const maxX = Math.max(...layout.map((c) => c.x + c.w))
  const maxY = Math.max(...layout.map((c) => c.y + c.h))
  return { minX, minY, cols: maxX - minX, rows: maxY - minY }
}

/** 2桁数字 XY が属するグループを決める。X==Z→up, Y==Z→down, それ以外→Z */
export function classifyXY(xy: string): GroupKey {
  const z = XY_TO_Z[xy]
  if (z === undefined) return ''
  const tens = xy[0]
  const ones = xy[1]
  if (tens === z) return 'up'
  if (ones === z) return 'down'
  return z
}

// 末尾の一覧の並び。X=Z の up と Y=Z の down を先に抜き、残りを Z (0-6) で分ける。
// 桁を見れば答えの出る up / down がペアに混ざると、覚える組が崩れるため。
// stack-up で下から積むので、down を最下段・up を最上段にすると年マップの上下と揃う。
// mid は 400 だけの組 (年足の X=Z。頭=Z の up の下に置く)
export const EDGE_GROUP_ORDER: GroupKey[] = [
  'down',
  '0',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  'mid',
  'up',
]

/** items を classify の組に分け、EDGE_GROUP_ORDER の順で返す (中身のない組は省く) */
export function groupByEdge(
  items: readonly string[],
  classify: (item: string) => GroupKey
): [GroupKey, string[]][] {
  return EDGE_GROUP_ORDER.map((group): [GroupKey, string[]] => [
    group,
    items.filter((item) => classify(item) === group),
  ]).filter(([, members]) => members.length > 0)
}

/** グループごとの member (2桁数字) を昇順で返す */
export function membersByGroup(): Map<GroupKey, string[]> {
  const map = new Map<GroupKey, string[]>()
  for (let n = 0; n < 100; n++) {
    const xy = String(n).padStart(2, '0')
    const g = classifyXY(xy)
    if (!g) continue
    const list = map.get(g) ?? []
    list.push(xy)
    map.set(g, list)
  }
  return map
}

export type MapTile = {
  xy: string
  /** 年コード Z (0-6) */
  z: string
  /** 対応する 3桁 年コード番号 0XY (000-099) */
  num: string
  /** 年マップで採用中のスロット (候補が無ければ null) */
  slot: Slot | null
  img?: string
  word?: string
  /** 代表②以降 (地図の «代表全部» のときだけ持つ。1 つ以上あるとマスを縦に割って ① の下に並べる) */
  rest?: { img?: string; word?: string }[]
}

export type RenderedCell = LayoutCell & {
  group: GroupKey
  order: number | null
  /** この矩形に割り当てられた member tile */
  tiles: MapTile[]
}

export type UnitBorder = {
  top: boolean
  right: boolean
  bottom: boolean
  left: boolean
}

export type MapUnit = {
  key: string
  gx: number
  gy: number
  color: string
  group: GroupKey
  tile: MapTile | null
  borders: UnitBorder
}

/** order 指定があればそれ優先、無ければ reading order (上→下, 左→右) */
function cellOrder(a: RenderedCell, b: RenderedCell): number {
  if (a.order != null && b.order != null) return a.order - b.order
  if (a.order != null) return -1
  if (b.order != null) return 1
  return a.y - b.y || a.x - b.x
}

/**
 * マスの絵。配信データ (デプロイ時点の data.json) の絵ではなく、詳細カードと同じくストアの画像
 * (この端末で選んだ画像 → 画像の正本 imageSlots → 配信データの順) で引く。
 * 配信データだけを見ていたころは、選び直した絵が次のデプロイまで地図に出ず、黒いマスのままだった
 */
export function tileImageOf(
  num: string,
  cand: Candidate | null,
  images: ImageStoreState = imageStore.getState()
): string | undefined {
  if (!cand) return undefined
  const slot = imageSlotOf(cand.slot, cand.variant)
  return slotImageOf(images, num, slot, cand.word, cand.img)?.url
}

/**
 * 3桁番号からタイルを作る。xy は表示用の下2桁、num は採用候補の解決に使う。
 * 年マップ・数字マップ共通。images は画面が購読しているストアの画像 (useImageOverrides)
 */
export function tileFromNum(
  num: string,
  byNum: Map<string, NumberEntry>,
  overrides: Record<string, Slot>,
  images?: ImageStoreState
): MapTile {
  const xy = num.slice(1)
  const z = XY_TO_Z[xy] ?? ''
  const entry = byNum.get(num)
  if (!entry) return { xy, z, num, slot: null }
  const slot = resolveSlot(entry, overrides)
  const cand = candidateAt(entry, slot)
  return {
    xy,
    z,
    num,
    slot,
    img: tileImageOf(num, cand, images),
    word: cand?.word,
  }
}

/**
 * レイアウト矩形を1マス単位の Unit に展開する。
 * 各 Unit の四辺は、隣接マスが同じ group ならボーダーなし、
 * 異なる group またはマップ境界ならボーダーあり。
 * 同じ group が複数の矩形で凸凹した和集合を形成しても正しく輪郭を描ける。
 */
export function buildUnits(cells: RenderedCell[]): MapUnit[] {
  const groupAt = new Map<string, GroupKey>()
  for (const cell of cells) {
    for (let dx = 0; dx < cell.w; dx++) {
      for (let dy = 0; dy < cell.h; dy++) {
        groupAt.set(`${cell.x + dx},${cell.y + dy}`, cell.group)
      }
    }
  }

  const sameGroup = (x: number, y: number, group: GroupKey) =>
    groupAt.get(`${x},${y}`) === group

  const list: MapUnit[] = []
  for (const cell of cells) {
    // 帯はマス目に分けず、MapView が 1 つの枠として描く
    if (cell.strip) continue
    for (let dy = 0; dy < cell.h; dy++) {
      for (let dx = 0; dx < cell.w; dx++) {
        const gx = cell.x + dx
        const gy = cell.y + dy
        const row = cell.up ? cell.h - 1 - dy : dy
        const tile = cell.tiles[row * cell.w + dx] ?? null
        list.push({
          key: `${cell.label}-${dx}-${dy}`,
          gx,
          gy,
          color: cell.color,
          group: cell.group,
          tile,
          borders: {
            top: !sameGroup(gx, gy - 1, cell.group),
            right: !sameGroup(gx + 1, gy, cell.group),
            bottom: !sameGroup(gx, gy + 1, cell.group),
            left: !sameGroup(gx - 1, gy, cell.group),
          },
        })
      }
    }
  }
  return list
}

/** total 件を k セルへ「均等割」した連続ブロックのサイズ列 */
function evenSplit(total: number, k: number): number[] {
  const sizes: number[] = []
  for (let i = 0; i < k; i++) {
    sizes.push(Math.floor(((i + 1) * total) / k) - Math.floor((i * total) / k))
  }
  return sizes
}

/**
 * 均等割を基本としつつ各セルの容量 (w*h) を超えない件数配分を返す。
 * 超過分は order の早いセルの空き容量へ前詰めで回す。
 */
function distribute(total: number, caps: number[]): number[] {
  const sizes = evenSplit(total, caps.length)
  let overflow = 0
  for (let i = 0; i < sizes.length; i++) {
    if (sizes[i] > caps[i]) {
      overflow += sizes[i] - caps[i]
      sizes[i] = caps[i]
    }
  }
  for (let i = 0; i < sizes.length && overflow > 0; i++) {
    const spare = caps[i] - sizes[i]
    const add = Math.min(spare, overflow)
    sizes[i] += add
    overflow -= add
  }
  // 総容量不足: データを落とさず最後のセルに溢れ分を載せる (はみ出し表示)
  if (overflow > 0) sizes[sizes.length - 1] += overflow
  return sizes
}

/**
 * レイアウト各矩形に tile を割り当てる汎用ロジック。
 * 同一グループ (label のダッシュ前) 内では order 順に、均等割 (容量考慮) で
 * 連続して詰める。getTiles(group) がそのグループの tile 列を順序付きで返す。
 */
export function assignToLayout(
  layout: LayoutCell[],
  getTiles: (group: GroupKey) => MapTile[]
): RenderedCell[] {
  const cells: RenderedCell[] = layout.map((c) => {
    const { group, order } = parseLabel(c.label)
    return { ...c, group, order, tiles: [] }
  })

  const groups = new Set(cells.map((c) => c.group))
  for (const g of groups) {
    const groupCells = cells.filter((c) => c.group === g).sort(cellOrder)
    const list = getTiles(g)
    const sizes = distribute(
      list.length,
      groupCells.map((c) => (c.strip ? list.length : c.w * c.h))
    )
    let cursor = 0
    groupCells.forEach((cell, i) => {
      cell.tiles = list.slice(cursor, cursor + sizes[i])
      cursor += sizes[i]
    })
  }

  return cells
}

/** 年コード 2次元マップ (000-099, 末尾グループ + up/down) を組む */
export function buildYearMap(
  numbers: NumberEntry[],
  overrides: Record<string, Slot> = {},
  layout: LayoutCell[] = YEAR_MAP_LAYOUT,
  images?: ImageStoreState
): RenderedCell[] {
  const byNum = new Map(numbers.map((n) => [n.num, n]))
  const members = membersByGroup()
  return assignToLayout(layout, (g) =>
    (members.get(g) ?? []).map((xy) =>
      tileFromNum('0' + xy, byNum, overrides, images)
    )
  )
}
