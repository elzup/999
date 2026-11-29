// 合意した ER の API (/api/v5)。今は開発用の画面だけが使う (scripts/db5-dev)

export type PegCategory = 'number' | 'date' | 'time' | 'hex' | 'card'
export type PegRole = 'person' | 'action' | 'object'

export type PegItem = {
  id: string
  word: { id: string; text: string; role: PegRole | null }
  work: { title: string; short: string; code: string } | null
  kana: string
  rating: number | null
  repRank: number | null
  imageUrl: string | null
  marks: string[]
}

export type PegView = {
  category: PegCategory
  /** 実際に読んだカテゴリ (日付・時刻に割り当てが無ければ number) */
  source: PegCategory
  categories: PegCategory[]
  items: PegItem[]
  bookmarked: boolean
}

export type PegOp =
  | {
      op: 'add'
      pegId: string
      category: PegCategory
      newWord: { text: string; role: PegRole; work_id: null }
      kana: string
    }
  | { op: 'remove'; pegId: string; id: string }
  | {
      op: 'update'
      pegId: string
      id: string
      kana?: string
      rating?: number | null
    }
  | { op: 'reps'; pegId: string; category: PegCategory; ids: string[] }
  | { op: 'role'; pegId: string; wordId: string; role: PegRole }
  | { op: 'move'; pegId: string; id: string; toPegId: string }
  | { op: 'bookmark'; pegId: string; on: boolean }

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init)
  const body = await response.json().catch(() => ({}))
  if (!response.ok)
    throw new Error(body.error ?? `通信に失敗しました (${response.status})`)
  return body as T
}

export const fetchPeg = (pegId: string, category: PegCategory) =>
  request<{ view: PegView }>(
    `/api/v5/pegs/${encodeURIComponent(pegId)}?category=${category}`
  ).then((r) => r.view)

export const sendPegOp = (op: PegOp) =>
  request<{ ok: true }>('/api/v5/ops', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(op),
  })
