import { h } from 'preact'
import { useCallback, useState } from 'preact/hooks'
import {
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

function WeekdayExplanation({ result }: { result: WeekdayResult }) {
  return (
    <div class="weekday-panel">
      <div class="weekday-result-head">
        <div>
          <div class="weekday-date">{result.input}</div>
          <div class="weekday-answer">
            {result.weekdayJa}曜日
            <span class="weekday-answer-en">{result.weekdayName}</span>
          </div>
        </div>
        <div class="weekday-badges">
          <span class="weekday-badge">{result.month}月</span>
          <span class="weekday-badge">
            {result.isLeapYear ? '閏年' : '平年'}
          </span>
          {result.leapAdjust !== 0 && (
            <span class="weekday-badge warn">補正 -1</span>
          )}
        </div>
      </div>

      <div class="weekday-formula">w = (D + m + y + floor(y/4) + C) mod 7</div>

      <div class="weekday-step-list">
        {result.steps.map((step) => (
          <div key={step.name} class="weekday-step-card">
            <div class="weekday-step-label">{step.label}</div>
            <div class="weekday-step-value">{step.value}</div>
            <div class="weekday-step-explain">{step.explain}</div>
          </div>
        ))}
      </div>

      <div class="weekday-reference-grid">
        <div class="weekday-ref-card">
          <div class="weekday-ref-title">曜日 index</div>
          <div class="weekday-ref-row">
            {WEEKDAY_NAMES_JA.map((name, index) => (
              <span key={name} class="weekday-ref-chip">
                {index}:{name}
              </span>
            ))}
          </div>
        </div>
        <div class="weekday-ref-card">
          <div class="weekday-ref-title">月コード</div>
          <div class="weekday-ref-row">
            {Object.entries(MONTH_CODES).map(([month, code]) => (
              <span key={month} class="weekday-ref-chip">
                {month}月:{code}
              </span>
            ))}
          </div>
        </div>
      </div>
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
