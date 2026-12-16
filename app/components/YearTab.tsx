import { h } from 'preact'
import type { TestViewProps } from './SlideTestGroup'
import { useState, useCallback, useMemo, useEffect, useRef } from 'preact/hooks'
import type { NumberEntry, YearItem } from '../data/schema'
import type { Record } from '../data/schema'
import { YEAR_DATA, DIGIT_COLORS, XY_TO_Z } from '../data/constants'
import { vibrate } from '../lib/haptics'

type EraId =
  | 'all'
  | 'bc'
  | 'bc500'
  | 'e0'
  | 'e500'
  | 'e1000'
  | 'e1500'
  | 'e1800'
  | 'e1900'
  | 'e2000'

const ERAS: { id: EraId; label: string; from: number; to: number }[] = [
  { id: 'all', label: '全て', from: -Infinity, to: Infinity },
  { id: 'bc', label: '〜-500', from: -Infinity, to: -500 },
  { id: 'bc500', label: '-500〜0', from: -500, to: 0 },
  { id: 'e0', label: '0〜500', from: 0, to: 500 },
  { id: 'e500', label: '500〜1000', from: 500, to: 1000 },
  { id: 'e1000', label: '1000〜1500', from: 1000, to: 1500 },
  { id: 'e1500', label: '1500〜1800', from: 1500, to: 1800 },
  { id: 'e1800', label: '1800〜1900', from: 1800, to: 1900 },
  { id: 'e1900', label: '1900〜2000', from: 1900, to: 2000 },
  { id: 'e2000', label: '2000〜', from: 2000, to: Infinity },
]

function filterByEra(era: EraId): YearItem[] {
  const found = ERAS.find((e) => e.id === era)
  if (!found || era === 'all')
    return [...YEAR_DATA].sort((a, b) => Number(a.year) - Number(b.year))
  return YEAR_DATA.filter((item) => {
    const y = Number(item.year)
    return y >= found.from && y < found.to
  }).sort((a, b) => Number(a.year) - Number(b.year))
}
import { loadYearRecords, saveYearRecords } from '../data/storage'
import NumDetailPanel from './NumDetailPanel'
import RecordPanel from './RecordPanel'
import ReviewPanel from './ReviewPanel'
import TestFeatureList from './TestFeatureList'
import TestNavBar, { FinishPanel } from './TestNavBar'
import MarkButton from './MarkButton'
import { useReviewMarks, applyMarks } from '../lib/reviewMarks'
import Numpad from './Numpad'
import Screen, { DockBar, DockRow, QuitButton } from './Screen'
import type { ReviewItem } from './ReviewPanel'
import { navAround, useSelection } from '../lib/useSelection'
import DetailSheet from './DetailSheet'

type Props = TestViewProps & {
  numbers: NumberEntry[]
  bookmarks: Set<string>
  onToggleBm: (key: string) => void
}

type CheckResult = {
  no: number
  input: string
  xyz: string
  correct: boolean
}
type Mode = 'view' | 'check'

/** Extract XYZ (last 3 digits) from a year string */
function getXYZ(year: string): string {
  return year.length >= 4 ? year.slice(-3) : year.padStart(3, '0')
}

/** Extract C prefix (thousands digit) from a year string */
function getC(year: string): string {
  return year.length >= 4 ? year.slice(0, -3) : ''
}

/** 現在位置から次の未回答問題の index を返す。全て回答済みなら -1 */
function findNextIdx(
  items: YearItem[],
  current: number,
  answeredNos: Set<number>
): number {
  for (let i = 1; i <= items.length; i++) {
    const idx = (current + i) % items.length
    if (!answeredNos.has(items[idx].no)) return idx
  }
  return -1
}

function YearCheckRow({
  item,
  result,
  isCurrent,
  inputDigits,
  onSelect,
}: {
  item: { no: number; year: string; event: string; desc: string }
  result: CheckResult | undefined
  isCurrent: boolean
  inputDigits: string[]
  onSelect: () => void
}) {
  const xyz = getXYZ(item.year)
  const c = getC(item.year)
  const xyzDigits = xyz.split('')
  const cls =
    'year-row' +
    (result ? (result.correct ? ' correct' : ' wrong') : '') +
    (isCurrent ? ' current' : '')

  return (
    <div class={cls} onClick={result ? undefined : onSelect}>
      <span class="yr-no">{item.no}</span>
      {result ? (
        <>
          <span class="yr-c">{c}</span>
          <span
            class="yr-xyz"
            style={{
              color: result.correct ? 'var(--accent)' : '#f87171',
            }}
          >
            {result.correct ? xyz : result.input || 'パス'}
          </span>
          {!result.correct ? (
            <span style={{ fontSize: '12px', color: 'var(--text2)' }}>
              {xyz}
            </span>
          ) : null}
        </>
      ) : isCurrent ? (
        <>
          <span class="yr-c">{c}</span>
          <div class="year-input">
            {xyzDigits.map((_, di) => {
              const filled = di < inputDigits.length
              const isCursor = di === inputDigits.length
              const cls2 =
                'yr-digit' +
                (filled ? ' filled' : '') +
                (isCursor ? ' cursor' : '') +
                (!filled && !isCursor ? ' empty' : '')
              return (
                <div key={di} class={cls2}>
                  {filled ? inputDigits[di] : isCursor ? '_' : '\u00b7'}
                </div>
              )
            })}
          </div>
        </>
      ) : (
        <>
          <span class="yr-c">{c}</span>
          <span class="yr-xyz hidden">{'\u00b7\u00b7\u00b7'}</span>
        </>
      )}
      <span class="yr-event">{item.event}</span>
    </div>
  )
}

