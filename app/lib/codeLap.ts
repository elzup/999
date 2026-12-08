import { shuffle } from './kukuQuiz'
import { CENTURY_CODES, MONTH_CODES } from './weekday'

// 曜日計算の表 (上2桁 → 世紀コード、月 → 月コード) を、表ごとに全部 1 回ずつ混ぜて出す 1 周テスト

export type CodeItem = {
  prompt: string
  /** 0〜6 */
  answer: string
}

export function centuryLapItems(): CodeItem[] {
  return Object.entries(CENTURY_CODES).map(([base, code]) => ({
    prompt: `上2桁 ${Number(base) / 100}`,
    answer: String(code),
  }))
}

export function monthLapItems(): CodeItem[] {
  return Object.entries(MONTH_CODES).map(([month, code]) => ({
    prompt: `${month}月`,
    answer: String(code),
  }))
}

export function lapOrder(
  items: CodeItem[],
  rng: () => number = Math.random
): CodeItem[] {
  return shuffle(items, rng)
}
