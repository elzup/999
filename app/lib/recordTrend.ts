// テストの «直近の推移» (ラインチャート) の点を作る。結果画面と記録パネルで同じものを使う。
// 記録は新しい順 (records[0] が今回) で保存されているので、古い → 新しい の順に並べ直す。
// 線は時間、正答率は同じ横軸に棒で重ねる (どちらも 1 回 = 1 点で、並べて見たいので 1 枚にする)
import type { Record as TestRecord } from '../data/schema'

export type TrendPoint = {
  record: TestRecord
  /** 秒。perQuestion なら 1 問あたり */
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
  /**
   * 時間を 1 問あたりにしたか。回ごとに答えた数が違う (エンドレス・途中でやめた回) と、
   * 合計の秒は答えた数で決まってしまい速さを比べられない
   */
  perQuestion: boolean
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

/** 時間の目盛りを切る単位 (秒)。1 問あたりは数秒なので 1 秒刻みから */
const TIME_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600]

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
  const perQuestion = new Set(recent.map((r) => r.total)).size > 1
  const points = recent.map((record, i) => ({
    record,
    time: perQuestion ? record.time / record.total : record.time,
    rate: rateOf(record),
    isLatest: i === recent.length - 1,
  }))
  const top = Math.max(0, ...points.map((p) => p.time))
  return {
    points,
    timeMax: niceMax(top),
    perQuestion,
    skipped: checks.length - checks.filter(isEnough).length,
  }
}

export type TimeScale = 'linear' | 'log'

/** 時間の軸: 値 → 0 (下端) 〜 1 (上端) の位置と、目盛りの値 */
export type TimeAxis = {
  position: (seconds: number) => number
  ticks: number[]
}

// 対数の目盛りは 1・2・5 の系列 (0.1, 0.2, 0.5, 1, 2, 5, 10 …)。切りのよい秒で読める
const LOG_SERIES = [1, 2, 5]
const logTicksUpTo = (max: number) =>
  Array.from({ length: 7 }, (_, e) => 10 ** (e - 1)).flatMap((p) =>
    LOG_SERIES.map((m) => Math.round(m * p * 10) / 10).filter((v) => v <= max)
  )
// 0 秒の記録も軸に載せるため、対数の下端はこれより下にしない (1 問あたりでも 0.1 秒より速くはならない)
const LOG_FLOOR = 0.1

/**
 * 線形は 0〜timeMax。対数は記録の最小〜最大を 1・2・5 の目盛りで挟む
 * (速くなったときの小さな差が潰れないように、短い時間の側を広げて見せる)
 */
export function timeAxisOf(
  points: TrendPoint[],
  timeMax: number,
  scale: TimeScale
): TimeAxis {
  if (scale === 'linear') {
    return {
      position: (v) => v / timeMax,
      ticks: [0, timeMax / 2, timeMax],
    }
  }
  const times = points.map((p) => Math.max(LOG_FLOOR, p.time))
  const series = logTicksUpTo(Math.max(...times) * 10)
  const lo = series.filter((v) => v <= Math.min(...times)).at(-1) ?? LOG_FLOOR
  const hi = series.find((v) => v >= Math.max(...times)) ?? series.at(-1)!
  const top = hi > lo ? hi : lo * 2
  const span = Math.log(top) - Math.log(lo)
  return {
    position: (v) => (Math.log(Math.max(LOG_FLOOR, v)) - Math.log(lo)) / span,
    ticks: series.filter((v) => v >= lo && v <= top),
  }
}

export type Ranked = { record: TestRecord; rank: number; isLatest: boolean }

/**
 * 過去の上位と今回。問題数が同じ回だけを比べ、正答数が多い順 → タイムが短い順。
 * records は新しい順 (最初の確認テストが今回)
 */
export function rankRecords(records: TestRecord[], top = 5): Ranked[] {
  const checks = records.filter(isCheck)
  const latest = checks[0]
  if (!latest) return []
  const ranked = checks
    .filter((r) => r.total === latest.total)
    .sort((a, b) => b.score - a.score || a.time - b.time)
    .map((record, i) => ({
      record,
      rank: i + 1,
      isLatest: record === latest,
    }))
  return ranked.filter((r) => r.rank <= top || r.isLatest)
}

export function formatSeconds(seconds: number): string {
  if (seconds < 60) return `${seconds}秒`
  return `${Math.floor(seconds / 60)}分${String(seconds % 60).padStart(2, '0')}秒`
}
