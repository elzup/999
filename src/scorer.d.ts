// scorer.js のうちアプリが使う口の型
/** 割り当て 1 つのスコア (よみ + 印の減点)。読めないよみは throw */
export function scoreOfAssignment(
  assignment: {
    kana: string
    marks?: readonly string[]
    rating?: number | null
  },
  targetDigits?: number
): { score: number }
