import { h } from 'preact'
import { useCallback, useState } from 'preact/hooks'
import {
  LEAP_CHOICES,
  leapQuestionOf,
  leapReason,
  MOD7_MAX,
  MOD7_MIN,
  mod7Answer,
  mod7Formula,
  mod7Question,
  sumAnswer,
  sumOf,
  sumPrompt,
  sumQuestion,
  trickyLeapYear,
} from '../lib/drillQuiz'
import { useQuizRecords } from '../lib/useQuizRecords'
import type { QuizSummary } from './ChoiceQuiz'
import ChoiceListQuiz, { singlePart, type ListQuestion } from './ChoiceListQuiz'
import RecordPanel from './RecordPanel'
import ReviewPanel from './ReviewPanel'
import type { TestFeatureAction } from './TestFeatureList'

// 曜日の暗算の下ごしらえのドリル (うるう年 ○ / ×、4 つの足し算、D-0317 / 7 の余り)。
// 曜日テストと同じ回答画面 (ChoiceListQuiz) で、10 問かエンドレス

type Drill = { question: ListQuestion; explain: h.JSX.Element }

type DrillSpec = {
  featureId: string
  title: string
  recordsKey: string
  /** 回答画面の見た目 (選択肢の並べ方) */
  screenClass: string
  make: () => Drill
}

const CODE_CHOICES = ['0', '1', '2', '3', '4', '5', '6']

function Explain({
  head,
  answer,
  lines,
}: {
  head: string
  answer: string
  lines: string[]
}) {
  return (
    <div class="weekday-panel">
      <div class="weekday-result-head">
        <div class="weekday-date">{head}</div>
        <div class="weekday-answer">{answer}</div>
      </div>
      <div class="drill-explain">
        {lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
    </div>
  )
}

function makeLeap(): Drill {
  const q = leapQuestionOf(trickyLeapYear())
  return {
    question: singlePart({
      prompt: String(q.year),
      answer: q.isLeap ? '○' : '×',
      choices: LEAP_CHOICES,
    }),
    explain: (
      <Explain
        head={String(q.year)}
        answer={q.isLeap ? '○ うるう年' : '× 平年'}
        lines={[
          leapReason(q.year),
          '下 2 桁: 十の位が奇数なら一の位 2・6、偶数なら 0・4・8 で 4 の倍数',
          '00 の年: 400 で割り切れる (1600・2000・2400) ときだけうるう年',
        ]}
      />
    ),
  }
}

function makeSum(): Drill {
  const q = sumQuestion()
  const total = sumOf(q)
  const answer = sumAnswer(q)
  return {
    question: singlePart({
      prompt: sumPrompt(q),
      answer: String(answer),
      choices: CODE_CHOICES,
    }),
    explain: (
      <Explain
        head={sumPrompt(q)}
        answer={String(answer)}
        lines={[
          `合計 ${total} = 7 × ${Math.floor(total / 7)} + ${answer}`,
          `日 ${q.terms[3]} は先に 7 で割って ${q.terms[3] % 7} にしてから足すと楽`,
        ]}
      />
    ),
  }
}

// 7 の倍数を下から数えて余りを出す。28 までの倍数が分かれば 31 まで届く
const SEVENS = '7・14・21・28'

function makeMod7(): Drill {
  const q = mod7Question()
  const answer = String(mod7Answer(q))
  return {
    question: singlePart({
      prompt: String(q.n),
      answer,
      choices: CODE_CHOICES,
    }),
    explain: (
      <Explain
        head={String(q.n)}
        answer={answer}
        lines={[mod7Formula(q), `7 の倍数 ${SEVENS} のすぐ下から数える`]}
      />
    ),
  }
}

export const LEAP_DRILL: DrillSpec = {
  featureId: 'leap-drill',
  title: 'うるう年 ○×',
  recordsKey: 'leapDrill999',
  screenClass: 'is-leap',
  make: makeLeap,
}

export const SUM_DRILL: DrillSpec = {
  featureId: 'sum-drill',
  title: '足し算 (mod 7)',
  recordsKey: 'sumDrill999',
  screenClass: 'is-weekday',
  make: makeSum,
}

export const MOD7_DRILL: DrillSpec = {
  featureId: 'mod7-drill',
  title: `7 の余り (${MOD7_MIN}〜${MOD7_MAX})`,
  recordsKey: 'mod7Drill999',
  screenClass: 'is-weekday',
  make: makeMod7,
}

type DrillRun = { questions: ListQuestion[] | null; id: number }

const FIXED_COUNT = 10

/** 同じ問題 (同じ年など) を 10 問の中に 2 回出さない。出せる数が少なくても止まるよう試す回数に上限 */
function uniqueQuestions(make: () => ListQuestion, count: number) {
  const seen = new Set<string>()
  const out: ListQuestion[] = []
  for (let tries = 0; out.length < count && tries < count * 20; tries++) {
    const question = make()
    if (seen.has(question.prompt)) continue
    seen.add(question.prompt)
    out.push(question)
  }
  return out
}

/** テスト一覧の 1 行 (feature) と、回答画面・記録・結果 (overlay) */
export function useDrillTest(
  spec: DrillSpec,
  endless: boolean
): { feature: TestFeatureAction; overlay: h.JSX.Element } {
  const [run, setRun] = useState<DrillRun | null>(null)
  const [summary, setSummary] = useState<QuizSummary | null>(null)
  const [showRecords, setShowRecords] = useState(false)
  // 10 問とエンドレスは点の意味が違うので、記録を分ける
  const recFixed = useQuizRecords(spec.recordsKey)
  const recEndless = useQuizRecords(`${spec.recordsKey}-endless`)
  const rec = endless ? recEndless : recFixed
  const [explainOf] = useState(() => new WeakMap<ListQuestion, h.JSX.Element>())
  const nextQuestion = useCallback(() => {
    const drill = spec.make()
    explainOf.set(drill.question, drill.explain)
    return drill.question
  }, [spec, explainOf])
  const onComplete = useCallback(
    (s: QuizSummary) => {
      setSummary(s)
      rec.addRecord(s)
    },
    [rec.addRecord]
  )
  const fullTitle = endless ? `${spec.title} エンドレス` : spec.title

  const feature: TestFeatureAction = {
    id: spec.featureId,
    title: spec.title,
    count: endless ? 'エンドレス' : '10問',
    inputMethod: 'choice',
    onStart: () => {
      setSummary(null)
      setRun((prev) => ({
        id: (prev?.id ?? 0) + 1,
        questions: endless ? null : uniqueQuestions(nextQuestion, FIXED_COUNT),
      }))
    },
    hasRecords: rec.records.length > 0,
    onShowRecords: () => setShowRecords(true),
  }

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
          screenClass={spec.screenClass}
          renderExplain={(_, question) => explainOf.get(question) ?? null}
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
