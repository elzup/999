import { h } from 'preact'
import { useState, useCallback, useEffect, useMemo } from 'preact/hooks'
import type { NumberEntry } from '../data/schema'
import NumDetailPanel from './NumDetailPanel'
import { NumCell } from './Cells'
import { useSelection } from '../lib/useSelection'
import Screen, { DockRow } from './Screen'
import { Segmented } from './Segmented'
import DetailSheet from './DetailSheet'

type Props = {
  numbers: NumberEntry[]
  bookmarks: Set<string>
  onToggleBm: (key: string) => void
}

type FilterMode = 'keypad' | 'rows' | 'pads'
const FILTER_MODES: readonly FilterMode[] = ['keypad', 'rows', 'pads']
type DigitFilter = [string | null, string | null, string | null]

/**
 * 左半分に 1 つだけのテンキー。押した順に 1 桁目 → 2 桁目 → 3 桁目と埋める。
 * 右半分は入っている番号を大きく出す (次に入る桁にカーソル)
 */
function DigitFilterKeypad({
  df,
  onType,
  onBackspace,
  onClear,
}: {
  df: DigitFilter
  onType: (digit: string) => void
  onBackspace: () => void
  onClear: () => void
}) {
  const cursor = df.indexOf(null)
  const key = (label: string, onClick: () => void, cls = '') => (
    <button key={label} class={'df-kp-key' + cls} onClick={onClick}>
      {label}
    </button>
  )
  return (
    <div class="df-keypad">
      <div class="df-kp-grid">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) =>
          key(d, () => onType(d))
        )}
        {key('C', onClear, ' is-sub')}
        {key('0', () => onType('0'))}
        {key('⌫', onBackspace, ' is-sub')}
      </div>
      <div class="df-kp-display">
        {df.map((d, i) => (
          <span
            key={i}
            class={
              'df-kp-slot' +
              (d !== null ? ' is-filled' : '') +
              (i === cursor ? ' is-cursor' : '')
            }
          >
            {d ?? ''}
          </span>
        ))}
      </div>
    </div>
  )
}

