import {
  ATTRS,
  DROPPED_LABELS,
  LINK_LABELS,
  WORD_LABELS,
} from '../../src/db4/marks.js'
// 語の文字列 «本体#タグ -ラベル» (例: ロッシ#enfi -a) に埋め込まれたタグとラベルの読み書き。
// この連結の形は廃止したシート (D-0174) の名残で、今は番号の旧 API (PATCH /api/numbers の slots) と
// 配信データの numbers だけがこの形。DB の正本はタグを words.work_id、ラベルを word_marks /
// assignment_marks の行で持ち、src/db/write-back.js がこの文字列から変換している。

/** タグの文字。tags.ts の TAG_RE と同じ (区切りは空白・#・カンマ) */
const TAG_RE = /#([^\s#,]+)/g
/** ラベルは空白の後の «-英小文字1字»。rankey.js#cleanWord と同じ */
const LABEL_RE = /(^|\s)-([a-z])(?=\s|$)/g

export type ParsedWord = {
  /** タグとラベルを除いた本体 (注釈の括弧は残す) */
  base: string
  tags: string[]
  labels: string[]
}

export function parseWord(word: string): ParsedWord {
  const raw = String(word ?? '')
  const tags = [...new Set([...raw.matchAll(TAG_RE)].map((m) => m[1]))]
  const labels = [...new Set([...raw.matchAll(LABEL_RE)].map((m) => m[2]))]
  const base = raw
    .replace(TAG_RE, '')
    .replace(LABEL_RE, '$1')
    .replace(/\s+/g, ' ')
    .trim()
  return { base, tags, labels }
}

