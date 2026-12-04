import { h } from 'preact'
import { useCallback, useState } from 'preact/hooks'
import {
  createWeekdayQuiz,
  WEEKDAY_NAMES_JA,
  type WeekdayQuestion,
} from '../lib/weekday'
import type { Record as TestRecord } from '../data/schema'
import { loadWeekdayRecords, saveWeekdayRecords } from '../data/storage'
import RecordPanel from './RecordPanel'
import ReviewPanel from './ReviewPanel'
import ChoiceQuiz, { type ChoiceQuestion, type QuizSummary } from './ChoiceQuiz'
import type { TestFeatureAction } from './TestFeatureList'
import { WeekdayExplanation } from './WeekdayCalcTab'

type QuizRun = {
  questions: ChoiceQuestion[]
  source: WeekdayQuestion[]
  id: number
}

function buildWeekdayRun(id: number): QuizRun {
  const source = createWeekdayQuiz(10)
  return {
    id,
    source,
    questions: source.map((q) => ({
      prompt: q.date,
      answer: WEEKDAY_NAMES_JA[q.result.weekdayIndex],
      // 日曜から 1 行 (並びは毎問同じ)
      choices: [...WEEKDAY_NAMES_JA],
    })),
  }
}

/**
 * 曜日テスト (日付 → 曜日を 10 問)。
 * テスト一覧に並べる 1 行 (feature) と、回答画面・記録・結果の重ね描き (overlay) を返す
 */
export function useWeekdayQuizTest(): {
  feature: TestFeatureAction
  overlay: h.JSX.Element
} {
  const [run, setRun] = useState<QuizRun | null>(null)
  const [summary, setSummary] = useState<QuizSummary | null>(null)
  const [records, setRecords] = useState<TestRecord[]>(loadWeekdayRecords)
  const [showRecords, setShowRecords] = useState(false)

  const saveRecords = useCallback((next: TestRecord[]) => {
    setRecords(next)
    saveWeekdayRecords(next)
  }, [])

  const onComplete = useCallback(
    (s: QuizSummary) => {
      setSummary(s)
      saveRecords(
        [
          {
            date: new Date().toISOString(),
            score: s.score,
            total: s.total,
            time: s.time,
          },
          ...records,
        ].slice(0, 50)
      )
    },
    [records, saveRecords]
  )

  const feature: TestFeatureAction = {
    id: 'weekday-check',
    title: '曜日テスト (10問)',
    inputMethod: 'choice',
    onStart: () => {
      setSummary(null)
      setRun((prev) => buildWeekdayRun((prev?.id ?? 0) + 1))
    },
    hasRecords: records.length > 0,
    onShowRecords: () => setShowRecords(true),
  }

  // 全問終了 → 結果を自動で出す。閉じると一覧に戻る (他テストと同じ流れ)
  const overlay = (
    <>
      {run && summary ? (
        <ReviewPanel
          title="曜日テスト"
          score={summary.score}
          total={summary.total}
          time={summary.time}
          items={summary.reviews}
          onClose={() => {
            setRun(null)
            setSummary(null)
          }}
        />
      ) : run ? (
        <ChoiceQuiz
          key={run.id}
          title="曜日テスト"
          questions={run.questions}
          screenClass="is-weekday"
          promptClass="weekday-quiz-face"
          renderExplain={(i) => (
            <WeekdayExplanation result={run.source[i].result} />
          )}
          onQuit={() => setRun(null)}
          onComplete={onComplete}
        />
      ) : null}
      {showRecords ? (
        <RecordPanel
          title="曜日計算"
          records={records}
          onDelete={(idx) => saveRecords(records.filter((_, i) => i !== idx))}
          onClear={() => saveRecords([])}
          onClose={() => setShowRecords(false)}
        />
      ) : null}
    </>
  )

  return { feature, overlay }
}
