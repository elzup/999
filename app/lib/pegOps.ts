// 汎用の /db の口 (GET /db/pegs・POST /db/ops) の形と、操作を手元の見え方に当てる純粋関数。
// 保存キュー (pegQueue.ts) が «サーバが返した最後の見え方 + まだ送っていない操作» を作るのに使う。
// 設計: .metarc/er/peg-api-design.md

export type PegRole = 'person' | 'object' | 'action'
export type PegCategory = 'number' | 'date' | 'time' | 'hex' | 'card'

/** タグ (works の行) の読む形 */
export type PegWork = { code: string; title: string; short: string }

/** peg に出ている assignment 1 つ分。並びは代表 → 評価 → 登録順 */
export type PegItem = {
  id: string
  word: {
    id: string
    text: string
    role: PegRole
    /** タグ。概念 g・身内 i もここ。1 つまで */
    work: PegWork | null
    /** word の印 (熟語 j・愛称 u・お気に入り f)。どの peg でも同じ */
    marks: string[]
  }
  kana: string
  rating: number | null
  repRank: number | null
  imageUrl: string | null
  /** assignment の印 (語呂強引 x・連想 r)。この peg の出方だけ */
  marks: string[]
  /** 画像の置き場の枠 (w1・w2_2・P など)。画像の口がまだ位置で語を指すあいだの橋 (段 5 で消す) */
  imageSlot?: string
}

/** GET /db/pegs/:pegId の view */
export type PegView = {
  category: PegCategory
  /** 実際に読んだカテゴリ (日付・時刻で割り当てが無ければ number に落ちる) */
  source: PegCategory
  repConfirmed: boolean
  items: PegItem[]
}

export type NewWord = {
  id: string
  text: string
  role: PegRole
  work: string | null
  marks: string[]
}

/** POST /db/ops の 1 操作。1 操作は word か assignment の 1 つだけを変える */
export type DbOp =
  | {
      op: 'add'
      pegId: string
      category: PegCategory
      id: string
      kana: string
      newWord?: NewWord
      wordId?: string
    }
  | { op: 'remove'; pegId: string; id: string }
  | {
      op: 'update'
      pegId: string
      id: string
      kana?: string
      rating?: number | null
      marks?: string[]
    }
  | {
      op: 'word'
      wordId: string
      text?: string
      role?: PegRole
      work?: string | null
      marks?: string[]
    }
  | {
      op: 'reps'
      pegId: string
      category: PegCategory
      ids: string[]
      confirmed?: boolean
    }
  | {
      op: 'move'
      pegId: string
      id: string
      toPegId: string
      toCategory?: PegCategory
    }

/** 見え方を持つ単位 (peg × カテゴリ) */
export const pegKeyOf = (pegId: string, category: PegCategory) =>
  `${pegId}|${category}`

export const pegIdOfKey = (key: string) => key.split('|')[0]

/** 番号・日付の peg (3 桁は dec:NNN、日付の 4 桁は dec:MMDD) */
export const decPegId = (num: string) => `dec:${num}`

// 語の ID は サーバの ids.js と同じ形 (w_ + 10 字、読み違えやすい 0 1 l o を除いた 32 字)
const WORD_ALPHABET = '23456789abcdefghijkmnpqrstuvwxyz'

