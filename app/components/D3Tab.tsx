import { h } from 'preact'
import { useState, useCallback, useMemo } from 'preact/hooks'
import type { NumberEntry } from '../data/schema'
import { DIGIT_COLORS, D3_LIST } from '../data/constants'
import { loadD3Records } from '../data/storage'
import NumDetailPanel from './NumDetailPanel'
import Screen, { DockBar, DockRow } from './Screen'
import { getLastD3Answers } from './D3CheckTest'
import { navAround, useSelection } from '../lib/useSelection'
import DetailSheet from './DetailSheet'
import { classifyXY, tileFromNum, type GroupKey } from '../lib/yearMap'
import { useRepSlots } from '../lib/useRepSlots'
import { MapTileView } from './MapView'

type Props = {
  numbers: NumberEntry[]
  bookmarks: Set<string>
  onToggleBm: (key: string) => void
}

type RevealState = Record<string, boolean>
type ViewMode = 'seq' | 'group'

// 末尾グループ。X=Z の up と Y=Z の down を先に抜き、残りを Z (0-6) で分ける (年マップと同じ分け方)。
// 桁を見れば答えの出る up / down がペアに混ざると、覚える組が崩れるため。
// stack-up で下から積むので、down を最下段・up を最上段にすると年マップの上下と揃う
const GROUP_ORDER = ['down', '0', '1', '2', '3', '4', '5', '6', 'up']
const Z_GROUPS: [GroupKey, string[]][] = (() => {
  const map: Record<GroupKey, string[]> = {}
  for (const xyz of D3_LIST) {
    const group = classifyXY(xyz.slice(0, 2))
    ;(map[group] ??= []).push(xyz)
  }
  return GROUP_ORDER.filter((group) => map[group]).map((group) => [
    group,
    map[group],
  ])
})()

// up / down の箱の色は年マップの帯と同じ
const EDGE: Record<string, { rule: string; color: string }> = {
  up: { rule: 'X=Z', color: '#e5e7eb' },
  down: { rule: 'Y=Z', color: '#6b7280' },
}

// core kana for digits 0-6
const Z_KANA: Record<string, string> = {
  '0': 'ん',
  '1': 'い',
  '2': 'に',
  '3': 'さ',
  '4': 'し',
  '5': 'こ',
  '6': 'ろ',
}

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
  const byNum = useMemo(
    () => new Map(numbers.map((entry) => [entry.num, entry])),
    [numbers]
  )
  return render((xyz) => {
    const tile = tileFromNum('0' + xyz.slice(0, 2), byNum, slots)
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

function D3Tab({ numbers, bookmarks, onToggleBm }: Props) {
  const [revealed, setRevealed] = useState<RevealState>({})
  const { selected, select: setSelected } = useSelection<string>()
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

  const toggleReveal = useCallback((xyz: string) => {
    setRevealed((prev) => ({ ...prev, [xyz]: !prev[xyz] }))
    setSelected(xyz)
  }, [])

  const revealAll = useCallback(() => {
    const next: RevealState = {}
    for (const xyz of D3_LIST) {
      next[xyz] = true
    }
    setRevealed(next)
  }, [])

  const hideAll = useCallback(() => {
    setRevealed({})
    setSelected(null)
  }, [])

  // 前へ / 次へ は今の並び (順番 / 末尾グループ) で送る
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
    const isRevealed = !!revealed[xyz]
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
          (isRevealed ? ' revealed' : '') +
          (lastAns ? (lastAns.correct ? ' last-correct' : ' last-wrong') : '')
        }
        onClick={() => toggleReveal(xyz)}
      >
        <span class="d3-prefix">
          <span class={'d3-digit' + xCls}>{xyz[0]}</span>
          <span class={'d3-digit' + yCls}>{xyz[1]}</span>
        </span>
        <span class={'d3-suffix' + (isRevealed ? '' : ' hidden')}>
          {isRevealed ? z : '?'}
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
      <div class="stack-up" style={{ '--stack-gap': '8px' }}>
        {Z_GROUPS.map(([group, items]) => {
          const pairs: string[][] = []
          for (let i = 0; i < items.length; i += 2) {
            pairs.push(items.slice(i, i + 2))
          }
          const edge = EDGE[group]
          return (
            <section
              key={group}
              class="d3-z-section stack-up"
              style={{
                '--c': edge?.color ?? DIGIT_COLORS[Number(group)],
                '--stack-gap': '6px',
              }}
            >
              <div class="d3-z-label">
                <span style={{ color: 'var(--c)' }}>{group}</span>
                <span style={{ color: 'var(--text2)', marginLeft: '4px' }}>
                  {edge?.rule ?? Z_KANA[group]}
                </span>
                <span
                  style={{
                    color: 'var(--text2)',
                    marginLeft: '4px',
                    fontSize: '11px',
                  }}
                >
                  ({items.length})
                </span>
              </div>
              <div class="d3-pairs">
                {pairs.map((pair, pi) => (
                  <div key={pi} class="d3-pair">
                    {renderOne(pair[0])}
                    {pair[1] ? (
                      <>
                        <div class="d3-pair-sep" />
                        {renderOne(pair[1])}
                      </>
                    ) : null}
                  </div>
                ))}
              </div>
            </section>
          )
        })}
      </div>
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
        <button
          class={'d2-mode-btn' + (viewMode === 'group' ? ' active' : '')}
          onClick={() => setViewMode('group')}
        >
          末尾グループ
        </button>
        <button
          class={'d2-mode-btn' + (viewMode === 'seq' ? ' active' : '')}
          onClick={() => setViewMode('seq')}
        >
          数字順
        </button>
        <button
          class={'d2-mode-btn' + (showImages ? ' active' : '')}
          onClick={() => changeShowImages(!showImages)}
        >
          画像
        </button>
        <button class="d2-mode-btn" onClick={revealAll}>
          全表示
        </button>
        <button class="d2-mode-btn" onClick={hideAll}>
          全隠す
        </button>
      </DockRow>
    </>
  )

  return <Screen main={main} panel={panel} dock={dock} />
}

export default D3Tab
