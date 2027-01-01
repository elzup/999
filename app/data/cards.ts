import type { CardEntry } from './schema'
import { SUIT_LABEL } from './constants'
import { isConcept, type Candidate } from '../lib/choice'
import { cardTopOf } from '../lib/cardView'

/** スートの文字色 (詳細の見出し・テストの出題で共通) */
export function formatCardId(card: CardEntry): string {
  return `${card.rank}${SUIT_LABEL[card.suit]}`
}

type PaoItem = {
  type: 'P' | 'A' | 'O'
  cand: Candidate
  /** 評価 (未評価は 0)。動作は人・物の半分に数える */
  score: number
}

/** 人・動作・物 それぞれの先頭の候補 (代表 → 評価 → 登録順) */
export function cardPao(card: CardEntry): PaoItem[] {
  const person = cardTopOf(card, 'person')
  const action = cardTopOf(card, 'action')
  const object = cardTopOf(card, 'object')
  return [
    ...(person
      ? [{ type: 'P' as const, cand: person, score: person.rating ?? 0 }]
      : []),
    ...(action
      ? [{ type: 'A' as const, cand: action, score: (action.rating ?? 0) / 2 }]
      : []),
    ...(object
      ? [{ type: 'O' as const, cand: object, score: object.rating ?? 0 }]
      : []),
  ]
}

/** 答えに出す word の画像 (代表の word の画像。無い word は入れない) */
export type CardAnswerImage = { url: string; word: string; concept: boolean }

export type CardPrompt = {
  label: string
  value: string
  images: CardAnswerImage[]
}

/** PAO のうちスコア最大のものを返す。同率なら全部返す */
export function pickCardPrompt(card: CardEntry): CardPrompt | null {
  const items = cardPao(card)
  if (items.length === 0) return null
  const maxScore = Math.max(...items.map((i) => i.score))
  const best = items.filter((i) => i.score === maxScore)
  return {
    label: best.map((i) => i.type).join(''),
    value: best.map((i) => i.cand.word.text).join(', '),
    images: best.flatMap(({ cand }) =>
      cand.imageUrl
        ? [
            {
              url: cand.imageUrl,
              word: cand.word.text,
              concept: isConcept(cand),
            },
          ]
        : []
    ),
  }
}

const PAO_LABEL: Record<string, string> = {
  P: '人',
  A: '動作',
  O: '物',
}

/** 詳細・スライドの答え面の行 (スコアの高い順): 見出し・表記・スコア・画像 */
export function cardValues(
  card: CardEntry
): [label: string, val: string, score: number, img: string | undefined][] {
  return cardPao(card)
    .sort((a, b) => b.score - a.score)
    .map((item) => [
      PAO_LABEL[item.type],
      item.cand.word.text,
      item.score,
      item.cand.imageUrl ?? undefined,
    ])
}
