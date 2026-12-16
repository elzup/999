import { h } from 'preact'
import { useMemo, useState } from 'preact/hooks'
import type { Record as TestRecord } from '../data/schema'
import {
  buildTrend,
  timeAxisOf,
  type TimeScale,
  type TrendPoint,
} from '../lib/recordTrend'
import { Segmented } from './Segmented'

// viewBox の寸法。幅いっぱいに縦横比を保って伸ばすので、点 (円) は歪まない
const W = 320
const H = 120
// 左は時間の目盛り、右は正答率の目盛り
const PAD = { left: 30, right: 30, top: 14, bottom: 8 }
const PLOT_W = W - PAD.left - PAD.right
const PLOT_H = H - PAD.top - PAD.bottom
const RATE_MAX = 100
// 棒の幅は 1 回ぶんの間隔に対する割合。隣の棒と離して 1 回ずつに見せる
const BAR_RATIO = 0.6
const BAR_MAX_W = 14

// 時間の軸 (線形 / 対数)。最後に選んだほうを端末に残し、どのテストの推移も同じ軸で開く
const SCALE_KEY = 'trend.timeScale'
const SCALE_OPTIONS = [
  { id: 'linear', label: '線形' },
  { id: 'log', label: '対数' },
] as const
const storedScale = (): TimeScale =>
  localStorage.getItem(SCALE_KEY) === 'log' ? 'log' : 'linear'

const pad2 = (n: number) => String(n).padStart(2, '0')

function formatDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return `${d.getMonth() + 1}/${d.getDate()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

/** 選んだ点 (既定は一番新しい回) の 1 行。チャートの値の読み取りはここで行う */
/** 目盛り・値の秒。1 秒未満 (1 問あたり) は小数 1 桁、それ以外は整数 */
const secondsLabel = (v: number) =>
  v < 10 && !Number.isInteger(v) ? v.toFixed(1) : String(Math.round(v))

function PointInfo({
  point,
  latestLabel,
  perQuestion,
}: {
  point: TrendPoint
  latestLabel: string
  perQuestion: boolean
}) {
  const r = point.record
  return (
    <div class="trend-info">
      <span class="trend-info-tag">
        {point.isLatest ? latestLabel : formatDate(r.date)}
      </span>
      <span class="trend-info-time">
        {perQuestion ? `${secondsLabel(point.time)}秒/問` : `${r.time}秒`}
      </span>
      {perQuestion ? <span class="trend-info-rate">計 {r.time}秒</span> : null}
      <span class="trend-info-score">
        {r.score}/{r.total}
      </span>
      <span class="trend-info-rate">{point.rate}%</span>
    </div>
  )
}

type Props = {
  records: TestRecord[]
  /** 一番新しい点の呼び名。結果画面では «今回» */
  latestLabel?: string
}

/**
 * テストの «直近の推移»。記録 (新しい順) の直近 20 回を、時間の線と正答率の棒で 1 枚に重ねる。
 * 線 = 時間 (左の目盛り)、棒 = 正答率 (右の目盛り)。点を押すとその回の結果を上に出す
 */
function RecordTrendChart({ records, latestLabel = '今回' }: Props) {
  const trend = useMemo(() => buildTrend(records), [records])
  const [picked, setPicked] = useState<number | null>(null)
  const [scale, setScale] = useState<TimeScale>(storedScale)
  const changeScale = (next: TimeScale) => {
    setScale(next)
    localStorage.setItem(SCALE_KEY, next)
  }

  const { points, timeMax, skipped, perQuestion } = trend
  if (points.length < 2) return null

  const step = PLOT_W / Math.max(1, points.length - 1)
  const xOf = (i: number) => PAD.left + i * step
  const axis = timeAxisOf(points, timeMax, scale)
  const yOfTime = (v: number) => PAD.top + PLOT_H - axis.position(v) * PLOT_H
  const yOfRate = (v: number) => PAD.top + PLOT_H - (v / RATE_MAX) * PLOT_H
  const barW = Math.min(BAR_MAX_W, step * BAR_RATIO)
  const line = points
    .map((p, i) => `${i ? 'L' : 'M'}${xOf(i)},${yOfTime(p.time)}`)
    .join(' ')
  const active = picked !== null && points[picked] ? picked : points.length - 1

  return (
    <div class="trend">
      <div class="trend-head">
        <span class="trend-title">直近 {points.length} 回の推移</span>
        <span class="trend-legend">
          <span class="trend-key is-time">
            {perQuestion ? '1 問あたり' : '時間'}
          </span>
          <span class="trend-key is-rate">正答率</span>
        </span>
        <Segmented
          ariaLabel="時間の軸"
          options={SCALE_OPTIONS}
          value={scale}
          onChange={changeScale}
        />
      </div>
      <PointInfo
        point={points[active]}
        latestLabel={latestLabel}
        perQuestion={perQuestion}
      />
      <svg
        class="trend-svg"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`直近 ${points.length} 回の時間と正答率`}
      >
        {/* 罫線は時間の目盛り。正答率は右端に 0 / 50 / 100 の文字だけ */}
        {axis.ticks.map((v, i) => (
          <g key={'t' + v} class="trend-grid">
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={yOfTime(v)}
              y2={yOfTime(v)}
            />
            <text x={PAD.left - 6} y={yOfTime(v)} dy="0.32em" text-anchor="end">
              {secondsLabel(v)}
              {/* 1 問あたりかどうかは凡例で示す。左の余白に «秒/問» は収まらない */}
              {i === axis.ticks.length - 1 ? '秒' : ''}
            </text>
          </g>
        ))}
        {[0, RATE_MAX / 2, RATE_MAX].map((v) => (
          <text
            key={'r' + v}
            class="trend-grid-rate"
            x={W - PAD.right + 6}
            y={yOfRate(v)}
            dy="0.32em"
            text-anchor="start"
          >
            {v}
            {v === RATE_MAX ? '%' : ''}
          </text>
        ))}
        {points.map((p, i) => (
          <rect
            key={'bar' + i}
            class={'trend-bar' + (i === active ? ' is-active' : '')}
            x={xOf(i) - barW / 2}
            y={yOfRate(p.rate)}
            width={barW}
            height={PAD.top + PLOT_H - yOfRate(p.rate)}
          />
        ))}
        <line
          class="trend-cursor"
          x1={xOf(active)}
          x2={xOf(active)}
          y1={PAD.top}
          y2={PAD.top + PLOT_H}
        />
        <path class="trend-line" d={line} />
        {points.map((p, i) => (
          <circle
            key={i}
            class={'trend-dot' + (i === active ? ' is-active' : '')}
            cx={xOf(i)}
            cy={yOfTime(p.time)}
            r={i === active ? 5 : 4}
          />
        ))}
        {/* 押す範囲は点より広く、点ごとの縦の帯にする */}
        {points.map((_, i) => (
          <rect
            key={'hit' + i}
            class="trend-hit"
            x={xOf(i) - step / 2}
            y={0}
            width={step}
            height={H}
            onClick={() => setPicked(i)}
          />
        ))}
      </svg>
      {skipped > 0 ? (
        <div class="trend-note">途中でやめた {skipped} 回は除く</div>
      ) : null}
    </div>
  )
}

export default RecordTrendChart
