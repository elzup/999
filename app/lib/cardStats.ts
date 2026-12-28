// カード 1 枚ごとの成績。選択テストと連想テストの時間は分けて持ち、表示では合わせて平均する
import type { CardStat, CardStats } from '../data/schema'

/** 1 枚にこれ以上かかった時間はハズレ値 (中断・よそ見) として平均に入れない */
export const OUTLIER_MS = 10_000

/** これを超える平均は苦手な札として目立たせる */
export const SLOW_MS = 5_000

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
 * 連想テストの 1 グループの札ごとの時間。めくった順が思い出した順なので、
 * めくった札は直前のめくり (最初は表示) からの時間。
 * めくらなかった札は、残りの時間を枚数で等分する
 */
export function recallTimes(
  keys: string[],
  shownAt: number,
  flips: { key: string; at: number }[],
  leftAt: number
): [string, number][] {
  const flipped = flips.map(({ key, at }, i): [string, number] => [
    key,
    at - (flips[i - 1]?.at ?? shownAt),
  ])
  const rest = keys.filter((key) => !flips.some((f) => f.key === key))
  const share = Math.round(
    (leftAt - (flips.at(-1)?.at ?? shownAt)) / rest.length
  )
  return [...flipped, ...rest.map((key): [string, number] => [key, share])]
}

export function addRecall(
  stats: CardStats,
  times: [string, number][]
): CardStats {
  return {
    ...stats,
    ...Object.fromEntries(
      times
        .filter(([, time]) => time < OUTLIER_MS)
        .map(([key, time]) => {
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
