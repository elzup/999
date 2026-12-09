import { h } from 'preact'
import { useMemo, useState } from 'preact/hooks'
import type { NumberEntry } from '../data/schema'
import NumDetailPanel from './NumDetailPanel'
import Screen, { DockBar, DockRow } from './Screen'
import DetailSheet from './DetailSheet'
import { MapTileView } from './MapView'
import CodeGroups, { type CodeGroup } from './CodeGroups'
import { Segmented, type SegOption } from './Segmented'
import { navAround, useSelection } from '../lib/useSelection'
import { tileFromNum } from '../lib/yearMap'
import { useHundredsRepSlots } from '../lib/useRepSlots'

/** 3 桁の番号 → コード 0〜6 の辞書 (下3桁・400 マップ)。絵は 999 の同じ番号の代表① */
export type CodeDict = {
  title: string
  sub: string
  /** 数字順の並び */
  list: string[]
  /** 末尾の並び (下から積む) */
  groups: CodeGroup[]
  codeOf: Record<string, string>
  /** 絵を読む百の位。描くたびに作り直さない定数にする */
  hundreds: readonly number[]
  /** 数字 / 画像 の切り替えを覚えておく localStorage の鍵 */
  imagesKey: string
}

type Props = {
  dict: CodeDict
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

/** 画像のマス。出したときだけ dict の百の位を読む */
function ImageTiles({
  hundreds,
  numbers,
  selected,
  onSelect,
  render,
}: {
  hundreds: readonly number[]
  numbers: NumberEntry[]
  selected: string | null
  onSelect: (num: string) => void
  render: (renderOne: (num: string) => h.JSX.Element) => h.JSX.Element
}) {
  const { slots, status } = useHundredsRepSlots(hundreds, numbers)
  const byNum = useMemo(
    () => new Map(numbers.map((entry) => [entry.num, entry])),
    [numbers]
  )
  return render((num) => {
    // tileFromNum は 0XY 用で下2桁をラベルにするので、3 桁に替える
    const tile = { ...tileFromNum(num, byNum, slots), xy: num }
    return (
      <div key={num} class="d3-img-cell">
        <MapTileView
          tile={tile}
          selected={selected === num}
          onSelect={() => onSelect(num)}
          rep={status[num]}
        />
      </div>
    )
  })
}

function CodeDictTab({ dict, numbers, bookmarks, onToggleBm }: Props) {
  const { selected, select: setSelected, toggle } = useSelection<string>()
  const [viewMode, setViewMode] = useState<ViewMode>('group')
  const [showImages, setShowImages] = useState(
    () => localStorage.getItem(dict.imagesKey) === '1'
  )
  const changeShowImages = (on: boolean) => {
    setShowImages(on)
    localStorage.setItem(dict.imagesKey, on ? '1' : '0')
  }

  const numMap = useMemo(
    () => new Map(numbers.map((entry) => [entry.num, entry])),
    [numbers]
  )
  const groupOrder = useMemo(
    () => dict.groups.flatMap(({ items }) => items),
    [dict]
  )

  // 前へ / 次へ は今の並び (数字順 / 末尾) で送る
  const nav = useMemo(() => {
    if (selected === null) return undefined
    const order = viewMode === 'seq' ? dict.list : groupOrder
    return navAround(order, selected, setSelected, (num) => num)
  }, [selected, viewMode, setSelected, dict, groupOrder])

  const renderCell = (num: string) => (
    <div
      key={num}
      class={'d3-cell' + (selected === num ? ' selected' : '')}
      onClick={() => toggle(num)}
    >
      <span class="d3-prefix">{num}</span>
      <span class="d3-suffix">{dict.codeOf[num]}</span>
    </div>
  )

  const selectedEntry = selected === null ? null : numMap.get(selected)
  const panel =
    selected !== null && selectedEntry ? (
      <DetailSheet
        head={{
          id: selected,
          sub: <span class="d3-head-z">→ {dict.codeOf[selected]}</span>,
        }}
        nav={nav}
        onClose={() => setSelected(null)}
      >
        <NumDetailPanel
          d={selectedEntry}
          bookmarks={bookmarks}
          onToggleBm={onToggleBm}
        />
      </DetailSheet>
    ) : null

  // 数字のセルと画像のマスで同じ並びを使う
  const views = (renderOne: (num: string) => h.JSX.Element) =>
    viewMode === 'seq' ? (
      <div class="d3-grid grid-up" style={{ '--cols': 10, '--gap': '3px' }}>
        {dict.list.map((num) => renderOne(num))}
      </div>
    ) : (
      <CodeGroups groups={dict.groups} renderOne={renderOne} />
    )

  const main = showImages ? (
    <ImageTiles
      hundreds={dict.hundreds}
      numbers={numbers}
      selected={selected}
      onSelect={setSelected}
      render={views}
    />
  ) : (
    views(renderCell)
  )

  const dock = (
    <>
      <DockBar title={dict.title} sub={dict.sub} />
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

export default CodeDictTab
