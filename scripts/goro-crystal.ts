// 2 桁ごとの結晶度 (最多の読みのシェア) を出す。結晶度が高い 2 桁ほど、見たら読みを断定できる
// (結晶化、docs/recall-research-notes.md の 5)。
// 分布はアプリの配分グラフと同じ buildAllocation (app/lib/allocation.ts) で数え、
// 配分グラフの背景のシェアと違って語の無い枠・融合を分母から外す。
// 入力は配信データ private/data.json (DB から作った写し、git の管理外)。
// 実行: nr stats:crystal [-- --extras] [-- --min 0.7]
import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { buildAllocation } from '../app/lib/allocation.ts'

const { values } = parseArgs({
  options: {
    // 予備 (予1・予2) の枠も数える
    extras: { type: 'boolean', default: false },
    // 出す結晶度の下限
    min: { type: 'string', default: '0.5' },
  },
})
const MIN_CRYSTAL = Number(values.min)
// 1〜2 件だけで 100% になる 2 桁は断定の根拠が弱いので、3 件以上に限る
const MIN_TOP_COUNT = 3
// 語の無い枠・融合 (2 桁が境界をまたぐ)・エンコード不能は読みではないので、分母から外す
const NOT_READING = new Set(['none', 'fused', 'error'])
const MODES = [
  { mode: '_YZ', label: '下 2 桁' },
  { mode: 'XY_', label: '上 2 桁' },
] as const

type Row = {
  vv: string
  key: string
  top: number
  reads: number
  crystal: number
  next: string
}

function crystalRow(
  items: { key: string; kind: string; count: number }[],
  vv: string
): Row {
  const reads = items
    .filter((it) => !NOT_READING.has(it.kind))
    .sort((a, b) => b.count - a.count)
  const total = reads.reduce((sum, it) => sum + it.count, 0)
  const top = reads[0]
  return {
    vv,
    key: top?.key ?? '-',
    top: top?.count ?? 0,
    reads: total,
    crystal: total > 0 ? (top?.count ?? 0) / total : 0,
    next: reads
      .slice(1, 3)
      .map((it) => `${it.key}${it.count}`)
      .join(' '),
  }
}

const root = new URL('../', import.meta.url).pathname
const data = JSON.parse(readFileSync(`${root}private/data.json`, 'utf8'))
const alloc = buildAllocation(data.numbers, values.extras)

for (const { mode, label } of MODES) {
  const rows = Object.entries(alloc[mode])
    .map(([vv, items]) => crystalRow(items, vv))
    .filter((r) => r.crystal >= MIN_CRYSTAL && r.top >= MIN_TOP_COUNT)
    .sort((a, b) => b.crystal - a.crystal || b.top - a.top)
  console.log(
    `\n## ${label} ${mode} (結晶度 ≥ ${MIN_CRYSTAL * 100}%、最多 ${MIN_TOP_COUNT} 件以上: ${rows.length} / 100)`
  )
  for (const r of rows) {
    const pct = Math.round(r.crystal * 100)
    console.log(
      `${r.vv} ${r.key} ${r.top}/${r.reads} = ${pct}%  (次: ${r.next || 'なし'})`
    )
  }
}
