// 重なり図 (設定 › 重なり) のデータ。番号 000〜1299 の各マスが入るカテゴリと、HEX・カードの読みが当たる番号。
//
// 所属は合意した ER の定義 (src/db/model.js の CATEGORIES = peg_categories) から取る。
// 10 月の日付は 001〜031、10 時台は 000〜059、1001〜1031 は保管 (D-0218 / D-0219) も定義どおりに出る。
// HEX・カードは peg の space が別なので peg は共有しない。HEX はキーの 10 進展開 (FF のデータの exp 列)、
// カードは読みを 999 の読み規則 (src/encoder.js) で番号にして、格子に乗るものだけを打つ。D-0282 / D-0283 / D-0284
import { CATEGORIES, allPegs } from '../../src/db/model.js'
import { encode } from '../../src/encoder.js'
import { CENTURY_CODES, MONTH_CODES } from './weekday'

export const GRID_ROWS = 13
export const GRID_CELLS = GRID_ROWS * 100

/** 格子に描くカテゴリ = 数字の space (dec) のもの。並びは定義の順 */
export const GRID_CATEGORIES = CATEGORIES.filter((c) => c.space === 'dec').map(
  ({ code, label }) => ({ code, label })
)

export type OverlapCell = {
  n: number
  categories: readonly string[]
  /** 日付カテゴリに入るときの «月/日» */
  date?: string
  /** 時刻カテゴリに入るときの «時:分» */
  time?: string
}

function labelCell(n: number, categories: readonly string[]): OverlapCell {
  const row = Math.floor(n / 100)
  const low = n % 100
  // 0xx の行の日付・時刻は 10 月・10 時台 (D-0218)
  const head = row === 0 ? 10 : row
  return {
    n,
    categories,
    ...(categories.includes('date') ? { date: `${head}/${low}` } : {}),
    ...(categories.includes('time')
      ? { time: `${head}:${String(low).padStart(2, '0')}` }
      : {}),
  }
}

/** カテゴリに入る番号 */
export const membersOf = (cells: readonly OverlapCell[], code: string) =>
  cells.filter((cell) => cell.categories.includes(code)).map((cell) => cell.n)

export function buildCells(): OverlapCell[] {
  const byNumber = new Map(
    allPegs()
      .filter((peg) => peg.space === 'dec')
      .map((peg) => [Number(peg.key), peg.categories] as const)
  )
  return Array.from({ length: GRID_CELLS }, (_, n) =>
    labelCell(n, byNumber.get(n) ?? [])
  )
}

// ---- 読み → 番号 ----

export type ReadingMark = {
  /** HEX のキー (A3) や札 (8♠) */
  label: string
  kana: string
  digits: string | null
  /** 乗る番号。格子の外なら null */
  n: number | null
  /** カードのスートを副の読みで読んだもの */
  isSub?: boolean
}

/** 読みの数字列 → 格子の番号。2 桁は先頭の 0 を省いた 0XY、4 桁は 1299 まで */
function gridNumberOf(digits: string | null): number | null {
  if (digits === null || !/^\d{2,4}$/.test(digits)) return null
  const n = Number(digits)
  return n < GRID_CELLS ? n : null
}

function digitsOf(kana: string): string | null {
  try {
    return encode(kana).digits
  } catch {
    // 999 の読み規則で読めないかなは «格子に乗らない» として扱う
    return null
  }
}

function markOf(label: string, kana: string, isSub = false): ReadingMark {
  const digits = digitsOf(kana)
  return {
    label,
    kana,
    digits,
    n: gridNumberOf(digits),
    ...(isSub ? { isSub } : {}),
  }
}

export const HEX_CHARS = [...'0123456789ABCDEF']

/**
 * HEX のキーの番号 = 各桁を 10 進にしてつなげたもの。FF のデータ (scripts/gen-ff-json.mjs → private/ff.json) の
 * exp 列と同じ: B3 = 11|3 = 113、0A = 0|10 = 010、AB = 10|11 = 1011、数字だけのキーはそのまま (83)
 */
export function hexExpOf(key: string): string {
  return [...key].map((ch) => String(Number.parseInt(ch, 16))).join('')
}

/** 00〜FF の 256 キー。2 桁の exp (数字だけのキー) は 999 と同じく先頭の 0 を省いた 0XY に乗る */
export function buildHexMarks(): ReadingMark[] {
  return HEX_CHARS.flatMap((a) =>
    HEX_CHARS.map((b) => {
      const digits = hexExpOf(a + b)
      return { label: a + b, kana: '', digits, n: gridNumberOf(digits) }
    })
  )
}