/** アプリが出す ID。送り直しても同じ行を指すので、サーバは二重に足さない */
export function issueAssignmentId(): string {
  return `a_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
}

export function issueWordId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(10))
  // 256 は 32 で割り切れるので、余りを取っても字の出方は偏らない
  return `w_${[...bytes].map((b) => WORD_ALPHABET[b % 32]).join('')}`
}

// 代表の順位 → 評価の高い順。同じならもとの並び (登録順) のまま (Array.prototype.sort は安定)
const byOrder = (a: PegItem, b: PegItem) =>
  (a.repRank ?? Infinity) - (b.repRank ?? Infinity) ||
  (b.rating ?? 0) - (a.rating ?? 0)

const sorted = (items: PegItem[]) => [...items].sort(byOrder)

/** 代表の順位を 1 から詰め直す (抜けた順位を残さない。サーバの compactReps と同じ) */
function compactReps(items: PegItem[]): PegItem[] {
  const ranked = items
    .filter((i) => i.repRank)
    .sort((a, b) => (a.repRank ?? 0) - (b.repRank ?? 0))
  return items.map((i) =>
    i.repRank ? { ...i, repRank: ranked.indexOf(i) + 1 } : i
  )
}

type Views = Record<string, PegView>

/** 見え方の中の word (流用する word を探す)。無ければ undefined */
function findWord(views: Views, wordId: string) {
  for (const view of Object.values(views)) {
    const hit = view.items.find((i) => i.word.id === wordId)
    if (hit) return hit
  }
  return undefined
}

const mapView = (views: Views, key: string, fn: (v: PegView) => PegView) =>
  views[key] ? { ...views, [key]: fn(views[key]) } : views

/** 割り当ての ID からその見え方の key を探す (update / remove / move は peg とカテゴリを持たない) */
function keyOfItem(views: Views, pegId: string, id: string) {
  return Object.keys(views).find(
    (key) =>
      pegIdOfKey(key) === pegId && views[key].items.some((i) => i.id === id)
  )
}

/**
 * 操作を見え方に当てる (押した瞬間に画面へ出すため)。サーバと同じ結果になるとは限らないので、
 * 送り終えたらサーバの見え方で置き換える。当てられない操作 (相手が無い) は何もしない
 * @param workOf タグの code → 表示名 (新しく付けたタグの名前を出すため)
 */
export function applyOp(
  views: Views,
  op: DbOp,
  workOf: (code: string) => PegWork = (code) => ({
    code,
    title: '',
    short: '',
  })
): Views {
  switch (op.op) {
    case 'add': {
      const key = pegKeyOf(op.pegId, op.category)
      const view = views[key]
      if (!view || view.items.some((i) => i.id === op.id)) return views
      const reused = op.wordId ? findWord(views, op.wordId) : undefined
      const word = op.newWord
        ? {
            id: op.newWord.id,
            text: op.newWord.text,
            role: op.newWord.role,
            work: op.newWord.work ? workOf(op.newWord.work) : null,
            marks: op.newWord.marks,
          }
        : reused?.word
      if (!word) return views
      const item: PegItem = {
        id: op.id,
        word,
        kana: op.kana,
        rating: null,
        repRank: null,
        imageUrl: reused?.imageUrl ?? null,
        marks: [],
      }
      return { ...views, [key]: { ...view, items: [...view.items, item] } }
    }
    case 'remove': {
      const key = keyOfItem(views, op.pegId, op.id)
      if (!key) return views
      return mapView(views, key, (v) => ({
        ...v,
        items: compactReps(v.items.filter((i) => i.id !== op.id)),
      }))
    }
    case 'update': {
      const key = keyOfItem(views, op.pegId, op.id)
      if (!key) return views
      const { kana, rating, marks } = op
      return mapView(views, key, (v) => ({
        ...v,
        items: sorted(
          v.items.map((i) =>
            i.id === op.id
              ? {
                  ...i,
                  ...(kana !== undefined ? { kana } : {}),
                  ...(rating !== undefined ? { rating } : {}),
                  ...(marks !== undefined ? { marks } : {}),
                }
              : i
          )
        ),
      }))
    }
    case 'word': {
      const { text, role, work, marks } = op
      const patch = (w: PegItem['word']): PegItem['word'] => ({
        ...w,
        ...(text !== undefined ? { text } : {}),
        ...(role !== undefined ? { role } : {}),
        ...(work !== undefined ? { work: work ? workOf(work) : null } : {}),
        ...(marks !== undefined ? { marks } : {}),
      })
      // word はそれを出すすべての peg で同じ
      return Object.fromEntries(
        Object.entries(views).map(([key, v]) => [
          key,
          v.items.some((i) => i.word.id === op.wordId)
            ? {
                ...v,
                items: v.items.map((i) =>
                  i.word.id === op.wordId ? { ...i, word: patch(i.word) } : i
                ),
              }
            : v,
        ])
      )
    }
    case 'reps':
      return mapView(views, pegKeyOf(op.pegId, op.category), (v) => ({
        ...v,
        repConfirmed: op.confirmed ?? v.repConfirmed,
        items: sorted(
          v.items.map((i) => ({
            ...i,
            repRank: op.ids.indexOf(i.id) + 1 || null,
          }))
        ),
      }))
    case 'move': {
      const key = keyOfItem(views, op.pegId, op.id)
      if (!key) return views
      const moved = views[key].items.find((i) => i.id === op.id)
      const removed = mapView(views, key, (v) => ({
        ...v,
        items: compactReps(v.items.filter((i) => i.id !== op.id)),
      }))
      const toKey = pegKeyOf(op.toPegId, op.toCategory ?? views[key].category)
      // 移動先の ID はサーバが決める。読み直すまでは仮の ID で並べる
      return moved
        ? mapView(removed, toKey, (v) => ({
            ...v,
            items: [
              ...v.items,
              { ...moved, id: `${moved.id}:moved`, repRank: null },
            ],
          }))
        : removed
    }
  }
}

/** 操作が触る見え方の key (送り終えたら読み直す相手)。views にある分だけ */
export function keysOfOp(views: Views, op: DbOp): string[] {
  switch (op.op) {
    case 'add':
    case 'reps':
      return [pegKeyOf(op.pegId, op.category)].filter((k) => views[k])
    case 'remove':
    case 'update': {
      const key = keyOfItem(views, op.pegId, op.id)
      // 消えた後は ID では探せないので、同じ peg の見え方を全部
      return key
        ? [key]
        : Object.keys(views).filter((k) => pegIdOfKey(k) === op.pegId)
    }
    case 'move':
      return Object.keys(views).filter((k) =>
        [op.pegId, op.toPegId].includes(pegIdOfKey(k))
      )
    case 'word':
      return Object.keys(views).filter((k) =>
        views[k].items.some((i) => i.word.id === op.wordId)
      )
  }
}

/** 送り直しで «もう済んでいた» と分かる断り (前の送信が届いていた)。成功とみなす */
export function isAlreadyDone(op: DbOp, error: string): boolean {
  return (op.op === 'remove' || op.op === 'move') && error === '割り当てが無い'
}
