import { h } from 'preact'
import { useCallback, useState } from 'preact/hooks'
import {
  CENTURY_CODES,
  calculateWeekday,
  createWeekdayQuiz,
  MONTH_CODES,
  weekdayPartCodes,
  type WeekdayResult,
} from '../lib/weekday'
import {
  residueOf,
  ymCodeOf,
  ymNumberOf,
  ymWeekdayOf,
  ymYearOf,
} from '../lib/ymCode'
import Screen, { DockBar } from './Screen'
import { Segmented } from './Segmented'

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

// 暗算で見るのは «入力 → コード» の組だけ: 年頭→世紀、年足→年、月→月、日、
// 合計→答え。floor(y/4) などの中間値は出さず、横 1 列に大きく並べる
/** テストの解説で重ねる、自分の選んだ値。null / undefined はスキップ (選ばなかった) */
export type WeekdayPicks = Partial<
  Record<'century' | 'ym' | 'year' | 'month' | 'day' | 'weekday', string | null>
>

type PickState = { kind: 'ok' | 'ng' | 'skip'; picked?: string }

function pickState(
  picks: WeekdayPicks | undefined,
  key: keyof WeekdayPicks,
  answer: string
): PickState | null {
  if (!picks) return null
  const picked = picks[key]
  if (picked == null) return key in picks ? { kind: 'skip' } : null
  return picked === answer ? { kind: 'ok' } : { kind: 'ng', picked }
}

type Pair = {
  key: keyof WeekdayPicks
  label: string
  input: string
  code: number
  note?: string
}

export function pairsOf(result: WeekdayResult, ym: boolean): Pair[] {
  // 閏年の 1・2 月は -1 補正 (-1 になる 1 月は 6)。日は 7 で割った余り (合計が小さく収まる)
  const { century, year: yearCode, month, day } = weekdayPartCodes(result)
  const leapNote = result.leapAdjust !== 0 ? '閏 −1' : ''
  const yearPair = {
    key: 'year' as const,
    label: '年足',
    input: String(result.year % 100).padStart(2, ' 0'.trim()),
    code: yearCode,
  }
  const dayPair = {
    key: 'day' as const,
    label: '日',
    input: String(result.day),
    code: day,
  }
  // YM (D-0316): 年頭と月を YMコード 1 つにまとめる。1・2 月は前の年として読むので閏の判定が要らない
  if (ym) {
    const w = ymWeekdayOf(result.year, result.month, result.day)
    const prevNote = result.month <= 2 ? '前の年' : ''
    return [
      {
        key: 'ym',
        label: 'YM',
        input: String(w.ymNum),
        code: w.ymCode,
        note: prevNote,
      },
      {
        ...yearPair,
        input: String(w.tail).padStart(2, '0'),
        code: w.tailCode,
        note: prevNote,
      },
      dayPair,
    ]
  }
  return [
    {
      key: 'century',
      label: '年頭',
      input: String(Math.floor(result.year / 100)),
      code: century,
    },
    yearPair,
    {
      key: 'month',
      label: '月',
      input: `${result.month}月`,
      code: month,
      note: leapNote,
    },
    dayPair,
  ]
}

