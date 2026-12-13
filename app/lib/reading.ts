// かな → 番号 (読みルール) をアプリ側で引く。編集画面で «このかなはどの番号の読みか» を
// その場で出し、別の番号への付け替えを提案するために使う。
//
// 規則表は src/table.js が TSV から読むが、アプリには fs が無い。配信データの rules
// (generate-preview-data.js#buildRulesData が同じ表から作る) から引き直す。
// 変換の手順は src/encoder.js#encode と同じ。食い違いは
// src/__tests__/reading-parity.test.js が全組み合わせで検出する。

import { createContext } from 'preact'
import { useContext } from 'preact/hooks'
import type { RulesData } from '../data/schema'
import {
  hasNotation,
  parseNotation,
  type NotationSegment,
} from './kanaNotation'

export type ReadingTables = {
  single: Record<string, string>
  double: Record<string, string>
  long: Record<string, string>
  /** 元の表 (1 桁読みの core / sub / bad の区分を引くため) */
  rules: RulesData
}

export function tablesFromRules(rules: RulesData): ReadingTables {
  const single: Record<string, string> = {}
  for (const [digit, bucket] of Object.entries(rules.singleByDigit)) {
    for (const tier of ['core', 'sub', 'bad'] as const) {
      for (const kana of bucket[tier] ?? []) single[kana] = String(digit)
    }
  }
  const fromMatrix = (matrix: string[][][]) => {
    const map: Record<string, string> = {}
    matrix.forEach((row, r) =>
      row.forEach((kanas, c) => {
        for (const kana of kanas) map[kana] = `${r}${c}`
      })
    )
    return map
  }
  return {
    single,
    double: fromMatrix(rules.doubleMatrix),
    long: fromMatrix(rules.longMatrix),
    rules,
  }
}

// ---- 正規化 (src/table.js と同じ) ----

// biome-ignore format: 表の並びを保つ
const DAKUTEN_MAP: Record<string, string> = {
  が:'か', ぎ:'き', ぐ:'く', げ:'け', ご:'こ',
  ざ:'さ', じ:'し', ず:'す', ぜ:'せ', ぞ:'そ',
  だ:'た', ぢ:'ち', づ:'つ', で:'て', ど:'と',
  ば:'は', び:'ひ', ぶ:'ふ', べ:'へ', ぼ:'ほ',
  ぱ:'は', ぴ:'ひ', ぷ:'ふ', ぺ:'へ', ぽ:'ほ',
  ガ:'か', ギ:'き', グ:'く', ゲ:'け', ゴ:'こ',
  ザ:'さ', ジ:'し', ズ:'す', ゼ:'せ', ゾ:'そ',
  ダ:'た', ヂ:'ち', ヅ:'つ', デ:'て', ド:'と',
  バ:'は', ビ:'ひ', ブ:'ふ', ベ:'へ', ボ:'ほ',
  パ:'は', ピ:'ひ', プ:'ふ', ペ:'へ', ポ:'ほ',
  ゔ:'う', ヴ:'う',
}

// src/table.js と同じ。ジャ行・じぇ・ぢゃ行は濁点を外さずに 6 行で読む
// biome-ignore format: 表の並びを保つ
const DAKUTEN_YOUON_EXCEPTIONS = new Set([
  'じゃ', 'じゅ', 'じょ', 'じぇ',
  'ジャ', 'ジュ', 'ジョ', 'ジェ',
  'ぢゃ', 'ぢゅ', 'ぢょ', 'ぢぇ',
  'ヂャ', 'ヂュ', 'ヂョ', 'ヂェ',
])

// biome-ignore format: 表の並びを保つ
const SMALL_VOWEL_MAP: Record<string, string> = {
  ぁ:'あ', ぃ:'い', ぅ:'う', ぇ:'え', ぉ:'お',
}

const SMALL_YYO = ['ゃ', 'ゅ', 'ょ', 'ャ', 'ュ', 'ョ']

function normalizeDakuten(token: string): string {
  if (DAKUTEN_YOUON_EXCEPTIONS.has(token)) return token
  return [...token].map((ch) => DAKUTEN_MAP[ch] ?? ch).join('')
}

function kataToHira(ch: string): string {
  const code = ch.charCodeAt(0)
  return ch.length === 1 && code >= 0x30a1 && code <= 0x30f6
    ? String.fromCharCode(code - 0x60)
    : ch
}

