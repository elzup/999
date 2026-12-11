import { h } from 'preact'
import { useMemo, useState } from 'preact/hooks'
import type { NumberEntry } from '../data/schema'
import { MY_LIST, classifyMy, isLeapAffected, myCodeOf } from '../lib/myCode'
import { MY_HUNDREDS, buildMyTiles } from '../lib/myMap'
import { groupByEdge } from '../lib/yearMap'
import { useHundredsRepSlots } from '../lib/useRepSlots'
import { useImageOverrides } from '../lib/imagePicker'
import { navAround, useSelection } from '../lib/useSelection'
import NumDetailPanel from './NumDetailPanel'
import DetailSheet from './DetailSheet'
import Screen, { DockBar, DockRow } from './Screen'
import { MapTileView } from './MapView'
import CodeGroups, { MY_EDGE, toCodeGroups } from './CodeGroups'
import { Segmented, type SegOption } from './Segmented'

// 曜日 › MYコード (D-0298)。年コードタブと同じ形で、月 × 年頭 15〜24 の 120 個を
// 末尾の組 (番号を XYZ と見て up X=コード / down Z=コード / コード 0〜6、D-0300) か数字順で並べる

type Props = {
  numbers: NumberEntry[]
  /** 10〜12 月の日付の辞書 (1015〜1224 の詳細と絵) */
  dates: NumberEntry[]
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

const MY_GROUPS = groupByEdge(MY_LIST, classifyMy)
const CODE_GROUPS = toCodeGroups(MY_GROUPS, MY_EDGE)
const GROUP_ORDER = MY_GROUPS.flatMap(([, items]) => items)

const IMAGES_KEY = 'myCodeTab.images'

const markCls = (isEq: boolean) => (isEq ? ' mark-eq' : '')

/** うるう年に −1 するマス (1・2 月) に左上の «閏» を付ける (L-2、D-0301) */
const leapCls = (num: string) => {
  const my = myCodeOf(num)
  return my && isLeapAffected(my) ? ' is-leap' : ''
}

/** 画像のマス。1〜9 月は番号の代表①を読むので、画像を出すときだけ (この部品が出たときだけ) 読む */
function ImageTiles({
  numbers,
  dates,
  selected,
  onSelect,
  render,
}: {
  numbers: NumberEntry[]
  dates: NumberEntry[]
  selected: string | null
  onSelect: (num: string) => void
  render: (renderOne: (num: string) => h.JSX.Element) => h.JSX.Element
}) {
  const { slots, status } = useHundredsRepSlots(MY_HUNDREDS, numbers)
  const images = useImageOverrides()
  const tiles = useMemo(
    () =>
      new Map(
        buildMyTiles(numbers, dates, slots, images).map((tile) => [
          tile.num,
          tile,
        ])
      ),
    [numbers, dates, slots, images]
  )
  return render((num) => {
    const tile = tiles.get(num)
    return (
      <div key={num} class={'d3-img-cell' + leapCls(num)}>
        <MapTileView
          tile={{
            xy: num,
            z: String(tile?.code ?? ''),
            num,
            slot: tile?.slot ?? null,
            img: tile?.img,
            word: tile?.word,
          }}
          selected={selected === num}
          onSelect={() => onSelect(num)}
          rep={status[num]}
        />
      </div>
    )
  })
}

function MyCodeTab({ numbers, dates, bookmarks, onToggleBm }: Props) {
  const { selected, select: setSelected, toggle } = useSelection<string>()
  const [viewMode, setViewMode] = useState<ViewMode>('group')
  const [showImages, setShowImages] = useState(
    () => localStorage.getItem(IMAGES_KEY) === '1'
  )
  const changeShowImages = (on: boolean) => {
    setShowImages(on)
    localStorage.setItem(IMAGES_KEY, on ? '1' : '0')
  }

  const entryOf = useMemo(() => {
    const byNum = new Map([...numbers, ...dates].map((e) => [e.num, e]))
    return (num: string) => byNum.get(num) ?? null
  }, [numbers, dates])

  // 前へ / 次へ は今の並び (数字順 / 末尾) で送る
  const nav = useMemo(() => {
    if (selected === null) return undefined
    const order = viewMode === 'seq' ? MY_LIST : GROUP_ORDER
    return navAround(order, selected, setSelected)
  }, [selected, viewMode, setSelected])

  // 組の決め手の桁 (X = 月 / Z = 一の位) がコードと同じなら印。真ん中の桁は組にしないので印も付けない
  const renderCell = (num: string) => {
    const my = myCodeOf(num)
    if (!my) return <div key={num} />
    const code = String(my.code)
    const [x, y] = String(my.head)
    return (
      <div
        key={num}
        class={'d3-cell' + leapCls(num) + (selected === num ? ' selected' : '')}
        onClick={() => toggle(num)}
      >
        <span class="d3-prefix">
          <span class={'d3-digit' + markCls(my.month === my.code)}>
            {my.month}
          </span>
          <span class="d3-digit">{x}</span>
          <span class={'d3-digit' + markCls(y === code)}>{y}</span>
        </span>
      </div>
    )
  }

  const selectedMy = selected === null ? undefined : myCodeOf(selected)
  const selectedEntry = selected === null ? null : entryOf(selected)
  // 見出しは «M月 × 年頭 → コード»。カードは 1〜9 月が番号、10〜12 月が日付の辞書
  const panel =
    selected !== null && selectedMy ? (
      <DetailSheet
        head={{
          id: `${selectedMy.month}月 × ${selectedMy.head}`,
          sub: <span class="d3-head-z">→ {selectedMy.code}</span>,
        }}
        nav={nav}
        onClose={() => setSelected(null)}
      >
        {selectedEntry ? (
          <NumDetailPanel
            d={selectedEntry}
            readAs={selectedMy.month >= 10 ? 'date' : undefined}
            bookmarks={bookmarks}
            onToggleBm={onToggleBm}
          />
        ) : (
          <div class="mymap-empty">{selected} は辞書にまだありません</div>
        )}
      </DetailSheet>
    ) : null

  // 数字のセルと画像のマスで同じ並びを使う
  const views = (renderOne: (num: string) => h.JSX.Element) =>
    viewMode === 'seq' ? (
      <div class="d3-grid grid-up" style={{ '--cols': 10, '--gap': '3px' }}>
        {MY_LIST.map((num) => renderOne(num))}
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
          dates={dates}
          selected={selected}
          onSelect={setSelected}
          render={views}
        />
      ) : (
        views(renderCell)
      )}
      <div class="d3-mark-legend">
        <span>
          <span class="d3-digit mark-eq">桁</span>=コード
        </span>
        <span>
          <span class="my-leap-badge">閏</span> = うるう年は −1
        </span>
      </div>
    </div>
  )

  const dock = (
    <>
      <DockBar title="MYコード" sub="月 × 年頭 → 1桁 (120)" />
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

export default MyCodeTab
