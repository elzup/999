// カードの語の編集の状態と、汎用の /db の口 (peg と word) に送る操作。純粋関数
import { cardOf, cardRankey, type CardGrade } from '../../src/card-rules.js'
import type { CardEntry } from '../data/schema'
import type { WordTags } from './wordTags'

export type CardRole = 'person' | 'object' | 'action'

export const CARD_ROLES: [CardRole, string][] = [
  ['person', '人'],
  ['object', '物'],
  ['action', '動作'],
]

/** GET /db/pegs/:pegId の 1 件 (並びは代表 → 評価 → 登録順) */
export type PegItem = {
  id: string
  word: {
    id: string
    text: string
    role: CardRole
    /** タグ (works の行)。概念 g・身内 i もここ。1 つまで */
    work: { code: string; title: string; short: string } | null
    /** word の印 (熟語 j・愛称 u・お気に入り f)。どの peg でも同じ */
    marks: string[]
  }
  kana: string
  rating: number | null
  repRank: number | null
  imageUrl: string | null
  /** assignment の印 (語呂強引 x・連想 r)。この peg の出方だけ */
  marks: string[]
}

export type CardRow = {
  key: string
  role: CardRole
  text: string
  kana: string
  rating: number | null
  imageUrl?: string | null
  /** 保存済みの行のタグと印 (新しい行は空) */
  tags: WordTags
  /** 保存済みの割り当て */
  id?: string
  /** 既にある語 (数字の語を流用するときも) */
  wordId?: string
}

export type CardDraft = { rows: CardRow[]; picks: string[] }

export const toRow = (item: PegItem): CardRow => ({
  key: item.id,
  id: item.id,
  wordId: item.word.id,
  role: item.word.role,
  text: item.word.text,
  kana: item.kana,
  rating: item.rating,
  imageUrl: item.imageUrl,
  tags: tagsOf(item),
})

/** 読んだ 1 件のタグと印 (タグの行に渡す形) */
export const tagsOf = (item: PegItem): WordTags => ({
  work: item.word.work?.code ?? null,
  wordMarks: item.word.marks,
  marks: item.marks,
})

export const NO_TAGS: WordTags = { work: null, wordMarks: [], marks: [] }

/**
 * タグの行の変更 → /db/ops の操作。タグと word の印は word に (その word を出すすべての peg に効く)、
 * assignment の印はこの peg の出方だけ
 */
export function tagOps(
  pegId: string,
  row: Pick<CardRow, 'id' | 'wordId'>,
  prev: WordTags,
  next: WordTags
) {
  const same = (a: string[], b: string[]) =>
    a.length === b.length && a.every((m) => b.includes(m))
  const wordOp =
    row.wordId &&
    (prev.work !== next.work || !same(prev.wordMarks, next.wordMarks))
      ? [
          {
            op: 'word',
            wordId: row.wordId,
            work: next.work,
            marks: next.wordMarks,
          },
        ]
      : []
  const updateOp =
    row.id && !same(prev.marks, next.marks)
      ? [{ op: 'update', pegId, id: row.id, marks: next.marks }]
      : []
  return [...wordOp, ...updateOp]
}

/**
 * よみをカードの規則で読む。+ と半角カナ (読まない字) は外す。
 * «表記(かな)» はかっこの中を読む (rules.ts の effectiveYomi と同じ)
 */
const cardYomiOf = (kana: string) => {
  const inner = kana.match(/[(（]([ぁ-ゖァ-ヺー]+)[)）]/)?.[1]
  const head = inner ?? kana.replace(/[(（].*?[)）]/g, '')
  return head.replace(/[+\s\uff61-\uff9f]/g, '')
}
export function cardGradeOf(kana: string): CardGrade | null {
  const yomi = cardYomiOf(kana)
  return yomi ? cardOf(yomi) : null
}
/** よみの rankey (格と同じ読み方で読む)。札に読めなければ null */
export function cardRankeyOf(kana: string): string | null {
  const yomi = cardYomiOf(kana)
  return yomi ? cardRankey(yomi) : null
}

/** 保存済みの中身から書き換えた (または足しただけの) 行か */
export const isChangedRow = (row: CardRow, items: PegItem[]) => {
  const item = items.find((i) => i.id === row.id)
  return (
    !item ||
    item.word.text !== row.text.trim() ||
    item.kana !== row.kana.trim() ||
    item.rating !== row.rating
  )
}

