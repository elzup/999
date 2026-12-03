import { h } from 'preact'
import { useCallback, useState } from 'preact/hooks'
import {
  CENTURY_CODES,
  calculateWeekday,
  createWeekdayQuiz,
  MONTH_CODES,
  WEEKDAY_NAMES_JA,
  type WeekdayQuestion,
  type WeekdayResult,
} from '../lib/weekday'
import type { Record as TestRecord } from '../data/schema'
import { loadWeekdayRecords, saveWeekdayRecords } from '../data/storage'
import RecordPanel from './RecordPanel'
import ReviewPanel from './ReviewPanel'
import TestFeatureList from './TestFeatureList'
import ChoiceQuiz, { type ChoiceQuestion, type QuizSummary } from './ChoiceQuiz'
import Screen, { DockBar, DockRow } from './Screen'

type ViewMode = 'explain' | 'test'

function todayString() {
  const now = new Date()
  return `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(
    2,
    '0'
  )}/${String(now.getDate()).padStart(2, '0')}`
}

const MONTH_CODE_LIST = Object.entries(MONTH_CODES).map(([m, code]) => ({
  month: Number(m),
  code,
}))

// 暗算で見るのは «入力 → コード» の組だけ: 上2桁→世紀、下2桁→年、月→月、日、
// 合計→答え。floor(y/4) などの中間値は出さず、横 1 列に大きく並べる
function WeekdayPairs({ result }: { result: WeekdayResult }) {
  const step = (name: string) =>
    result.steps.find((s) => s.name === name)?.value ?? 0
  const century = step('century')
  const yearCode = step('yearCode')
  // 閏年の 1・2 月は -1 補正。-1 になる 1 月は 6 と出す (足して mod 7 は同じ)
  const month = (step('month') + 7) % 7
  // 日も 7 で割った余りにして足す (合計が小さく収まる)
  const day = result.day % 7
  const total = century + yearCode + month + day
  const pairs = [
    {
      key: 'c',
      label: '上2桁',
      input: String(Math.floor(result.year / 100)),
      code: century,
    },
    {
      key: 'y',
      label: '下2桁',
      input: String(result.year % 100).padStart(2, '0'),
      code: yearCode,
    },
    {
      key: 'm',
      label: '月',
      input: `${result.month}月`,
      code: month,
      note: result.leapAdjust !== 0 ? '閏 −1' : '',
    },
    { key: 'd', label: '日', input: String(result.day), code: day },
  ]
  return (
    <div class="weekday-pairs">
      {pairs.map((p, i) => (
        <>
          {i > 0 ? <span class="weekday-pair-op">+</span> : null}
          <div key={p.key} class="weekday-pair">
            <span class="weekday-pair-label">{p.label}</span>
            <span class="weekday-pair-in">{p.input}</span>
            <span class="weekday-pair-arrow">↓</span>
            <span class="weekday-pair-code">{p.code}</span>
            <span class="weekday-pair-note">{p.note ?? ''}</span>
          </div>
        </>
      ))}
      <span class="weekday-pair-op">=</span>
      <div class="weekday-pair is-answer">
        <span class="weekday-pair-label">合計</span>
        <span class="weekday-pair-in">{total}</span>
        <span class="weekday-pair-arrow">↓</span>
        <span class="weekday-pair-code">{result.weekdayJa}</span>
        <span class="weekday-pair-note" />
      </div>
    </div>
  )
}

// 1 行の表 (見出し行とコード行の 2 行)。その問題の列だけ黄で出す
function CodeTable({
  label,
  rows,
  on,
}: {
  label: string
  rows: { key: string; code: number }[]
  on: string
}) {
  const hl = (k: string) => (k === on ? 'is-on' : undefined)
  return (
    <div class="weekday-code-table" style={{ '--n': rows.length }}>
      <div class="weekday-code-table-row">
        <span>{label}</span>
        {rows.map((r) => (
          <span key={r.key} class={hl(r.key)}>
            {r.key}
          </span>
        ))}
      </div>
      <div class="weekday-code-table-row">
        <span>コード</span>
        {rows.map((r) => (
          <span key={r.key} class={hl(r.key)}>
            {r.code}
          </span>
        ))}
      </div>
    </div>
  )
}

const MONTH_ROWS = MONTH_CODE_LIST.map((c) => ({
  key: String(c.month),
  code: c.code,
}))
// 世紀は上 2 桁 (15〜25) で引く
const CENTURY_ROWS = Object.entries(CENTURY_CODES).map(([base, code]) => ({
  key: String(Number(base) / 100),
  code,
}))

function WeekdayExplanation({ result }: { result: WeekdayResult }) {
  return (
    <div class="weekday-panel">
      <div class="weekday-result-head">
        <div class="weekday-date">{result.input}</div>
        <div class="weekday-answer">{result.weekdayJa}曜日</div>
      </div>
      <WeekdayPairs result={result} />
      <CodeTable label="月" rows={MONTH_ROWS} on={String(result.month)} />
      <CodeTable
        label="世紀"
        rows={CENTURY_ROWS}
        on={String(Math.floor(result.year / 100))}
      />
    </div>
  )
}

