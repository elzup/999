import { h } from 'preact'
import { useState, useMemo } from 'preact/hooks'
import type { NumberEntry } from '../data/schema'
import { D3_LIST } from '../data/constants'
import { loadD3Records } from '../data/storage'
import NumDetailPanel from './NumDetailPanel'
import Screen, { DockBar, DockRow } from './Screen'
import { getLastD3Answers } from './D3CheckTest'
import { navAround, useSelection } from '../lib/useSelection'
import DetailSheet from './DetailSheet'
import { classifyXY, groupByEdge, tileFromNum } from '../lib/yearMap'
import { useRepSlots } from '../lib/useRepSlots'
import { useImageOverrides } from '../lib/imagePicker'
import { MapTileView } from './MapView'
import CodeGroups, { toCodeGroups } from './CodeGroups'
import { Segmented, type SegOption } from './Segmented'

type Props = {
  numbers: NumberEntry[]
  bookmarks: Set<string>
  onToggleBm: (key: string) => void
}

type ViewMode = 'seq' | 'group'

const VIEW_OPTIONS: SegOption<ViewMode>[] = [
  { id: 'group', label: '末尾' },
  { id: 'seq', label: '数字順' },
]
const SHOW_OPTIONS: SegOption<'digit' | 'image'>[] = [
  { id: 'digit', label: '数字' },
  { id: 'image', label: '画像' },
]

// 末尾グループ (年マップと同じ分け方)
const Z_GROUPS = groupByEdge(D3_LIST, (xyz) => classifyXY(xyz.slice(0, 2)))
const CODE_GROUPS = toCodeGroups(Z_GROUPS)

// 桁 d が末尾コード z と一致するときのマーク
function markCls(d: number, z: number): string {
  return d === z ? ' mark-eq' : ''
}

const IMAGES_KEY = 'd3Tab.images'

/**
 * 画像のマス。絵は年マップと同じ 0XY の代表①。
 * 代表①は 000〜099 の番号を読むので、画像を出すときだけ (この部品が出たときだけ) 読む
 */
function ImageTiles({
  numbers,
  selected,
  onSelect,
  render,
}: {
  numbers: NumberEntry[]
  selected: string | null
  onSelect: (xyz: string) => void
  render: (renderOne: (xyz: string) => h.JSX.Element) => h.JSX.Element
}) {
  const { slots, status } = useRepSlots(0, numbers)
  const images = useImageOverrides()
  const byNum = useMemo(
    () => new Map(numbers.map((entry) => [entry.num, entry])),
    [numbers]
  )
  return render((xyz) => {
    const tile = tileFromNum('0' + xyz.slice(0, 2), byNum, slots, images)
    return (
      <div key={xyz} class="d3-img-cell">
        <MapTileView
          tile={tile}
          selected={selected === xyz}
          onSelect={() => onSelect(xyz)}
          rep={status[tile.num]}
        />
      </div>
    )
  })
}

/**
 * 年コードテストの結果を末尾グループで見せる (年コード一覧の «末尾» と同じ並び・画像のマス)。
 * 間違えた番号 (0XY) 以外は透過の黒で覆い、タイルを押すと結果の一覧と同じ詳細を開く
 */
export function YearResultGroups({
  numbers,
  wrong,
  onOpen,
}: {
  numbers: NumberEntry[]
  wrong: ReadonlySet<string>
  onOpen: (num: string) => void
}) {
  const { slots } = useRepSlots(0, numbers)
  const images = useImageOverrides()
  const byNum = useMemo(
    () => new Map(numbers.map((entry) => [entry.num, entry])),
    [numbers]
  )
  return (
    <CodeGroups
      groups={CODE_GROUPS}
      renderOne={(xyz) => {
        const tile = tileFromNum('0' + xyz.slice(0, 2), byNum, slots, images)
        return (
          <div key={xyz} class="d3-img-cell">
            <MapTileView
              tile={tile}
              selected={false}
              onSelect={() => onOpen(tile.num)}
              dimmed={!wrong.has(tile.num)}
            />
          </div>
        )
      }}
    />
  )
}

