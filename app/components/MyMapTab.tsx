import { h } from 'preact'
import { useMemo } from 'preact/hooks'
import type { NumberEntry } from '../data/schema'
import {
  MY_HUNDREDS,
  MY_MAP_LAYOUT,
  buildMyMap,
  buildMyTiles,
} from '../lib/myMap'
import { getMapBounds } from '../lib/yearMap'
import { useHundredsRepSlots } from '../lib/useRepSlots'
import { useImageOverrides } from '../lib/imagePicker'
import { useSelection } from '../lib/useSelection'
import { MapGrid } from './MapView'
import NumDetailPanel from './NumDetailPanel'
import DetailSheet from './DetailSheet'
import Screen, { DockRow } from './Screen'

// 曜日 › MYマップ (D-0303)。MYコードの 120 枚を、年マップと同じく末尾の組 (up / down / 0〜6) の
// 区画に並べる。配置はユーザーが決めた M-2 (横 8 × 縦 14、up・0・down は帯)

type Props = {
  numbers: NumberEntry[]
  dates: NumberEntry[]
  bookmarks: Set<string>
  onToggleBm: (key: string) => void
}

const BOUNDS = getMapBounds(MY_MAP_LAYOUT)

function MyMapTab({ numbers, dates, bookmarks, onToggleBm }: Props) {
  const { slots, status, state } = useHundredsRepSlots(MY_HUNDREDS, numbers)
  const images = useImageOverrides()
  const tiles = useMemo(
    () => buildMyTiles(numbers, dates, slots, images),
    [numbers, dates, slots, images]
  )
  const cells = useMemo(() => buildMyMap(tiles), [tiles])
  const byNum = useMemo(
    () => new Map(tiles.map((tile) => [tile.num, tile])),
    [tiles]
  )
  // 前へ / 次へ は番号の並び (月 → 年頭)。地図の上の位置は組ごとにばらばら
  const order = useMemo(() => tiles.map((tile) => tile.num), [tiles])
  const { selected, toggle, clear, nav } = useSelection(order)
  const sel = selected ? (byNum.get(selected) ?? null) : null

  const main = (
    <MapGrid
      cells={cells}
      bounds={BOUNDS}
      selected={selected}
      onSelect={toggle}
      repStatusOf={status}
    />
  )

  // 見出しは «M月 × 年頭 → コード»。カードは 1〜9 月が番号、10〜12 月が日付の辞書
  const panel = sel ? (
    <DetailSheet
      head={{
        id: `${sel.month}月 × ${sel.head}`,
        sub: <span class="d3-head-z">→ {sel.code}</span>,
      }}
      nav={nav}
      onClose={clear}
    >
      {sel.entry ? (
        <NumDetailPanel
          d={sel.entry}
          readAs={sel.month >= 10 ? 'date' : undefined}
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
        : '区画 = MYコードの組 ・ 絵は代表① (10〜12 月は日付)'

  return (
    <Screen
      main={main}
      panel={panel}
      dock={
        sel ? null : (
          <DockRow>
            <span class="dock-row-label ymap-hint">{hint}</span>
          </DockRow>
        )
      }
    />
  )
}

export default MyMapTab
