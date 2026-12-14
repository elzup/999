import { h } from 'preact'
import { useMemo, useState } from 'preact/hooks'
import type { NumberEntry } from '../data/schema'
import type { ReadAs } from '../lib/dateKeys'
import type { ImageStoreState } from '../lib/imageStore'
import type { CodeTile } from '../lib/myMap'
import {
  getMapBounds,
  type LayoutCell,
  type RenderedCell,
} from '../lib/yearMap'
import { useHundredsRepSlots } from '../lib/useRepSlots'
import { useImageOverrides } from '../lib/imagePicker'
import { useSelection } from '../lib/useSelection'
import { MapGrid, SubRepSwitch } from './MapView'
import { useSubRepMode, withAllReps } from '../lib/subRep'
import NumDetailPanel from './NumDetailPanel'
import DetailSheet from './DetailSheet'
import Screen, { DockRow } from './Screen'
import { Segmented, type SegOption } from './Segmented'

// 曜日のコード表の地図 (MYマップ D-0303 / YMマップ D-0305)。年マップと同じく末尾の組
// (up / down / 0〜6) の区画に並べる

/** タブごとに違うところ */
export type WeekMapSpec = {
  layout: LayoutCell[]
  /** 代表①を読む百の位 */
  hundreds: readonly number[]
  buildTiles: (
    numbers: readonly NumberEntry[],
    dates: readonly NumberEntry[],
    overrides: Readonly<Record<string, string>>,
    images: ImageStoreState
  ) => CodeTile[]
  buildMap: (tiles: readonly CodeTile[]) => RenderedCell[]
  /** 詳細の見出し (コードの手前まで) */
  headOf: (num: string) => string
  readAsOf: (num: string) => ReadAs | undefined
  /** 読み込みが済んだときの dock の一言 */
  hint: string
  /** «up/dw なし» の配置 (YMマップだけ、D-0313)。あると dock に切り替えが出る */
  flat?: {
    layout: LayoutCell[]
    buildMap: (tiles: readonly CodeTile[]) => RenderedCell[]
    /** 切り替えを端末に残す localStorage のキー */
    storageKey: string
  }
}

const EDGE_OPTIONS: SegOption<'edge' | 'flat'>[] = [
  { id: 'edge', label: 'up/dw あり' },
  { id: 'flat', label: 'なし' },
]

/** «up/dw あり / なし»。端末に残す (キーが無い地図は常に «あり») */
function useFlatMode(
  key: string | undefined
): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() =>
    key ? localStorage.getItem(key) === '1' : false
  )
  const change = (next: boolean) => {
    setOn(next)
    if (key) localStorage.setItem(key, next ? '1' : '0')
  }
  return [on, change]
}

type Props = {
  spec: WeekMapSpec
  numbers: NumberEntry[]
  dates: NumberEntry[]
  bookmarks: Set<string>
  onToggleBm: (key: string) => void
}

function WeekMapTab({ spec, numbers, dates, bookmarks, onToggleBm }: Props) {
  const { slots, restSlots, status, state } = useHundredsRepSlots(
    spec.hundreds,
    numbers
  )
  const [withSub, setWithSub] = useSubRepMode()
  const [isFlat, setFlat] = useFlatMode(spec.flat?.storageKey)
  const flat = isFlat ? spec.flat : undefined
  const layout = flat ? flat.layout : spec.layout
  const images = useImageOverrides()
  const tiles = useMemo(
    () => spec.buildTiles(numbers, dates, slots, images),
    [spec, numbers, dates, slots, images]
  )
  const entries = useMemo(
    () => new Map([...numbers, ...dates].map((entry) => [entry.num, entry])),
    [numbers, dates]
  )
  const cells = useMemo(() => {
    const base = flat ? flat.buildMap(tiles) : spec.buildMap(tiles)
    return withSub ? withAllReps(base, entries, restSlots, images) : base
  }, [spec, flat, tiles, withSub, entries, restSlots, images])
  const bounds = useMemo(() => getMapBounds(layout), [layout])
  const byNum = useMemo(
    () => new Map(tiles.map((tile) => [tile.num, tile])),
    [tiles]
  )
  // 前へ / 次へ は番号の並び。地図の上の位置は組ごとにばらばら
  const order = useMemo(() => tiles.map((tile) => tile.num), [tiles])
  const { selected, toggle, clear, nav } = useSelection(order)
  const sel = selected ? (byNum.get(selected) ?? null) : null

  const main = (
    <MapGrid
      cells={cells}
      bounds={bounds}
      selected={selected}
      onSelect={toggle}
      repStatusOf={status}
    />
  )

  const panel = sel ? (
    <DetailSheet
      head={{
        id: spec.headOf(sel.num),
        sub: <span class="d3-head-z">→ {sel.code}</span>,
      }}
      nav={nav}
      onClose={clear}
    >
      {sel.entry ? (
        <NumDetailPanel
          d={sel.entry}
          readAs={spec.readAsOf(sel.num)}
          bookmarks={bookmarks}
          onToggleBm={onToggleBm}
        />
      ) : (
        <div class="mymap-empty">{sel.num} は辞書にまだありません</div>
      )}
    </DetailSheet>
  ) : null

  const hint =
    state === 'loading'
      ? '代表を読み込み中…'
      : state === 'error'
        ? '代表を読めないので人の 1 番手で表示中'
        : spec.hint

  return (
    <Screen
      main={main}
      panel={panel}
      dock={
        sel ? null : (
          <>
            <DockRow>
              <span class="dock-row-label ymap-hint">{hint}</span>
            </DockRow>
            {spec.flat ? (
              <DockRow>
                <Segmented
                  ariaLabel="組"
                  options={EDGE_OPTIONS}
                  value={isFlat ? 'flat' : 'edge'}
                  onChange={(id) => setFlat(id === 'flat')}
                />
              </DockRow>
            ) : null}
            <DockRow>
              <SubRepSwitch on={withSub} onChange={setWithSub} />
            </DockRow>
          </>
        )
      }
    />
  )
}

export default WeekMapTab