export const toDraft = (items: PegItem[]): CardDraft => ({
  rows: items.map(toRow),
  picks: items
    .filter((i) => i.repRank !== null)
    .sort((a, b) => (a.repRank ?? 0) - (b.repRank ?? 0))
    .map((i) => i.id),
})

/** 順位を押す: 同じ順位ならば外し、違えばその順位に入れる */
export function pickRank(picks: string[], key: string, rank: number) {
  const rest = picks.filter((k) => k !== key)
  if (picks.indexOf(key) === rank - 1) return rest
  return [...rest.slice(0, rank - 1), key, ...rest.slice(rank - 1)]
}

const kept = (rows: CardRow[]) => rows.filter((r) => r.text.trim() !== '')

/** 保存済みの行のまま (語を書き換えていない) か */
const sameWord = (row: CardRow, item: PegItem) =>
  row.id === item.id && row.text.trim() === item.word.text

/** 1 段目: 消す・足す。語の書き換えは «消して足す» (口に改名が無い) */
export function placeOps(pegId: string, items: PegItem[], rows: CardRow[]) {
  const next = kept(rows)
  const removes = items
    .filter((i) => !next.some((r) => sameWord(r, i)))
    .map((i) => ({ op: 'remove', pegId, id: i.id }))
  const adds = next
    .filter((r) => !items.some((i) => sameWord(r, i)))
    .map((r) => ({
      op: 'add',
      pegId,
      category: 'card',
      // 書き換えた行は新しい語。流用する行は元の語を指す
      ...(r.wordId && !r.id
        ? { wordId: r.wordId }
        : { newWord: { text: r.text.trim(), role: r.role, work_id: null } }),
      kana: r.kana.trim(),
    }))
  return [...removes, ...adds]
}

/** 2 段目 (足した後に読み直してから): よみ・評価と代表 */
export function detailOps(
  pegId: string,
  items: PegItem[],
  { rows, picks }: CardDraft
) {
  const used = new Set<string>()
  const idOf = new Map<string, string>()
  for (const row of kept(rows)) {
    const item = items.find(
      (i) =>
        !used.has(i.id) &&
        (sameWord(row, i) ||
          (i.word.role === row.role && i.word.text === row.text.trim()))
    )
    if (!item) continue
    used.add(item.id)
    idOf.set(row.key, item.id)
  }
  const updates = kept(rows).flatMap((r) => {
    const item = items.find((i) => i.id === idOf.get(r.key))
    if (!item) return []
    if (item.kana === r.kana.trim() && item.rating === r.rating) return []
    return [
      {
        op: 'update',
        pegId,
        id: item.id,
        kana: r.kana.trim(),
        rating: r.rating,
      },
    ]
  })
  const ids = picks.flatMap((key) => idOf.get(key) ?? [])
  const before = toDraft(items).picks
  return ids.join() === before.join()
    ? updates
    : [...updates, { op: 'reps', pegId, category: 'card', ids }]
}

/** peg の中身 → 一覧とテストが使うカードの欄。区分ごとに先頭 (代表 → 評価 → 登録順) を出す */
export function toEntry(c: CardEntry, items: PegItem[]): CardEntry {
  const top = (role: CardRole) => items.find((i) => i.word.role === role)
  const [person, object, action] = CARD_ROLES.map(([role]) => top(role))
  return {
    ...c,
    person: person?.word.text ?? '',
    personScore: person?.rating ?? null,
    personImg: person?.imageUrl ?? '',
    object: object?.word.text ?? '',
    objectScore: object?.rating ?? null,
    objectImg: object?.imageUrl ?? '',
    action: action?.word.text ?? '',
    actionScore: action?.rating ?? null,
    actionImg: action?.imageUrl ?? '',
    actionP: '',
    actionO: '',
  }
}

// スートの読み (す=33, は=8, く=9, た=55) と数字の読み (え=6, と=10, り=61, て=59, け=99)
const SUIT_DIGITS = { S: '33', H: '8', C: '9', D: '55' }
const RANK_DIGITS: Record<string, string> = {
  A: '6',
  J: '61',
  Q: '59',
  K: '99',
}

/** 札の読みが 3 桁になるとき、語を流用できる数字 (2♠ = にす = 233) */
export function numberOfCard({ suit, rank }: Pick<CardEntry, 'suit' | 'rank'>) {
  const digits = (RANK_DIGITS[rank] ?? rank) + SUIT_DIGITS[suit]
  return digits.length === 3 ? digits : null
}
