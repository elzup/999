import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { NumberEntry } from '../data/schema'
import {
  backspace,
  CHUNK_DIGITS,
  chunksOf,
  emptyAnswer,
  layoutRows,
  ML_MEMO_SEC,
  ML_RECALL_SEC,
  moveCaret,
  ROW_DIGITS,
  scoreAnswer,
  typeDigit,
  type AnswerState,
  type Chunk,
} from '../lib/mlNumbers'
import type { QuizSummary } from './ChoiceQuiz'
import MLNumbersGrid from './MLNumbersGrid'
import MLNumbersResult from './MLNumbersResult'
import Numpad from './Numpad'
import Screen, { DockBar, DockRow, QuitButton } from './Screen'

type Props = {
  title: string
  /** 正解の数字列 (呼び出し側で作る) */
  digits: string
  numbers: NumberEntry[]
  onQuit: () => void
  onComplete: (summary: QuizSummary) => void
}

type Phase = 'memo' | 'recall' | 'done'

// 残りがこれ以下でタイマーを赤くする。BinaryTest の 30 秒だと記憶 1 分の半分が赤になる
const LOW_TIME_SEC = 15
const CHUNKS_PER_ROW = ROW_DIGITS / CHUNK_DIGITS

function mmss(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

function Timer({ remain }: { remain: number }) {
  return (
    <span
      class={'ml-mono ml-timer' + (remain <= LOW_TIME_SEC ? ' is-low' : '')}
    >
      {mmss(remain)}
    </span>
  )
}

/** 1 秒ずつ減らし、0 になったら onZero を 1 回呼ぶ */
function useCountdown(
  totalSec: number,
  isRunning: boolean,
  onZero: () => void
) {
  const [remain, setRemain] = useState(totalSec)
  const onZeroRef = useRef(onZero)
  onZeroRef.current = onZero
  useEffect(() => {
    if (!isRunning) return
    if (remain <= 0) {
      onZeroRef.current()
      return
    }
    const timer = setTimeout(() => setRemain((r) => r - 1), 1000)
    return () => clearTimeout(timer)
  }, [isRunning, remain])
  return remain
}

/** 塊の頭へ送る。塊の途中にいるときの ◀ は今の塊の頭へ戻す */
function chunkStartFrom(caret: number, direction: 1 | -1): number {
  return direction > 0
    ? (Math.floor(caret / CHUNK_DIGITS) + 1) * CHUNK_DIGITS
    : (Math.ceil(caret / CHUNK_DIGITS) - 1) * CHUNK_DIGITS
}

/** キー入力を window で受ける。画面が消えたら外す */
function useKeys(onKey: (e: KeyboardEvent) => void) {
  const onKeyRef = useRef(onKey)
  onKeyRef.current = onKey
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKeyRef.current(e)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])
}

// 記憶: 3 桁 (1 語) ずつカーソルを送る。今の組 (6 桁) を dock にも大きく出し、
// 目線を親指の近くに置いたまま読めるようにする
function MemoView({
  title,
  chunks,
  remain,
  onQuit,
  onEnd,
}: {
  title: string
  chunks: Chunk[]
  remain: number
  onQuit: () => void
  onEnd: () => void
}) {
  const [cursor, setCursor] = useState(0)
  const rows = useMemo(() => layoutRows(chunks), [chunks])
  const move = (delta: number) =>
    setCursor((c) => Math.max(0, Math.min(chunks.length - 1, c + delta)))

  useKeys((e) => {
    const delta: Record<string, number> = {
      ArrowRight: 1,
      ' ': 1,
      ArrowLeft: -1,
      ArrowDown: CHUNKS_PER_ROW,
      ArrowUp: -CHUNKS_PER_ROW,
    }
    if (!(e.key in delta)) return
    e.preventDefault()
    move(delta[e.key])
  })

  const current = chunks[cursor]
  const pairChunks = chunks.filter((chunk) => chunk.pair === current.pair)

  const main = (
    <MLNumbersGrid
      rows={rows}
      chunkClass={(chunk) =>
        (chunk.index === cursor ? 'is-cursor current' : '') +
        (chunk.pair === current.pair ? ' in-cursor-pair' : '')
      }
      onChunkClick={(chunk) => setCursor(chunk.index)}
      renderChunk={(chunk) =>
        [...chunk.digits].map((digit, j) => (
          <span key={j} class="ml-d">
            {digit}
          </span>
        ))
      }
    />
  )

  return (
    <Screen
      isTest
      class="quiz-screen ml-screen"
      main={main}
      dock={
        <>
          <DockBar
            title={
              <>
                {title} 記憶 <Timer remain={remain} />
              </>
            }
            sub={`${cursor + 1}/${chunks.length} 塊`}
          >
            <QuitButton label="やめる" onClick={onQuit} />
          </DockBar>
          <DockRow>
            <button
              class="filter-btn ml-step"
              disabled={cursor <= 0}
              onClick={() => move(-1)}
            >
              ◀
            </button>
            <span class="ml-now ml-mono">
              {pairChunks.map((chunk) => (
                <span
                  key={chunk.index}
                  class={chunk.index === cursor ? 'is-cursor' : ''}
                >
                  {chunk.digits}
                </span>
              ))}
            </span>
            <button
              class="filter-btn ml-step"
              disabled={cursor >= chunks.length - 1}
              onClick={() => move(1)}
            >
              ▶
            </button>
          </DockRow>
          <button class="filter-btn ml-end" onClick={onEnd}>
            記憶終了 → 回答
          </button>
        </>
      }
    />
  )
}

