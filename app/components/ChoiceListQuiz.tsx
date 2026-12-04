import { h } from 'preact'
import type { ComponentChildren } from 'preact'
import { useCallback, useEffect, useRef, useState } from 'preact/hooks'
import { useBackGuard } from '../lib/useBackGuard'
import { vibrate } from '../lib/haptics'
import { applyMarks, useReviewMarks } from '../lib/reviewMarks'
import type { ReviewItem } from './ReviewPanel'
import type { ChoiceQuestion, QuizSummary } from './ChoiceQuiz'
import TestNavBar from './TestNavBar'
import MarkButton from './MarkButton'
import Screen, { DockBar, QuitButton } from './Screen'

type Props = {
  title: string
  questions: ChoiceQuestion[]
  onQuit: () => void
  /** 全問答えたときに 1 回だけ呼ぶ。結果は呼び出し側が ReviewPanel で出す */
  onComplete?: (summary: QuizSummary) => void
  /** 画面 (quiz-screen) の追加クラス。選択肢の並べ方などに使う */
  screenClass?: string
  /** 問題 i の解説。渡すと答えた問題の行を押して開ける (開いている間は時計を止める) */
  renderExplain?: (index: number) => ComponentChildren
}

type Answer = { picked: string; correct: boolean }

/**
 * 全問を上から 1 行ずつ並べて答えていく選択肢テスト。
 * 年コード・年号・π の数字テストと同じ進め方にそろえる:
 *   - 回答中の行は黄で光らせ、答えた行には ○ / × (と正解) を残す
 *   - 答えたらすぐ次の行へ (送りの待ち時間なし)
 *   - «1問戻る» は直前の回答を取り消して答え直す
 * 答えた行はいつでも押して解説を開ける。閉じたらその場に戻る (勝手に進めない)
 */
function ChoiceListQuiz({
  title,
  questions,
  onQuit,
  onComplete,
  screenClass,
  renderExplain,
}: Props) {
  const [answers, setAnswers] = useState<Answer[]>([])
  const [explainIdx, setExplainIdx] = useState<number | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const { marks, toggle: toggleMark } = useReviewMarks()

  const startRef = useRef(Date.now())
  // 解説を開いていた時間は時計から引く
  const pausedMsRef = useRef(0)
  const explainOpenedAt = useRef(0)
  const completedRef = useRef(false)

  const idx = answers.length
  const finished = idx >= questions.length
  const q = questions[idx]
  const score = answers.filter((a) => a.correct).length
  const last = idx > 0 ? answers[idx - 1] : null

  const seconds = () =>
    Math.round((Date.now() - startRef.current - pausedMsRef.current) / 1000)

  useEffect(() => {
    if (finished || explainIdx !== null) return
    const id = window.setInterval(() => setElapsed(seconds()), 1000)
    return () => clearInterval(id)
  }, [finished, explainIdx])

  useEffect(() => {
    if (!finished || completedRef.current) return
    completedRef.current = true
    const reviews: ReviewItem[] = questions.map((question, i) => ({
      label: question.prompt,
      correct: answers[i].correct,
      userAnswer: answers[i].picked,
      rightAnswer: question.answer,
      bmKey: question.bmKey,
    }))
    onComplete?.({
      score,
      total: questions.length,
      time: seconds(),
      reviews: applyMarks(reviews, marks),
    })
  }, [finished, answers, questions, score, marks, onComplete])

  const pick = useCallback(
    (choice: string) => {
      if (!q) return
      vibrate()
      setAnswers((prev) => [
        ...prev,
        { picked: choice, correct: choice === q.answer },
      ])
    },
    [q]
  )

  const back = useCallback(() => {
    vibrate()
    setAnswers((prev) => prev.slice(0, -1))
  }, [])

  const openExplain = useCallback((i: number) => {
    explainOpenedAt.current = Date.now()
    setExplainIdx(i)
  }, [])
  const closeExplain = useCallback(() => {
    pausedMsRef.current += Date.now() - explainOpenedAt.current
    setExplainIdx(null)
  }, [])
  useBackGuard(explainIdx !== null, closeExplain)

  if (finished) return null

  if (renderExplain && explainIdx !== null) {
    const a = answers[explainIdx]
    return (
      <Screen
        isTest
        class="quiz-screen quiz-explain"
        main={<div class="quiz-explain-body">{renderExplain(explainIdx)}</div>}
        dock={
          <>
            <DockBar
              title={`解説 Q${explainIdx + 1}`}
              sub={
                a
                  ? `${a.correct ? '○ 正解' : '× 不正解'} ・ 時計は止まっています`
                  : '時計は止まっています'
              }
            />
            <button class="quiz-return-btn" onClick={closeExplain}>
              ▶ テストに戻る
            </button>
          </>
        }
      />
    )
  }

  const main = (
    <div class="clq-list">
      {questions.map((question, i) => {
        const a = answers[i]
        const isCurrent = i === idx
        const cls =
          'clq-row' +
          (isCurrent ? ' current' : '') +
          (a ? (a.correct ? ' correct' : ' wrong') : '') +
          (!a && !isCurrent ? ' pending' : '')
        const canExplain = !!a && !!renderExplain
        return (
          <div
            key={i}
            class={cls}
            onClick={canExplain ? () => openExplain(i) : undefined}
          >
            <span class="clq-no">Q{i + 1}</span>
            <span class="clq-prompt">{question.prompt}</span>
            <span class="clq-result">
              {a ? (
                a.correct ? (
                  <>
                    <span class="clq-mark">○</span>
                    {a.picked}
                  </>
                ) : (
                  <>
                    <span class="clq-mark">×</span>
                    <s>{a.picked}</s>
                    <span class="clq-right">{question.answer}</span>
                  </>
                )
              ) : isCurrent ? (
                '?'
              ) : null}
            </span>
            {canExplain ? <span class="clq-explain">解説</span> : null}
          </div>
        )
      })}
    </div>
  )

  return (
    <Screen
      isTest
      class={
        'quiz-screen is-choice-list' + (screenClass ? ' ' + screenClass : '')
      }
      main={main}
      dock={
        <>
          <DockBar
            title={title}
            sub={`${score}正解 · ${idx + 1}/${questions.length}`}
          >
            <span class="clq-timer">{elapsed}秒</span>
            <MarkButton
              on={marks.has(q.prompt)}
              onToggle={() => toggleMark(q.prompt)}
            />
            <QuitButton onClick={onQuit} />
          </DockBar>
          {/* 直前の問題の正誤を、指の近くにも大きく出す */}
          <div
            class={
              'clq-feedback' +
              (last ? (last.correct ? ' correct' : ' wrong') : '')
            }
          >
            {last
              ? last.correct
                ? `Q${idx} ○ 正解`
                : `Q${idx} × 不正解 (正解は ${questions[idx - 1].answer})`
              : '答えると ○ / × がここと一覧に出ます'}
          </div>
          <TestNavBar onPrev={back} prevDisabled={idx === 0} />
          <div class="cm-choice-list">
            {q.choices.map((choice) => (
              <button
                key={choice}
                class="cm-choice-btn"
                onClick={() => pick(choice)}
              >
                <span class="cm-choice-value">{choice}</span>
              </button>
            ))}
          </div>
        </>
      }
    />
  )
}

export default ChoiceListQuiz
