import { D3_LIST } from '../data/constants'
import { shuffle } from './kukuQuiz'
import { MONTH_CODES } from './weekday'

// 年コード (下2桁 00〜99 → 0〜6) と月コード (1〜12 月 → 0〜6) を、全部 1 回ずつ混ぜて出す 1 周テスト

export type CodeItem = {
  kind: 'year' | 'month'
  prompt: string
  /** 0〜6 */
  answer: string
}

export function codeLapItems(): CodeItem[] {
  const years: CodeItem[] = D3_LIST.map((xyz) => ({
    kind: 'year',
    prompt: `下2桁 ${xyz.slice(0, 2)}`,
    answer: xyz[2],
  }))
  const months: CodeItem[] = Object.entries(MONTH_CODES).map(
    ([month, code]) => ({
      kind: 'month',
      prompt: `${month}月`,
      answer: String(code),
    })
  )
  return [...years, ...months]
}

export function codeLapOrder(rng: () => number = Math.random): CodeItem[] {
  return shuffle(codeLapItems(), rng)
}
