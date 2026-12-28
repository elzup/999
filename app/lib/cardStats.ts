// カード 1 枚ごとの成績。選択テストと連想テストの時間は分けて持ち、表示では合わせて平均する
import type { CardStat, CardStats } from '../data/schema'

/** 1 枚にこれ以上かかった時間はハズレ値 (中断・よそ見) として平均に入れない */
export const OUTLIER_MS = 10_000

const EMPTY: CardStat = { attempts: 0, wrong: 0, totalTime: 0 }

/** 平均の分母。以前の記録は timed を持たないので、答えた回数ぶん時間を足してある */
const timedOf = (s: CardStat) => s.timed ?? s.attempts

/** 選択テストの 1 回答。ハズレ値でも回数と誤答は数える */
export function addAnswer(
  prev: CardStat = EMPTY,
  { correct, time }: { correct: boolean; time: number }
): CardStat {
  const isCounted = time < OUTLIER_MS
  return {
    ...prev,
    attempts: prev.attempts + 1,
    wrong: prev.wrong + (correct ? 0 : 1),
    totalTime: prev.totalTime + (isCounted ? time : 0),
    timed: timedOf(prev) + (isCounted ? 1 : 0),
  }
}

/**
 * 連想テストの 1 グループ。並んだ札はどれから思い出したか分からないので、時間は枚数で等分する。
 * 答えを見た札は思い出せていないので記録しない
 */
export function addRecall(
  stats: CardStats,
  keys: string[],
  elapsed: number,
  revealed: ReadonlySet<string>
): CardStats {
  const time = Math.round(elapsed / keys.length)
  if (!keys.length || time >= OUTLIER_MS) return stats
  return {
    ...stats,
    ...Object.fromEntries(
      keys
        .filter((key) => !revealed.has(key))
        .map((key) => {
          const prev = stats[key] ?? EMPTY
          return [
            key,
            {
              ...prev,
              trainTime: (prev.trainTime ?? 0) + time,
              trainCount: (prev.trainCount ?? 0) + 1,
            },
          ]
        })
    ),
  }
}

export function averageMs(stat: CardStat): number | null {
  const count = timedOf(stat) + (stat.trainCount ?? 0)
  return count ? (stat.totalTime + (stat.trainTime ?? 0)) / count : null
}
