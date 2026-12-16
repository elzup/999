import { h } from 'preact'
import { useMemo, useState } from 'preact/hooks'
import type { NumberEntry } from '../data/schema'
import type { ReadAs } from '../lib/dateKeys'
import type { ImageStoreState } from '../lib/imageStore'
import { isLeapAffected } from '../lib/myCode'
import type { CodeTile } from '../lib/myMap'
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
import { FlatSwitch, useFlatMode } from './FlatSwitch'

// 曜日のコード表のタブ (MYコード D-0298 / YMコード D-0305)。年コードタブと同じ形で、
// 末尾の組 (番号を XYZ と見て up X=コード / down Z=コード / コード 0〜6、D-0300) か数字順で並べる

/** タブごとに違うところ。番号は «先頭 (1〜2 桁) + 2 桁» で、先頭と一の位を組の決め手に見る */
export type WeekCodeSpec = {
  title: string
  sub: string
  /** 数字順の並び */
  list: readonly string[]
  /** 数字順のグリッドの列の数 (番号の下 2 桁の通り数) */
  cols: number
  classify: (num: string) => string
  /** «up/dw なし» の組 (YMコードだけ、D-0315)。あると dock に切り替えが出る */
  flat?: { classify: (num: string) => string; storageKey: string }
  codeOf: (num: string) => { month: number; code: number } | undefined
  /** 詳細の見出し (コードの手前まで) */
  headOf: (num: string) => string
  readAsOf: (num: string) => ReadAs | undefined
  /** 画像のマスの代表①を読む百の位 */
  hundreds: readonly number[]
  buildTiles: (
    numbers: readonly NumberEntry[],
    dates: readonly NumberEntry[],
    overrides: Readonly<Record<string, string>>,
    images: ImageStoreState
  ) => CodeTile[]
  imagesKey: string
  /**
   * 1・2 月の扱いの凡例。無いと MYコードと同じく «閏» を付けて «うるう年は −1»。
   * YMコードは 1・2 月を前の年で引くので閏の印を出さない
   */
  janFebNote?: string
}