function normalizeSmallVowel(token: string): string {
  return [...token].map((ch) => SMALL_VOWEL_MAP[kataToHira(ch)] ?? ch).join('')
}

const isSokuon = (ch: string) => ch === 'っ' || ch === 'ッ'

/** 1 桁読みの表を引くときの形 (濁点・カタカナ・小書きの母音を清音のひらがなに) */
export const normalizeSingleKana = (ch: string) =>
  normalizeSmallVowel(kataToHira(normalizeDakuten(ch)))

// ---- 変換 (src/encoder.js と同じ手順) ----

function lookup(t: ReadingTables, token: string): string | undefined {
  const pick = (key: string) => t.double[key] ?? t.long[key]
  const direct = pick(token)
  if (direct !== undefined) return direct

  const normalized = normalizeDakuten(token)
  const fromNormalized = pick(normalized)
  if (fromNormalized !== undefined) return fromNormalized

  const hira = [...normalized].map(kataToHira).join('')
  const fromHira = pick(hira)
  if (fromHira !== undefined) return fromHira

  const small = normalizeSmallVowel(hira)
  if (small !== hira) {
    const fromSmall = pick(small)
    if (fromSmall !== undefined) return fromSmall
  }

  if (token.length === 1) {
    const ch = normalizeSmallVowel(kataToHira(normalizeDakuten(token)))
    if (t.single[ch] !== undefined) return t.single[ch]
  }
  return undefined
}

/**
 * 読みの 1 区切り。digits が空のものは読まないかな (拗音4ルールの う/ん、記法の半角カナ)。
 * すべての digits をつなげると encodeDigits の結果になる
 */
export type ReadingToken = { kana: string; digits: string }

function youon4Tokens(t: ReadingTables, input: string): ReadingToken[] | null {
  const chars = [...input]
  if (chars.length !== 4) return null
  if (!SMALL_YYO.includes(chars[1])) return null
  const mid = kataToHira(chars[2])
  if (mid !== 'う' && mid !== 'ん') return null
  const head = lookup(t, chars[0] + chars[1])
  if (head === undefined) return null
  const last = lookup(t, chars[3])
  if (last === undefined) return null
  return [
    { kana: chars[0] + chars[1], digits: head },
    { kana: chars[2], digits: '' },
    { kana: chars[3], digits: last },
  ]
}

function peekNextValue(t: ReadingTables, input: string, pos: number) {
  if (pos >= input.length) return undefined
  if (pos + 1 < input.length) {
    const val = lookup(t, input.slice(pos, pos + 2))
    if (val !== undefined) return val
  }
  return lookup(t, input[pos])
}

/**
 * かな → 数字列。読めないかなを含むときは null (encode は throw する)。
 * 記法は区間ごとに読み、半指定 (カタカナ) は 2 桁の 1 桁目だけを採る。半角カナは読まない (src/encoder.js#encode と同じ)
 */
export function encodeDigits(t: ReadingTables, input: string): string | null {
  const tokens = readingTokens(t, input)
  return tokens === null ? null : tokens.map((tk) => tk.digits).join('')
}

/** かな → 読みの区切り。読めないかなを含むときは null (手順は encodeDigits と同じ) */
export function readingTokens(
  t: ReadingTables,
  input: string
): ReadingToken[] | null {
  if (!hasNotation(input)) return plainTokens(t, input)
  const segments = parseNotation(input)
  if (!segments) return null
  const out: ReadingToken[] = []
  for (const [at, { hira, half, skip }] of segments.entries()) {
    // 読まないかな (さばﾝな の ﾝ) と語尾 (ひっ+ち の ち) は数字にしない
    if (skip) {
      out.push({ kana: hira, digits: '' })
      continue
    }
    const tokens = segmentTokens(t, hira, segments[at + 1])
    if (tokens === null) return null
    if (!half) {
      out.push(...tokens)
      continue
    }
    const d = tokens.map((tk) => tk.digits).join('')
    if (d.length !== 2 || lookup(t, hira) === undefined) return null
    out.push({ kana: hira, digits: d[0] })
  }
  return out
}

/** 読みの表。配信データの rules から App で作って流し込む (表示部品が 1 桁読みの数字を引く) */
export const ReadingTablesContext = createContext<ReadingTables | null>(null)

export const useReadingTables = () => useContext(ReadingTablesContext)

