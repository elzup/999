// 2 桁表 (src/data/double_digit.tsv) を変えたあと、九九の上の句 (左辺の読み prob = ab_read + ん + core[C]) を
// 今の表で作り直す。下の句 (積 XYZ の読み) は焼き込みのまま残す (代表から読み直すかは QA-0203)。
// gen_readings.py は下の句を古い public/data.json から引き直してしまうので、表だけ変えたときはこちらを使う。
//
// 書き換えるもの: kuku/readings.csv の yomi / kuku/lyrics_tier*.txt / private/kuku.json の yomi・prob
//   node kuku/scripts/refresh-upper.ts [--dry-run]
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { DOUBLE_DIGIT, SINGLE_DIGIT, SINGLE_TIER } from '../../src/table.js'

type Row = { tier: string; expr: string; label: string; yomi: string }
type KukuItem = Row & { prob: string }
type Change = { row: Row; before: string; after: string }

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const READINGS_CSV = join(ROOT, 'kuku/readings.csv')
const KUKU_JSON = join(ROOT, 'private/kuku.json')
const LYRICS_FILES: Record<string, string> = {
  easy: 'kuku/lyrics_tier1_easy.txt',
  mid: 'kuku/lyrics_tier2_mid.txt',
  hard: 'kuku/lyrics_tier3_hard.txt',
}

// readings.csv は Python の csv が書いた CRLF。差分を中身だけにするため改行も揃える
const CSV_EOL = '\r\n'
const CSV_HEADER = 'tier,expr,label,yomi'
// 歌詞は 1 行 4 読み・全角スペース区切り (gen_lyrics.py と同じ)
const WORDS_PER_LINE = 4
const LYRICS_SEPARATOR = '　'
const JOINER = 'ん'
// private/kuku.json の今の書式 (2 字下げ + 末尾改行) に合わせる
const JSON_INDENT = 2

const core: Record<number, string> = Object.entries(SINGLE_DIGIT).reduce<
  Record<number, string>
>(
  (acc, [kana, digit]) =>
    SINGLE_TIER[kana] === 'core' && acc[digit] === undefined
      ? { ...acc, [digit]: kana }
      : acc,
  {}
)

// 2 桁 (AB) の読みは登録順の第一候補
const doubleFirst: Record<string, string> = Object.entries(DOUBLE_DIGIT).reduce<
  Record<string, string>
>((acc, [kana, digits]) => {
  const key = String(digits)
  return key.length === 2 && acc[key] === undefined
    ? { ...acc, [key]: kana }
    : acc
}, {})

const abRead = (ab: string) =>
  doubleFirst[ab] ?? core[Number(ab[0])] + core[Number(ab[1])]

function partsOf(expr: string) {
  const [ab, rest] = expr.split('x')
  return { ab, c: Number(rest.split('=')[0]) }
}

/**
 * 焼き込みの yomi から下の句を切り出す。2 桁の読みにも core[1〜9] にも «ん» は無いので、
 * 最初の «ん» が上の句のつなぎで、その次の 1 字が core[C]
 */
function lowerOf(row: Row): string {
  const { c } = partsOf(row.expr)
  const at = row.yomi.indexOf(JOINER)
  if (at < 1 || row.yomi[at + 1] !== core[c])
    throw new Error(
      `${row.expr} の yomi «${row.yomi}» を 上の句 + 下の句 に分けられない`
    )
  return row.yomi.slice(at + 2)
}

const upperOf = (expr: string) => {
  const { ab, c } = partsOf(expr)
  return abRead(ab) + JOINER + core[c]
}

function readRows(): Row[] {
  const [header, ...lines] = readFileSync(READINGS_CSV, 'utf8')
    .split(CSV_EOL)
    .filter(Boolean)
  if (header !== CSV_HEADER)
    throw new Error(`readings.csv の見出しが ${CSV_HEADER} でない: ${header}`)
  return lines.map((line) => {
    const [tier, expr, label, yomi] = line.split(',')
    return { tier, expr, label, yomi }
  })
}

const refresh = (row: Row): Row => ({
  ...row,
  yomi: upperOf(row.expr) + lowerOf(row),
})

function lyricsOf(rows: Row[], tier: string): string {
  const yomis = rows.filter((row) => row.tier === tier).map((row) => row.yomi)
  const lines = Array.from(
    { length: Math.ceil(yomis.length / WORDS_PER_LINE) },
    (_, i) =>
      yomis
        .slice(i * WORDS_PER_LINE, (i + 1) * WORDS_PER_LINE)
        .join(LYRICS_SEPARATOR)
  )
  return `${lines.join('\n')}\n`
}

function writeAll(rows: Row[]): void {
  const csv = [
    CSV_HEADER,
    ...rows.map((r) => [r.tier, r.expr, r.label, r.yomi].join(',')),
  ]
  writeFileSync(READINGS_CSV, csv.join(CSV_EOL) + CSV_EOL)
  for (const [tier, path] of Object.entries(LYRICS_FILES))
    writeFileSync(join(ROOT, path), lyricsOf(rows, tier))

  const yomiByExpr = new Map(rows.map((row) => [row.expr, row.yomi]))
  const items: KukuItem[] = JSON.parse(readFileSync(KUKU_JSON, 'utf8'))
  const next = items.map((item) => {
    const yomi = yomiByExpr.get(item.expr)
    if (yomi === undefined)
      throw new Error(`kuku.json の ${item.expr} が readings.csv に無い`)
    return { ...item, yomi, prob: upperOf(item.expr) }
  })
  writeFileSync(KUKU_JSON, `${JSON.stringify(next, null, JSON_INDENT)}\n`)
}

function report(changes: Change[]): void {
  const tiers = [...new Set(changes.map((change) => change.row.tier))]
  for (const tier of tiers) {
    const inTier = changes.filter((change) => change.row.tier === tier)
    console.log(`${tier}: ${inTier.length} 件`)
    for (const { row, before, after } of inTier)
      console.log(`  ${row.expr}  ${before} → ${after}`)
  }
  if (changes.length === 0) console.log('上の句は今の表どおり。変更なし')
}

function main(): void {
  const { values } = parseArgs({
    options: { 'dry-run': { type: 'boolean', default: false } },
  })
  const rows = readRows()
  const next = rows.map(refresh)
  const changes = rows
    .map((row, i) => ({ row, before: row.yomi, after: next[i].yomi }))
    .filter((change) => change.before !== change.after)
  report(changes)
  if (values['dry-run'] || changes.length === 0) return
  writeAll(next)
  console.log(`書き換え: ${READINGS_CSV} / 歌詞 3 本 / ${KUKU_JSON}`)
}

main()