// カードの読み: 1 拍目がランク、2 拍目がスート (.claude/skills/tier-score/card-rules.ts の主・副の先頭の清音)
export const CARD_RANKS = [
  'A',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'J',
  'Q',
  'K',
]
const RANK_KANA: Record<string, string> = {
  A: 'あ',
  '2': 'に',
  '3': 'さ',
  '4': 'し',
  '5': 'こ',
  '6': 'ろ',
  '7': 'な',
  '8': 'は',
  '9': 'き',
  '10': 'と',
  J: 'り',
  Q: 'て',
  K: 'け',
}
export const CARD_SUITS = [
  { mark: '♠', main: 'す', sub: 'さ' },
  { mark: '♥', main: 'は', sub: 'ふ' },
  { mark: '♣', main: 'く', sub: 'か' },
  { mark: '♦', main: 'た', sub: 'つ' },
] as const

/** 52 枚 × (主・副) */
export function buildCardMarks(): ReadingMark[] {
  return CARD_SUITS.flatMap((suit) =>
    CARD_RANKS.flatMap((rank) => [
      markOf(`${rank}${suit.mark}`, RANK_KANA[rank] + suit.main),
      markOf(`${rank}${suit.mark}`, RANK_KANA[rank] + suit.sub, true),
    ])
  )
}

/** 番号 → そこに乗る印 */
export function groupByNumber(
  marks: readonly ReadingMark[]
): Map<number, ReadingMark[]> {
  return marks.reduce((acc, mark) => {
    if (mark.n === null) return acc
    return acc.set(mark.n, [...(acc.get(mark.n) ?? []), mark])
  }, new Map<number, ReadingMark[]>())
}

// ---- 曜日の Y2MM: 月 × 年頭 の表 (D-0287) ----

/** 年頭 15〜24。2500 年は出さない前提で、年頭の 10 通りに固定する (曜日の 1 周テストと同じ、e85299c) */
export const MMYY_HEADS = Array.from({ length: 10 }, (_, i) => 15 + i)

export type MmyyEntry = {
  month: number
  head: number
  /** 年頭のコード + 月コード (mod 7)。これに年足のコードと日を足すと曜日 */
  code: number
}

/**
 * Y2MM の番号は MMYy = 月 (ゼロ埋めなし) + 年頭。日付キーと同じ形なので «M 月 15〜24 日» のマスに乗る。
 * 10 月は日付と同じく 0xx (015〜024、D-0218)
 */
export function buildMmyy(): Map<number, MmyyEntry> {
  return new Map(
    Object.keys(MONTH_CODES)
      .map(Number)
      .flatMap((month) =>
        MMYY_HEADS.map((head): [number, MmyyEntry] => [
          (month === 10 ? 0 : month) * 100 + head,
          {
            month,
            head,
            code: (CENTURY_CODES[head * 100] + MONTH_CODES[month]) % 7,
          },
        ])
      )
  )
}

export type OverlapData = {
  cells: OverlapCell[]
  mmyy: Map<number, MmyyEntry>
  hex: ReadingMark[]
  hexAt: Map<number, ReadingMark[]>
  cardAt: Map<number, ReadingMark[]>
}

export function buildOverlapData(): OverlapData {
  const hex = buildHexMarks()
  return {
    cells: buildCells(),
    mmyy: buildMmyy(),
    hex,
    hexAt: groupByNumber(hex),
    cardAt: groupByNumber(buildCardMarks()),
  }
}

const markText = (mark: ReadingMark) =>
  `${mark.label}${mark.kana ? ` ${mark.kana}` : ''}${mark.isSub ? ' (副)' : ''}`

/** マスの説明。所属・HEX・カードを並べる */
export function describeCell(data: OverlapData, n: number): string[] {
  const cell = data.cells[n]
  const labels = new Map(GRID_CATEGORIES.map((c) => [c.code, c.label]))
  const belongs = cell.categories.map((code) => {
    if (code === 'date') return `日付 ${cell.date}`
    if (code === 'time') return `時刻 ${cell.time}`
    return labels.get(code) ?? code
  })
  const hex = data.hexAt.get(n) ?? []
  const cards = data.cardAt.get(n) ?? []
  const week = data.mmyy.get(n)
  return [
    ...(belongs.length > 0 ? belongs : ['どのカテゴリにも入らない']),
    ...(week ? [`Y2MM ${week.month}月 × ${week.head} = ${week.code}`] : []),
    ...(hex.length > 0 ? [`HEX ${hex.map(markText).join('・')}`] : []),
    ...(cards.length > 0 ? [`カード ${cards.map(markText).join('・')}`] : []),
  ]
}

export const padNumber = (n: number) => String(n).padStart(3, '0')
