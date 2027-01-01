// 代表語ピッカーの判定と操作の組み立て。
// 代表は割り当ての ID で持つ (reps 操作)。語を書き換えても代表は付いて回るので «要再確認» は無い
//
// 画面から切り離してあるのは、選ぶ順番と ①② の付き方をテストで確かめるため
import type { DbOp } from './pegOps'
import { decPegId } from './pegOps'
import { candRows, repRows, type NumberView } from './numberView'

export type RepFilter =
  | 'all'
  | 'open'
  | 'second'
  | 'multi'
  | 'sameKind'
  | 'mono1'

export const REP_FILTERS: Array<[RepFilter, string]> = [
  ['all', 'すべて'],
  ['open', '未確定'],
  ['second', '②未定'],
  ['multi', '2択+'],
  ['sameKind', '同種ペア'],
  ['mono1', '物優先'],
]

export const MAX_PICKS = 2
const DECADES = 10

/** 代表の割り当ての ID を ①② の順に */
export const pickedIds = (v: NumberView): string[] =>
  repRows(v).map((row) => row.key)

/**
 * 1 回のタップで代表がどう変わるか (割り当ての ID の並び)。
 * 選ばれていない候補 → 列の後ろに足す (①②③…、上限なし: D-0170)。
 * 選ばれている候補 → 外す。① を外すと ② が ① に繰り上がる
 */
export function togglePick(v: NumberView, key: string): string[] {
  const picks = pickedIds(v)
  if (!v.items.some((item) => item.id === key)) return picks
  return picks.includes(key)
    ? picks.filter((id) => id !== key)
    : [...picks, key]
}

export function matchesFilter(v: NumberView, filter: RepFilter): boolean {
  const reps = repRows(v)
  const count = v.items.length
  switch (filter) {
    case 'open':
      return !v.repConfirmed
    // ② を選べる (候補が 2 つ以上ある) のに、まだ ① しか決めていない。確定済みも含む
    // («未確定» は確定ボタンの状態なので、① だけで確定したものは出てこない)
    case 'second':
      return reps.length < MAX_PICKS && count >= MAX_PICKS
    case 'multi':
      return count >= 2
    case 'sameKind':
      return reps.length === 2 && reps[0].side === reps[1].side
    case 'mono1':
      return reps.length > 0 && reps[0].side === 'm'
    default:
      return true
  }
}

/**
 * 番号 1 つの代表の決まり具合。確定済みの代表の数 (0 = 未確定か代表なし / 1 = ① だけ /
 * 2 = ①② まで)
 */
export type RepLevel = 0 | 1 | 2

export function repLevel(v: NumberView): RepLevel {
  if (!v.repConfirmed) return 0
  return Math.min(pickedIds(v).length, MAX_PICKS) as RepLevel
}

/** 十の位 1 つの内訳。counts[level] がその段階の番号の数 */
export type DecadeBreakdown = {
  total: number
  counts: [number, number, number]
}

/**
 * 十の位ごとの内訳。百の位の中の 10 区切りを、ジャンプ用のボタンの割合バーに出す
 * (未確定 = 赤 / ① だけ = 緑 / ①② = 青)
 */
export function decadeBreakdown(views: NumberView[]): DecadeBreakdown[] {
  const out: DecadeBreakdown[] = Array.from({ length: DECADES }, () => ({
    total: 0,
    counts: [0, 0, 0],
  }))
  for (const v of views) {
    const decade = out[Number(v.num[1])]
    if (!decade) continue
    decade.total += 1
    decade.counts[repLevel(v)] += 1
  }
  return out
}

/**
 * 代表が空のときに既定で入る候補 (① 人の 1 番手、② 物の 1 番手。片方しか無ければその側の 2 番手)。
 * 番手は見え方の並び (評価 → 登録順)
 */
export function defaultPickIds(v: NumberView): string[] {
  const rows = candRows(v)
  const first = [
    rows.find((row) => row.side === 'h'),
    rows.find((row) => row.side === 'm'),
  ].filter((row) => row !== undefined)
  const rest = rows.filter((row) => !first.includes(row))
  return [...first, ...rest].slice(0, MAX_PICKS).map((row) => row.key)
}

/**
 * «確定» を押したときに送る操作。確定済みなら null:
 * - 代表があって未確定 → その代表のまま確定
 * - 代表が空 → 既定 (人の 1 番手 ①・物の 1 番手 ②) で確定
 */
export function confirmOp(v: NumberView): DbOp | null {
  if (v.repConfirmed) return null
  const picks = pickedIds(v)
  const ids = picks.length ? picks : defaultPickIds(v)
  if (!ids.length) return null
  return {
    op: 'reps',
    pegId: decPegId(v.num),
    category: 'number',
    ids,
    confirmed: true,
  }
}

/** タップで代表を変える操作 (選ぶ = 確定。全部外したら未確定に戻す) */
export const pickOp = (v: NumberView, key: string): DbOp => {
  const ids = togglePick(v, key)
  return {
    op: 'reps',
    pegId: decPegId(v.num),
    category: 'number',
    ids,
    confirmed: ids.length > 0,
  }
}
