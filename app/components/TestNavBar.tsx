import { h } from 'preact'

type Props = {
  onPrev: () => void
  prevDisabled?: boolean
  onSkip?: () => void
  skipDisabled?: boolean
}

// テスト中の「← 1問戻る」「スキップ →」操作バー。各テスト共通。
// Screen の dock に置き、テンキー等の入力UIの直上に並べる。
// スキップが無いテスト (選択肢式・即確定式) では onSkip を省略する。
function TestNavBar({ onPrev, prevDisabled, onSkip, skipDisabled }: Props) {
  return (
    <div class="test-nav">
      <button
        class="filter-btn test-nav-btn"
        disabled={prevDisabled}
        onClick={onPrev}
      >
        ← 1問戻る
      </button>
      {onSkip ? (
        <button
          class="filter-btn test-nav-btn"
          disabled={skipDisabled}
          onClick={onSkip}
        >
          スキップ →
        </button>
      ) : null}
    </div>
  )
}

export default TestNavBar

/**
 * 全問答えたあと、入力 (テンキー・選択肢) の代わりに出す «結果を見る»。
 * 最後の問題に答えても勝手に結果へ飛ばず、答えた画面のまま止めておく
 * (最後の ○ / × を見る・解説を開く・1問戻るで答え直す、ができる)。
 * 押したら呼び出し側が記録を保存して結果を出す
 */
export function FinishPanel({
  score,
  total,
  onShow,
}: {
  score: number
  total: number
  onShow: () => void
}) {
  return (
    <div class="test-finish">
      <div class="test-finish-head">
        全問回答 · <b>{score}</b>/{total} 正解
      </div>
      <button class="quiz-return-btn test-finish-btn" onClick={onShow}>
        結果を見る ▶
      </button>
    </div>
  )
}