// 回答: カーソルの桁に書いて 1 つ進む。桁をタップするとそこへ飛べるので、
// 思い出せない塊を空欄のまま飛ばして先を書き、あとで戻って埋められる (ML と同じ)
function RecallView({
  title,
  chunks,
  answer,
  remain,
  onChange,
  onFinish,
}: {
  title: string
  chunks: Chunk[]
  answer: AnswerState
  remain: number
  onChange: (update: (prev: AnswerState) => AnswerState) => void
  onFinish: () => void
}) {
  const rows = useMemo(() => layoutRows(chunks), [chunks])
  const { cells, caret } = answer
  const filled = cells.filter((cell) => cell !== '').length
  const moveBy = (delta: number) =>
    onChange((prev) => moveCaret(prev, prev.caret + delta))
  const jumpChunk = (direction: 1 | -1) =>
    onChange((prev) => moveCaret(prev, chunkStartFrom(prev.caret, direction)))

  useKeys((e) => {
    const { key } = e
    if (/^[0-9]$/.test(key)) onChange((prev) => typeDigit(prev, key))
    else if (key === 'Backspace') onChange(backspace)
    else if (key === 'ArrowRight') moveBy(1)
    else if (key === 'ArrowLeft') moveBy(-1)
    else return
    e.preventDefault()
  })

  const main = (
    <MLNumbersGrid
      rows={rows}
      renderChunk={(chunk) =>
        [...chunk.digits].map((_, j) => {
          const pos = chunk.start + j
          const cell = cells[pos]
          const isCaret = pos === caret
          return (
            <span
              key={j}
              class={
                'ml-d ml-cell' +
                (cell ? '' : ' is-empty') +
                (isCaret ? ' is-caret current' : '')
              }
              onClick={() => onChange((prev) => moveCaret(prev, pos))}
            >
              {cell || '·'}
            </span>
          )
        })
      }
    />
  )

  const caretNav = (
    <DockRow>
      <button
        class="filter-btn ml-step"
        disabled={caret <= 0}
        onClick={() => jumpChunk(-1)}
      >
        ◀ 3桁
      </button>
      <span class="ml-caret-pos ml-mono">
        {Math.min(caret + 1, cells.length)}桁目
      </span>
      <button
        class="filter-btn ml-step"
        disabled={caret >= cells.length - 1}
        onClick={() => jumpChunk(1)}
      >
        3桁 ▶
      </button>
    </DockRow>
  )

  return (
    <Screen
      isTest
      class="quiz-screen ml-screen"
      main={main}
      dock={
        <>
          <DockBar
            title={
              <>
                {title} 回答 <Timer remain={remain} />
              </>
            }
            sub={`${filled}/${cells.length}桁 記入`}
          >
            <QuitButton label="終了して採点" icon={false} onClick={onFinish} />
          </DockBar>
          <Numpad
            header={caretNav}
            onTapDigit={(digit) =>
              onChange((prev) => typeDigit(prev, String(digit)))
            }
            onBackspace={() => onChange(backspace)}
            backspaceDisabled={caret === 0}
          />
        </>
      }
    />
  )
}

/**
 * Memory League の Numbers と同じ形式: 80 桁を 1 分で記憶 → 4 分で再現 → 1 桁 1 点。
 * 記憶を早く終えたら、その秒数を記録に残す (全問正解のときは速さが勝負になる)
 */
function MLNumbersTest({ title, digits, numbers, onQuit, onComplete }: Props) {
  const chunks = useMemo(() => chunksOf(digits), [digits])
  const [phase, setPhase] = useState<Phase>('memo')
  const [answer, setAnswer] = useState<AnswerState>(() => ({
    cells: emptyAnswer(digits.length),
    caret: 0,
  }))
  const [memoTime, setMemoTime] = useState(ML_MEMO_SEC)
  const startedAt = useRef(Date.now())
  const answerRef = useRef(answer)
  answerRef.current = answer
  // 時間切れと «終了して採点» が重なっても記録を 1 回にする
  const isFinishedRef = useRef(false)

  const endMemo = () => {
    const used = Math.round((Date.now() - startedAt.current) / 1000)
    setMemoTime(Math.min(used, ML_MEMO_SEC))
    setPhase('recall')
  }

  const finish = () => {
    if (phase !== 'recall' || isFinishedRef.current) return
    isFinishedRef.current = true
    const score = scoreAnswer(answerRef.current.cells, digits)
    onComplete({ score, total: digits.length, time: memoTime, reviews: [] })
    setPhase('done')
  }

  const memoRemain = useCountdown(ML_MEMO_SEC, phase === 'memo', endMemo)
  const recallRemain = useCountdown(ML_RECALL_SEC, phase === 'recall', finish)

  if (phase === 'done') {
    return (
      <MLNumbersResult
        digits={digits}
        cells={answer.cells}
        score={scoreAnswer(answer.cells, digits)}
        memoTime={memoTime}
        numbers={numbers}
        onClose={onQuit}
      />
    )
  }

  if (phase === 'memo') {
    return (
      <MemoView
        title={title}
        chunks={chunks}
        remain={memoRemain}
        onQuit={onQuit}
        onEnd={endMemo}
      />
    )
  }

  return (
    <RecallView
      title={title}
      chunks={chunks}
      answer={answer}
      remain={recallRemain}
      onChange={setAnswer}
      onFinish={finish}
    />
  )
}

export default MLNumbersTest
