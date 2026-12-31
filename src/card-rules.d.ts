// アプリ (TypeScript) から src/card-rules.js を読むための型
export const RANKS: string[]
export const SUITS: string[]

export type CardPattern = {
  id: string
  short: string
  desc: string
  /** 格のバッジの色の位置 (999 の順位の目盛り 1〜20) */
  colorAt: number
}
/** 良い順 */
export const CARD_PATTERNS: CardPattern[]

export function cardShort(id: string | undefined): string
export function cardDesc(id: string | undefined): string
export function cardColorAt(id: string | undefined): number
/** 札の記号 (SA, D10 など) → ♠A */
export function cardLabel(key: string): string

export type CardGrade = {
  /** 読んだ札 (SA, D10 など) */
  key: string
  kana: string
  /** 1 拍目・2 拍目 (切り出し) */
  head: string
  /** 当たる型 (良い順) */
  ids: string[]
  /** 一番悪い型の位置 */
  worst: number
  /** 余りの拍数 */
  rest: number
}
/** ひらがなの読みから札と型を出す。ランクかスートに読めなければ null */
export function cardOf(kana: string): CardGrade | null
/** カードの rankey «ランク スート|余り» (D-0365)。札に読めなければ null */
export function cardRankey(kana: string): string | null
/** 良い方が負。一番悪い型 → 余りの拍数 → 読みの長さ */
export function cardBetter(a: CardGrade, b: CardGrade): number
