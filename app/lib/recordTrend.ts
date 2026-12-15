// テスト結果画面の «直近の推移» (ラインチャート) の点を作る。
// 記録は新しい順 (records[0] が今回) で保存されているので、古い → 新しい の順に並べ直す。
import type { Record as TestRecord } from '../data/schema'

export type TrendMetric = 'rate' | 'time'

export type TrendPoint = {
  record: TestRecord
  /** 正答率 (0〜100) か 秒 */
  value: number
  /** 一番新しい点 (今回の結果) */
  isLatest: boolean
}

export type Trend = {
  points: TrendPoint[]
  /** y 軸の上端。正答率は 100 固定、時間は記録の最大を切りのよい数に上げる */
  max: number
}

/** 直近 20 件。1 画面の幅で点が潰れず、傾向が読める数 */
export const TREND_LIMIT = 20

/** 時間の目盛りを切る単位 (秒) */
const TIME_STEPS = [5, 10, 15, 30, 60, 120, 300, 600]

/** 連想 (train) は枚数の記録で正答率を持たないので、推移に入れない */
const isCheck = (r: TestRecord) => r.mode !== 'train' && r.total > 0

export const rateOf = (r: TestRecord) => Math.round((r.score / r.total) * 100)

function niceMax(value: number): number {
  const step = TIME_STEPS.find((s) => value <= s * 4) ?? TIME_STEPS.at(-1)!
  return Math.max(step, Math.ceil(value / step) * step)
}

export function buildTrend(
  records: TestRecord[],
  metric: TrendMetric,
  limit = TREND_LIMIT
): Trend {
  const recent = records.filter(isCheck).slice(0, limit).reverse()
  const points = recent.map((record, i) => ({
    record,
    value: metric === 'rate' ? rateOf(record) : record.time,
    isLatest: i === recent.length - 1,
  }))
  if (metric === 'rate') return { points, max: 100 }
  const top = Math.max(0, ...points.map((p) => p.value))
  return { points, max: niceMax(top) }
}
