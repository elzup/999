// yomi.js のうちアプリが使う口の型
/** 読み (かな 2 文字) を使っている割り当て 1 つ */
export type YomiUseHit = { num: string; id: string }

/** 各 2 文字読みを使っている割り当て (かな → 割当先、番号昇順) */
export function buildYomiUse(
  rows: readonly { num: string; id: string; kana: string }[]
): Record<string, YomiUseHit[]>
