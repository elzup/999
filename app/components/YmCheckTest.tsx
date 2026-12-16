import { h } from 'preact'
import { useCallback, useState } from 'preact/hooks'
import { YM_LIST, ymCodeOf } from '../lib/ymCode'
import { applyMarks } from '../lib/reviewMarks'
import { useQuizRecords } from '../lib/useQuizRecords'
import RecordPanel from './RecordPanel'
import ReviewPanel, { type ReviewItem } from './ReviewPanel'
import type { TestFeatureAction } from './TestFeatureList'
import CodeCheckScreen, {
  type CodeCheckItem,
  type CodeCheckResult,
} from './CodeCheckScreen'

// YM の番号 (101〜412) → コード (0〜6)。1・2 月は前の年で引く前提の値 (YMコードタブの表と同じ)
const YM_ITEMS: CodeCheckItem[] = YM_LIST.map((num) => ({
  key: num,
  prompt: num,
  answer: String(ymCodeOf(num)?.code),
}))

const TITLE = 'YMコード'

/**
 * YMコードを 48 問、年コードのテストと同じ回答画面で 1 回ずつ答える。
 * テスト一覧に並べる 1 行 (feature) と、回答画面・記録・結果の重ね描き (overlay) を返す
 */
export function useYmCheckTest(): {
  feature: TestFeatureAction
  overlay: h.JSX.Element
} {
  const [runId, setRunId] = useState<number | null>(null)
  const [showRecords, setShowRecords] = useState(false)
  const [review, setReview] = useState<{
    items: ReviewItem[]
    score: number
    total: number
    time: number
  } | null>(null)
  const rec = useQuizRecords('ymCode999')

  const onEnd = useCallback(
    ({ answers, order, time, marks }: CodeCheckResult) => {
      const score = answers.filter((a) => a.correct).length
      rec.addRecord({ score, total: answers.length, time })
      const items: ReviewItem[] = answers.map((a) => ({
        label: a.key,
        correct: a.correct,
        userAnswer: a.correct ? undefined : a.digit,
        rightAnswer: order[a.idx].answer,
        num: a.key,
      }))
      setReview({
        items: applyMarks(items, marks),
        score,
        total: answers.length,
        time,
      })
      setRunId(null)
    },
    [rec.addRecord]
  )

  const feature: TestFeatureAction = {
    id: 'ym-check',
    title: TITLE,
    count: `${YM_ITEMS.length}問`,
    inputMethod: 'choice',
    onStart: () => setRunId((prev) => (prev ?? 0) + 1),
    hasRecords: rec.records.length > 0,
    onShowRecords: () => setShowRecords(true),
  }

  const overlay = (
    <>
      {runId !== null ? (
        <CodeCheckScreen
          key={runId}
          title={TITLE}
          sub={`番号→1桁 (${YM_ITEMS.length}問)`}
          items={YM_ITEMS}
          cols={8}
          onEnd={onEnd}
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
      {review ? (
        <ReviewPanel
          title={TITLE}
          history={rec.records}
          score={review.score}
          total={review.total}
          time={review.time}
          items={review.items}
          onClose={() => setReview(null)}
        />
      ) : null}
    </>
  )

  return { feature, overlay }
}
