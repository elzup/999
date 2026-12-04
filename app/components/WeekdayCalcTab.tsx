import { h } from 'preact'
import { useCallback, useState } from 'preact/hooks'
import {
  CENTURY_CODES,
  calculateWeekday,
  createWeekdayQuiz,
  MONTH_CODES,
  type WeekdayResult,
} from '../lib/weekday'
import Screen, { DockBar } from './Screen'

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

export function WeekdayExplanation({ result }: { result: WeekdayResult }) {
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

function WeekdayCalcTab() {
  const [dateInput, setDateInput] = useState(todayString())
  const [result, setResult] = useState<WeekdayResult | null>(() =>
    calculateWeekday(todayString())
  )
  const [error, setError] = useState('')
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

  // テストは «曜日 → テスト» タブに置く (年コード・スライドと同じ一覧)
  const dock = (
    <>
      <DockBar title="曜日計算" sub="日付を入れて解説" />
      {explainDock}
    </>
  )

  return <Screen main={explainMain} dock={dock} />
}

export default WeekdayCalcTab
