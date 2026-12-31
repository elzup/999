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

// この端末で編集したカードの欄。配信データには /db/ops の書き込みが入らないので、
// データを受け取るたびに重ねる (null は中身をまだ読めていない)
const EDITED_KEY = 'editedCards999'

type Edited = Record<string, CardEntry | null>

function loadEdited(): Edited {
  try {
    const saved = JSON.parse(localStorage.getItem(EDITED_KEY) ?? '{}')
    // 前の版は ID の配列だけを持つ
    return Array.isArray(saved)
      ? Object.fromEntries(saved.map((id: string) => [id, null]))
      : saved
  } catch {
    return {}
  }
}

const remember = (pegId: string, entry: CardEntry | null) =>
  localStorage.setItem(
    EDITED_KEY,
    JSON.stringify({ ...loadEdited(), [pegId]: entry })
  )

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

export function overlayEdited(cards: CardEntry[]): CardEntry[] {
  const edited = loadEdited()
  return cards.map((c) => ({ ...c, ...edited[cardPegId(c)] }))
}

function publish(c: CardEntry, items: PegItem[]) {
  const entry = toEntry(c, items)
  remember(cardPegId(c), entry)
  window.dispatchEvent(
    new CustomEvent<CardEntry>(CARD_SAVED_EVENT, { detail: entry })
  )
}

/** 操作を順に送り、読み直した中身を返す。途中で失敗したら例外 (そこまでは保存されている) */
export async function saveCard(
  c: CardEntry,
  token: string,
  items: PegItem[],
  draft: CardDraft
): Promise<PegItem[]> {
  const pegId = cardPegId(c)
  // 途中で失敗しても次に読み直せるように、先に印を残す
  if (!(pegId in loadEdited())) remember(pegId, null)
  for (const op of placeOps(pegId, items, draft.rows))
    await request('ops', token, op)
  let next = await fetchPeg(pegId, 'card', token)
  const rest = detailOps(pegId, next, draft)
  for (const op of rest) await request('ops', token, op)
  if (rest.length) next = await fetchPeg(pegId, 'card', token)
  publish(c, next)
  return next
}

/** word の側 (人・物・動作) を変える。word は番号と共有するので、番号の側も変わる。読み直した中身を返す */
export async function setCardWordRole(
  c: CardEntry,
  token: string,
  wordId: string,
  role: PegItem['word']['role']
): Promise<PegItem[]> {
  const pegId = cardPegId(c)
  if (!(pegId in loadEdited())) remember(pegId, null)
  await request('ops', token, { op: 'role', pegId, wordId, role })
  const next = await fetchPeg(pegId, 'card', token)
  publish(c, next)
  return next
}

/** この端末で編集したカードだけ読み直して画面に重ねる */
export async function refreshEditedCards(cards: CardEntry[], token: string) {
  const edited = loadEdited()
  await Promise.all(
    cards
      .filter((c) => cardPegId(c) in edited)
      .map(async (c) => publish(c, await fetchPeg(cardPegId(c), 'card', token)))
  )
}