// «*» (その桁を外す) は置かない: 選んでいる数字をもう一度押せば外れる。
// その分 0〜9 の幅を広げて押しやすくする
function DigitFilterRows({
  df,
  onTapDigit,
}: {
  df: DigitFilter
  onTapDigit: (pos: number, digit: string) => void
}) {
  return (
    <div class="df-rows">
      {[0, 1, 2].map((pos) => (
        <div key={pos} class="df-row">
          <span class="df-row-label">{pos + 1}</span>
          {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((digit) => (
            <div
              key={digit}
              class={'df-key' + (df[pos] === String(digit) ? ' active' : '')}
              onClick={() => onTapDigit(pos, String(digit))}
            >
              {digit}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

function DigitFilterPads({
  df,
  onTapDigit,
}: {
  df: DigitFilter
  onTapDigit: (pos: number, digit: string) => void
}) {
  return (
    <div class="df-pads">
      {[0, 1, 2].map((pos) => (
        <div key={pos} class="df-pad">
          <div class="df-pad-label">
            {pos + 1}桁目{df[pos] !== null ? ` = ${df[pos]}` : ''}
          </div>
          <div class="df-pad-grid">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((digit) => (
              <div
                key={digit}
                class={
                  'df-pad-key' + (df[pos] === String(digit) ? ' active' : '')
                }
                onClick={() => onTapDigit(pos, String(digit))}
              >
                {digit}
              </div>
            ))}
            <div
              class={'df-pad-key zero' + (df[pos] === '0' ? ' active' : '')}
              onClick={() => onTapDigit(pos, '0')}
            >
              0
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

// 語の編集へ入るとタブが «編集» に切り替わり、この画面は一度消える。
// 閉じて戻るたびに番号の絞り込みを打ち直さずに済むよう覚えておく。
// メモリだけだと、起動直後の新しい版への入れ替え (main.tsx の再読み込み) で消えるので、
// タブを閉じるまで残る sessionStorage にも置く
type Remembered = {
  selected: string | null
  df: DigitFilter
  filterMode: FilterMode
}
// v2: 入力の既定を 1 つのテンキー (keypad) にしたので、前の 3段 を覚えた値は読まない
const REMEMBER_KEY = 'numberTab.filter.v2'
const EMPTY_REMEMBERED: Remembered = {
  selected: null,
  df: [null, null, null],
  filterMode: 'keypad',
}
const isDigitOrNull = (v: unknown) =>
  v === null || (typeof v === 'string' && /^\d$/.test(v))

function loadRemembered(): Remembered {
  try {
    const raw = JSON.parse(sessionStorage.getItem(REMEMBER_KEY) ?? 'null')
    const isValid =
      raw &&
      Array.isArray(raw.df) &&
      raw.df.length === 3 &&
      raw.df.every(isDigitOrNull) &&
      FILTER_MODES.includes(raw.filterMode) &&
      (raw.selected === null || typeof raw.selected === 'string')
    return isValid ? raw : EMPTY_REMEMBERED
  } catch {
    // 読めない (プライベートモード等) ときは絞り込み無しで始めればよい
    return EMPTY_REMEMBERED
  }
}

function saveRemembered(next: Remembered) {
  try {
    sessionStorage.setItem(REMEMBER_KEY, JSON.stringify(next))
  } catch {
    // 書けなくてもメモリには残る (再読み込みで消えるだけ)
  }
}

let remembered: Remembered = loadRemembered()

function NumberTab({ numbers, bookmarks, onToggleBm }: Props) {
  const [df, setDf] = useState<DigitFilter>(remembered.df)
  const [filterMode, setFilterMode] = useState<FilterMode>(
    remembered.filterMode
  )

  const filtered = useMemo(() => {
    if (df[0] === null && df[1] === null && df[2] === null) return numbers
    return numbers.filter((d) => {
      if (df[0] !== null && d.num[0] !== df[0]) return false
      if (df[1] !== null && d.num[1] !== df[1]) return false
      if (df[2] !== null && d.num[2] !== df[2]) return false
      return true
    })
  }, [numbers, df])

  // 前へ / 次へ は画面に出ている順 (絞り込み後) で送る
  const order = useMemo(() => filtered.map((d) => d.num), [filtered])
  const { selected, select, toggle, clear, nav } = useSelection(
    order,
    String,
    remembered.selected
  )

  useEffect(() => {
    remembered = { selected, df, filterMode }
    saveRemembered(remembered)
  }, [selected, df, filterMode])

  const selectedData = useMemo(() => {
    if (selected === null) return null
    return numbers.find((d) => d.num === selected) || null
  }, [numbers, selected])

  // 3 桁そろったら、その番号の詳細をそのまま開く (1 件に絞れたマスを押し直さなくてよい)
  const tapDigitAt = useCallback(
    (pos: number, digit: string) => {
      const next = [...df] as DigitFilter
      next[pos] = df[pos] === digit ? null : digit
      setDf(next)
      const num = next.every((d) => d !== null) ? next.join('') : null
      if (num && numbers.some((d) => d.num === num)) select(num)
      else clear()
    },
    [df, numbers, select, clear]
  )

  // 1 つのテンキー: 空いている最初の桁に入れる。3 桁そろっていたら打ち直し
  const typeDigit = useCallback(
    (digit: string) => {
      const pos = df.indexOf(null)
      if (pos === -1) {
        setDf([digit, null, null])
        clear()
        return
      }
      tapDigitAt(pos, digit)
    },
    [df, tapDigitAt, clear]
  )
  // 最後に入っている桁を消す
  const backspace = useCallback(() => {
    const pos = df.map((d) => d !== null).lastIndexOf(true)
    if (pos === -1) return
    const next = [...df] as DigitFilter
    next[pos] = null
    setDf(next)
    clear()
  }, [df, clear])

  const clearFilter = useCallback(() => {
    setDf([null, null, null])
    clear()
  }, [clear])

  const hasFilter = df[0] !== null || df[1] !== null || df[2] !== null
  const filterLabel = df.map((d) => (d === null ? '_' : d)).join('')

  const panel = selectedData ? (
    <DetailSheet nav={nav} onClose={clear}>
      <NumDetailPanel
        d={selectedData}
        bookmarks={bookmarks}
        onToggleBm={onToggleBm}
      />
    </DetailSheet>
  ) : null

  // 百の位の帯は各組の先頭 (= grid-up で組の下端) に入る
  const main = (
    <div class="num-grid grid-up">
      {filtered.map((d, i) => {
        const hundred = Math.floor(Number(d.num) / 100)
        const prevHundred =
          i > 0 ? Math.floor(Number(filtered[i - 1].num) / 100) : -1
        const band =
          hundred !== prevHundred ? (
            <div class="num-band" key={'b' + hundred}>
              {hundred}00–{hundred}99
            </div>
          ) : null
        return (
          <>
            {band}
            <NumCell
              key={d.num}
              d={d}
              selected={selected === d.num}
              onSelect={() => toggle(d.num)}
            />
          </>
        )
      })}
    </div>
  )

  // フィルターは常時表示。開閉トグルを挟むと、絞り込み中かどうかが
  // 画面から消えて «なぜ件数が減っているのか» が分からなくなる
  const dock = (
    <>
      <DockRow>
        {hasFilter ? (
          <>
            <span class="dock-row-label">
              <span class="nt-filter-label">{filterLabel}</span>{' '}
              {filtered.length}件
            </span>
            <button class="np-filter-clear" onClick={clearFilter}>
              C
            </button>
          </>
        ) : (
          <span class="dock-row-label">番号を選択</span>
        )}
        <Segmented
          ariaLabel="絞り込みの入力"
          options={[
            { id: 'keypad', label: 'キー' },
            { id: 'rows', label: '3段' },
            { id: 'pads', label: 'テンキー' },
          ]}
          value={filterMode}
          onChange={setFilterMode}
        />
      </DockRow>
      {filterMode === 'keypad' ? (
        <DigitFilterKeypad
          df={df}
          onType={typeDigit}
          onBackspace={backspace}
          onClear={clearFilter}
        />
      ) : filterMode === 'rows' ? (
        <DigitFilterRows df={df} onTapDigit={tapDigitAt} />
      ) : (
        <DigitFilterPads df={df} onTapDigit={tapDigitAt} />
      )}
    </>
  )

  return <Screen main={main} panel={panel} dock={dock} />
}

export default NumberTab
