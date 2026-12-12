import { CENTURY_CODES, MONTH_CODES } from './weekday'

// 曜日の MYコード: 月 × 年頭 の表 (D-0287 / D-0293 / D-0295)。
// 曜日 = MYコード + 年コード (年の下 2 桁) + 日 (mod 7)。年頭のコードと月コードの足し算を表で済ませる

/** 年頭 15〜24。2500 年は出さない前提で、年頭の 10 通りに固定する (曜日の 1 周テストと同じ、e85299c) */
export const MY_HEADS = Array.from({ length: 10 }, (_, i) => 15 + i)

export const MY_MONTHS = Object.keys(MONTH_CODES).map(Number)

export type MyCode = {
  month: number
  head: number
  /** 年頭のコード + 月コード (mod 7)。これに年足のコードと日を足すと曜日 */
  code: number
}

/**
 * MYコードの番号は MMYy = 月 (ゼロ埋めなし) + 年頭 (319 = 3 月 × 19)。
 * 10 月も 1015〜1024 のまま (日付の peg のように 0xx へは移さない、D-0293)
 */
export const myNumberOf = (month: number, head: number) => month * 100 + head

/** 番号 → MYコード。月の順、同じ月は年頭の順 */
export function buildMyCodes(): Map<number, MyCode> {
  return new Map(
    MY_MONTHS.flatMap((month) =>
      MY_HEADS.map((head): [number, MyCode] => [
        myNumberOf(month, head),
        {
          month,
          head,
          code: (CENTURY_CODES[head * 100] + MONTH_CODES[month]) % 7,
        },
      ])
    )
  )
}

/**
 * うるう年に −1 するマスか。2/29 は 3 月より前に入るので、うるう年の 1・2 月だけ曜日が 1 つ前にずれる
 * (月コードは平年の値で持っている)
 */
export const isLeapAffected = (code: { month: number }) => code.month <= 2

const MY_BY_NUM = new Map(
  [...buildMyCodes()].map(([n, my]): [string, MyCode] => [String(n), my])
)

/** MYコードの番号の一覧 ("115" … "1224")。月の順、同じ月は年頭の順 */
export const MY_LIST: readonly string[] = [...MY_BY_NUM.keys()]

export const myCodeOf = (num: string): MyCode | undefined => MY_BY_NUM.get(num)

/**
 * 末尾の組 (D-0300)。番号を XYZ と見て、X (月) がコードと同じなら up、Z (一の位) がコードと同じなら
 * down、それ以外はコード 0〜6。両方同じときは up。真ん中の桁 (年頭の十の位) は 1 か 2 しかなく、
 * 組にするとコード 1・2 だけが抜けるので見ない
 */
export function classifyMy(num: string): string {
  const my = MY_BY_NUM.get(num)
  if (!my) return ''
  const code = String(my.code)
  if (my.month === my.code) return 'up'
  if (num.at(-1) === code) return 'down'
  return code
}
