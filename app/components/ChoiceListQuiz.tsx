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

/** 1 問の中の 1 つの答え (曜日の分解なら «上2桁» «月» など) */
export type ListPart = {
  /** 選択肢の列の見出し (1 つだけの問題では出さない) */
  label: string
  answer: string
  choices: string[]
}

/** 1 問。parts が 1 つなら選択肢を横 1 行、2 つ以上なら列ごとに縦に並べる */
export type ListQuestion = {
  prompt: string
  parts: ListPart[]
  /** 振り返りでブックマークする際のキー。無ければ★を出さない */
  bmKey?: string
}

/** 4 択と同じ形の問題を 1 つの答えの問題にする */
export function singlePart(q: ChoiceQuestion): ListQuestion {
  return {
    prompt: q.prompt,
    bmKey: q.bmKey,
    parts: [{ label: '', answer: q.answer, choices: q.choices }],
  }
}

type Props = {
  title: string
  /** 出す問題。nextQuestion を渡したエンドレスでは使わない */
  questions?: ListQuestion[]
  /**
   * エンドレス: 答えるたびにこれで次の問題を 1 つ足す。«終了» で結果を出す
   * (答えた問題があれば onComplete、無ければ onQuit)
   */
  nextQuestion?: () => ListQuestion
  onQuit: () => void
  /** 全問答えたとき (エンドレスは終了したとき) に 1 回だけ呼ぶ。結果は呼び出し側が ReviewPanel で出す */
  onComplete?: (summary: QuizSummary) => void
  /** 画面 (quiz-screen) の追加クラス。選択肢の並べ方などに使う */
  screenClass?: string
  /** 問題 i の解説。渡すと答えた問題の行を押して開ける (開いている間は時計を止める) */
  renderExplain?: (index: number, question: ListQuestion) => ComponentChildren
}

type Answer = { picked: string[]; ok: boolean[]; correct: boolean }

const joinParts = (values: string[]) => values.join(' / ')

/**
 * 全問を上から 1 行ずつ並べて答えていく選択肢テスト。
 * 年コード・年号・π の数字テストと同じ進め方にそろえる:
 *   - 回答中の行は黄で光らせ、答えた行には ○ / × (と正解) を残す
 *   - 答えたらすぐ次の行へ (送りの待ち時間なし)
 *   - «1問戻る» は直前の回答を取り消して答え直す
 * 1 問に答えが複数ある (parts) ときは、列ごとに 1 つずつ選び、全部選んだら確定する。
 * 答えた行はいつでも押して解説を開ける。閉じたらその場に戻る (勝手に進めない)
 */
