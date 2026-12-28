// カードの語の読み書き。サーバーの汎用の口 (GET /db/pegs/:pegId, POST /db/ops) だけを使う
import type { CardEntry } from '../data/schema'
import {
  detailOps,
  placeOps,
  toEntry,
  type CardDraft,
  type PegItem,
} from './cardWords'

/** App が受け取って配信データのカードを差し替える */
export const CARD_SAVED_EVENT = 'card:saved'

// この端末で編集したカード。配信データには /db/ops の書き込みが入らないので、読み直して重ねる
const EDITED_KEY = 'editedCards999'

async function request(path: string, token: string, body?: unknown) {
  const res = await fetch(`/api/db/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const data = await res.json().catch(() => null)
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error ?? `通信に失敗しました (${res.status})`)
  }
  return data
}

export async function fetchPeg(
  pegId: string,
  category: 'card' | 'number',
  token: string
): Promise<PegItem[]> {
  const path = `pegs/${encodeURIComponent(pegId)}?category=${category}`
  return (await request(path, token)).view.items
}

export const cardPegId = (c: Pick<CardEntry, 'suit' | 'rank'>) =>
  `card:${c.suit}${c.rank}`

const publish = (c: CardEntry, items: PegItem[]) =>
  window.dispatchEvent(
    new CustomEvent<CardEntry>(CARD_SAVED_EVENT, { detail: toEntry(c, items) })
  )

const editedIds = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(EDITED_KEY) ?? '[]')
  } catch {
    return []
  }
}

/** 操作を順に送り、読み直した中身を返す。途中で失敗したら例外 (そこまでは保存されている) */
export async function saveCard(
  c: CardEntry,
  token: string,
  items: PegItem[],
  draft: CardDraft
): Promise<PegItem[]> {
  const pegId = cardPegId(c)
  localStorage.setItem(
    EDITED_KEY,
    JSON.stringify([...new Set([...editedIds(), pegId])])
  )
  for (const op of placeOps(pegId, items, draft.rows))
    await request('ops', token, op)
  let next = await fetchPeg(pegId, 'card', token)
  const rest = detailOps(pegId, next, draft)
  for (const op of rest) await request('ops', token, op)
  if (rest.length) next = await fetchPeg(pegId, 'card', token)
  publish(c, next)
  return next
}

/** この端末で編集したカードだけ読み直して画面に重ねる */
export async function refreshEditedCards(cards: CardEntry[], token: string) {
  const edited = new Set(editedIds())
  await Promise.all(
    cards
      .filter((c) => edited.has(cardPegId(c)))
      .map(async (c) => publish(c, await fetchPeg(cardPegId(c), 'card', token)))
  )
}
