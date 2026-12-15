import { h } from 'preact'
import { useCallback, useState } from 'preact/hooks'
import { lapOrder, type CodeItem } from '../lib/codeLap'
import { useQuizRecords } from '../lib/useQuizRecords'
import type { QuizSummary } from './ChoiceQuiz'
import ChoiceListQuiz, { singlePart, type ListQuestion } from './ChoiceListQuiz'
import RecordPanel from './RecordPanel'
import ReviewPanel from './ReviewPanel'
import type { TestFeatureAction } from './TestFeatureList'

const CODE_CHOICES = ['0', '1', '2', '3', '4', '5', '6']

type QuizRun = { questions: ListQuestion[]; id: number }

type LapConfig = {
  id: string
  title: string
  recordsKey: string
  /** 1 周ぶんの問題。始めるたびに作り直す (年足など毎回変わる問題のため) */
  items: () => CodeItem[]
}

/**
 * 1 つの表 (世紀コード・月コードなど) を 1 回ずつ、ランダムな順で 0〜6 から選ぶ。
 * テスト一覧に並べる 1 行 (feature) と、回答画面・記録・結果の重ね描き (overlay) を返す
 */
export function useCodeLapTest({ id, title, recordsKey, items }: LapConfig): {
  feature: TestFeatureAction
  overlay: h.JSX.Element
} {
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
    id,
    title,
    count: `${items().length}問`,
    inputMethod: 'choice',
    onStart: () => {
      setSummary(null)
      setRun((prev) => ({
        id: (prev?.id ?? 0) + 1,
        questions: lapOrder(items()).map((item) =>
          singlePart({
            prompt: item.prompt,
            answer: item.answer,
            choices: CODE_CHOICES,
          })
        ),
      }))
    },
    hasRecords: rec.records.length > 0,
    onShowRecords: () => setShowRecords(true),
  }

  const overlay = (
    <>
      {run && summary ? (
        <ReviewPanel
          title={title}
          history={rec.records}
          score={summary.score}
          total={summary.total}
          time={summary.time}
          items={summary.reviews}
          inOrder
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