/** 本体の終わり (最初のタグ «#» かラベル « -a» の手前)。注釈の括弧は本体に含む */
function baseEnd(word: string): number {
  const tag = word.indexOf('#')
  const label = word.search(/\s-[a-z](?=\s|#|$)/)
  const ends = [tag, label].filter((at) => at >= 0)
  return ends.length ? Math.min(...ends) : word.length
}

/** タグとして入れてよい文字列か。区切り文字を含むと別のタグに割れる */
export function normalizeTag(input: string): string {
  return input
    .trim()
    .replace(/^#+/, '')
    .replace(/[\s#,]/g, '')
}

/** 末尾のラベル群 ( -a -x) の手前の位置。タグはラベルより前に置く */
function labelTailStart(word: string): number {
  const match = word.match(/(\s+-[a-z])+\s*$/)
  return match ? word.length - match[0].length : word.trimEnd().length
}

export function addTag(word: string, input: string): string {
  const tag = normalizeTag(input)
  if (!tag || parseWord(word).tags.includes(tag)) return word
  const at = labelTailStart(word)
  return word.slice(0, at) + `#${tag}` + word.slice(at)
}

export function removeTag(word: string, tag: string): string {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return word
    .replace(new RegExp(`#${escaped}(?=[\\s#,]|$)`, 'g'), '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

/**
 * ラベルの一覧。表は src/db4/marks.js (DB と共通、D-0177)。
 * retired: 新しくは付けないラベル (旧データの表示と取り外しだけ)。-n は評価 -1、-s は廃止、-m / -p / -a はよみから計算
 */
export const LABELS: Array<{ id: string; meaning: string; retired?: boolean }> =
  [
    ...Object.entries({ ...LINK_LABELS, ...WORD_LABELS }).map(([id, v]) => ({
      id,
      meaning: v.label,
    })),
    ...Object.entries(DROPPED_LABELS).map(([id, v]) => ({
      id,
      meaning: v.label,
      retired: true,
    })),
  ]

/** name はタグの表示名 (res → アトリエ)。無いタグもある */
export type TagSuggestion = { tag: string; count: number; name?: string }

// 半角カナ・全角英数・大文字小文字の違いで当たらないことが無いようにそろえる
const foldForSearch = (text: string) => text.normalize('NFKC').toLowerCase()

/**
 * 入力中の文字に合うタグ候補。タグ (id) と表示名のどちらにも当てる
 * («アトリエ» と打って #res を出せるように)。前方一致を先に、その中は使われている
 * 回数の多い順。既に付いているタグは出さない
 */
export function suggestTags(
  known: TagSuggestion[],
  input: string,
  exclude: string[],
  limit = 8
): TagSuggestion[] {
  const q = foldForSearch(normalizeTag(input))
  const pool = known.filter((item) => !exclude.includes(item.tag))
  if (!q) return pool.slice(0, limit)
  const keysOf = (item: TagSuggestion) =>
    [item.tag, item.name ?? ''].filter(Boolean).map(foldForSearch)
  const head = pool.filter((item) => keysOf(item).some((k) => k.startsWith(q)))
  const mid = pool.filter(
    (item) => !head.includes(item) && keysOf(item).some((k) => k.includes(q))
  )
  return [...head, ...mid].slice(0, limit)
}

/** タグの意味。表に無いタグはそのまま «#tri» と出す */
export const TAG_MEANINGS: Record<string, string> = Object.fromEntries(
  Object.entries(ATTRS).map(([id, v]) => [id, v.label])
)

/**
 * 印の置き場所。work = タグ (概念 g・身内 i は works の行、1 つの word に 1 つまで) /
 * word = word の印 (どの peg でも同じ) / assignment = assignment の印 (その peg の出方だけ)
 */
export type MarkTarget = 'work' | 'word' | 'assignment'

/**
 * 編集画面で on/off だけを切り替える印 (D-0183)。置き場所は違うが、使う側には違いが無いので 1 列に並べる。
 * -x は評価 -1 に寄せたので新しくは付けない (付いている語でだけ外す用に出す)
 */
export type MarkToggle = {
  id: string
  meaning: string
  isAttr: boolean
  target: MarkTarget
}
export const MARK_TOGGLES: MarkToggle[] = [
  ...Object.entries(ATTRS).map(([id, v]) => ({
    id,
    meaning: v.label,
    isAttr: true,
    target: 'work' as const,
  })),
  ...Object.entries(WORD_LABELS).map(([id, v]) => ({
    id,
    meaning: v.label,
    isAttr: false,
    target: 'word' as const,
  })),
  ...Object.entries(LINK_LABELS)
    .filter(([id]) => id !== 'x')
    .map(([id, v]) => ({
      id,
      meaning: v.label,
      isAttr: false,
      target: 'assignment' as const,
    })),
]
export const isAttrTag = (tag: string) => Object.hasOwn(ATTRS, tag)

/** タグの行 (TagRow) が扱う値。DB の行と同じ分け方 (words.work_id・word_marks・assignment_marks) */
export type WordTags = {
  /** タグ (works の code)。無ければ null */
  work: string | null
  /** word の印 (熟語 j・愛称 u・お気に入り f) */
  wordMarks: string[]
  /** assignment の印 (語呂強引 x・連想 r) */
  marks: string[]
}

/** «#g 概念» «-n 馴染みがない» のような意味の一覧 (詳細カードで語をタップしたとき) */
export function marksMeaning(
  tags: string[],
  labels: string[],
  names: Record<string, string> = {}
): string[] {
  return [
    // タグは表示名 (short_title → title)。無ければ組み込みの意味、それも無ければ id
    ...tags.map((t) => names[t] ?? TAG_MEANINGS[t] ?? t),
    ...labels.map((l) => {
      const meaning = LABELS.find((x) => x.id === l)?.meaning
      return meaning ? `-${l} ${meaning}` : `-${l}`
    }),
  ]
}

/**
 * 語を «本体 + タグの名前» の文字にする (チャクチ#ｽﾌﾟﾗ#g → チャクチ スプラトゥーン 概念)。
 * id や # は出さない。名前は names → 組み込みの意味 → id の順に引く (marksMeaning と同じ)
 */
export function plainWord(
  word: string,
  names: Record<string, string> = {}
): string {
  const { base, tags } = parseWord(word)
  return [base, ...tags.map((t) => names[t] ?? TAG_MEANINGS[t] ?? t)]
    .filter(Boolean)
    .join(' ')
}
