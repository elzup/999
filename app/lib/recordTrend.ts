// テストの «直近の推移» (ラインチャート) の点を作る。結果画面と記録パネルで同じものを使う。
// 記録は新しい順 (records[0] が今回) で保存されているので、古い → 新しい の順に並べ直す。
// 線は時間、正答率は同じ横軸に棒で重ねる (どちらも 1 回 = 1 点で、並べて見たいので 1 枚にする)
import type { Record as TestRecord } from '../data/schema'

export type TrendPoint = {
  record: TestRecord
  /** 秒 */
  time: number
  /** 正答率 (0〜100) */
  rate: number
  /** 一番新しい点 */
  isLatest: boolean
}

export type Trend = {
  points: TrendPoint[]
  /** 時間の軸の上端 (記録の最大を切りのよい数に上げる)。正答率の軸は 100 固定 */
  timeMax: number
  /** 途中でやめて数問しか答えていないので外した回の数 */
  skipped: number
}

/** 直近 20 件。1 画面の幅で点が潰れず、傾向が読める数 */
export const TREND_LIMIT = 20

/**
 * 答えた数が、その記録のうち一番多く答えた回の 1 割に届かない回は推移に入れない。
 * 途中でやめた回も記録には残すが、数問だけの回は時間も正答率も比べられない
 */
export const MIN_ANSWERED_RATIO = 0.1

/** 時間の目盛りを切る単位 (秒) */
const TIME_STEPS = [5, 10, 15, 30, 60, 120, 300, 600]

/** 連想 (train) は枚数の記録で正答率を持たないので、推移に入れない */
const isCheck = (r: TestRecord) => r.mode !== 'train' && r.total > 0

export const rateOf = (r: TestRecord) => Math.round((r.score / r.total) * 100)

function niceMax(value: number): number {
  const step = TIME_STEPS.find((s) => value <= s * 4) ?? TIME_STEPS.at(-1)!
  return Math.max(step, Math.ceil(value / step) * step)
}

export function buildTrend(records: TestRecord[], limit = TREND_LIMIT): Trend {
  const checks = records.filter(isCheck)
  const fullest = Math.max(0, ...checks.map((r) => r.total))
  const isEnough = (r: TestRecord) => r.total >= fullest * MIN_ANSWERED_RATIO
  const recent = checks.filter(isEnough).slice(0, limit).reverse()
  const points = recent.map((record, i) => ({
    record,
    time: record.time,
    rate: rateOf(record),
    isLatest: i === recent.length - 1,
  }))
  const top = Math.max(0, ...points.map((p) => p.time))
  return {
    points,
    timeMax: niceMax(top),
    skipped: checks.length - checks.filter(isEnough).length,
  }
}