function D3Tab({ numbers, bookmarks, onToggleBm }: Props) {
  const { selected, select: setSelected, toggle } = useSelection<string>()
  const [viewMode, setViewMode] = useState<ViewMode>('group')
  const [showImages, setShowImages] = useState(
    () => localStorage.getItem(IMAGES_KEY) === '1'
  )
  const changeShowImages = (on: boolean) => {
    setShowImages(on)
    localStorage.setItem(IMAGES_KEY, on ? '1' : '0')
  }
  // 記録はテストタブで付ける。ここでは前回・最高を見出しに出すだけ
  const [records] = useState(loadD3Records)
  const [lastAnswers] = useState(getLastD3Answers)

  const numMap = useMemo(() => {
    const m = new Map<string, NumberEntry>()
    for (const n of numbers) {
      m.set(n.num, n)
    }
    return m
  }, [numbers])

  // 前へ / 次へ は今の並び (数字順 / 末尾) で送る
  const nav = useMemo(() => {
    if (selected === null) return undefined
    const order =
      viewMode === 'seq' ? D3_LIST : Z_GROUPS.flatMap(([, items]) => items)
    return navAround(order, selected, setSelected, (xyz) => xyz.slice(0, 2))
  }, [selected, viewMode, setSelected])

  const selectedPrefixEntry = useMemo(() => {
    if (selected === null) return null
    const prefix = '0' + selected.slice(0, 2)
    return numMap.get(prefix) ?? null
  }, [selected, numMap])

  const lastRecord = records.length > 0 ? records[0] : null
  const bestRecord =
    records.length > 0
      ? records.reduce(
          (best, r) => (r.score > best.score ? r : best),
          records[0]
        )
      : null

  const renderCell = (xyz: string) => {
    const xy = xyz.slice(0, 2)
    const z = xyz[2]
    const isSelected = selected === xyz
    const lastAns = lastAnswers.get(xy)
    const zn = Number(z)
    const xCls = markCls(Number(xyz[0]), zn)
    const yCls = markCls(Number(xyz[1]), zn)
    return (
      <div
        key={xyz}
        class={
          'd3-cell' +
          (isSelected ? ' selected' : '') +
          (lastAns ? (lastAns.correct ? ' last-correct' : ' last-wrong') : '')
        }
        onClick={() => toggle(xyz)}
      >
        {/* コード Z は出さない (組の見出しと詳細の «→ Z» で見る、D-0294) */}
        <span class="d3-prefix">
          <span class={'d3-digit' + xCls}>{xyz[0]}</span>
          <span class={'d3-digit' + yCls}>{xyz[1]}</span>
        </span>
      </div>
    )
  }

  const recordSummary = lastRecord ? (
    <>
      {lastRecord ? (
        <>
          {' '}
          前回:
          <span style={{ color: 'var(--accent)' }}>
            {lastRecord.score}/{lastRecord.total}
          </span>
        </>
      ) : null}
      {bestRecord ? (
        <>
          {' '}
          最高:
          <span style={{ color: 'var(--warn)' }}>
            {bestRecord.score}/{bestRecord.total}
          </span>
        </>
      ) : null}
    </>
  ) : null

  // 見出しは «XY → Z» (年コードの答え)。カードは XY の 0XY 番
  const panel =
    selected !== null && selectedPrefixEntry ? (
      <DetailSheet
        head={{
          id: selected.slice(0, 2),
          sub: <span class="d3-head-z">→ {selected[2]}</span>,
        }}
        nav={nav}
        onClose={() => setSelected(null)}
      >
        <NumDetailPanel
          d={selectedPrefixEntry}
          bookmarks={bookmarks}
          onToggleBm={onToggleBm}
        />
      </DetailSheet>
    ) : null

  // 数字のセルと画像のマスで同じ並びを使う
  const views = (renderOne: (xyz: string) => h.JSX.Element) =>
    viewMode === 'seq' ? (
      <div class="d3-grid grid-up" style={{ '--cols': 10, '--gap': '3px' }}>
        {D3_LIST.map((xyz) => renderOne(xyz))}
      </div>
    ) : (
      <CodeGroups groups={CODE_GROUPS} renderOne={renderOne} />
    )

  // グリッドは下端 (親指側) から、凡例はその上
  const main = (
    <div class="stack-up" style={{ '--stack-gap': '6px' }}>
      {showImages ? (
        <ImageTiles
          numbers={numbers}
          selected={selected}
          onSelect={setSelected}
          render={views}
        />
      ) : (
        views(renderCell)
      )}
      <div class="d3-mark-legend">
        <span>
          <span class="d3-digit mark-eq">桁</span>=Z
        </span>
      </div>
    </div>
  )

  const dock = (
    <>
      <DockBar title="年コード" sub={<>2桁→1桁 (100問){recordSummary}</>} />
      <DockRow>
        <Segmented
          ariaLabel="並び"
          options={VIEW_OPTIONS}
          value={viewMode}
          onChange={setViewMode}
        />
        <Segmented
          ariaLabel="表示"
          options={SHOW_OPTIONS}
          value={showImages ? 'image' : 'digit'}
          onChange={(id) => changeShowImages(id === 'image')}
        />
      </DockRow>
    </>
  )

  return <Screen main={main} panel={panel} dock={dock} />
}

export default D3Tab
