import type { CardEntry } from './schema'
import { SUIT_LABEL } from './constants'

/** スートの文字色 (詳細の見出し・テストの出題で共通) */
export function formatCardId(card: CardEntry): string {
  return `${card.rank}${SUIT_LABEL[card.suit]}`
}

type PaoItem = {
  type: 'P' | 'A' | 'O'
  word: string
  sub: string
  score: number
  img?: string
}

export function cardPao(card: CardEntry): PaoItem[] {
  const items: PaoItem[] = []
  if (card.person)
    items.push({
      type: 'P',
      word: card.person,
      sub: card.actionP,
      score: card.personScore ?? 0,
      img: card.personImg,
    })
  if (card.action)
    items.push({
      type: 'A',
      word: card.action,
      sub: '',
      score: (card.actionScore ?? 0) / 2,
      img: card.actionImg,
    })
  if (card.object)
    items.push({
      type: 'O',
      word: card.object,
      sub: card.actionO,
      score: card.objectScore ?? 0,
      img: card.objectImg,
    })
  return items
}

/** PAO のうちスコア最大のものを返す。同率なら全部返す */
/** 答えに出す word の画像 (代表の word の画像。無い word は入れない) */
export type CardAnswerImage = { url: string; word: string }

export type CardPrompt = {
  label: string
  value: string
  images: CardAnswerImage[]
}

export function pickCardPrompt(card: CardEntry): CardPrompt | null {
  const items = cardPao(card)
  if (items.length === 0) return null
  const maxScore = Math.max(...items.map((i) => i.score))
  const best = items.filter((i) => i.score === maxScore)
  return {
    label: best.map((i) => i.type).join(''),
    value: best.map((i) => formatPaoWord(i)).join(', '),
    images: best.flatMap((i) => (i.img ? [{ url: i.img, word: i.word }] : [])),
  }
}

function formatPaoWord(item: PaoItem): string {
  if (item.sub) return `${item.word}（${item.sub}）`
  return item.word
}

const PAO_LABEL: Record<string, string> = {
  P: '人',
  A: '動作',
  O: '物',
}

export function cardValues(
  card: CardEntry
): [label: string, val: string, score: number, img: string | undefined][] {
  return cardPao(card)
    .sort((a, b) => b.score - a.score)
    .map((item) => [
      PAO_LABEL[item.type],
      formatPaoWord(item),
      item.score,
      item.img,
    ])
}
