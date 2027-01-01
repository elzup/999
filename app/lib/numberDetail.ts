// 番号の語の表示と評価の小さな決めごと (編集画面・詳細パネル・カードで共用)。

/** 主観評価の許容値。未評価はエントリを持たないことで表す */
export const RATING_VALUES = [-1, 0, 1, 2] as const

/**
 * 配信データの語からタグ・ラベルを落とした本体 (サーバーの旧書き込みの nameOf と同じ規則だった)。
 * 配信データがまだタグをつないだ形なので要る (段 4 で消す)
 */
export function nameOf(word: string | undefined): string {
  if (!word) return ''
  return word
    .split('#')[0]
    .replace(/\s*-\w+\s*$/, '')
    .split(',')[0]
    .replace(/\([^)]*\)/g, '')
    .replace(/\s+/g, '')
    .trim()
}

/**
 * 同じ値をもう一度押したら未評価に戻す。
 * 未評価と 0 は別状態なので、戻し先は 0 ではなく null。
 */
export function nextRatingValue(
  current: number | null,
  pressed: number
): number | null {
  return current === pressed ? null : pressed
}
