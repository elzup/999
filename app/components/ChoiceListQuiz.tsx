import { h } from 'preact'
import type { ComponentChildren } from 'preact'
import { useCallback, useEffect, useRef, useState } from 'preact/hooks'
import { useBackGuard } from '../lib/useBackGuard'
import { vibrate } from '../lib/haptics'
import { applyMarks, useReviewMarks } from '../lib/reviewMarks'
import type { ReviewItem } from './ReviewPanel'
import type { ChoiceQuestion, QuizSummary } from './ChoiceQuiz'
import TestNavBar, { FinishPanel } from './TestNavBar'
import MarkButton from './MarkButton'
import Screen, { DockBar, QuitButton } from './Screen'

/** 1 問の中の 1 つの答え (曜日の分解なら «年頭» «月» など) */
export type ListPart = {
  /** 選択肢の列の見出し (1 つだけの問題では出さない) */
  label: string
  answer: string
  choices: string[]
  /**
   * 答えなくてもよい (途中のコードなど)。選ばずに進めた列は採点しない。
   * 答えが要る列を全部選んだ時点で確定する
   */
  optional?: boolean
  /** 列 (縦) ではなく、列の下に横 1 行で並べる (最後の答えなど) */
  row?: boolean
}

/** 1 問。parts が 1 つなら選択肢を横 1 行、2 つ以上なら列ごとに縦に並べる (row の列は横 1 行) */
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
  renderExplain?: (
    index: number,
    question: ListQuestion,
    /** その問題で選んだ値 (パートごと、選ばなかったパートは null)。未回答なら undefined */
    picked?: (string | null)[]
  ) => ComponentChildren
}

/** picked / ok は列ごと。選ばなかった (optional の) 列は null で、採点しない */
type Answer = {
  picked: (string | null)[]
  ok: (boolean | null)[]
  correct: boolean
}