/**
 * 区間 1 つを読む。最後が促音なら、促音だけは次の区間の頭のかなの数字を写す
 * (ヒッチ = ひっ+ち)。src/encoder.js#encodeSegment と同じ
 */
function segmentTokens(
  t: ReadingTables,
  hira: string,
  next: NotationSegment | undefined
): ReadingToken[] | null {
  // 語尾 (+ の後ろ) の前だけ。src/encoder.js と同じ
  if (!next?.tail || !isSokuon([...hira].at(-1) ?? ''))
    return plainTokens(t, hira)
  const joined = plainTokens(t, hira + next.hira)
  if (!joined) return null
  const own: ReadingToken[] = []
  let used = 0
  for (const token of joined) {
    if (used >= [...hira].length) break
    own.push(token)
    used += [...token.kana].length
  }
  return own
}

function plainTokens(t: ReadingTables, input: string): ReadingToken[] | null {
  const y4 = youon4Tokens(t, input)
  if (y4) return y4

  const out: ReadingToken[] = []
  let i = 0
  while (i < input.length) {
    if (isSokuon(input[i])) {
      const next = peekNextValue(t, input, i + 1)
      if (next === undefined) return null
      out.push({ kana: input[i], digits: next })
      i += 1
      continue
    }
    if (i + 1 < input.length) {
      const pair = input.slice(i, i + 2)
      const val = lookup(t, pair)
      if (val !== undefined) {
        out.push({ kana: pair, digits: val })
        i += 2
        continue
      }
    }
    const val = lookup(t, input[i])
    if (val === undefined) return null
    out.push({ kana: input[i], digits: val })
    i += 1
  }
  return out
}

/**
 * 数字列 → 3 桁の番号。足りなければ先頭 0 の省略 (れい = 01 → 001)、
 * 超えた分は余り (のるん の ん) として捨てる。scorer.js の targetDigits=3 と同じ扱い
 */
/** 読んだ数字列を番号の桁数 (既定 3、日付・時刻の peg は 4) に切り詰める・0 で埋める */
export function toNum(digits: string, width = 3): string | null {
  if (!digits) return null
  return digits.length >= width
    ? digits.slice(0, width)
    : digits.padStart(width, '0')
}

export type Reading = {
  /** 読みルールどおりに読んだ番号。読めなければ null */
  num: string | null
  /** 中間のかな 1 文字を飛ばしたときに読める番号 (rankey の !)。num と重複しない */
  omitted: string[]
}

export function readingOf(t: ReadingTables, kana: string, width = 3): Reading {
  const input = kana.trim()
  if (!input) return { num: null, omitted: [] }
  const digits = encodeDigits(t, input)
  const num = digits === null ? null : toNum(digits, width)

  // rankey.js#findOmission と同じ範囲 (先頭と末尾は飛ばさない)。記法付きは読み方が決まっているので探さない
  const chars = hasNotation(input) ? [] : [...input]
  const omitted: string[] = []
  for (let i = 1; i < chars.length - 1; i++) {
    const trimmed = [...chars.slice(0, i), ...chars.slice(i + 1)].join('')
    const d = encodeDigits(t, trimmed)
    const n = d === null ? null : toNum(d, width)
    if (n && n !== num && !omitted.includes(n)) omitted.push(n)
  }
  return { num, omitted }
}

export type ReadingCheck =
  | { status: 'empty' }
  /** 読みどおり (中間省略で合う場合も含む) */
  | { status: 'ok'; viaOmission: boolean }
  /** 読みルールでは別の番号になる。suggest が付け替え先の候補 */
  | { status: 'mismatch'; suggest: string[] }
  /** 規則表に無いかなを含む */
  | { status: 'unreadable'; suggest: string[] }

export function checkReading(
  t: ReadingTables,
  kana: string,
  num: string
): ReadingCheck {
  if (!kana.trim()) return { status: 'empty' }
  // 日付・時刻の peg (1115 など 4 桁) は 4 桁まで読んで比べる。3 桁で切ると正しい読みでも別の番号に見える
  const { num: read, omitted } = readingOf(t, kana, Math.max(3, num.length))
  if (read === num) return { status: 'ok', viaOmission: false }
  if (omitted.includes(num)) return { status: 'ok', viaOmission: true }
  const suggest = [read, ...omitted].filter((n): n is string => Boolean(n))
  return read === null
    ? { status: 'unreadable', suggest }
    : { status: 'mismatch', suggest }
}
