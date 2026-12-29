// 九九 1 問ずつの成績と、段の画面に塗る色の判定 (D-0323)。
// 時間の閾値はカードの選択テストと揃える (cardStats の OUTLIER_MS / SLOW_MS)
import type { KukuMark, KukuStat, KukuStats } from '../data/schema'
import { OUTLIER_MS, SLOW_MS } from './cardStats'

/** 画面の色。まだ答えていない問題は none */
export type KukuState = KukuMark | 'none'

/** 表に並べる直近の答えの数 */
export const RECENT_MAX = 4

// 直近の答えの正答率がこれ未満なら «誤りが多い»
const NG_RATE = 0.6

const EMPTY: KukuStat = {
  attempts: 0,
  wrong: 0,
  totalTime: 0,
  timed: 0,
  recent: [],
}

export type KukuAnswer = {
  /** 左辺 "27x4" */
  key: string
  correct: boolean
  /** 回答までの時間。測っていない回答は undefined */
  ms?: number
}

/** 1 回の答えの印。時間を測っていなければ正誤だけで決める */
export function markOf(correct: boolean, ms?: number): KukuMark {
  if (!correct) return 'ng'
  return ms !== undefined && ms >= SLOW_MS ? 'slow' : 'ok'
}

/** 1 回の答えを足す。ハズレ値 (中断・よそ見) でも回数と誤答は数え、時間だけ入れない */
export function addKukuAnswer(
  prev: KukuStat = EMPTY,
  { correct, ms }: Omit<KukuAnswer, 'key'>
): KukuStat {
  const isTimed = ms !== undefined && ms < OUTLIER_MS
  return {
    attempts: prev.attempts + 1,
    wrong: prev.wrong + (correct ? 0 : 1),
    totalTime: prev.totalTime + (isTimed ? ms : 0),
    timed: prev.timed + (isTimed ? 1 : 0),
    recent: [...prev.recent, markOf(correct, ms)].slice(-RECENT_MAX),
  }
}

export function addKukuAnswers(
  stats: KukuStats,
  answers: readonly KukuAnswer[]
): KukuStats {
  return answers.reduce<KukuStats>(
    (acc, { key, ...answer }) => ({
      ...acc,
      [key]: addKukuAnswer(acc[key], answer),
    }),
    stats
  )
}

/** 平均の回答秒 (小数 1 桁)。時間の記録が無ければ null */
export function averageSec(stat: KukuStat | undefined): number | null {
  if (!stat || stat.timed === 0) return null
  return Math.round(stat.totalTime / stat.timed / 100) / 10
}

/** 1 問の色: 直近の正答率が低ければ ng、平均が遅ければ slow */
export function problemState(stat: KukuStat | undefined): KukuState {
  if (!stat || stat.recent.length === 0) return 'none'
  const okCount = stat.recent.filter((mark) => mark !== 'ng').length
  if (okCount / stat.recent.length < NG_RATE) return 'ng'
  const avg = stat.timed > 0 ? stat.totalTime / stat.timed : 0
  return avg >= SLOW_MS ? 'slow' : 'ok'
}

/**
 * 段のまとめの色 (グリッドのマスの地)。答えた問題だけで決める。
 * 誤りの多い問題が 2 つ以上なら ng、1 つか遅い問題が 2 つ以上なら slow
 */
export function danState(states: readonly KukuState[]): KukuState {
  const answered = states.filter((state) => state !== 'none')
  if (answered.length === 0) return 'none'
  const ng = answered.filter((state) => state === 'ng').length
  const slow = answered.filter((state) => state === 'slow').length
  if (ng >= 2) return 'ng'
  if (ng === 1 || slow >= 2) return 'slow'
  return 'ok'
}
