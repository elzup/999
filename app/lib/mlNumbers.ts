// Memory League の Numbers (memoryleague.com/#!/train-numbers) と同じ形式の数字記憶テスト。
//   ・80 桁を 1 分で記憶 → 4 分で順に再現
//   ・1 桁 1 点 (間違い・空欄は 0 点、減点なし)。80 桁すべて正解なら記憶時間が勝負になる
// 999 は 3 桁で 1 語、人 + 物の 2 語 (6 桁) で 1 組の像を作るので、
// 表示は 3 桁の塊と 6 桁の組で区切る。80 は 3 で割り切れず、最後の塊は 2 桁になる。

export const ML_DIGITS = 80
export const ML_MEMO_SEC = 60
export const ML_RECALL_SEC = 240

export const CHUNK_DIGITS = 3
export const PAIR_DIGITS = CHUNK_DIGITS * 2
// 1 行 = 2 組。スマホの幅で 1 桁を読める大きさに保てる最大
export const ROW_DIGITS = PAIR_DIGITS * 2

export function genDigits(
  count: number = ML_DIGITS,
  rand: () => number = Math.random
): string {
  return Array.from({ length: count }, () =>
    String(Math.floor(rand() * 10))
  ).join('')
}

export type Chunk = {
  /** 何番目の塊か (0 始まり) */
  index: number
  /** 全体の中での先頭の桁位置 */
  start: number
  /** 何番目の組 (6 桁) に入るか */
  pair: number
  digits: string
}

export function chunksOf(digits: string): Chunk[] {
  const count = Math.ceil(digits.length / CHUNK_DIGITS)
  return Array.from({ length: count }, (_, index) => {
    const start = index * CHUNK_DIGITS
    return {
      index,
      start,
      pair: Math.floor(index / 2),
      digits: digits.slice(start, start + CHUNK_DIGITS),
    }
  })
}

/** 行 → 組 → 塊 の入れ子。描画はこの形をそのままなぞる */
export function layoutRows<T extends Chunk>(chunks: T[]): T[][][] {
  const chunksPerRow = ROW_DIGITS / CHUNK_DIGITS
  const rowCount = Math.ceil(chunks.length / chunksPerRow)
  return Array.from({ length: rowCount }, (_, row) => {
    const inRow = chunks.slice(row * chunksPerRow, (row + 1) * chunksPerRow)
    const pairs = [...new Set(inRow.map((chunk) => chunk.pair))]
    return pairs.map((pair) => inRow.filter((chunk) => chunk.pair === pair))
  })
}

/** 回答の 1 桁。空欄は '' */
export type AnswerCells = readonly string[]

export function emptyAnswer(count: number = ML_DIGITS): string[] {
  return Array.from({ length: count }, () => '')
}

/** 1 桁 1 点。空欄は点にならない */
export function scoreAnswer(cells: AnswerCells, correct: string): number {
  return [...correct].filter((digit, i) => cells[i] === digit).length
}

export type ChunkState = 'match' | 'miss' | 'blank'

export type ChunkResult = Chunk & {
  /** 回答した桁 (空欄は '')。塊の桁数と同じ長さ */
  user: string[]
  state: ChunkState
  points: number
}

/** 塊ごとの答え合わせ。1 桁でも違えば miss、全部空欄なら blank */
export function diffChunks(cells: AnswerCells, correct: string): ChunkResult[] {
  return chunksOf(correct).map((chunk) => {
    const user = [...chunk.digits].map((_, j) => cells[chunk.start + j] ?? '')
    const points = [...chunk.digits].filter((d, j) => user[j] === d).length
    const isBlank = user.every((digit) => digit === '')
    const state: ChunkState =
      points === chunk.digits.length ? 'match' : isBlank ? 'blank' : 'miss'
    return { ...chunk, user, state, points }
  })
}

// --- 回答の入力 (カーソル位置に書いて 1 つ進む。ML と同じく空欄を残して先へ行ける) ---

export type AnswerState = {
  cells: string[]
  /** 次に書く桁。cells.length は «末尾の先» で何も書けない */
  caret: number
}

export function typeDigit(state: AnswerState, digit: string): AnswerState {
  const { cells, caret } = state
  if (caret >= cells.length) return state
  return {
    cells: cells.map((cell, i) => (i === caret ? digit : cell)),
    caret: caret + 1,
  }
}

/** 1 つ戻ってその桁を消す */
export function backspace(state: AnswerState): AnswerState {
  const { cells, caret } = state
  if (caret <= 0) return state
  const target = caret - 1
  return {
    cells: cells.map((cell, i) => (i === target ? '' : cell)),
    caret: target,
  }
}

export function moveCaret(state: AnswerState, to: number): AnswerState {
  const caret = Math.max(0, Math.min(state.cells.length, to))
  return { ...state, caret }
}
