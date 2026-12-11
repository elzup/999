import { h, Fragment } from 'preact'
import { useMemo, useState } from 'preact/hooks'
import Screen, { DockRow } from './Screen'
import { Segmented } from './Segmented'
import { loadSubTab, saveSubTab } from '../data/storage'
import {
  GRID_CATEGORIES,
  HEX_CHARS,
  buildOverlapData,
  describeCell,
  membersOf,
  padNumber,
  type OverlapData,
  type ReadingMark,
} from '../lib/overlapMap'
import {
  LAYOUTS,
  LAYOUT_OPTIONS,
  axisLabels,
  edgePath,
  geometryOf,
  markPaths,
  squaresPath,
  tensPath,
  type AxisLabel,
  type Geometry,
  type LayoutId,
} from '../lib/overlapLayout'

// 設定 › 重なり。番号 000〜1299 の格子に 番号・日付・時刻・保管 の範囲と、HEX・カードの読みが当たる番号を重ねる。
// UI は artifact «重なり図をアプリに入れる案» で選んだもの: 置き場所 A-3、並べ方 B-6・B-8・B-9 の切り替え、
// 線と塗り C-1 (細線 + 薄塗り)、HEX はキーの 10 進展開 (B3 = 113、D-0284) + 16×16 の枠と連動 (D-4)、カードは主 + 副 (E-2)。D-0282 / D-0283
// HEX・カードは点でなくマスを箱で塗る (D-0285)。«100 列» は黄金比の縦長マスで横スクロール (D-0286)
// 曜日の Y2MM (月 + 年頭 = MMYy) も範囲として重ねる (D-0287)。DB のカテゴリではなく曜日の定義 (lib/weekday) から作る

const LAYOUT_KEY = 'overlap.layout'

// 時刻は点線にして、日付と重なる所でも 2 本の線を見分けられるようにする
const CATEGORY_STYLE: Record<string, { color: string; dash?: string }> = {
  number: { color: 'var(--ov-number)' },
  date: { color: 'var(--ov-date)' },
  time: { color: 'var(--ov-time)', dash: '3 2' },
  archive: { color: 'var(--ov-archive)' },
}
const styleOf = (code: string) =>
  CATEGORY_STYLE[code] ?? { color: 'var(--text2)' }

const EDGE_COLOR = { date: 'var(--ov-date)', time: 'var(--ov-time)' }

type Layer = {
  code: string
  label: string
  color: string
  dash?: string
  members: number[]
}

/** 枠と薄塗りで描く範囲。DB のカテゴリ (数字の space) の後に曜日の Y2MM */
function layersOf(data: OverlapData): Layer[] {
  return [
    ...GRID_CATEGORIES.map(({ code, label }) => ({
      code,
      label,
      ...styleOf(code),
      members: membersOf(data.cells, code),
    })),
    {
      code: 'mmyy',
      label: 'Y2MM (月 + 年頭)',
      color: 'var(--ov-week)',
      members: [...data.mmyy.keys()],
    },
  ]
}

type Selection = { n: number | null; hexKey: string | null }
const NO_SELECTION: Selection = { n: null, hexKey: null }

function Legend({ layers }: { layers: readonly Layer[] }) {
  return (
    <div class="overlap-legend">
      {layers.map(({ code, label, color, dash }) => {
        return (
          <span key={code}>
            <i
              class={'overlap-swatch' + (dash ? ' is-dashed' : '')}
              style={{ '--sw': color }}
            />
            {label}
          </span>
        )
      })}
      <span>
        <i class="overlap-box is-hex" />
        HEX (10 進)
      </span>
      <span>
        <i class="overlap-box is-card" />
        カード
      </span>
      <span>
        <i class="overlap-box is-card is-sub" />
        カード (副)
      </span>
    </div>
  )
}

/** HEX とカードの印。マスを箱で塗り、両方あるマスは半分ずつ。カードの副は主の無いマスだけ薄く塗る */
function Marks({ geo, data }: { geo: Geometry; data: OverlapData }) {
  const paths = useMemo(
    () => markPaths(geo, data.hexAt, data.cardAt),
    [geo, data]
  )
  return (
    <g>
      <path d={paths.hex} class="overlap-mark is-hex" />
      <path d={paths.cardMain} class="overlap-mark is-card" />
      <path d={paths.cardSub} class="overlap-mark is-card is-sub" />
    </g>
  )
}

