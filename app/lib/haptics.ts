// スマホ IME のようなタップ振動。navigator.vibrate 非対応端末 (iOS Safari 等) では無視される。
// Web の振動は強さを選べず長さだけ決められる。10ms では数字入力のたびに強く感じたので短くする
const TAP_MS = 5

export function vibrate(ms = TAP_MS) {
  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.vibrate === 'function'
  ) {
    navigator.vibrate(ms)
  }
}
