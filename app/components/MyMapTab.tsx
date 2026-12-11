import { h, Fragment } from 'preact'
import { useMemo } from 'preact/hooks'
import type { NumberEntry } from '../data/schema'
import { MY_HEADS, MY_MONTHS, myNumberOf } from '../lib/myCode'
import { MY_HUNDREDS, buildMyTiles, type MyTile } from '../lib/myMap'
import { YEAR_CODE_COLORS } from '../lib/yearMap'
import { useHundredsRepSlots } from '../lib/useRepSlots'
import { useImageOverrides } from '../lib/imagePicker'
import { useSelection } from '../lib/useSelection'
import { MapTileView } from './MapView'
import NumDetailPanel from './NumDetailPanel'
import DetailSheet from './DetailSheet'
import Screen, { DockRow } from './Screen'

// 曜日 › MYマップ (D-0295)。月 1〜12 × 年頭 15〜24 の 120 枚を、年マップと同じく MYコードの色で囲んで並べる。
// 行は月、列は年頭なので、日付の月と年の上 2 桁からそのまま引ける

type Props = {
  numbers: NumberEntry[]
  dates: NumberEntry[]
  bookmarks: Set<string>
  onToggleBm: (key: string) => void
}

function MyMapTab({ numbers, dates, bookmarks, onToggleBm }: Props) {
  const { slots, status, state } = useHundredsRepSlots(MY_HUNDREDS, numbers)
  const images = useImageOverrides()
  const tiles = useMemo(
    () => buildMyTiles(numbers, dates, slots, images),
    [numbers, dates, slots, images]
  )
  const byNum = useMemo(
    () => new Map(tiles.map((tile) => [tile.num, tile])),
    [tiles]
  )
  const order = useMemo(() => tiles.map((tile) => tile.num), [tiles])
  const { selected, toggle, clear, nav } = useSelection(order)
  const sel = selected ? (byNum.get(selected) ?? null) : null

  const tileView = (tile: MyTile) => (
    <div
      key={tile.num}
      class="ymap-unit mymap-unit"
      style={{ '--ymap-c': YEAR_CODE_COLORS[String(tile.code)] }}
    >
      <MapTileView
        tile={{
          xy: tile.num,
          z: String(tile.code),
          num: tile.num,
          slot: tile.slot,
          img: tile.img,
          word: tile.word,
        }}
        selected={selected === tile.num}
        onSelect={() => toggle(tile.num)}
        rep={status[tile.num]}
      />
    </div>
  )

  const main = (
    <div class="mymap" style={{ '--cols': MY_HEADS.length }}>
      <span />
      {MY_HEADS.map((head) => (
        <span key={head} class="mymap-head">
          {head}
        </span>
      ))}
      {MY_MONTHS.map((month) => (
        <Fragment key={month}>
          <span class="mymap-month">{month}月</span>
          {MY_HEADS.map((head) => {
            const tile = byNum.get(String(myNumberOf(month, head)))
            return tile ? tileView(tile) : null
          })}
        </Fragment>
      ))}
    </div>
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
        : '色 = MYコード ・ 絵は代表① (10〜12 月は日付)'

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
