import type { ComponentChildren } from 'preact'
import {
  useEffect,
  useReducer,
  useCallback,
  useRef,
  useState,
} from 'preact/hooks'
import { useBackGuard } from '../lib/useBackGuard'
import { vibrate } from '../lib/haptics'
import type { ReviewItem } from './ReviewPanel'
import TestNavBar, { FinishPanel } from './TestNavBar'
import MarkButton from './MarkButton'
import Screen, { DockBar, QuitButton } from './Screen'
import { applyMarks, useReviewMarks } from '../lib/reviewMarks'

/** 4択クイズ1問。prompt(問題表示) / answer(正解) / choices(選択肢, answer含む) */
export type ChoiceQuestion = {
  prompt: string
  answer: string
  choices: string[]
  /** 振り返りでブックマークする際のキー(例: 'n:573')。無ければ★を出さない。 */
  bmKey?: string
  /** 1 問ずつの成績を記録するキー (九九なら左辺 '27x4')。振り返りの項目にそのまま渡す */
  statKey?: string
}

export type QuizSummary = {
  score: number
  total: number
  time: number // 秒
  reviews: ReviewItem[]
}

type Props = {
  title: string
  questions: ChoiceQuestion[]
  onQuit: () => void
  /**
   * 全問終了時に1回だけ呼ばれる(記録保存/振り返り生成に使う)。
   * 結果表示は他テストと統一し、呼び出し側が summary から ReviewPanel を自動表示する。
   */
  onComplete?: (summary: QuizSummary) => void
  /** 問題表示の追加クラス(例: 等幅にしたい等) */
  promptClass?: string
  /** 画面 (quiz-screen) の追加クラス。選択肢の数が多い画面の詰め方などに使う */
  screenClass?: string
  /**
   * 問題 i の解説。渡すと «解説» ボタンが出る (答えた直後はその問題、
   * 次の問題に進んでいれば 1 つ前の問題)。開いている間は時計と自動送りを止める。
   */
  renderExplain?: (index: number) => ComponentChildren
}

// 自動送りのディレイ。正解はサクサク、誤答は正解を読めるよう少し長く。
const DELAY_CORRECT = 320
const DELAY_WRONG = 900

type State = {
  idx: number
  picked: string | null
  score: number
  reviews: ReviewItem[]
}
type Action =
  | { type: 'pick'; choice: string; correct: boolean; review: ReviewItem }
  | { type: 'next' }
  | { type: 'prev' }

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'pick':
      if (state.picked !== null) return state
      return {
        ...state,
        picked: action.choice,
        score: state.score + (action.correct ? 1 : 0),
        reviews: [...state.reviews, action.review],
      }
    case 'next':
      return { ...state, idx: state.idx + 1, picked: null }
    // 1問戻る。直前の解答を取り消して出題し直す。
    // 回答表示中 (picked !== null) は自動送りタイマーと競合するので受け付けない。
    case 'prev': {
      if (state.idx === 0 || state.picked !== null) return state
      const last = state.reviews[state.reviews.length - 1]
      return {
        idx: state.idx - 1,
        picked: null,
        score: state.score - (last && last.correct ? 1 : 0),
        reviews: state.reviews.slice(0, -1),
      }
    }
    default:
      return state
  }
}

/**
 * 既存の choice テスト UI(.cm-*)を Screen の枠に載せた共有クイズ画面。
 * 回答すると即フィードバック → 自動で次へ進む(サクサク)。
 * ループ/採点/振り返り集計はここが持ち、記録の永続化は onComplete 経由で呼び出し側に委ねる。
 */