function WeekdayPairs({
  result,
  picks,
  ym,
}: {
  result: WeekdayResult
  picks?: WeekdayPicks
  ym: boolean
}) {
  const pairs = pairsOf(result, ym)
  const total = pairs.reduce((sum, p) => sum + p.code, 0)
  // 自分の答え: 正解は ○、不正解は «×選んだ値»、スキップは «−»
  const verdict = (state: PickState | null) =>
    state ? (
      <span class={'weekday-pair-pick is-' + state.kind}>
        {state.kind === 'ok'
          ? '○'
          : state.kind === 'ng'
            ? `×${state.picked}`
            : '−'}
      </span>
    ) : null
  const stateCls = (state: PickState | null) =>
    state ? ' is-' + state.kind : ''
  const answerState = pickState(picks, 'weekday', result.weekdayJa)
  return (
    <div class="weekday-pairs">
      {pairs.map((p, i) => {
        const state = pickState(picks, p.key, String(p.code))
        return (
          <>
            {i > 0 ? <span class="weekday-pair-op">+</span> : null}
            <div key={p.key} class={'weekday-pair' + stateCls(state)}>
              <span class="weekday-pair-label">{p.label}</span>
              <span class="weekday-pair-in">{p.input}</span>
              <span class="weekday-pair-arrow">↓</span>
              <span class="weekday-pair-code">{p.code}</span>
              <span class="weekday-pair-note">{p.note ?? ''}</span>
              {verdict(state)}
            </div>
          </>
        )
      })}
      <span class="weekday-pair-op">=</span>
      <div class={'weekday-pair is-answer' + stateCls(answerState)}>
        <span class="weekday-pair-label">合計</span>
        <span class="weekday-pair-in">{total}</span>
        <span class="weekday-pair-arrow">↓</span>
        <span class="weekday-pair-code">{result.weekdayJa}</span>
        <span class="weekday-pair-note" />
        {verdict(answerState)}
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
// 世紀は年頭 (年の上 2 桁、15〜25) で引く
const CENTURY_ROWS = Object.entries(CENTURY_CODES).map(([base, code]) => ({
  key: String(Number(base) / 100),
  code,
}))

/** YM の表: その余りの 12 か月 (1・2 月は前の年で引いた値。表と同じ) */
const ymRowsOf = (residue: number) =>
  Array.from({ length: 12 }, (_, i) => ({
    key: String(i + 1),
    code: ymCodeOf(String(ymNumberOf(residue, i + 1)))?.code ?? 0,
  }))

// 解説の分け方 (YM / 年頭・月)。解説を開くたびに戻らないよう端末に残す
const NOTATION_KEY = 'weekday.explainNotation'
// テスト一覧の «分解の答え» (WeekdayTab)。解説でまだ選んでいなければ、これに合わせる
const PARTS_KEY = 'weekdayTest.parts'
const NOTATION_OPTIONS = [
  { id: 'ym', label: 'YM' },
  { id: 'hm', label: '年頭・月' },
] as const
type Notation = (typeof NOTATION_OPTIONS)[number]['id']

/** 既定は YM (D-0316)。«年頭・月» を選んだ端末はそれ */
function storedNotation(): Notation {
  const explain = localStorage.getItem(NOTATION_KEY)
  if (explain === 'ym' || explain === 'hm') return explain
  return localStorage.getItem(PARTS_KEY) === '' ? 'hm' : 'ym'
}

export function WeekdayExplanation({
  result,
  picks,
  ym: forcedYm,
}: {
  result: WeekdayResult
  /** テストの解説: 自分の選んだ値。渡すとコードごとに正誤を出す */
  picks?: WeekdayPicks
  /**
   * 開いたときの分け方。分解のテストは答えた形 (true = YM) で開く。
   * 省略すると端末に残した分け方。どちらでも解説の中で切り替えられる
   */
  ym?: boolean
}) {
  const [notation, setNotation] = useState<Notation>(() =>
    forcedYm === undefined ? storedNotation() : forcedYm ? 'ym' : 'hm'
  )
  const change = (next: Notation) => {
    setNotation(next)
    localStorage.setItem(NOTATION_KEY, next)
  }
  const ym = notation === 'ym'
  // 1・2 月は前の年の年頭で引く (2000/1 → 1999 → 19)
  const residue = residueOf(
    Math.floor(ymYearOf(result.year, result.month) / 100)
  )
  return (
    <div class="weekday-panel">
      <div class="weekday-result-head">
        <div class="weekday-date">{result.input}</div>
        <div class="weekday-answer">{result.weekdayJa}曜日</div>
      </div>
      <Segmented
        ariaLabel="解説の分け方"
        options={NOTATION_OPTIONS}
        value={notation}
        onChange={change}
      />
      <WeekdayPairs result={result} picks={picks} ym={ym} />
      {ym ? (
        <CodeTable
          label={`YM ${residue}`}
          rows={ymRowsOf(residue)}
          on={String(result.month)}
        />
      ) : (
        <>
          <CodeTable label="月" rows={MONTH_ROWS} on={String(result.month)} />
          <CodeTable
            label="年頭"
            rows={CENTURY_ROWS}
            on={String(Math.floor(result.year / 100))}
          />
        </>
      )}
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
