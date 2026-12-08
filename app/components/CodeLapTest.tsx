import { h } from 'preact'
import { useCallback, useState } from 'preact/hooks'
import { codeLapItems, codeLapOrder } from '../lib/codeLap'
import { useQuizRecords } from '../lib/useQuizRecords'
import type { QuizSummary } from './ChoiceQuiz'
import ChoiceListQuiz, { singlePart, type ListQuestion } from './ChoiceListQuiz'
import RecordPanel from './RecordPanel'
import ReviewPanel from './ReviewPanel'
import type { TestFeatureAction } from './TestFeatureList'

const TITLE = '年コード・月コード 1周'
const CODE_CHOICES = ['0', '1', '2', '3', '4', '5', '6']
const TOTAL = codeLapItems().length

type QuizRun = { questions: ListQuestion[]; id: number }

/**
 * 年コード 100 個と月コード 12 個を 1 回ずつ、ランダムな順で 0〜6 から選ぶ。
 * テスト一覧に並べる 1 行 (feature) と、回答画面・記録・結果の重ね描き (overlay) を返す
 */
export function useCodeLapTest(): {
  feature: TestFeatureAction
  overlay: h.JSX.Element
} {
  const [run, setRun] = useState<QuizRun | null>(null)
  const [summary, setSummary] = useState<QuizSummary | null>(null)
  const [showRecords, setShowRecords] = useState(false)
  const rec = useQuizRecords('codeLap999')

  const onComplete = useCallback(
    (s: QuizSummary) => {
      setSummary(s)
      rec.addRecord(s)
    },
    [rec.addRecord]
  )

  const feature: TestFeatureAction = {
    id: 'code-lap',
    title: `${TITLE} (${TOTAL}問)`,
    inputMethod: 'choice',
    onStart: () => {
      setSummary(null)
      setRun((prev) => ({
        id: (prev?.id ?? 0) + 1,
        questions: codeLapOrder().map((item) =>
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
          title={TITLE}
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
          title={TITLE}
          questions={run.questions}
          screenClass="is-weekday"
          onQuit={() => setRun(null)}
          onComplete={onComplete}
        />
      ) : null}
      {showRecords ? (
        <RecordPanel
          title={TITLE}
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
