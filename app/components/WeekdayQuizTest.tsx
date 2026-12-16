import { h } from 'preact'
import { useCallback, useState } from 'preact/hooks'
import {
  createWeekdayQuiz,
  WEEKDAY_NAMES_JA,
  weekdayPartCodes,
  type WeekdayQuestion,
} from '../lib/weekday'
import { MAX_RECORDS, useQuizRecords } from '../lib/useQuizRecords'
import { mergeRecordsOnce } from '../data/storage'
import RecordPanel from './RecordPanel'
import ReviewPanel from './ReviewPanel'
import type { QuizSummary } from './ChoiceQuiz'
import ChoiceListQuiz, { singlePart, type ListQuestion } from './ChoiceListQuiz'
import type { TestFeatureAction } from './TestFeatureList'
import { WeekdayExplanation } from './WeekdayCalcTab'
import { ymWeekdayOf } from '../lib/ymCode'

/**
 * whole: 日付 → 曜日 を 1 つ選ぶ
 * parts: 日付を 年頭 / 年足 / 月 / 日 に分けたコード (0〜6) を列ごとに選び (任意)、
 *        最後に曜日を答える。列の判定は 正解 / スキップ (選ばなかった) / 不正解 で、
 *        スキップは正解と同じ扱い (間違いにしない)
 * partsYm: parts の 年頭 と 月 を YMコード 1 つにまとめる (YM / 年足 / 日 → 曜日)
 */
export type WeekdayTestMode = 'whole' | 'parts' | 'partsYm'

const WEEKDAY_RECORDS = 'weekday999'
// 分けていたころの記録のキー (2026-12-16 まで)。1 回だけ WEEKDAY_RECORDS へ合流させる
const SPLIT_RECORDS = ['weekdayParts999', 'weekdayPartsYm999']

const MODES: Record<
  WeekdayTestMode,
  { title: string; recordsKey: string; featureId: string }
> = {
  // 記録は 3 つとも 1 本 (weekday999)。答え方が違っても «日付 → 曜日» の速さの推移として続けて見たい
  whole: {
    title: '曜日テスト',
    recordsKey: WEEKDAY_RECORDS,
    featureId: 'weekday-check',
  },
  parts: {
    title: '曜日テスト 分解',
    recordsKey: WEEKDAY_RECORDS,
    featureId: 'weekday-parts',
  },
  partsYm: {
    title: '曜日テスト 分解 (YM)',
    recordsKey: WEEKDAY_RECORDS,
    featureId: 'weekday-parts-ym',
  },
}

const CODE_CHOICES = ['0', '1', '2', '3', '4', '5', '6']

