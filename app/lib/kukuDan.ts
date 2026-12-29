// 九九の «XY の段» (AB を固定して C = 2〜9 を変えた問題の組、D-0322 / D-0323)。
// 段は 9×9 のグリッド (十の位 × 一の位) に置く。11 は九九の対象外なので空き。
import type { ChoiceQuestion } from '../components/ChoiceQuiz'
import type { KukuDanOrder } from '../data/schema'
import { buildQuestion, getKukuItems, shuffle, type KukuItem } from './kukuQuiz'
import { kukuParts } from './kukuRep'

/** グリッドの桁 (十の位・一の位とも) */
export const DAN_DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const
/** 段の C。×0・×1 は入れない (D-0323) */
export const DAN_CS = [2, 3, 4, 5, 6, 7, 8, 9] as const

/** 成績のキー = 左辺 "27x4" */
export const kukuKey = (item: KukuItem) => item.expr.split('=')[0]

/** 段の名前 = AB "27" */
export const danOf = (item: KukuItem) => item.expr.split('x')[0]

/** データにある段 (AB の昇順)。11 と一の位 0 は無い */
export function danList(items: readonly KukuItem[]): string[] {
  return [...new Set(items.map(danOf))].sort((a, b) => Number(a) - Number(b))
}

/** 段の問題を C の順に。kuku.json は段の中が C 順に並んでいない */
export function danItems(items: readonly KukuItem[], ab: string): KukuItem[] {
  return items
    .filter((item) => danOf(item) === ab)
    .sort((a, b) => Number(kukuParts(a).c) - Number(kukuParts(b).c))
}

/**
 * 段のテストの設問。順番は ×2 → ×9、ランダムは混ぜる。
 * 誤答の選択肢は全問から採る (段の中だけだと読みが似すぎず、易しくなる)
 */
export function danQuestions(
  ab: string,
  order: KukuDanOrder,
  rng: () => number
): ChoiceQuestion[] {
  const all = getKukuItems()
  const inDan = danItems(all, ab)
  const picked = order === 'random' ? shuffle(inDan, rng) : inDan
  return picked.map((item) => {
    const q = buildQuestion(item, all, rng)
    return {
      prompt: q.left,
      answer: q.answer,
      choices: q.choices,
      statKey: kukuKey(item),
    }
  })
}
