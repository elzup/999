import { shuffle } from './kukuQuiz'
import { CENTURY_CODES, isLeapYear, MONTH_CODES } from './weekday'

// 曜日計算の表 (年頭 → 世紀コード、月 → 月コード) を、表ごとに全部 1 回ずつ混ぜて出す 1 周テスト

export type CodeItem = {
  prompt: string
  /** 0〜6 */
  answer: string
}

// 年頭 25 は範囲の端の 2500 年 1 年だけで、曜日の問題にはほぼ出ない (1 問 1/1001) ので 1 周に入れない
const LAST_CENTURY_BASE = 2500

export function centuryLapItems(): CodeItem[] {
  return Object.entries(CENTURY_CODES)
    .filter(([base]) => Number(base) !== LAST_CENTURY_BASE)
    .map(([base, code]) => ({
      prompt: `年頭 ${Number(base) / 100}`,
      answer: String(code),
    }))
}

const pick = <T>(list: T[], rng: () => number) =>
  list[Math.floor(rng() * list.length)]
// 年足 00 は年頭しだいで閏年かが変わる (1900 は平年、2000 は閏年) ので出さない。
// 01〜99 なら «4 で割り切れる» と «閏年» が一致する
// 奇数なら 4 で割り切れないとすぐ分かるので、偶数 (02〜98) だけにして見分けを難しくする
const FEET = Array.from({ length: 49 }, (_, i) => (i + 1) * 2)
const LEAP_FEET = FEET.filter((n) => n % 4 === 0)
const PLAIN_FEET = FEET.filter((n) => n % 4 !== 0)
// 年頭は 15〜24。年足を足しても扱える範囲 (1500〜2500 年) に収まる
const HEADS = Object.keys(CENTURY_CODES)
  .map((base) => Number(base) / 100)
  .filter((head) => head < 25)

/**
 * 月コードの 1 周。実際の暗算と同じく 4 桁の年を添えて出す (1988年 1月)。
 * 1・2 月は閏年補正 (-1) があるので 2 問ずつ: 年足が 4 で割り切れる問と、割り切れない問
 */
export function monthLapItems(rng: () => number = Math.random): CodeItem[] {
  const item = (month: number, foot: number, code: number) => {
    const year = pick(HEADS, rng) * 100 + foot
    const leap = isLeapYear(year) && month <= 2
    return {
      prompt: `${year}年 ${month}月`,
      answer: String((code + (leap ? 6 : 0)) % 7),
    }
  }
  return Object.entries(MONTH_CODES).flatMap(([key, code]) => {
    const month = Number(key)
    if (month > 2) return [item(month, pick(FEET, rng), code)]
    return [
      item(month, pick(PLAIN_FEET, rng), code),
      item(month, pick(LEAP_FEET, rng), code),
    ]
  })
}

export function lapOrder(
  items: CodeItem[],
  rng: () => number = Math.random
): CodeItem[] {
  return shuffle(items, rng)
}