function AxisText({ label }: { label: AxisLabel }) {
  return (
    <text
      x={label.x}
      y={label.y}
      text-anchor={label.anchor ?? 'start'}
      class={'overlap-axis' + (label.edge ? ' is-edge' : '')}
      fill={label.edge ? EDGE_COLOR[label.edge] : undefined}
    >
      {label.text}
    </text>
  )
}

type GridProps = {
  geo: Geometry
  data: OverlapData
  layerDefs: readonly Layer[]
  selected: number | null
  hover: number | null
  onHover: (n: number | null) => void
  onPick: (n: number) => void
}

function OverlapGrid({
  geo,
  data,
  layerDefs,
  selected,
  hover,
  onHover,
  onPick,
}: GridProps) {
  const { cw, ch, margin, isScrollX } = geo.layout
  const layers = useMemo(
    () =>
      layerDefs.map((layer) => ({
        ...layer,
        fill: squaresPath(geo, layer.members),
        edge: edgePath(geo, layer.members),
      })),
    [geo, layerDefs]
  )
  const background = useMemo(() => squaresPath(geo), [geo])
  const labels = useMemo(() => axisLabels(geo), [geo])
  // 横スクロールでは行の見出しを左端の固定の列に出すので、図の中には描かない
  const inGrid = isScrollX ? labels.filter((l) => !l.isRowHead) : labels

  const numberOf = (e: MouseEvent) => {
    const svg = e.currentTarget as SVGSVGElement
    const ctm = svg.getScreenCTM()
    if (!ctm) return null
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse())
    return geo.numberAt(p.x, p.y)
  }
  const frame = (n: number, pad: number) => {
    const [left, top] = geo.cornerOf(n)
    return {
      x: left - pad,
      y: top - pad,
      width: cw + pad * 2,
      height: ch + pad * 2,
    }
  }

  const grid = (
    <svg
      class={'overlap-grid' + (isScrollX ? ' is-scroll' : '')}
      viewBox={`0 0 ${geo.width} ${geo.height}`}
      width={isScrollX ? geo.width : undefined}
      height={isScrollX ? geo.height : undefined}
      // 左の余白は固定の見出しの列の下に潜らせる
      style={isScrollX ? { marginLeft: -margin.l } : undefined}
      role="img"
      aria-label="番号の重なり図"
      // 指ではホバーが無いので、マウスのときだけ追う (タップは onClick で選ぶ)
      onPointerMove={(e) => e.pointerType === 'mouse' && onHover(numberOf(e))}
      onPointerLeave={() => onHover(null)}
      onClick={(e) => {
        const n = numberOf(e)
        if (n !== null) onPick(n)
      }}
    >
      <path d={background} class="overlap-cell" />
      {layers.map((layer) => (
        <path
          key={`f-${layer.code}`}
          d={layer.fill}
          fill={layer.color}
          fill-opacity={0.16}
        />
      ))}
      <Marks geo={geo} data={data} />
      {layers.map((layer) => (
        <path
          key={`e-${layer.code}`}
          d={layer.edge}
          fill="none"
          stroke={layer.color}
          stroke-width={0.75}
          stroke-dasharray={layer.dash}
        />
      ))}
      <path d={tensPath(geo)} class="overlap-tens" />
      {inGrid.map((label, i) => (
        <AxisText key={i} label={label} />
      ))}
      {hover !== null ? (
        <rect {...frame(hover, 0)} class="overlap-hover" />
      ) : null}
      {/* 選び直すたびに別の要素にして、Screen が .current を見える所までスクロールさせる */}
      {selected !== null ? (
        <rect
          key={`sel-${selected}`}
          {...frame(selected, 2)}
          rx={2}
          class="overlap-selected current"
        />
      ) : null}
    </svg>
  )
  if (!isScrollX) return grid
  return (
    <div class="overlap-scroll">
      <svg
        class="overlap-rowheads"
        width={margin.l}
        height={geo.height}
        viewBox={`0 0 ${margin.l} ${geo.height}`}
        aria-hidden="true"
      >
        {labels
          .filter((l) => l.isRowHead)
          .map((label, i) => (
            <AxisText key={i} label={label} />
          ))}
      </svg>
      {grid}
    </div>
  )
}

type HexPanelProps = {
  marks: readonly ReadingMark[]
  selection: Selection
  onPick: (mark: ReadingMark) => void
}