function toQuestion(mode: WeekdayTestMode, q: WeekdayQuestion): ListQuestion {
  const r = q.result
  if (mode === 'whole') {
    return singlePart({
      prompt: q.date,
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
    optional: true,
  })
  const weekday = {
    label: '曜日',
    answer: WEEKDAY_NAMES_JA[r.weekdayIndex],
    choices: [...WEEKDAY_NAMES_JA],
    row: true,
  }
  const foot = part(
    `年足\n${String(r.year % 100).padStart(2, '0')}`,
    codes.year
  )
  if (mode === 'partsYm') {
    // 1・2 月は前の年として YM と年足を引く (閏の判定が要らない)
    const w = ymWeekdayOf(r.year, r.month, r.day)
    return {
      prompt: q.date,
      parts: [
        part(`YM\n${w.ymNum}`, w.ymCode),
        part(`年足\n${String(w.tail).padStart(2, '0')}`, w.tailCode),
        part(`日\n${r.day}`, codes.day),
        weekday,
      ],
    }
  }
  return {
    prompt: q.date,
    parts: [
      part(`年頭\n${Math.floor(r.year / 100)}`, codes.century),
      foot,
      part(`月\n${r.month}`, codes.month),
      part(`日\n${r.day}`, codes.day),
      weekday,
    ],
  }
}

type QuizRun = {
  /** 10 問。エンドレスは null (答えるたびに 1 問ずつ作る) */
  questions: ListQuestion[] | null
  id: number
}

/**
 * 曜日テスト (日付 10 問、または endless で終了するまで)。mode で答え方を変える。
 * テスト一覧に並べる 1 行 (feature) と、回答画面・記録・結果の重ね描き (overlay) を返す
 */
export function useWeekdayQuizTest(
  mode: WeekdayTestMode = 'whole',
  endless = false
): {
  feature: TestFeatureAction
  overlay: h.JSX.Element
} {
  const { title, recordsKey, featureId } = MODES[mode]
  const [run, setRun] = useState<QuizRun | null>(null)
  const [summary, setSummary] = useState<QuizSummary | null>(null)
  const [showRecords, setShowRecords] = useState(false)
  // 10 問とエンドレスは点の意味が違うので、記録を分ける
  mergeRecordsOnce(WEEKDAY_RECORDS, SPLIT_RECORDS, MAX_RECORDS)
  mergeRecordsOnce(
    `${WEEKDAY_RECORDS}-endless`,
    SPLIT_RECORDS.map((key) => `${key}-endless`),
    MAX_RECORDS
  )
  const recFixed = useQuizRecords(recordsKey)
  const recEndless = useQuizRecords(`${recordsKey}-endless`)
  const rec = endless ? recEndless : recFixed
  // 解説は問題から元の日付を引く (エンドレスは 1 問戻ると問題を作り直すので、番号では引かない)
  const [sourceOf] = useState(
    () => new WeakMap<ListQuestion, WeekdayQuestion>()
  )
  const makeQuestion = useCallback(
    (source: WeekdayQuestion) => {
      const question = toQuestion(mode, source)
      sourceOf.set(question, source)
      return question
    },
    [mode, sourceOf]
  )
  const nextQuestion = useCallback(
    () => makeQuestion(createWeekdayQuiz(1)[0]),
    [makeQuestion]
  )

  const onComplete = useCallback(
    (s: QuizSummary) => {
      setSummary(s)
      rec.addRecord(s)
    },
    [rec.addRecord]
  )
  const fullTitle = endless ? `${title} エンドレス` : title

  const feature: TestFeatureAction = {
    id: featureId,
    title,
    count: endless ? 'エンドレス' : '10問',
    inputMethod: 'choice',
    onStart: () => {
      setSummary(null)
      setRun((prev) => ({
        id: (prev?.id ?? 0) + 1,
        questions: endless ? null : createWeekdayQuiz(10).map(makeQuestion),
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
          title={fullTitle}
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
          title={fullTitle}
          questions={run.questions ?? undefined}
          nextQuestion={run.questions ? undefined : nextQuestion}
          screenClass="is-weekday"
          renderExplain={(_, question, picked) => {
            const source = sourceOf.get(question)
            if (!source) return null
            // 解説の各コードに、自分の選んだ値の正誤を重ねる
            // (whole は曜日 1 つ、parts は 年頭 / 年足 / 月 / 日 / 曜日)
            const picks = picked
              ? mode === 'whole'
                ? { weekday: picked[0] }
                : mode === 'partsYm'
                  ? {
                      ym: picked[0],
                      year: picked[1],
                      day: picked[2],
                      weekday: picked[3],
                    }
                  : {
                      century: picked[0],
                      year: picked[1],
                      month: picked[2],
                      day: picked[3],
                      weekday: picked[4],
                    }
              : undefined
            return (
              <WeekdayExplanation
                result={source.result}
                picks={picks}
                // 分解は答えた形で開く。全体 (曜日だけ) は端末に残した分け方
                ym={mode === 'whole' ? undefined : mode === 'partsYm'}
              />
            )
          }}
          onQuit={() => setRun(null)}
          onComplete={onComplete}
        />
      ) : null}
      {showRecords ? (
        <RecordPanel
          title={fullTitle}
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
