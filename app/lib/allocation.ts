import type { NumberEntry } from '../data/schema'
import { classify } from '../../src/goro-extract.js'
import { objectsOf, personsOf, labelsOf, workOf } from './choice'

export type AllocItem = { key: string; kind: string; count: number }
export type AllocMode = '_YZ' | 'XY_' | 'XY+YZ'
export const ALLOC_MODES: AllocMode[] = ['_YZ', 'XY_', 'XY+YZ']
export type Allocation = Record<AllocMode, Record<string, AllocItem[]>>

export type CellWord = {
  num: string
  /** 表記 */
  word: string
  /** タグ (works の code)。無ければ null */
  work: string | null
  /** word の印と割り当ての印 */
  labels: string[]
  slot: string
  key: string
  kind: string
}

export type SelectedCell = {
  mode: AllocMode
  vv: string
  key: string
  kind: string
  includeExtras: boolean
}

type Goro = { k: string; d: string }
/** 割り振りに数える語 1 つ。label は画面の見出し (人① = w1、物① = w2、予備 = 人② / 物②) */
type CountedWord = {
  label: string
  text: string
  kana: string
  work: string | null
  labels: string[]
}

// 下 2 桁 (YZ) は 3 桁の位置 1・2、上 2 桁 (XY) は 0・1
const TAIL_POSITIONS = [1, 2]
const HEAD_POSITIONS = [0, 1]

function countedWords(n: NumberEntry, includeExtras: boolean): CountedWord[] {
  const [p1, p2] = personsOf(n)
  const [o1, o2] = objectsOf(n)
  const picks = [
    { label: 'w1', item: p1 },
    { label: 'w2', item: o1 },
    ...(includeExtras
      ? [
          { label: '予1', item: p2 },
          { label: '予2', item: o2 },
        ]
      : []),
  ]
  return picks.flatMap(({ label, item }) =>
    item
      ? [
          {
            label,
            text: item.word.text,
            kana: item.kana,
            work: workOf(item),
            labels: labelsOf(item),
          },
        ]
      : []
  )
}

function goroOf(kana: string, positions: number[]): Goro | null {
  const g = classify(kana, positions)
  return g ? { k: g.key, d: g.kind } : null
}

type RawDist = Map<string, { count: number; kind: string }>

function renderKind(key: string, kind: string, vv: string): string {
  if (kind !== 'single') return kind
  const chars = [...key]
  if (vv[0] === vv[1] && chars.length === 2 && chars[0] !== chars[1])
    return 'mix'
  return 'single'
}

function bump(dist: RawDist, key: string, kind: string) {
  const cur = dist.get(key) ?? { count: 0, kind }
  cur.count += 1
  dist.set(key, cur)
}

function rawBuild(
  numbers: NumberEntry[],
  groupKeyFn: (num: string) => string,
  positions: number[],
  includeExtras: boolean
): Map<string, RawDist> {
  const groups = new Map<string, RawDist>()
  for (const n of numbers) {
    if (!/^\d{3}$/.test(n.num)) continue
    const gk = groupKeyFn(n.num)
    if (!groups.has(gk)) groups.set(gk, new Map())
    const dist = groups.get(gk)!
    const goros = countedWords(n, includeExtras).flatMap((w) => {
      const g = goroOf(w.kana, positions)
      return g ? [g] : []
    })
    if (goros.length === 0) {
      bump(dist, '(none)', 'none')
      continue
    }
    for (const g of goros) bump(dist, g.k, g.d)
  }
  return groups
}

function mergeRaw(a?: RawDist, b?: RawDist): RawDist {
  const out: RawDist = new Map()
  for (const src of [a, b]) {
    if (!src) continue
    for (const [k, v] of src) {
      const cur = out.get(k) ?? { count: 0, kind: v.kind }
      cur.count += v.count
      out.set(k, cur)
    }
  }
  return out
}

function toItems(dist: RawDist | undefined, vv: string): AllocItem[] {
  if (!dist) return []
  return [...dist.entries()]
    .map(([key, { count, kind }]) => ({
      key,
      kind: renderKind(key, kind, vv),
      count,
    }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
}

const VALUES = Array.from({ length: 100 }, (_, v) => String(v).padStart(2, '0'))

const tailKey = (num: string) => num.slice(1)
const headKey = (num: string) => num.slice(0, 2)

/** 人①・物① (+予備の人②・物②) を対象に、_YZ / XY_ / XY+YZ の3モード分布を構築する */
export function buildAllocation(
  numbers: NumberEntry[],
  includeExtras = false
): Allocation {
  const tail = rawBuild(numbers, tailKey, TAIL_POSITIONS, includeExtras)
  const head = rawBuild(numbers, headKey, HEAD_POSITIONS, includeExtras)

  const yz: Record<string, AllocItem[]> = {}
  const xy: Record<string, AllocItem[]> = {}
  const both: Record<string, AllocItem[]> = {}
  for (const vv of VALUES) {
    yz[vv] = toItems(tail.get(vv), vv)
    xy[vv] = toItems(head.get(vv), vv)
    both[vv] = toItems(mergeRaw(tail.get(vv), head.get(vv)), vv)
  }
  return { _YZ: yz, XY_: xy, 'XY+YZ': both }
}

function collect(
  numbers: NumberEntry[],
  groupKeyFn: (num: string) => string,
  positions: number[],
  includeExtras: boolean,
  vv: string,
  key: string
): CellWord[] {
  return numbers.flatMap((n) => {
    if (!/^\d{3}$/.test(n.num) || groupKeyFn(n.num) !== vv) return []
    return countedWords(n, includeExtras).flatMap((w) => {
      const g = goroOf(w.kana, positions)
      if (!g || g.k !== key) return []
      return [
        {
          num: n.num,
          word: w.text,
          work: w.work,
          labels: w.labels,
          slot: w.label,
          key,
          kind: g.d,
        },
      ]
    })
  })
}

/** クリックされたセル(mode, vv, key)に該当する語リストを返す */
export function getCellWords(
  numbers: NumberEntry[],
  mode: AllocMode,
  vv: string,
  key: string,
  includeExtras: boolean
): CellWord[] {
  const tail =
    mode === '_YZ' || mode === 'XY+YZ'
      ? collect(numbers, tailKey, TAIL_POSITIONS, includeExtras, vv, key)
      : []
  const head =
    mode === 'XY_' || mode === 'XY+YZ'
      ? collect(numbers, headKey, HEAD_POSITIONS, includeExtras, vv, key)
      : []
  return [...tail, ...head].sort((a, b) => a.num.localeCompare(b.num))
}