/** 16×16 の HEX の枠 (D-4)。押すとそのキーが乗るマスを囲む。選んだマスに乗るキーは縁を光らせる */
function HexPanel({ marks, selection, onPick }: HexPanelProps) {
  const byKey = useMemo(() => new Map(marks.map((m) => [m.label, m])), [marks])
  const classOf = (mark: ReadingMark) =>
    [
      mark.n === null ? 'is-off' : '',
      mark.label === selection.hexKey ? 'is-selected' : '',
      mark.n !== null &&
      mark.n === selection.n &&
      mark.label !== selection.hexKey
        ? 'is-hit'
        : '',
    ]
      .filter(Boolean)
      .join(' ')
  return (
    <div class="overlap-hex" role="group" aria-label="HEX の枠 (10 進)">
      <span />
      {HEX_CHARS.map((c) => (
        <span key={`top-${c}`} class="overlap-hex-head">
          {c}
        </span>
      ))}
      {HEX_CHARS.map((a) => (
        <Fragment key={a}>
          <span class="overlap-hex-head">{a}</span>
          {HEX_CHARS.map((b) => {
            const mark = byKey.get(a + b)
            if (!mark) return null
            return (
              <button
                key={mark.label}
                type="button"
                class={classOf(mark)}
                title={`${mark.label}${mark.kana ? ` ${mark.kana}` : ''} → ${mark.digits ?? '読めない'}`}
                onClick={() => onPick(mark)}
              >
                {mark.label}
              </button>
            )
          })}
        </Fragment>
      ))}
    </div>
  )
}

function Info({
  data,
  n,
  hexMark,
}: {
  data: OverlapData
  n: number | null
  hexMark: ReadingMark | null
}) {
  if (hexMark && hexMark.n === null) {
    return (
      <div class="overlap-info">
        <b>{hexMark.label}</b>
        {hexMark.kana} → {hexMark.digits ?? '読めない'}。格子 (000〜1299) の外
      </div>
    )
  }
  if (n === null) {
    return (
      <div class="overlap-info is-hint">
        マスか HEX の枠をタップすると、その番号の所属が出ます
      </div>
    )
  }
  return (
    <div class="overlap-info">
      <b>{padNumber(n)}</b>
      {describeCell(data, n).join(' ・ ')}
    </div>
  )
}

function OverlapMapTab() {
  const data = useMemo(() => buildOverlapData(), [])
  const layers = useMemo(() => layersOf(data), [data])
  const [layoutId, setLayoutId] = useState<LayoutId>(() =>
    loadSubTab(
      LAYOUT_KEY,
      LAYOUT_OPTIONS.map((o) => o.id),
      'wide'
    )
  )
  const geo = useMemo(() => geometryOf(LAYOUTS[layoutId]), [layoutId])
  const [selection, setSelection] = useState<Selection>(NO_SELECTION)
  const [hover, setHover] = useState<number | null>(null)

  const changeLayout = (id: LayoutId) => {
    saveSubTab(LAYOUT_KEY, id)
    setLayoutId(id)
  }
  const hexMark = data.hex.find((m) => m.label === selection.hexKey) ?? null

  // main は下端から見えるので、図を一番下 (親指側) に置く。HEX の枠 (約 400px) は上へスクロールして使う。
  // 枠で選んだマスは Screen が .current を見える所までスクロールして見せる
  const main = (
    <div class="overlap-view">
      <HexPanel
        marks={data.hex}
        selection={selection}
        onPick={(mark) => setSelection({ n: mark.n, hexKey: mark.label })}
      />
      <Legend layers={layers} />
      <OverlapGrid
        geo={geo}
        data={data}
        layerDefs={layers}
        selected={selection.n}
        hover={hover}
        onHover={setHover}
        onPick={(n) => setSelection({ n, hexKey: null })}
      />
    </div>
  )

  return (
    <Screen
      main={main}
      panel={
        <Info
          data={data}
          n={hover ?? selection.n}
          hexMark={hover === null ? hexMark : null}
        />
      }
      dock={
        <DockRow>
          <span class="dock-row-label">並べ方</span>
          <Segmented
            ariaLabel="並べ方"
            options={LAYOUT_OPTIONS}
            value={layoutId}
            onChange={changeLayout}
          />
        </DockRow>
      }
    />
  )
}

export default OverlapMapTab