function YearViewRow({
  item,
  idx,
  selected,
  onSelect,
}: {
  item: { no: number; year: string; event: string; desc: string }
  idx: number
  selected: boolean
  onSelect: () => void
}) {
  const c = getC(item.year)
  const xyz = getXYZ(item.year)
  const xy = xyz.slice(0, 2)
  const z = XY_TO_Z[xy]
  return (
    <div class={'year-row' + (selected ? ' selected' : '')} onClick={onSelect}>
      <span class="yr-no">{item.no}</span>
      <span class="yr-year">
        <span class="yr-c">{c}</span>
        <span class="yr-xyz">{xyz}</span>
      </span>
      <span
        class="yr-mod"
        style={{ color: z !== undefined ? DIGIT_COLORS[Number(z)] : undefined }}
      >
        {z ?? '?'}
      </span>
      <span class="yr-event">
        {item.event}
        <span class="yr-desc">{item.desc}</span>
      </span>
    </div>
  )
}

/** 振り返り行の label と同じ文字列。印はこれで問題を識別する */
const yearLabel = (item: YearItem) => `${item.year} ${item.event}`

// bookmarks / onToggleBm は NumDetailPanel が NumberContext から取るので使わない
function YearTab({ numbers, view = 'main', slide }: Props) {
  const { selected, select: setSelected } = useSelection<number>()
  const [mode, setMode] = useState<Mode>('view')
  const [eraFilter, setEraFilter] = useState<EraId>('all')
  const [checkItems, setCheckItems] = useState<YearItem[]>([])
  const [checkIdx, setCheckIdx] = useState(0)
  const [inputDigits, setInputDigits] = useState<string[]>([])
  const [results, setResults] = useState<CheckResult[]>([])
  const [startTime, setStartTime] = useState<number | null>(null)
  const [records, setRecords] = useState<Record[]>(loadYearRecords)
  const [showRecords, setShowRecords] = useState(false)
  const [reviewItems, setReviewItems] = useState<ReviewItem[] | null>(null)
  const [reviewMeta, setReviewMeta] = useState({ score: 0, total: 0, time: 0 })
  const [elapsed, setElapsed] = useState(0)
  const timerRef = useRef<number | null>(null)
  const marks = useReviewMarks()
  // 全問答えた時刻 (0 は回答中)。結果へは飛ばず «結果を見る» を待つ
  const [finishedAt, setFinishedAt] = useState(0)

  useEffect(() => {
    if (mode === 'check' && !finishedAt) {
      timerRef.current = window.setInterval(() => {
        setElapsed(startTime ? Math.round((Date.now() - startTime) / 1000) : 0)
      }, 1000)
    }
    return () => {
      if (timerRef.current !== null) {
        clearInterval(timerRef.current)
        timerRef.current = null
      }
    }
  }, [mode, startTime, finishedAt])

  const deleteRecord = useCallback(
    (idx: number) => {
      const newRecords = records.filter((_, i) => i !== idx)
      setRecords(newRecords)
      saveYearRecords(newRecords)
    },
    [records]
  )

  const clearRecords = useCallback(() => {
    setRecords([])
    saveYearRecords([])
  }, [])

  const startCheck = useCallback(
    (era: EraId) => {
      const items = filterByEra(era)
      if (items.length === 0) return
      setCheckItems(items)
      setMode('check')
      setCheckIdx(0)
      setInputDigits([])
      setResults([])
      setStartTime(Date.now())
      setElapsed(0)
      setFinishedAt(0)
      setSelected(null)
      marks.reset()
    },
    [marks.reset]
  )

  const endCheck = useCallback(
    (finalResults?: CheckResult[]) => {
      const used = finalResults ?? results
      const el = startTime
        ? Math.round(((finishedAt || Date.now()) - startTime) / 1000)
        : 0
      const correctCount = used.filter((r) => r.correct).length
      const record = {
        date: new Date().toISOString(),
        score: correctCount,
        total: used.length,
        time: el,
      }
      const newRecords = [record, ...records].slice(0, 50)
      setRecords(newRecords)
      saveYearRecords(newRecords)

      // Build review items
      const items: ReviewItem[] = used.map((r) => {
        const item = checkItems.find((ci) => ci.no === r.no)
        return {
          label: item ? yearLabel(item) : `#${r.no}`,
          correct: r.correct,
          userAnswer: r.correct ? undefined : r.input || 'パス',
          rightAnswer: r.xyz,
          num: r.xyz,
        }
      })
      setReviewItems(applyMarks(items, marks.marks))
      setReviewMeta({ score: correctCount, total: used.length, time: el })

      setMode('view')
    },
    [startTime, results, records, checkItems, marks.marks, finishedAt]
  )

  // 結果を確定し、次の未回答問題へ進む。全問答えたら «結果を見る» 待ちで止める
  const commitAndAdvance = useCallback(
    (newResults: CheckResult[]) => {
      setResults(newResults)
      setInputDigits([])
      const answeredNos = new Set(newResults.map((r) => r.no))
      const nextIdx =
        newResults.length >= checkItems.length
          ? -1
          : findNextIdx(checkItems, checkIdx, answeredNos)
      if (nextIdx === -1) {
        const now = Date.now()
        setFinishedAt(now)
        setElapsed(startTime ? Math.round((now - startTime) / 1000) : 0)
        return
      }
      setCheckIdx(nextIdx)
    },
    [checkItems, checkIdx, startTime]
  )

  const tapDigit = useCallback(
    (digit: number) => {
      if (mode !== 'check') return
      vibrate()
      const item = checkItems[checkIdx]
      if (!item) return
      const xyz = getXYZ(item.year)
      const newInput = [...inputDigits, String(digit)]
      setInputDigits(newInput)

      if (newInput.length >= 3) {
        const inputStr = newInput.join('')
        commitAndAdvance([
          ...results,
          { no: item.no, input: inputStr, xyz, correct: inputStr === xyz },
        ])
      }
    },
    [mode, checkItems, checkIdx, inputDigits, results, commitAndAdvance]
  )

  // この問題を諦める（パス）。不正解として記録し次へ進む
  const skipQuestion = useCallback(() => {
    if (mode !== 'check') return
    const item = checkItems[checkIdx]
    if (!item) return
    vibrate()
    commitAndAdvance([
      ...results,
      { no: item.no, input: '', xyz: getXYZ(item.year), correct: false },
    ])
  }, [mode, checkItems, checkIdx, results, commitAndAdvance])

  const tapBackspace = useCallback(() => {
    if (mode !== 'check') return
    if (inputDigits.length === 0) return
    vibrate()
    setInputDigits(inputDigits.slice(0, -1))
  }, [mode, inputDigits])

  // 1問戻って回答し直す: 直前に確定した問題の結果を取り消して入力位置を戻す
  const prevQuestion = useCallback(() => {
    if (mode !== 'check') return
    if (results.length === 0) return
    vibrate()
    const last = results[results.length - 1]
    const idx = checkItems.findIndex((ci) => ci.no === last.no)
    setFinishedAt(0)
    setResults(results.slice(0, -1))
    setInputDigits([])
    if (idx >= 0) setCheckIdx(idx)
  }, [mode, results, checkItems])

  const selectCheckItem = useCallback(
    (idx: number) => {
      if (mode !== 'check') return
      const item = checkItems[idx]
      if (!item) return
      if (results.some((r) => r.no === item.no)) return
      setCheckIdx(idx)
      setInputDigits([])
    },
    [mode, checkItems, results]
  )

  // 前へ / 次へ は今の絞り込み (時代) で出ている順に送る
  const nav = useMemo(() => {
    if (selected === null) return undefined
    const order = filterByEra(eraFilter).map((item) => YEAR_DATA.indexOf(item))
    return navAround(order, selected, setSelected, (idx) =>
      String(YEAR_DATA[idx].year)
    )
  }, [selected, eraFilter, setSelected])

  const selectedNums = useMemo(() => {
    if (selected === null || !numbers) return null
    const item = YEAR_DATA[selected]
    const xyz = getXYZ(item.year)
    const entry = numbers.find((d) => d.num === xyz)
    return entry ? [entry] : null
  }, [selected, numbers])

  const lastRecord = records.length > 0 ? records[0] : null
  const bestRecord =
    records.length > 0
      ? records.reduce(
          (best, r) => (r.score > best.score ? r : best),
          records[0]
        )
      : null

  const isTest = mode !== 'view'
  const currentItem = checkItems[checkIdx]

  // 一覧は 1 件目を下端 (親指側) に置き上へ積む
  const main = (
    <div class="year-list stack-up">
      {mode === 'check'
        ? checkItems.map((item, idx) => {
            const result = results.find((r) => r.no === item.no)
            const isCurrent = !finishedAt && idx === checkIdx
            return (
              <YearCheckRow
                key={idx}
                item={item}
                result={result}
                isCurrent={isCurrent}
                inputDigits={inputDigits}
                onSelect={() => selectCheckItem(idx)}
              />
            )
          })
        : filterByEra(eraFilter).map((item) => {
            const idx = YEAR_DATA.indexOf(item)
            return (
              <YearViewRow
                key={item.no}
                item={item}
                idx={idx}
                selected={selected === idx}
                onSelect={() => setSelected(selected === idx ? null : idx)}
              />
            )
          })}
    </div>
  )

  // 年号 1 件 = 番号カード 1 枚 (全体と同じ形)
  const panel =
    mode === 'view' && view === 'main' && selectedNums ? (
      <DetailSheet nav={nav} onClose={() => setSelected(null)}>
        {selectedNums.map((d) => (
          <NumDetailPanel key={d.num} d={d} />
        ))}
      </DetailSheet>
    ) : null

  const eraButton = (era: (typeof ERAS)[number]) => {
    const count =
      era.id === 'all' ? YEAR_DATA.length : filterByEra(era.id).length
    return (
      <button
        key={era.id}
        class={'filter-btn era-btn' + (eraFilter === era.id ? ' active' : '')}
        onClick={() => setEraFilter(era.id)}
      >
        {era.label}
        <span class="era-count">{count}</span>
      </button>
    )
  }

  const dock = isTest ? (
    <>
      <DockBar title="年号記憶" sub={`${checkItems.length}問`}>
        <span class="dock-progress">
          {elapsed}秒 {checkIdx + 1}/{checkItems.length}{' '}
          {results.filter((r) => r.correct).length}正解
        </span>
        {currentItem ? (
          <MarkButton
            on={marks.marks.has(yearLabel(currentItem))}
            onToggle={() => marks.toggle(yearLabel(currentItem))}
          />
        ) : null}
        <QuitButton onClick={() => endCheck()} />
      </DockBar>
      {finishedAt ? (
        <>
          <TestNavBar onPrev={prevQuestion} />
          <FinishPanel
            score={results.filter((r) => r.correct).length}
            total={results.length}
            onShow={() => endCheck()}
          />
        </>
      ) : (
        <Numpad
          colored
          onTapDigit={tapDigit}
          onBackspace={tapBackspace}
          backspaceDisabled={inputDigits.length === 0}
          header={
            <TestNavBar
              onPrev={prevQuestion}
              prevDisabled={results.length === 0}
              onSkip={skipQuestion}
            />
          }
        />
      )}
    </>
  ) : (
    <>
      <DockBar
        title="年号記憶"
        sub={
          <>
            {YEAR_DATA.length}問 (XYZ 3桁)
            {lastRecord ? (
              <span class="dock-rec">
                前回:
                <b>
                  {lastRecord.score}/{lastRecord.total}
                </b>
                {bestRecord ? (
                  <>
                    {' '}
                    最高:
                    <b class="is-best">
                      {bestRecord.score}/{bestRecord.total}
                    </b>
                  </>
                ) : null}
              </span>
            ) : null}
          </>
        }
      />
      {/* 10 区分を 1 段に詰めると押せない幅になるので 5 個ずつ 2 段 */}
      <DockRow>{ERAS.slice(0, 5).map(eraButton)}</DockRow>
      <DockRow>{ERAS.slice(5).map(eraButton)}</DockRow>
      {/* 時代の絞り込みは本体では一覧、テストでは出題の範囲。テストは数字タブと同じくテストサブタブにだけ */}
      {view === 'test' ? (
        <>
          <TestFeatureList
            features={[
              {
                id: 'year-check',
                title: 'XYZ 3桁テスト',
                inputMethod: 'number',
                onStart: () => startCheck(eraFilter),
                hasRecords: records.length > 0,
                onShowRecords: () => setShowRecords(true),
              },
            ]}
          />
          {slide}
        </>
      ) : null}
    </>
  )

  return (
    <>
      <Screen
        isTest={isTest}
        main={view === 'test' && !isTest ? null : main}
        panel={panel}
        dock={dock}
      />
      {showRecords ? (
        <RecordPanel
          title="年号"
          records={records}
          onDelete={deleteRecord}
          onClear={clearRecords}
          onClose={() => setShowRecords(false)}
        />
      ) : null}
      {reviewItems ? (
        <ReviewPanel
          title="年号"
          history={records}
          score={reviewMeta.score}
          total={reviewMeta.total}
          time={reviewMeta.time}
          items={reviewItems}
          onClose={() => setReviewItems(null)}
        />
      ) : null}
    </>
  )
}

export default YearTab
