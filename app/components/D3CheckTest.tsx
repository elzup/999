import { h } from 'preact'
import { useCallback, useEffect, useMemo, useState } from 'preact/hooks'
import type { NumberEntry, Record as TestRecord } from '../data/schema'
import { DIGIT_COLORS, D3_LIST } from '../data/constants'
import { loadD3Records, saveD3Records } from '../data/storage'
import { vibrate } from '../lib/haptics'
import { useReviewMarks, applyMarks } from '../lib/reviewMarks'
import RecordPanel from './RecordPanel'
import { YearResultMap } from './YearMapTab'
import { YearResultGroups } from './D3Tab'
import ReviewPanel, { type ReviewItem } from './ReviewPanel'
import TestNavBar, { FinishPanel } from './TestNavBar'
import MarkButton from './MarkButton'
import Numpad from './Numpad'
import Screen, { DockBar, QuitButton } from './Screen'
import type { TestFeatureAction } from './TestFeatureList'
import { useNumberContext } from '../lib/numberContext'
import { useRepSlots } from '../lib/useRepSlots'
import { candidateAt, resolveSlot } from '../lib/choice'

export type D3Answer = {
  idx: number
  xy: string
  digit: string
  correct: boolean
}

// 直前のテストの答え (xy → 回答)。年コード一覧のマスを正誤で色付けするのに使う。
// テストはテストタブ、一覧は年コードタブと別の画面で描くので、ここで受け渡す
let lastAnswers = new Map<string, D3Answer>()
const NO_NUMBERS: NumberEntry[] = []

export function getLastD3Answers(): Map<string, D3Answer> {
  return lastAnswers
}