function ChoiceQuiz({
  title,
  questions,
  onQuit,
  onComplete,
  promptClass,
  screenClass,
  renderExplain,
}: Props) {
  const [state, dispatch] = useReducer(reducer, {
    idx: 0,
    picked: null,
    score: 0,
    reviews: [],
  })
  const { idx, picked, score, reviews } = state
  // 呼び出し側が出題ごとに key を変えて作り直すので、印はこの 1 回で使い捨てになる
  const { marks, toggle: toggleMark } = useReviewMarks()
  const finished = idx >= questions.length
  const q = questions[idx]
  const isLast = idx === questions.length - 1

  const startRef = useRef(Date.now())
  const completedRef = useRef(false)
  // 解説を開いている間は時計を止める。止めていた時間を足しておき、記録から引く
  const pausedMsRef = useRef(0)
  const [explainIdx, setExplainIdx] = useState<number | null>(null)
  const explainOpenedAt = useRef(0)
  // 最後の問題に答えた時刻。«結果を見る» を押すまでの間は時間に入れない
  const finishedAtRef = useRef(0)
  // いまの問題を出した時刻。1 問ずつの回答時間 (振り返りの ms) に使う
  const shownAtRef = useRef(Date.now())
  useEffect(() => {
    shownAtRef.current = Date.now()
  }, [idx])

  const pick = useCallback(
    (choice: string) => {
      if (picked !== null) return
      vibrate()
      const now = Date.now()
      if (isLast) finishedAtRef.current = now
      const correct = choice === q.answer
      dispatch({
        type: 'pick',
        choice,
        correct,
        review: {
          label: q.prompt,
          correct,
          userAnswer: choice,
          rightAnswer: q.answer,
          bmKey: q.bmKey,
          statKey: q.statKey,
          ms: now - shownAtRef.current,
        },
      })
    },
    [picked, q, isLast]
  )

  const advance = useCallback(() => dispatch({ type: 'next' }), [])
  const back = useCallback(() => dispatch({ type: 'prev' }), [])

  // 回答後、一定時間で自動送り。誤答は長め。アンマウント/再回答で解除。
  // 最後の問題は送らない (答えた画面のまま «結果を見る» を待つ)
  useEffect(() => {
    if (picked === null || finished || isLast || explainIdx !== null) return
    const correct = picked === q.answer
    const timer = setTimeout(advance, correct ? DELAY_CORRECT : DELAY_WRONG)
    return () => clearTimeout(timer)
  }, [picked, finished, isLast, q, advance, explainIdx])

  // 全問終了時に1回だけ集計を通知
  useEffect(() => {
    if (!finished || completedRef.current) return
    completedRef.current = true
    onComplete?.({
      score,
      total: questions.length,
      time: Math.round(
        ((finishedAtRef.current || Date.now()) -
          startRef.current -
          pausedMsRef.current) /
          1000
      ),
      reviews: applyMarks(reviews, marks),
    })
  }, [finished, score, reviews, marks, questions.length, onComplete])

  const openExplain = useCallback((i: number) => {
    explainOpenedAt.current = Date.now()
    setExplainIdx(i)
  }, [])
  // 戻ったらすぐ競技に戻す: 答えを見ていた問題ならそのまま次へ送る
  const closeExplain = useCallback(() => {
    const pausedFor = Date.now() - explainOpenedAt.current
    pausedMsRef.current += pausedFor
    // まだ答えていない問題の上で解説を見ていたなら、その間はこの問題の時間に入れない
    if (picked === null) shownAtRef.current += pausedFor
    setExplainIdx(null)
    if (picked !== null && !isLast) advance()
  }, [picked, isLast, advance])
  useBackGuard(explainIdx !== null, closeExplain)

  // 全問終了後は独自の結果画面を出さず、呼び出し側が ReviewPanel を自動表示する
  // (年号/年コード/カード/π と同じ「終了→結果オーバーレイ自動表示」の流れに統一)。
  if (finished) return null

  const revealed = picked !== null
  // 解説の対象: 答えた直後はその問題、次へ進んでいれば 1 つ前の問題
  const explainTarget = revealed ? idx : idx - 1

  if (renderExplain && explainIdx !== null) {
    return (
      <Screen
        isTest
        class="quiz-screen quiz-explain"
        main={<div class="quiz-explain-body">{renderExplain(explainIdx)}</div>}
        dock={
          <>
            <DockBar
              title={`解説 Q${explainIdx + 1}`}
              sub="時計は止まっています"
            />
            <button class="quiz-return-btn" onClick={closeExplain}>
              ▶ テストに戻る
            </button>
          </>
        }
      />
    )
  }

  // 回答表示中は画面のどこをタップしても次へ進む。終了は送らずに閉じる
  // (QuitButton は押下イベントをそのまま渡してくる)
  const quit = (e?: Event) => {
    e?.stopPropagation()
    // 全問答えたあとは結果を出す
    if (revealed && isLast) advance()
    else onQuit()
  }

  return (
    <Screen
      onClick={revealed && !isLast ? advance : undefined}
      isTest
      class={'quiz-screen is-choice' + (screenClass ? ' ' + screenClass : '')}
      main={
        <div class="cm-quiz-wrap">
          <div class="cm-card-prompt">
            <div class="cm-card-order">
              {idx + 1} / {questions.length}
            </div>
            <div
              class={'cm-card-face' + (promptClass ? ' ' + promptClass : '')}
            >
              {q.prompt}
            </div>
          </div>
        </div>
      }
      dock={
        <>
          <DockBar
            title={title}
            sub={`${score}正解 · ${idx + 1}/${questions.length}`}
          >
            {renderExplain ? (
              <button
                class="rec-btn"
                disabled={explainTarget < 0}
                onClick={(e) => {
                  // 回答表示中は画面のタップで次へ進むので、ここで止める
                  e.stopPropagation()
                  openExplain(explainTarget)
                }}
              >
                解説{explainTarget >= 0 ? ` Q${explainTarget + 1}` : ''}
              </button>
            ) : null}
            <MarkButton
              on={marks.has(q.prompt)}
              onToggle={() => toggleMark(q.prompt)}
            />
            <QuitButton onClick={quit} />
          </DockBar>
          {revealed && isLast ? (
            <FinishPanel
              score={score}
              total={questions.length}
              onShow={advance}
            />
          ) : (
            <TestNavBar onPrev={back} prevDisabled={idx === 0 || revealed} />
          )}
          {/* 選択肢は数字テストのテンキーと同じ dock の最下段に置いて位置を揃える */}
          <div class="cm-choice-list">
            {q.choices.map((choice, i) => {
              const isAnswer = choice === q.answer
              const isPicked = choice === picked
              const cls =
                'cm-choice-btn' +
                (revealed && isAnswer ? ' is-correct' : '') +
                (revealed && isPicked && !isAnswer ? ' is-wrong' : '')
              return (
                <button
                  key={choice}
                  class={cls}
                  disabled={revealed}
                  onClick={() => pick(choice)}
                >
                  <span class="cm-choice-index">
                    {String.fromCharCode(65 + i)}
                  </span>
                  <span class="cm-choice-value">{choice}</span>
                </button>
              )
            })}
          </div>
        </>
      }
    />
  )
}

export default ChoiceQuiz