type Props = {
  spec: WeekCodeSpec
  numbers: NumberEntry[]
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

const markCls = (isEq: boolean) => (isEq ? ' mark-eq' : '')

/** 番号を 先頭 / 十の位 / 一の位 に分ける (319 → 3・1・9、1015 → 10・1・5) */
const splitNum = (num: string) => ({
  prefix: num.slice(0, -2),
  mid: num.slice(-2, -1),
  last: num.slice(-1),
})

/** 画像のマス。代表①を読むので、画像を出すときだけ (この部品が出たときだけ) 読む */
function ImageTiles({
  spec,
  numbers,
  dates,
  selected,
  onSelect,
  leapCls,
  render,
}: {
  spec: WeekCodeSpec
  numbers: NumberEntry[]
  dates: NumberEntry[]
  selected: string | null
  onSelect: (num: string) => void
  leapCls: (num: string) => string
  render: (renderOne: (num: string) => h.JSX.Element) => h.JSX.Element
}) {
  const { slots, status } = useHundredsRepSlots(spec.hundreds, numbers)
  const images = useImageOverrides()
  const tiles = useMemo(
    () =>
      new Map(
        spec
          .buildTiles(numbers, dates, slots, images)
          .map((tile) => [tile.num, tile])
      ),
    [spec, numbers, dates, slots, images]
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

function WeekCodeTab({ spec, numbers, dates, bookmarks, onToggleBm }: Props) {
  const { selected, select: setSelected, toggle } = useSelection<string>()
  const [viewMode, setViewMode] = useState<ViewMode>('group')
  const [showImages, setShowImages] = useState(
    () => localStorage.getItem(spec.imagesKey) === '1'
  )
  const changeShowImages = (on: boolean) => {
    setShowImages(on)
    localStorage.setItem(spec.imagesKey, on ? '1' : '0')
  }

  const [isFlat, setFlat] = useFlatMode(spec.flat?.storageKey)
  const flat = isFlat ? spec.flat : undefined

  const { codeGroups, groupOrder } = useMemo(() => {
    const groups = groupByEdge(spec.list, flat?.classify ?? spec.classify)
    return {
      codeGroups: toCodeGroups(groups, MY_EDGE),
      groupOrder: groups.flatMap(([, items]) => items),
    }
  }, [spec, flat])

  const entryOf = useMemo(() => {
    const byNum = new Map([...numbers, ...dates].map((e) => [e.num, e]))
    return (num: string) => byNum.get(num) ?? null
  }, [numbers, dates])

  /** うるう年に −1 するマス (1・2 月) に左上の «閏» を付ける (L-2、D-0301) */
  const leapCls = (num: string) => {
    if (spec.janFebNote) return ''
    const code = spec.codeOf(num)
    return code && isLeapAffected(code) ? ' is-leap' : ''
  }

  // 前へ / 次へ は今の並び (数字順 / 末尾) で送る
  const nav = useMemo(() => {
    if (selected === null) return undefined
    const order = viewMode === 'seq' ? spec.list : groupOrder
    return navAround(order, selected, setSelected)
  }, [selected, viewMode, setSelected, spec, groupOrder])

  // 組の決め手の桁 (先頭 / 一の位) がコードと同じなら印。十の位は組にしないので印も付けない。
  // «up/dw なし» では桁で組を決めないので印も付けない
  const mark = (isEq: boolean) => markCls(!flat && isEq)
  const renderCell = (num: string) => {
    const code = spec.codeOf(num)
    if (!code) return <div key={num} />
    const { prefix, mid, last } = splitNum(num)
    return (
      <div
        key={num}
        class={'d3-cell' + leapCls(num) + (selected === num ? ' selected' : '')}
        onClick={() => toggle(num)}
      >
        <span class="d3-prefix">
          <span class={'d3-digit' + mark(Number(prefix) === code.code)}>
            {prefix}
          </span>
          <span class="d3-digit">{mid}</span>
          <span class={'d3-digit' + mark(last === String(code.code))}>
            {last}
          </span>
        </span>
      </div>
    )
  }

  const selectedCode = selected === null ? undefined : spec.codeOf(selected)
  const selectedEntry = selected === null ? null : entryOf(selected)
  const panel =
    selected !== null && selectedCode ? (
      <DetailSheet
        head={{
          id: spec.headOf(selected),
          sub: <span class="d3-head-z">→ {selectedCode.code}</span>,
        }}
        nav={nav}
        onClose={() => setSelected(null)}
      >
        {selectedEntry ? (
          <NumDetailPanel
            d={selectedEntry}
            readAs={spec.readAsOf(selected)}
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
      <div
        class="d3-grid grid-up"
        style={{ '--cols': spec.cols, '--gap': '3px' }}
      >
        {spec.list.map((num) => renderOne(num))}
      </div>
    ) : (
      <CodeGroups groups={codeGroups} renderOne={renderOne} />
    )

  // グリッドは下端 (親指側) から、凡例はその上
  const main = (
    <div class="stack-up" style={{ '--stack-gap': '6px' }}>
      {showImages ? (
        <ImageTiles
          spec={spec}
          numbers={numbers}
          dates={dates}
          selected={selected}
          onSelect={setSelected}
          leapCls={leapCls}
          render={views}
        />
      ) : (
        views(renderCell)
      )}
      <div class="d3-mark-legend">
        {flat ? null : (
          <span>
            <span class="d3-digit mark-eq">桁</span>=コード
          </span>
        )}
        {spec.janFebNote ? (
          <span>{spec.janFebNote}</span>
        ) : (
          <span>
            <span class="my-leap-badge">閏</span> = うるう年は −1
          </span>
        )}
      </div>
    </div>
  )

  const dock = (
    <>
      <DockBar title={spec.title} sub={spec.sub} />
      {spec.flat ? (
        <DockRow>
          <FlatSwitch on={isFlat} onChange={setFlat} />
        </DockRow>
      ) : null}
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

export default WeekCodeTab