function shuffle<T>(arr: readonly T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function D3CheckGrid({
  order,
  answers,
  checkIdx,
}: {
  order: string[]
  answers: D3Answer[]
  checkIdx: number
}) {
  const answerMap = useMemo(() => {
    const m = new Map<string, D3Answer>()
    for (const a of answers) m.set(a.xy, a)
    return m
  }, [answers])

  return (
    <div class="d3-check-grid grid-up" style={{ '--cols': 10, '--gap': '2px' }}>
      {order.map((xyz, i) => {
        const xy = xyz.slice(0, 2)
        const z = xyz[2]
        const answered = answerMap.get(xy)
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
        return (
          <div key={xyz} class={cls}>
            <span class="d3-check-xy">{xy}</span>
            {answered ? (
              answered.correct ? (
                <span
                  class="d3-check-z"
                  style={{ color: DIGIT_COLORS[Number(z)] }}
                >
                  {z}
                </span>
              ) : (
                <span class="d3-check-z" style={{ color: '#f87171' }}>
                  {answered.digit}
                  <span
                    class="d3-check-ans"
                    style={{ color: DIGIT_COLORS[Number(z)] }}
                  >
                    {z}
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

type Result = {
  answers: D3Answer[]
  order: string[]
  time: number
  marks: Set<string>
}

// 回答中の全画面 (.test-screen)。終わる (全問 or 終了) と onEnd に結果を渡す
function D3CheckScreen({ onEnd }: { onEnd: (r: Result) => void }) {
  const [order] = useState(() => shuffle(D3_LIST))
  const [checkIdx, setCheckIdx] = useState(0)
  const [answers, setAnswers] = useState<D3Answer[]>([])
  const [startTime] = useState(() => Date.now())
  const [elapsed, setElapsed] = useState(0)
  const marks = useReviewMarks()
  // 全問答えた時刻。結果へは飛ばず、«結果を見る» を押すまでこの画面で止める
  const [finishedAt, setFinishedAt] = useState(0)

  useEffect(() => {
    if (finishedAt) return
    const id = window.setInterval(() => {
      setElapsed(Math.round((Date.now() - startTime) / 1000))
    }, 1000)
    return () => clearInterval(id)
  }, [startTime, finishedAt])

  const end = useCallback(
    (used: D3Answer[]) =>
      onEnd({
        answers: used,
        order,
        time: Math.round(((finishedAt || Date.now()) - startTime) / 1000),
        marks: marks.marks,
      }),
    [onEnd, order, startTime, marks.marks, finishedAt]
  )

  const tapDigit = useCallback(
    (digit: number) => {
      vibrate()
      const xyz = order[checkIdx]
      const next: D3Answer = {
        idx: checkIdx,
        xy: xyz.slice(0, 2),
        digit: String(digit),
        correct: String(digit) === xyz[2],
      }
      const nextAnswers = [...answers, next]
      setAnswers(nextAnswers)
      if (checkIdx + 1 >= order.length) {
        setFinishedAt(Date.now())
        setElapsed(Math.round((Date.now() - startTime) / 1000))
        return
      }
      setCheckIdx(checkIdx + 1)
    },
    [checkIdx, answers, order, startTime]
  )

  // 直前の回答を取り消して1問前に戻る（即確定式のミスタップ救済）
  const prevQuestion = useCallback(() => {
    if (answers.length === 0) return
    vibrate()
    setFinishedAt(0)
    setCheckIdx(answers.length - 1)
    setAnswers(answers.slice(0, -1))
  }, [answers])

  const current = order[checkIdx]
  const dock = (
    <>
      <DockBar title="年コード" sub="2桁→1桁 (100問)">
        <span
          style={{
            fontSize: '13px',
            color: 'var(--accent)',
            fontFamily: 'var(--font-mono)',
          }}
        >
          {elapsed}秒 {answers.filter((a) => a.correct).length}/{answers.length}
        </span>
        {current && !finishedAt ? (
          <MarkButton
            on={marks.marks.has(current.slice(0, 2))}
            onToggle={() => marks.toggle(current.slice(0, 2))}
          />
        ) : null}
        <QuitButton onClick={() => end(answers)} />
      </DockBar>
      {/* 1問戻る + テンキー 0-6。全問答えたらテンキーの代わりに «結果を見る» */}
      {finishedAt ? (
        <>
          <TestNavBar onPrev={prevQuestion} />
          <FinishPanel
            score={answers.filter((a) => a.correct).length}
            total={answers.length}
            onShow={() => end(answers)}
          />
        </>
      ) : (
        <Numpad
          colored
          maxDigit={6}
          onTapDigit={tapDigit}
          header={
            <TestNavBar
              onPrev={prevQuestion}
              prevDisabled={answers.length === 0}
            />
          }
        />
      )}
    </>
  )
  return (
    <Screen
      isTest
      main={
        <D3CheckGrid
          order={order}
          answers={answers}
          checkIdx={finishedAt ? -1 : checkIdx}
        />
      }
      dock={dock}
    />
  )
}

/**
 * 年コードの 3桁テスト (2桁→末尾 1桁 を 100 問)。
 * テスト一覧に並べる 1 行 (feature) と、回答画面・記録・結果の重ね描き (overlay) を返す
 */
export function useD3CheckTest(): {
  feature: TestFeatureAction
  overlay: h.JSX.Element
} {
  const [runId, setRunId] = useState<number | null>(null)
  const [records, setRecords] = useState<TestRecord[]>(loadD3Records)
  const [showRecords, setShowRecords] = useState(false)
  const [review, setReview] = useState<{
    items: ReviewItem[]
    /** 間違えた番号 (0XY)。結果のマップで覆わずに見せる */
    wrong: Set<string>
    score: number
    total: number
    time: number
  } | null>(null)

  const saveRecords = useCallback((next: TestRecord[]) => {
    setRecords(next)
    saveD3Records(next)
  }, [])

  // 結果の行に 2桁 XY (番号 0XY) の語を添える。語は年マップと同じ代表①
  const numbers = useNumberContext()?.numbers ?? NO_NUMBERS
  const { slots: repSlots } = useRepSlots(0, numbers)
  const wordOf = useCallback(
    (xy: string) => {
      const entry = numbers.find((n) => n.num === '0' + xy)
      if (!entry) return undefined
      return candidateAt(entry, resolveSlot(entry, repSlots))?.word
    },
    [numbers, repSlots]
  )

  const onEnd = useCallback(
    ({ answers, order, time, marks }: Result) => {
      const score = answers.filter((a) => a.correct).length
      saveRecords(
        [
          {
            date: new Date().toISOString(),
            score,
            total: answers.length,
            time,
          },
          ...records,
        ].slice(0, 50)
      )
      lastAnswers = new Map(answers.map((a) => [a.xy, a]))
      const items: ReviewItem[] = answers.map((a) => {
        // a.idx はシャッフル後の出題順の位置。D3_LIST で引くと別の問題の答えになる
        const xyz = order[a.idx]
        return {
          label: a.xy,
          correct: a.correct,
          userAnswer: a.correct ? undefined : a.digit,
          rightAnswer: xyz[2],
          // 押して開く札は 2桁 XY の番号 (0XY)。年コード一覧の詳細と同じ。
          // XYZ の 3桁 (例 173) を開くと、問題の 17 とは別の番号の札になる
          num: '0' + a.xy,
          note: wordOf(a.xy),
        }
      })
      setReview({
        items: applyMarks(items, marks),
        wrong: new Set(
          answers.filter((a) => !a.correct).map((a) => '0' + a.xy)
        ),
        score,
        total: answers.length,
        time,
      })
      setRunId(null)
    },
    [records, saveRecords, wordOf]
  )

  const feature: TestFeatureAction = {
    id: 'd3-check',
    title: '年コード (100問)',
    inputMethod: 'number',
    onStart: () => setRunId((prev) => (prev ?? 0) + 1),
    hasRecords: records.length > 0,
    onShowRecords: () => setShowRecords(true),
  }

  const overlay = (
    <>
      {runId !== null ? <D3CheckScreen key={runId} onEnd={onEnd} /> : null}
      {showRecords ? (
        <RecordPanel
          title="年コード"
          records={records}
          onDelete={(idx) => saveRecords(records.filter((_, i) => i !== idx))}
          onClear={() => saveRecords([])}
          onClose={() => setShowRecords(false)}
        />
      ) : null}
      {review ? (
        <ReviewPanel
          title="年コード"
          score={review.score}
          total={review.total}
          time={review.time}
          items={review.items}
          onClose={() => setReview(null)}
          views={[
            {
              id: 'map',
              label: 'マップ',
              render: (open) => (
                <YearResultMap
                  numbers={numbers}
                  wrong={review.wrong}
                  onOpen={open}
                />
              ),
            },
            {
              id: 'group',
              label: 'グループ',
              render: (open) => (
                <YearResultGroups
                  numbers={numbers}
                  wrong={review.wrong}
                  onOpen={open}
                />
              ),
            },
          ]}
        />
      ) : null}
    </>
  )

  return { feature, overlay }
}