function buildWeekdayRun(id: number): QuizRun {
  const source = createWeekdayQuiz(10)
  return {
    id,
    source,
    questions: source.map((q) => ({
      prompt: q.date,
      answer: WEEKDAY_NAMES_JA[q.result.weekdayIndex],
      // 日曜から縦 1 列 (並びは毎問同じ)
      choices: [...WEEKDAY_NAMES_JA],
    })),
  }
}

type QuizRun = {
  questions: ChoiceQuestion[]
  source: WeekdayQuestion[]
  id: number
}

function WeekdayCalcTab() {
  const [viewMode, setViewMode] = useState<ViewMode>('explain')
  const [dateInput, setDateInput] = useState(todayString())
  const [result, setResult] = useState<WeekdayResult | null>(() =>
    calculateWeekday(todayString())
  )
  const [error, setError] = useState('')
  const [run, setRun] = useState<QuizRun | null>(null)
  const [summary, setSummary] = useState<QuizSummary | null>(null)
  const [records, setRecords] = useState<TestRecord[]>(loadWeekdayRecords)
  const [showRecords, setShowRecords] = useState(false)

  const handleExplain = useCallback(() => {
    const next = calculateWeekday(dateInput)
    if (!next) {
      setError(
        '無効な日付です。1500/01/01 から 2500/12/31 の範囲で入力してください。'
      )
      setResult(null)
      return
    }
    setError('')
    setResult(next)
  }, [dateInput])

  const handleRandomExplain = useCallback(() => {
    const next = createWeekdayQuiz(1)[0]
    setDateInput(next.date)
    setError('')
    setResult(next.result)
  }, [])

  const startQuiz = useCallback(() => {
    setSummary(null)
    setRun((prev) => buildWeekdayRun((prev?.id ?? 0) + 1))
  }, [])

  const onComplete = useCallback((s: QuizSummary) => {
    setSummary(s)
    const record: TestRecord = {
      date: new Date().toISOString(),
      score: s.score,
      total: s.total,
      time: s.time,
    }
    setRecords((prev) => {
      const next = [record, ...prev].slice(0, 50)
      saveWeekdayRecords(next)
      return next
    })
  }, [])

  const deleteRecord = useCallback(
    (idx: number) => {
      const newRecords = records.filter((_, i) => i !== idx)
      setRecords(newRecords)
      saveWeekdayRecords(newRecords)
    },
    [records]
  )

  const clearRecords = useCallback(() => {
    setRecords([])
    saveWeekdayRecords([])
  }, [])

  // 全問終了 → 結果オーバーレイを自動表示。閉じるとタブ表示に戻る (他テストと同じ流れ)
  if (run && summary) {
    return (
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
    )
  }

  // 回答中は共有の 4 択画面 (ChoiceQuiz) に任せる。Tab Bar・切り替えは出さない
  if (run) {
    return (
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
    )
  }

  const explainMain = (
    <div class="weekday-explain-stack">
      {error ? <div class="weekday-error">{error}</div> : null}
      {result ? <WeekdayExplanation result={result} /> : null}
    </div>
  )

  const explainDock = (
    <div class="weekday-toolbar">
      <input
        class="search-input weekday-date-input"
        value={dateInput}
        onInput={(e) => setDateInput((e.target as HTMLInputElement).value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') handleExplain()
        }}
        placeholder="YYYY/MM/DD"
      />
      <button class="filter-btn" onClick={handleExplain}>
        計算
      </button>
      <button class="filter-btn" onClick={handleRandomExplain}>
        ランダム
      </button>
    </div>
  )

  const testDock = (
    <TestFeatureList
      features={[
        {
          id: 'weekday-check',
          title: '曜日テスト (10問)',
          inputMethod: 'choice',
          onStart: startQuiz,
          hasRecords: records.length > 0,
          onShowRecords: () => setShowRecords(true),
        },
      ]}
    />
  )

  const dock = (
    <>
      <DockBar title="曜日計算" sub="解説と10問テスト">
        <button class="rec-btn" onClick={() => setShowRecords(true)}>
          記録{records.length > 0 ? `(${records.length})` : ''}
        </button>
      </DockBar>
      <DockRow>
        <button
          class={'d2-mode-btn' + (viewMode === 'explain' ? ' active' : '')}
          onClick={() => setViewMode('explain')}
        >
          解説
        </button>
        <button
          class={'d2-mode-btn' + (viewMode === 'test' ? ' active' : '')}
          onClick={() => setViewMode('test')}
        >
          テスト
        </button>
      </DockRow>
      {viewMode === 'explain' ? explainDock : testDock}

      {showRecords ? (
        <RecordPanel
          title="曜日計算"
          records={records}
          onDelete={deleteRecord}
          onClear={clearRecords}
          onClose={() => setShowRecords(false)}
        />
      ) : null}
    </>
  )

  return (
    <Screen main={viewMode === 'explain' ? explainMain : null} dock={dock} />
  )
}

export default WeekdayCalcTab