function ChoiceListQuiz({
  title,
  questions: fixedQuestions,
  nextQuestion,
  onQuit,
  onComplete,
  screenClass,
  renderExplain,
}: Props) {
  const endless = !!nextQuestion
  // エンドレスは答えている問題まで (= 答えた数 + 1) だけ持ち、答えるたびに 1 つ足す
  const [questions, setQuestions] = useState<ListQuestion[]>(() =>
    nextQuestion ? [nextQuestion()] : (fixedQuestions ?? [])
  )
  const [answers, setAnswers] = useState<Answer[]>([])
  // 回答中の問題で、列ごとに選んだもの (全部埋まったら確定)
  const [draft, setDraft] = useState<(string | null)[]>([])
  const [explainIdx, setExplainIdx] = useState<number | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const { marks, toggle: toggleMark } = useReviewMarks()

  const startRef = useRef(Date.now())
  // 解説を開いていた時間は時計から引く
  const pausedMsRef = useRef(0)
  const explainOpenedAt = useRef(0)
  const completedRef = useRef(false)

  const idx = answers.length
  const finished = !endless && idx >= questions.length
  const q = questions[idx]
  const score = answers.filter((a) => a.correct).length
  const isMulti = questions.some((question) => question.parts.length > 1)

  const seconds = () =>
    Math.round((Date.now() - startRef.current - pausedMsRef.current) / 1000)

  useEffect(() => {
    if (finished || explainIdx !== null) return
    const id = window.setInterval(() => setElapsed(seconds()), 1000)
    return () => clearInterval(id)
  }, [finished, explainIdx])

  // 答えた問題までで結果を出す (全問答えたとき / エンドレスの終了)
  const complete = useCallback(() => {
    if (completedRef.current) return
    completedRef.current = true
    const reviews: ReviewItem[] = answers.map((a, i) => ({
      label: questions[i].prompt,
      correct: a.correct,
      userAnswer: joinParts(a.picked),
      rightAnswer: joinParts(questions[i].parts.map((p) => p.answer)),
      bmKey: questions[i].bmKey,
    }))
    onComplete?.({
      score,
      total: answers.length,
      time: seconds(),
      reviews: applyMarks(reviews, marks),
    })
  }, [answers, questions, score, marks, onComplete])

  useEffect(() => {
    if (finished) complete()
  }, [finished, complete])

  // エンドレスの «終了» は結果を出して終わる (1 問も答えていなければそのまま閉じる)
  const quit = useCallback(() => {
    if (endless && answers.length > 0) complete()
    else onQuit()
  }, [endless, answers.length, complete, onQuit])

  const pick = useCallback(
    (partIdx: number, choice: string) => {
      if (!q) return
      vibrate()
      const next = q.parts.map((_, i) =>
        i === partIdx ? choice : (draft[i] ?? null)
      )
      if (next.some((v) => v === null)) {
        setDraft(next)
        return
      }
      const picked = next as string[]
      const ok = q.parts.map((p, i) => picked[i] === p.answer)
      setAnswers((prev) => [
        ...prev,
        { picked, ok, correct: ok.every(Boolean) },
      ])
      if (nextQuestion) setQuestions((prev) => [...prev, nextQuestion()])
      setDraft([])
    },
    [q, draft, nextQuestion]
  )

  const back = useCallback(() => {
    if (answers.length === 0) return
    vibrate()
    setDraft([])
    setAnswers((prev) => prev.slice(0, -1))
    // エンドレスは答え直す問題を回答中にする (後ろに足してあった問題は捨てる)
    if (endless) setQuestions((prev) => prev.slice(0, -1))
  }, [answers.length, endless])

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
        main={
          <div class="quiz-explain-body">
            {renderExplain(explainIdx, questions[explainIdx])}
          </div>
        }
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

  const renderResult = (question: ListQuestion, a: Answer) => {
    if (question.parts.length === 1) {
      return a.correct ? (
        <>
          <span class="clq-mark">○</span>
          {a.picked[0]}
        </>
      ) : (
        <>
          <span class="clq-mark">×</span>
          <s>{a.picked[0]}</s>
          <span class="clq-right">{question.parts[0].answer}</span>
        </>
      )
    }
    // 分解して答える問題: 列ごとの正誤を並べる (間違えた列は 選んだもの→正解)
    return (
      <>
        <span class="clq-mark">{a.correct ? '○' : '×'}</span>
        {question.parts.map((p, i) => (
          <span key={i} class={'clq-part' + (a.ok[i] ? ' ok' : ' ng')}>
            {a.ok[i] ? (
              p.answer
            ) : (
              <>
                <s>{a.picked[i]}</s>
                {p.answer}
              </>
            )}
          </span>
        ))}
      </>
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
              {a ? renderResult(question, a) : isCurrent ? '?' : null}
            </span>
            {canExplain ? <span class="clq-explain">解説</span> : null}
          </div>
        )
      })}
    </div>
  )

  const choices =
    q.parts.length === 1 ? (
      <div class="cm-choice-list">
        {q.parts[0].choices.map((choice) => (
          <button
            key={choice}
            class="cm-choice-btn"
            onClick={() => pick(0, choice)}
          >
            <span class="cm-choice-value">{choice}</span>
          </button>
        ))}
      </div>
    ) : (
      // 列ごとに候補を縦に並べ、1 つずつ選ぶ。全部の列を選んだら確定
      <div class="clq-columns" style={{ '--n': q.parts.length }}>
        {q.parts.map((p, pi) => (
          <div key={pi} class="clq-column">
            <div class="clq-column-label">{p.label}</div>
            {p.choices.map((choice) => (
              <button
                key={choice}
                class={'clq-cand' + (draft[pi] === choice ? ' is-picked' : '')}
                onClick={() => pick(pi, choice)}
              >
                {choice}
              </button>
            ))}
          </div>
        ))}
      </div>
    )

  return (
    <Screen
      isTest
      class={
        'quiz-screen is-choice-list' +
        (isMulti ? ' is-multi' : ' is-single') +
        (screenClass ? ' ' + screenClass : '')
      }
      main={main}
      dock={
        <>
          <DockBar
            title={title}
            sub={
              endless
                ? `${score}/${idx}正解`
                : `${score}正解 · ${idx + 1}/${questions.length}`
            }
          >
            <span class="clq-timer">{elapsed}秒</span>
            <MarkButton
              on={marks.has(q.prompt)}
              onToggle={() => toggleMark(q.prompt)}
            />
            <QuitButton onClick={quit} />
          </DockBar>
          <TestNavBar onPrev={back} prevDisabled={idx === 0} />
          {choices}
        </>
      }
    />
  )
}

export default ChoiceListQuiz
