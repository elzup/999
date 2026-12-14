import { h } from 'preact'
import { useMemo } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import type { NumberEntry } from '../data/schema'
import {
  buildUnits,
  type MapUnit,
  type MapTile,
  type RenderedCell,
} from '../lib/yearMap'
import type { Slot } from '../lib/choice'
import { useRepSlots } from '../lib/useRepSlots'
import { useImageOverrides } from '../lib/imagePicker'
import type { ImageStoreState } from '../lib/imageStore'
import { REP_STATUS_LABEL, type RepStatus } from '../lib/numberDetail'
import NumDetailPanel from './NumDetailPanel'
import Screen, { DockRow } from './Screen'
import { useSelection } from '../lib/useSelection'
import DetailSheet from './DetailSheet'
import { wordImage } from '../lib/wordImage'
import { useSubRepMode, withAllReps } from '../lib/subRep'
import { Segmented, type SegOption } from './Segmented'

export type MapBounds = {
  minX: number
  minY: number
  cols: number
  rows: number
}
export type BuildResult = { cells: RenderedCell[]; bounds: MapBounds }

type Props = {
  numbers: NumberEntry[]
  bookmarks: Set<string>
  onToggleBm: (key: string) => void
  /** 代表① (num → スロット) を受けて cells/bounds を組み立てる (代表が読めたら再構築) */
  build: (
    repSlots: Record<string, Slot>,
    images: ImageStoreState
  ) => BuildResult
  /** 代表①を読む百の位 (年マップは 0) */
  hundred: number
  hint?: string
  /** dock の最下段 (サブタブの直上) に差し込む追加コントロール (マップ切替など) */
  controls?: ComponentChildren
  /** 詳細の «編集»。省略時は NumberContext (今のタブに重ねて開く) */
}

const GROUP_LABEL: Record<string, string> = { up: 'up', down: 'down' }

export const SUB_REP_OPTIONS: SegOption<'one' | 'both'>[] = [
  { id: 'one', label: '代表①' },
  { id: 'both', label: '代表全部' },
]

/** «代表① / ①②» の切り替え (R-1)。地図どうしで共有する */
export function SubRepSwitch({
  on,
  onChange,
}: {
  on: boolean
  onChange: (on: boolean) => void
}) {
  return (
    <Segmented
      ariaLabel="絵"
      options={SUB_REP_OPTIONS}
      value={on ? 'both' : 'one'}
      onChange={(id) => onChange(id === 'both')}
    />
  )
}

export function MapTileView({
  tile,
  selected,
  onSelect,
  rep,
  dimmed,
}: {
  tile: MapTile
  selected: boolean
  onSelect: () => void
  /** 代表の確定状態。確定していないタイルだけ右上に印を付ける */
  rep?: RepStatus
  /** 透過の黒で覆う (テスト結果のマップで、間違えていないタイル) */
  dimmed?: boolean
}) {
  const rest = tile.rest ?? []
  const words = [tile.word, ...rest.map((r) => r.word)]
    .filter(Boolean)
    .join(' / ')
  return (
    <button
      class={
        'ymap-tile' +
        (rest.length > 0 ? ' split' : '') +
        (selected ? ' sel' : '') +
        (dimmed ? ' is-dimmed' : '')
      }
      title={`${tile.xy} → ${tile.num}${words ? ' ' + words : ''}${
        rep && rep !== 'confirmed' ? ' (' + REP_STATUS_LABEL[rep] + ')' : ''
      }`}
      style={rest.length > 0 ? { '--reps': rest.length + 1 } : undefined}
      onClick={onSelect}
    >
      {rep && rep !== 'confirmed' ? (
        <span class={'ymap-tile-rep ' + rep} aria-hidden="true" />
      ) : null}
      <TileImage img={tile.img} word={tile.word} />
      {/* 代表②以降 (D-0314): ① の下に縦に並べる。同じ peg の絵は白い枠でまとめる */}
      {rest.map((r, i) => (
        <TileImage key={i} img={r.img} word={r.word} isSub />
      ))}
      <span class="ymap-tile-num">{tile.xy}</span>
    </button>
  )
}

function TileImage({
  img,
  word,
  isSub = false,
}: {
  img?: string
  word?: string
  isSub?: boolean
}) {
  return img ? (
    <img
      class={'ymap-tile-img' + (isSub ? ' is-sub' : '')}
      loading="lazy"
      {...wordImage(img, 48, word)}
      alt=""
    />
  ) : (
    <span class={'ymap-tile-noimg' + (isSub ? ' is-sub' : '')} />
  )
}

/**
 * 2 次元のマップの本体 (タイル・帯・ラベル)。下から上へは並べ替えない (位置そのものが意味を持つ)。
 * 年マップの画面とテスト結果のマップで使う
 */
