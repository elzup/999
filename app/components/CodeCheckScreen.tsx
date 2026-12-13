import { h } from 'preact'
import { useCallback, useEffect, useMemo, useState } from 'preact/hooks'
import { DIGIT_COLORS } from '../data/constants'
import { vibrate } from '../lib/haptics'
import { useReviewMarks } from '../lib/reviewMarks'
import TestNavBar, { FinishPanel } from './TestNavBar'
import MarkButton from './MarkButton'
import Screen, { DockBar, QuitButton } from './Screen'
import { CodeChoiceRow } from './ChoiceListQuiz'

// 番号 → コード (0〜6) を全部 1 回ずつ答える回答画面 (年コード 100 問・YMコード 48 問)。
// 出した順に番号を格子に並べ、答えたマスに正誤を出す

export type CodeCheckItem = {
  /** 答え・印の鍵 (年コードは 2 桁 XY、YM は番号) */
  key: string
  /** マスに出す問題 */
  prompt: string
  /** 0〜6 */
  answer: string
}

export type CodeCheckAnswer = {
  /** 出題順の位置 */
  idx: number
  key: string
  digit: string
  correct: boolean
}

export type CodeCheckResult = {
  answers: CodeCheckAnswer[]
  /** 出題順 (シャッフル後) */
  order: CodeCheckItem[]
  time: number
  marks: Set<string>
}

function shuffle<T>(arr: readonly T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function CodeCheckGrid({
  order,
  answers,
  checkIdx,
  cols,
}: {
  order: CodeCheckItem[]
  answers: CodeCheckAnswer[]
  checkIdx: number
  cols: number
}) {
  const answerMap = useMemo(
    () => new Map(answers.map((a) => [a.key, a])),
    [answers]
  )

  return (
    <div
      class="d3-check-grid grid-up"
      style={{ '--cols': cols, '--gap': '2px' }}
    >
      {order.map((item, i) => {
        const answered = answerMap.get(item.key)
        const isCurrent = i === checkIdx
        const cls =
          'd3-check-cell' +
          (isCurrent ? ' current' : '') +
          (answered
            ? answered.correct
              ? ' correct'
              : ' wrong'
            : i > checkIdx
              ? ' pending'
              : '')
        const rightColor = DIGIT_COLORS[Number(item.answer)]
        return (
          <div key={item.key} class={cls}>
            <span class="d3-check-xy">{item.prompt}</span>
            {answered ? (
              answered.correct ? (
                <span class="d3-check-z" style={{ color: rightColor }}>
                  {item.answer}
                </span>
              ) : (
                <span class="d3-check-z" style={{ color: '#f87171' }}>
                  {answered.digit}
                  <span class="d3-check-ans" style={{ color: rightColor }}>
                    {item.answer}
                  </span>
                </span>
              )
            ) : (
              <span class="d3-check-z" style={{ color: 'var(--border)' }}>
                {isCurrent ? '_' : '·'}
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}

type Props = {
  title: string
  sub: string
  items: readonly CodeCheckItem[]
  /** 格子の列数 */
  cols: number
  /** 終わる (全問 or 終了) と結果を渡す */
  onEnd: (result: CodeCheckResult) => void
}

// 回答中の全画面 (.test-screen)
function CodeCheckScreen({ title, sub, items, cols, onEnd }: Props) {
  const [order] = useState(() => shuffle(items))
  const [answers, setAnswers] = useState<CodeCheckAnswer[]>([])
  const [startTime] = useState(() => Date.now())
  const [elapsed, setElapsed] = useState(0)
  const marks = useReviewMarks()
  // 全問答えた時刻。結果へは飛ばず、«結果を見る» を押すまでこの画面で止める
  const [finishedAt, setFinishedAt] = useState(0)
  const checkIdx = answers.length

  useEffect(() => {
    if (finishedAt) return
    const id = window.setInterval(() => {
      setElapsed(Math.round((Date.now() - startTime) / 1000))
    }, 1000)
    return () => clearInterval(id)
  }, [startTime, finishedAt])

  const end = useCallback(
    (used: CodeCheckAnswer[]) =>
      onEnd({
        answers: used,
        order,
        time: Math.round(((finishedAt || Date.now()) - startTime) / 1000),
        marks: marks.marks,
      }),
    [onEnd, order, startTime, marks.marks, finishedAt]
  )

  const pick = useCallback(
    (digit: number) => {
      vibrate()
      const item = order[checkIdx]
      const next = [
        ...answers,
        {
          idx: checkIdx,
          key: item.key,
          digit: String(digit),
          correct: String(digit) === item.answer,
        },
      ]
      setAnswers(next)
      if (next.length >= order.length) {
        setFinishedAt(Date.now())
        setElapsed(Math.round((Date.now() - startTime) / 1000))
      }
    },
    [checkIdx, answers, order, startTime]
  )

  // 直前の回答を取り消して1問前に戻る（即確定式のミスタップ救済）
  const prevQuestion = useCallback(() => {
    if (answers.length === 0) return
    vibrate()
    setFinishedAt(0)
    setAnswers(answers.slice(0, -1))
  }, [answers])

  const current = order[checkIdx]
  const score = answers.filter((a) => a.correct).length
  // 曜日のテスト (1周・曜日テスト) と同じ 0〜6 の 1 行の選択肢。見出しは最下段に置き、選択肢を指の届く高さへ持ち上げる
  const dock = (
    <>
      <TestNavBar onPrev={prevQuestion} prevDisabled={answers.length === 0} />
      {/* 全問答えたら選択肢の代わりに «結果を見る» */}
      {finishedAt ? (
        <FinishPanel
          score={score}
          total={answers.length}
          onShow={() => end(answers)}
        />
      ) : (
        <CodeChoiceRow onPick={pick} />
      )}
      <DockBar title={title} sub={sub}>
        <span
          style={{
            fontSize: '13px',
            color: 'var(--accent)',
            fontFamily: 'var(--font-mono)',
          }}
        >
          {elapsed}秒 {score}/{answers.length}
        </span>
        {current && !finishedAt ? (
          <MarkButton
            on={marks.marks.has(current.key)}
            onToggle={() => marks.toggle(current.key)}
          />
        ) : null}
        <QuitButton onClick={() => end(answers)} />
      </DockBar>
    </>
  )
  return (
    <Screen
      isTest
      main={
        <CodeCheckGrid
          order={order}
          answers={answers}
          checkIdx={finishedAt ? -1 : checkIdx}
          cols={cols}
        />
      }
      dock={dock}
    />
  )
}

export default CodeCheckScreen
