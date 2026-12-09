import { XY_TO_Z } from '../data/constants'
import { CENTURY_CODES } from './weekday'

// .YYY 辞書: 年を «千の位 + 下3桁 YYY» に分け、年のコード = (千の位のコード + YYY のコード) mod 7。
// 成り立つのは 1500〜2500 年だけ。1500〜1999 は YYY 500〜999、2000〜2500 は 000〜500 を使い、
// 重なる 500 でも同じ値になる。1000 年は 400 年の周期で割り切れないので、範囲を広げると
// 千の位をずらしたときのずれが YYY によって 3 / 4 に割れ、YYY だけではコードが決まらない
export const YEAR_MIN = 1500
export const YEAR_MAX = 2500

// 2 を 6 (上2桁 20 の世紀コード) にすると、YYY 000〜099 のコードが今の年コード (下2桁 XY → Z) と
// 同じになり、0XY の絵が 2 つの辞書で別のコードを指さない。1 は 2000 台との差 (+4) から決まる
export const THOUSAND_CODES: Record<number, number> = { 1: 2, 2: 6 }

/** 年のコード (上2桁の世紀コード + 下2桁の年コード)。曜日 = (これ + 月コード + 日) mod 7 */
export function yearAnchor(year: number): number {
  const century = CENTURY_CODES[Math.floor(year / 100) * 100]
  const xy = String(year % 100).padStart(2, '0')
  return (century + Number(XY_TO_Z[xy])) % 7
}

/** YYY を受け持つ年。500 は 1500 と 2500 の両方だが、どちらでも同じコードになる */
export function yearOfYyy(yyy: number): number {
  return yyy >= 500 ? 1000 + yyy : 2000 + yyy
}

export function yyyCode(yyy: number): number {
  const year = yearOfYyy(yyy)
  const thousand = Math.floor(year / 1000)
  return (yearAnchor(year) - THOUSAND_CODES[thousand] + 7) % 7
}

export const YYY_LIST: string[] = Array.from({ length: 1000 }, (_, i) =>
  String(i).padStart(3, '0')
)

/** コード 0〜6 ごとの YYY (昇順) */
export const YYY_GROUPS: [string, string[]][] = Array.from(
  { length: 7 },
  (_, code) => [
    String(code),
    YYY_LIST.filter((yyy) => yyyCode(Number(yyy)) === code),
  ]
)
