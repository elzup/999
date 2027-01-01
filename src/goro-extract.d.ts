// goro-extract.js のうちアプリが使う口の型
/** かな 1 語を数字の位置 P で分類。語が無ければ null。key = 語呂のかな、kind = 型 */
export function classify(
  kana: string,
  P: number[]
): { key: string; kind: string } | null
