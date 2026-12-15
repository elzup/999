import { h } from 'preact'
import { useMemo, useState } from 'preact/hooks'
import type { Record as TestRecord } from '../data/schema'
import {
  buildTrend,
  rateOf,
  type TrendMetric,
  type TrendPoint,
} from '../lib/recordTrend'
import { Segmented } from './Segmented'

// viewBox の寸法。幅いっぱいに縦横比を保って伸ばすので、点 (円) は歪まない
const W = 320
const H = 112
const PAD = { left: 30, right: 14, top: 14, bottom: 8 }
const PLOT_W = W - PAD.left - PAD.right
const PLOT_H = H - PAD.top - PAD.bottom

const METRIC_OPTIONS = [
  { id: 'rate', label: '正答率' },
  { id: 'time', label: '時間' },
] as const

const unitOf = (metric: TrendMetric) => (metric === 'rate' ? '%' : '秒')

const pad2 = (n: number) => String(n).padStart(2, '0')

function formatDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return `${d.getMonth() + 1}/${d.getDate()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

/** 選んだ点 (既定は今回) の 1 行。チャートの値の読み取りはここで行う */
function PointInfo({ point }: { point: TrendPoint }) {
  const r = point.record
  return (
    <div class="trend-info">
      <span class="trend-info-tag">
        {point.isLatest ? '今回' : formatDate(r.date)}
      </span>
      <span class="trend-info-score">
        {r.score}/{r.total}
      </span>
      <span>{rateOf(r)}%</span>
      <span>{r.time}秒</span>
    </div>
  )
}

/**
 * テスト結果画面の «直近の推移»。記録 (新しい順) の直近 20 件を 1 本の線で出す。
 * 系列は 1 本なので凡例は置かず、見出しと切替で何の線かを示す。点を押すとその回の結果を上に出す
 */
function RecordTrendChart({ records }: { records: TestRecord[] }) {
  const [metric, setMetric] = useState<TrendMetric>('rate')
  const trend = useMemo(() => buildTrend(records, metric), [records, metric])
  const [picked, setPicked] = useState<number | null>(null)

  const { points, max } = trend
  if (points.length < 2) return null

  const step = PLOT_W / Math.max(1, points.length - 1)
  const xOf = (i: number) => PAD.left + i * step
  const yOf = (v: number) => PAD.top + PLOT_H - (v / max) * PLOT_H
  const line = points
    .map((p, i) => `${i ? 'L' : 'M'}${xOf(i)},${yOf(p.value)}`)
    .join(' ')
  const active = picked !== null && points[picked] ? picked : points.length - 1
  const unit = unitOf(metric)

  return (
    <div class="trend">
      <div class="trend-head">
        <span class="trend-title">直近 {points.length} 回の推移</span>
        <Segmented
          ariaLabel="推移の値"
          options={METRIC_OPTIONS}
          value={metric}
          onChange={(id) => setMetric(id)}
        />
      </div>
      <PointInfo point={points[active]} />
      <svg
        class="trend-svg"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`直近 ${points.length} 回の${metric === 'rate' ? '正答率' : '時間'}`}
      >
        {[0, max / 2, max].map((v) => (
          <g key={v} class="trend-grid">
            <line x1={PAD.left} x2={W - PAD.right} y1={yOf(v)} y2={yOf(v)} />
            <text x={PAD.left - 6} y={yOf(v)} dy="0.32em" text-anchor="end">
              {Math.round(v)}
              {v === max ? unit : ''}
            </text>
          </g>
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
            class={
              'trend-dot' +
              (i === active ? ' is-active' : '') +
              (p.isLatest ? ' is-latest' : '')
            }
            cx={xOf(i)}
            cy={yOf(p.value)}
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
    </div>
  )
}

export default RecordTrendChart
