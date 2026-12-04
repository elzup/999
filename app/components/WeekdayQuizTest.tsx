import { h } from 'preact'
import { useCallback, useState } from 'preact/hooks'
import {
  createWeekdayQuiz,
  WEEKDAY_NAMES_JA,
  weekdayPartCodes,
  formatTestDate,
  type WeekdayQuestion,
} from '../lib/weekday'
import { useQuizRecords } from '../lib/useQuizRecords'
import RecordPanel from './RecordPanel'
import ReviewPanel from './ReviewPanel'
import type { QuizSummary } from './ChoiceQuiz'
import ChoiceListQuiz, { singlePart, type ListQuestion } from './ChoiceListQuiz'
import type { TestFeatureAction } from './TestFeatureList'
import { WeekdayExplanation } from './WeekdayCalcTab'

/**
 * whole: 日付 → 曜日 を 1 つ選ぶ
 * parts: 日付を 上2桁 / 下2桁 / 月 / 日 に分け、それぞれのコード (0〜6) を選ぶ
 */
export type WeekdayTestMode = 'whole' | 'parts'

const MODES: Record<
  WeekdayTestMode,
  { title: string; recordsKey: string; featureId: string }
> = {
  // 記録のキーは前からの曜日テストの記録 (weekday999) をそのまま使う
  whole: {
    title: '曜日テスト',
    recordsKey: 'weekday999',
    featureId: 'weekday-check',
  },
  parts: {
    title: '曜日テスト 分解',
    recordsKey: 'weekdayParts999',
    featureId: 'weekday-parts',
  },
}

const CODE_CHOICES = ['0', '1', '2', '3', '4', '5', '6']

function toQuestion(mode: WeekdayTestMode, q: WeekdayQuestion): ListQuestion {
  const r = q.result
  if (mode === 'whole') {
    return singlePart({
      prompt: formatTestDate(r),
      answer: WEEKDAY_NAMES_JA[r.weekdayIndex],
      // 日曜から 1 行 (並びは毎問同じ)
      choices: [...WEEKDAY_NAMES_JA],
    })
  }
  const codes = weekdayPartCodes(r)
  const part = (label: string, code: number) => ({
    label,
    answer: String(code),
    choices: CODE_CHOICES,
  })
  return {
    prompt: formatTestDate(r),
    parts: [
      part(`上2桁\n${Math.floor(r.year / 100)}`, codes.century),
      part(`下2桁\n${String(r.year % 100).padStart(2, '0')}`, codes.year),
      part(`月\n${r.month}`, codes.month),
      part(`日\n${r.day}`, codes.day),
    ],
  }
}

type QuizRun = {
  questions: ListQuestion[]
  source: WeekdayQuestion[]
  id: number
}

/**
 * 曜日テスト (日付 10 問)。mode で答え方を変える。
 * テスト一覧に並べる 1 行 (feature) と、回答画面・記録・結果の重ね描き (overlay) を返す
 */
export function useWeekdayQuizTest(mode: WeekdayTestMode = 'whole'): {
  feature: TestFeatureAction
  overlay: h.JSX.Element
} {
  const { title, recordsKey, featureId } = MODES[mode]
  const [run, setRun] = useState<QuizRun | null>(null)
  const [summary, setSummary] = useState<QuizSummary | null>(null)
  const [showRecords, setShowRecords] = useState(false)
  const rec = useQuizRecords(recordsKey)

  const onComplete = useCallback(
    (s: QuizSummary) => {
      setSummary(s)
      rec.addRecord(s)
    },
    [rec.addRecord]
  )

  const feature: TestFeatureAction = {
    id: featureId,
    title: `${title} (10問)`,
    inputMethod: 'choice',
    onStart: () => {
      const source = createWeekdayQuiz(10)
      setSummary(null)
      setRun((prev) => ({
        id: (prev?.id ?? 0) + 1,
        source,
        questions: source.map((q) => toQuestion(mode, q)),
      }))
    },
    hasRecords: rec.records.length > 0,
    onShowRecords: () => setShowRecords(true),
  }

  // 全問終了 → 結果を自動で出す。閉じると一覧に戻る (他テストと同じ流れ)
  const overlay = (
    <>
      {run && summary ? (
        <ReviewPanel
          title={title}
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
        <ChoiceListQuiz
          key={run.id}
          title={title}
          questions={run.questions}
          screenClass="is-weekday"
          renderExplain={(i) => (
            <WeekdayExplanation result={run.source[i].result} />
          )}
          onQuit={() => setRun(null)}
          onComplete={onComplete}
        />
      ) : null}
      {showRecords ? (
        <RecordPanel
          title={title}
          records={rec.records}
          onDelete={rec.deleteRecord}
          onClear={rec.clearRecords}
          onClose={() => setShowRecords(false)}
        />
      ) : null}
    </>
  )

  return { feature, overlay }
}
