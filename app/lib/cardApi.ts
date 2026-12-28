// カードの語の一覧と代表を読み書きする口 (正本は DB の card:*。D-0174)
import type { CardEntry } from '../data/schema'

export type CardRole = 'person' | 'thing' | 'action'

export type CardWord = {
  word: string
  kana: string
  rating: number | null
  /** 表示だけ (保存では送らない) */
  imageUrl?: string
}

export type CardWords = {
  words: Record<CardRole, CardWord[]>
  /** 代表。順位の順 */
  picks: { k: string; w: string }[]
  updatedAt: string | null
}

/** App が受け取って配信データのカードを差し替える (保存の後に読み直さないで済む) */
export const CARD_SAVED_EVENT = 'card:saved'

const ERRORS: Record<string, string> = {
  conflict: '他の画面が先に保存しました。開き直してください',
  duplicate_word: '同じ区分に同じ語が 2 つあります',
}

async function request(cardId: string, token: string, body?: unknown) {
  const res = await fetch(`/api/cards/${cardId}`, {
    method: body ? 'PUT' : 'GET',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const data = await res.json().catch(() => null)
  if (!res.ok || !data?.ok) {
    throw new Error(
      ERRORS[data?.error] ??
        data?.error ??
        `通信に失敗しました (${res.status})。API が古いときは nr deploy`
    )
  }
  return data
}

export async function fetchCardWords(
  cardId: string,
  token: string
): Promise<CardWords> {
  return (await request(cardId, token)).card
}

export async function saveCardWords(
  cardId: string,
  token: string,
  { words, picks, updatedAt }: CardWords
): Promise<CardWords> {
  const data = await request(cardId, token, {
    words,
    picks,
    expected: updatedAt,
  })
  window.dispatchEvent(
    new CustomEvent<CardEntry>(CARD_SAVED_EVENT, { detail: data.entry })
  )
  return data.card
}