export function MapGrid({
  cells,
  bounds,
  selected,
  onSelect,
  repStatusOf,
  dim,
}: {
  cells: RenderedCell[]
  bounds: MapBounds
  selected: string | null
  onSelect: (num: string) => void
  repStatusOf?: Record<string, RepStatus>
  /** true のタイルを透過の黒で覆う */
  dim?: (num: string) => boolean
}) {
  const units = useMemo(() => buildUnits(cells), [cells])
  return (
    <div
      class="ymap-grid"
      style={{
        gridTemplateColumns: `repeat(${bounds.cols}, 1fr)`,
        gridTemplateRows: `repeat(${bounds.rows}, 1fr)`,
        aspectRatio: `${bounds.cols} / ${bounds.rows}`,
      }}
    >
      {units.map((unit: MapUnit) => (
        <div
          key={unit.key}
          class={'ymap-unit' + (unit.tile ? '' : ' empty')}
          style={{
            gridColumn: `${unit.gx - bounds.minX + 1} / span 1`,
            gridRow: `${unit.gy - bounds.minY + 1} / span 1`,
            '--ymap-c': unit.color,
            borderTopWidth: unit.borders.top ? '2.5px' : '0',
            borderRightWidth: unit.borders.right ? '2.5px' : '0',
            borderBottomWidth: unit.borders.bottom ? '2.5px' : '0',
            borderLeftWidth: unit.borders.left ? '2.5px' : '0',
          }}
        >
          {unit.tile ? (
            <MapTileView
              tile={unit.tile}
              selected={selected === unit.tile.num}
              onSelect={() => unit.tile && onSelect(unit.tile.num)}
              rep={repStatusOf?.[unit.tile.num]}
              dimmed={dim?.(unit.tile.num)}
            />
          ) : null}
        </div>
      ))}
      {/* 帯 (up / down): 矩形いっぱいに member を等幅で 1 列に並べ、外周だけ枠を描く */}
      {cells
        .filter((cell) => cell.strip)
        .map((cell) => (
          <div
            key={`strip-${cell.label}`}
            class="ymap-strip"
            style={{
              gridColumn: `${cell.x - bounds.minX + 1} / span ${cell.w}`,
              gridRow: `${cell.y - bounds.minY + 1} / span ${cell.h}`,
              gridTemplateColumns: `repeat(${Math.max(cell.tiles.length, 1)}, minmax(0, 1fr))`,
              '--ymap-c': cell.color,
            }}
          >
            {cell.tiles.map((tile) => (
              <div key={tile.num} class="ymap-strip-slot">
                <MapTileView
                  tile={tile}
                  selected={selected === tile.num}
                  onSelect={() => onSelect(tile.num)}
                  rep={repStatusOf?.[tile.num]}
                  dimmed={dim?.(tile.num)}
                />
              </div>
            ))}
          </div>
        ))}
      {cells.map((cell, i) => (
        <div
          key={`label-${i}`}
          class="ymap-cell-label-wrap"
          style={{
            gridColumn: `${cell.x - bounds.minX + 1} / span ${cell.w}`,
            gridRow: `${cell.y - bounds.minY + 1} / span ${cell.h}`,
            '--ymap-c': cell.color,
          }}
        >
          <span class="ymap-cell-label">
            {GROUP_LABEL[cell.group] ?? cell.group}
          </span>
        </div>
      ))}
    </div>
  )
}

function MapView({
  numbers,
  bookmarks,
  onToggleBm,
  build,
  hint,
  controls,
  hundred,
}: Props) {
  const {
    slots: repSlots,
    restSlots,
    status: repStatusOf,
    state: repState,
  } = useRepSlots(hundred, numbers)
  const [withSub, setWithSub] = useSubRepMode()
  const byNum = useMemo(
    () => new Map(numbers.map((entry) => [entry.num, entry])),
    [numbers]
  )
  // 選び直した絵 (ストア) が入ったら組み直す
  const images = useImageOverrides()
  const { cells: baseCells, bounds } = useMemo(
    () => build(repSlots, images),
    [build, repSlots, images]
  )
  const cells = useMemo(
    () =>
      withSub ? withAllReps(baseCells, byNum, restSlots, images) : baseCells,
    [withSub, baseCells, byNum, restSlots, images]
  )

  // 前へ / 次へ は番号順 (マップ上の位置はばらばらなので、番号で隣へ送る)
  const order = useMemo(
    () =>
      cells
        .flatMap((c) => c.tiles)
        .map((t) => t.num)
        .sort(),
    [cells]
  )
  const { selected: sel, toggle, clear, nav } = useSelection(order)

  const selEntry = useMemo(
    () => (sel ? (numbers.find((n) => n.num === sel) ?? null) : null),
    [sel, numbers]
  )

  // 詳細は «全体» と同じ枠とカード。タイルの絵は代表①なので、変えたいときは «編集» で
  const panel = selEntry ? (
    <DetailSheet nav={nav} onClose={clear}>
      <NumDetailPanel
        d={selEntry}
        bookmarks={bookmarks}
        onToggleBm={onToggleBm}
      />
    </DetailSheet>
  ) : null

  const repNote =
    repState === 'loading'
      ? '代表を読み込み中…'
      : repState === 'error'
        ? '代表を読めないので人の 1 番手で表示中'
        : null

  // 代表が確定していない番号の数 (タイル右上の印と同じ)
  const unconfirmed = order.filter(
    (num) => repStatusOf[num] && repStatusOf[num] !== 'confirmed'
  ).length

  const dock = (
    <>
      {selEntry ? null : (
        <DockRow>
          <span class="dock-row-label ymap-hint">
            {repNote ?? hint ?? '数字をタップで詳細 ・ 絵は代表①'}
          </span>
          {repState === 'ready' ? (
            <span class="ymap-rep-count">
              {unconfirmed > 0 ? (
                <>
                  <span class="ymap-rep-dot" /> 未確定 {unconfirmed}
                </>
              ) : (
                '代表すべて確定'
              )}
            </span>
          ) : null}
        </DockRow>
      )}
      {selEntry ? null : (
        <DockRow>
          <SubRepSwitch on={withSub} onChange={setWithSub} />
        </DockRow>
      )}
      {controls}
    </>
  )

  const main = (
    <MapGrid
      cells={cells}
      bounds={bounds}
      selected={sel}
      onSelect={toggle}
      repStatusOf={repStatusOf}
    />
  )

  return <Screen main={main} panel={panel} dock={dock} />
}

export default MapView
