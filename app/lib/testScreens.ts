// 開いているテストの画面 (Screen isTest) の数。
// PWA の入れ替えは画面を読み込み直すので、テストの途中で走ると答えた分が消える。
// main.tsx はこれが 0 になるまで入れ替えを待つ

type Listener = () => void

let openCount = 0
let listeners: Listener[] = []

const notify = () => {
  for (const fn of listeners) fn()
}

export function isTestScreenOpen(): boolean {
  return openCount > 0
}

/** テストの画面を開いた。戻り値を呼ぶと閉じた扱いになる (2 回呼んでも 1 回分) */
export function holdTestScreen(): () => void {
  openCount += 1
  notify()
  let isReleased = false
  return () => {
    if (isReleased) return
    isReleased = true
    openCount -= 1
    // 閉じた知らせは一拍おく。テスト → 結果のように閉じてすぐ次のテストの画面が開くとき、
    // 一瞬 0 になったのを見て入れ替えが走らないように (次の画面は同じ描画の中で数える)
    setTimeout(notify, 0)
  }
}

export function subscribeTestScreens(fn: Listener): () => void {
  listeners = [...listeners, fn]
  return () => {
    listeners = listeners.filter((l) => l !== fn)
  }
}