const joinParts = (values: (string | null)[]) =>
  values.map((v) => v ?? '−').join(' / ')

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
  // 最後の問題に答えた時点の秒数 (結果を見るまでの間は時計に足さない)
  const finishSecRef = useRef(0)

  const idx = answers.length
  // 全問答えた。結果へは飛ばず、«結果を見る» を押すまでこの画面のまま止める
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
      // 答えが複数ある問題は、列ごとの 正解 / スキップ / 不正解 を結果にも残す
      parts:
        questions[i].parts.length > 1
          ? questions[i].parts.map((p, pi) => ({
              // 見出しの 1 行目 (年頭\n18 → 年頭)
              label: p.label.split('\n')[0],
              answer: p.answer,
              picked: a.picked[pi] ?? null,
            }))
          : undefined,
    }))
    onComplete?.({
      score,
      total: answers.length,
      time: finished ? finishSecRef.current : seconds(),
      reviews: applyMarks(reviews, marks),
    })
  }, [answers, questions, score, marks, onComplete, finished])

  // エンドレスの «終了» は結果を出して終わる (1 問も答えていなければそのまま閉じる)。
  // 全問答えたあとの «終了» も結果を出す
  const quit = useCallback(() => {
    if ((endless || finished) && answers.length > 0) complete()
    else onQuit()
  }, [endless, finished, answers.length, complete, onQuit])

  const pick = useCallback(
    (partIdx: number, choice: string) => {
      if (!q) return
      vibrate()
      const next = q.parts.map((_, i) =>
        i === partIdx ? choice : (draft[i] ?? null)
      )
      // 同じ候補をもう一度押すと選び直し (外す)
      if (draft[partIdx] === choice) next[partIdx] = null
      if (q.parts.some((p, i) => !p.optional && next[i] === null)) {
        setDraft(next)
        return
      }
      const ok = q.parts.map((p, i) =>
        next[i] === null ? null : next[i] === p.answer
      )
      // 列ごとの判定は 正解 (true) / スキップ (null) / 不正解 (false)。
      // スキップは正解と同じ扱いで、不正解の列が 1 つも無ければその問題は正解
      if (!nextQuestion && answers.length + 1 >= questions.length)
        finishSecRef.current = seconds()
      setAnswers((prev) => [
        ...prev,
        { picked: next, ok, correct: ok.every((v) => v !== false) },
      ])
      if (nextQuestion) setQuestions((prev) => [...prev, nextQuestion()])
      setDraft([])
    },
    [q, draft, nextQuestion, answers.length, questions.length]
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

  if (renderExplain && explainIdx !== null) {
    const a = answers[explainIdx]
    return (
      <Screen
        isTest
        class="quiz-screen quiz-explain"
        main={
          <div class="quiz-explain-body">
            {renderExplain(explainIdx, questions[explainIdx], a?.picked)}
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
          // 選ばなかった列は正誤を付けない (薄く正解だけ出す)
          <span
            key={i}
            class={
              'clq-part' +
              (a.ok[i] === null ? ' skip' : a.ok[i] ? ' ok' : ' ng')
            }
          >
            {a.ok[i] !== false ? (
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

  const choiceRow = (pi: number) => (
    // 全問答えたあとは呼ばれない (q が無い)
    <div class="cm-choice-list">
      {q.parts[pi].choices.map((choice) => (
        <button
          key={choice}
          class="cm-choice-btn"
          onClick={() => pick(pi, choice)}
        >
          <span class="cm-choice-value">{choice}</span>
        </button>
      ))}
    </div>
  )
  const columnIdx = q ? q.parts.flatMap((p, i) => (p.row ? [] : [i])) : []
  const rowIdx = q ? q.parts.flatMap((p, i) => (p.row ? [i] : [])) : []

  const choices = !q ? (
    <FinishPanel score={score} total={answers.length} onShow={complete} />
  ) : q.parts.length === 1 ? (
    choiceRow(0)
  ) : (
    // 列ごとに候補を縦に並べて 1 つずつ選ぶ。row の列はその下に横 1 行
    <>
      <div class="clq-columns" style={{ '--n': columnIdx.length }}>
        {columnIdx.map((pi) => {
          const p = q.parts[pi]
          return (
            <div key={pi} class="clq-column">
              <div class="clq-column-label">
                {p.label}
                {p.optional ? <span class="clq-optional">任意</span> : null}
              </div>
              {p.choices.map((choice) => (
                <button
                  key={choice}
                  class={
                    'clq-cand' + (draft[pi] === choice ? ' is-picked' : '')
                  }
                  onClick={() => pick(pi, choice)}
                >
                  {choice}
                </button>
              ))}
            </div>
          )
        })}
      </div>
      {rowIdx.map((pi) => (
        <div key={pi} class="clq-row-part">
          <div class="clq-column-label">{q.parts[pi].label}</div>
          {choiceRow(pi)}
        </div>
      ))}
    </>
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
          <TestNavBar onPrev={back} prevDisabled={idx === 0} />
          {choices}
          {/* 見出し (題名・時計・印・終了) は最下段に置き、選択肢を指の届く高さへ持ち上げる */}
          <DockBar
            title={title}
            sub={
              endless
                ? `${score}/${idx}正解`
                : `${score}正解 · ${Math.min(idx + 1, questions.length)}/${questions.length}`
            }
          >
            <span class="clq-timer">{elapsed}秒</span>
            {q ? (
              <MarkButton
                on={marks.has(q.prompt)}
                onToggle={() => toggleMark(q.prompt)}
              />
            ) : null}
            <QuitButton onClick={quit} />
          </DockBar>
        </>
      }
    />
  )
}

/**
 * 曜日のコード (0〜6) を選ぶ 1 行のキーボード。曜日のテスト (ChoiceListQuiz の is-weekday) と年コードのテストで同じ見た目にする
 */
export function CodeChoiceRow({ onPick }: { onPick: (code: number) => void }) {
  return (
    <div class="cm-choice-list is-code-row">
      {[0, 1, 2, 3, 4, 5, 6].map((code) => (
        <button key={code} class="cm-choice-btn" onClick={() => onPick(code)}>
          <span class="cm-choice-value">{code}</span>
        </button>
      ))}
    </div>
  )
}

export default ChoiceListQuiz
