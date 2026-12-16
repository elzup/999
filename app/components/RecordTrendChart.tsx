import { h } from 'preact'
import { useMemo, useState } from 'preact/hooks'
import type { Record as TestRecord } from '../data/schema'
import { buildTrend, type TrendPoint } from '../lib/recordTrend'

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

const pad2 = (n: number) => String(n).padStart(2, '0')

function formatDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return `${d.getMonth() + 1}/${d.getDate()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

/** 選んだ点 (既定は一番新しい回) の 1 行。チャートの値の読み取りはここで行う */
function PointInfo({
  point,
  latestLabel,
}: {
  point: TrendPoint
  latestLabel: string
}) {
  const r = point.record
  return (
    <div class="trend-info">
      <span class="trend-info-tag">
        {point.isLatest ? latestLabel : formatDate(r.date)}
      </span>
      <span class="trend-info-time">{r.time}秒</span>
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

  const { points, timeMax, skipped } = trend
  if (points.length < 2) return null

  const step = PLOT_W / Math.max(1, points.length - 1)
  const xOf = (i: number) => PAD.left + i * step
  const yOfTime = (v: number) => PAD.top + PLOT_H - (v / timeMax) * PLOT_H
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
          <span class="trend-key is-time">時間</span>
          <span class="trend-key is-rate">正答率</span>
        </span>
      </div>
      <PointInfo point={points[active]} latestLabel={latestLabel} />
      <svg
        class="trend-svg"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`直近 ${points.length} 回の時間と正答率`}
      >
        {[0, 0.5, 1].map((f) => (
          <g key={f} class="trend-grid">
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={yOfTime(timeMax * f)}
              y2={yOfTime(timeMax * f)}
            />
            <text
              x={PAD.left - 6}
              y={yOfTime(timeMax * f)}
              dy="0.32em"
              text-anchor="end"
            >
              {Math.round(timeMax * f)}
              {f === 1 ? '秒' : ''}
            </text>
            <text
              class="is-rate"
              x={W - PAD.right + 6}
              y={yOfRate(RATE_MAX * f)}
              dy="0.32em"
              text-anchor="start"
            >
              {RATE_MAX * f}
              {f === 1 ? '%' : ''}
            </text>
          </g>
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
