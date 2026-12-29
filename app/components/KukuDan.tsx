import type { KukuStats } from '../data/schema'
import { DAN_CS, DAN_DIGITS, kukuKey } from '../lib/kukuDan'
import type { KukuItem } from '../lib/kukuQuiz'
import {
  RECENT_MAX,
  averageSec,
  danState,
  problemState,
  type KukuState,
} from '../lib/kukuStats'

// 九九 › 段 の画面の部品 (D-0322〜D-0324)。
// グリッド (A-6): マスの上の線 = 8 問の難易度、下の線 = 1 問ずつの成績、地 = 段のまとめの成績。
// 選んだ段の表 (B-2): ×2 が下・×9 が上の 8 行に 式・難易度コード・直近の答え・平均秒。

/** 段ごとに C → 問題。データに無い C (繰り上がり無しで九九の対象外) は入らない */
export type DanIndex = ReadonlyMap<string, ReadonlyMap<number, KukuItem>>

const STATE_COLOR: Record<KukuState, string> = {
  ok: 'var(--accent)',
  slow: 'var(--warn)',
  ng: 'var(--bad)',
  none: 'var(--border)',
}

// 地の色。まだ答えていない段は塗らない
const TINT_COLOR: Record<KukuState, string> = {
  ...STATE_COLOR,
  none: 'var(--surface)',
}

const tierColor = (item: KukuItem) => `var(--kuku-tier-${item.tier})`

// 一覧と同じく先頭 (1_) を下端 (親指側) に置くので、上の行は 9_ から描く
const ROWS_TOP_DOWN = [...DAN_DIGITS].reverse()

function Seg({ color }: { color: string | null }) {
  return color === null ? (
    <i class="kuku-dan-seg off" />
  ) : (
    <i class="kuku-dan-seg" style={{ '--c': color }} />
  )
}

function DanCell({
  ab,
  problems,
  stats,
  selected,
  onToggle,
}: {
  ab: string
  problems: ReadonlyMap<number, KukuItem>
  stats: KukuStats
  selected: boolean
  onToggle: (ab: string) => void
}) {
  const states = DAN_CS.map((c) => {
    const item = problems.get(c)
    return item ? problemState(stats[kukuKey(item)]) : null
  })
  const tint = TINT_COLOR[danState(states.filter((s) => s !== null))]
  return (
    <button
      type="button"
      class={'kuku-dan-cell' + (selected ? ' selected' : '')}
      style={{ '--t': tint }}
      aria-label={`${ab}の段`}
      aria-pressed={selected}
      onClick={() => onToggle(ab)}
    >
      <span class="kuku-dan-num">{ab}</span>
      <span class="kuku-dan-lines">
        <span class="kuku-dan-line">
          {DAN_CS.map((c) => {
            const item = problems.get(c)
            return <Seg key={c} color={item ? tierColor(item) : null} />
          })}
        </span>
        <span class="kuku-dan-line">
          {states.map((state, i) => (
            <Seg key={DAN_CS[i]} color={state ? STATE_COLOR[state] : null} />
          ))}
        </span>
      </span>
    </button>
  )
}

/** 9×9 の段のグリッド。行 = 十の位 (1 が下)、列 = 一の位。マスを押すと段を選ぶ */
export function KukuDanGrid({
  index,
  stats,
  selected,
  onToggle,
}: {
  index: DanIndex
  stats: KukuStats
  selected: string | null
  onToggle: (ab: string) => void
}) {
  return (
    <div class="kuku-dan-grid">
      {ROWS_TOP_DOWN.map((x) => [
        <span key={`x${x}`} class="kuku-dan-axis">
          {x}
        </span>,
        ...DAN_DIGITS.map((y) => {
          const ab = `${x}${y}`
          const problems = index.get(ab)
          return problems ? (
            <DanCell
              key={ab}
              ab={ab}
              problems={problems}
              stats={stats}
              selected={selected === ab}
              onToggle={onToggle}
            />
          ) : (
            <span key={ab} class="kuku-dan-cell is-empty" aria-hidden="true">
              {ab}
            </span>
          )
        }),
      ])}
      <span />
      {DAN_DIGITS.map((y) => (
        <span key={`y${y}`} class="kuku-dan-axis">
          {y}
        </span>
      ))}
    </div>
  )
}

/** 段の見出しの補足: 答えた問題の数 */
export function danAnsweredLabel(
  problems: ReadonlyMap<number, KukuItem>,
  stats: KukuStats
): string {
  const items = [...problems.values()]
  const answered = items.filter((item) => stats[kukuKey(item)]?.attempts)
  return answered.length === 0
    ? 'まだテストしていない'
    : `答えた問題 ${answered.length}/${items.length}`
}

function DanRow({
  ab,
  c,
  item,
  stats,
}: {
  ab: string
  c: number
  item: KukuItem | undefined
  stats: KukuStats
}) {
  const prod = String(Number(ab) * c).padStart(3, '0')
  if (!item) {
    return (
      <div class="kuku-dan-row off">
        <span class="kuku-dan-c">×{c}</span>
        <span class="kuku-dan-expr">
          {ab}×{c}={prod}
        </span>
        <span
          class="kuku-dan-code off"
          title="繰り上がりが無いので九九の対象外"
        >
          外
        </span>
      </div>
    )
  }
  const stat = stats[kukuKey(item)]
  const recent = stat?.recent ?? []
  const avg = averageSec(stat)
  return (
    <div class="kuku-dan-row">
      <span class="kuku-dan-c">×{c}</span>
      <span class="kuku-dan-expr">
        {ab}×{c}={prod}
      </span>
      <code class="kuku-dan-code" style={{ '--c': tierColor(item) }}>
        {item.label}
      </code>
      <span class="kuku-dan-dots" aria-label={`直近 ${recent.length} 回`}>
        {Array.from({ length: RECENT_MAX }, (_, i) => {
          const mark = recent[i - (RECENT_MAX - recent.length)]
          return (
            <i
              key={i}
              class="kuku-dan-dot"
              style={{ '--c': STATE_COLOR[mark ?? 'none'] }}
            />
          )
        })}
      </span>
      <span class="kuku-dan-sec">
        {avg === null ? '—' : `${avg.toFixed(1)}s`}
      </span>
    </div>
  )
}

/** 選んだ段の 8 行 (B-2)。先頭 (×2) を下端に置き上へ積む */
export function KukuDanTable({
  ab,
  problems,
  stats,
}: {
  ab: string
  problems: ReadonlyMap<number, KukuItem>
  stats: KukuStats
}) {
  return (
    <div class="kuku-dan-table stack-up">
      {DAN_CS.map((c) => (
        <DanRow key={c} ab={ab} c={c} item={problems.get(c)} stats={stats} />
      ))}
    </div>
  )
}
