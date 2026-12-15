import { h } from 'preact'
import { useCallback, useState } from 'preact/hooks'
import type { NumberEntry, Record as TestRecord } from '../data/schema'
import { D3_LIST } from '../data/constants'
import { loadD3Records, saveD3Records } from '../data/storage'
import { applyMarks } from '../lib/reviewMarks'
import RecordPanel from './RecordPanel'
import { YearResultMap } from './YearMapTab'
import { YearResultGroups } from './D3Tab'
import ReviewPanel, { type ReviewItem } from './ReviewPanel'
import type { TestFeatureAction } from './TestFeatureList'
import { useNumberContext } from '../lib/numberContext'
import { useRepSlots } from '../lib/useRepSlots'
import { candidateAt, resolveSlot } from '../lib/choice'
import CodeCheckScreen, {
  type CodeCheckAnswer,
  type CodeCheckItem,
  type CodeCheckResult,
} from './CodeCheckScreen'

export type D3Answer = CodeCheckAnswer

// 2桁 XY → 末尾 1桁 Z。印と答えの鍵は XY
const D3_ITEMS: CodeCheckItem[] = D3_LIST.map((xyz) => ({
  key: xyz.slice(0, 2),
  prompt: xyz.slice(0, 2),
  answer: xyz[2],
}))

// 直前のテストの答え (xy → 回答)。年コード一覧のマスを正誤で色付けするのに使う。
// テストはテストタブ、一覧は年コードタブと別の画面で描くので、ここで受け渡す
let lastAnswers = new Map<string, D3Answer>()
const NO_NUMBERS: NumberEntry[] = []

export function getLastD3Answers(): Map<string, D3Answer> {
  return lastAnswers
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
    ({ answers, order, time, marks }: CodeCheckResult) => {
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
      lastAnswers = new Map(answers.map((a) => [a.key, a]))
      const items: ReviewItem[] = answers.map((a) => {
        // a.idx はシャッフル後の出題順の位置。D3_LIST で引くと別の問題の答えになる
        const item = order[a.idx]
        return {
          label: a.key,
          correct: a.correct,
          userAnswer: a.correct ? undefined : a.digit,
          rightAnswer: item.answer,
          // 押して開く札は 2桁 XY の番号 (0XY)。年コード一覧の詳細と同じ。
          // XYZ の 3桁 (例 173) を開くと、問題の 17 とは別の番号の札になる
          num: '0' + a.key,
          note: wordOf(a.key),
        }
      })
      setReview({
        items: applyMarks(items, marks),
        wrong: new Set(
          answers.filter((a) => !a.correct).map((a) => '0' + a.key)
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
    title: '年コード',
    count: '100問',
    inputMethod: 'choice',
    onStart: () => setRunId((prev) => (prev ?? 0) + 1),
    hasRecords: records.length > 0,
    onShowRecords: () => setShowRecords(true),
  }

  const overlay = (
    <>
      {runId !== null ? (
        <CodeCheckScreen
          key={runId}
          title="年コード"
          sub="2桁→1桁 (100問)"
          items={D3_ITEMS}
          cols={10}
          onEnd={onEnd}
        />
      ) : null}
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
          history={records}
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
