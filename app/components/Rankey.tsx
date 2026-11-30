// rankey (3桁の内訳記法) を記号ごとの色で表示する。
// 数値スコア1つでは分からない「どの桁がどう賄われているか」を読ませる。
// 記号の意味は src/rankey.js を参照。
// graded を渡すと、当たる型の所を塗る (D-0234): 一番悪い型は格の色、ほかの当たる型は薄く
import { gradeColor } from '../lib/gradeColor'
import { charOwners } from '../lib/patternMarks'
import { patternName, worstIdOf, type Graded } from '../lib/worstRank'

// x(拗音) は減点ではないので A/B と同じ良い側の色に置く
const CLASS_OF: Record<string, string> = {
  A: 'rk-a',
  B: 'rk-b',
  C: 'rk-c',
  w: 'rk-w',
  x: 'rk-x',
  t: 'rk-t',
  v: 'rk-v',
  _: 'rk-u',
  '!': 'rk-o',
  '|': 'rk-s',
  n: 'rk-f',
  '-': 'rk-f',
  '.': 'rk-f',
  m: 'rk-m',
}

type Props = { value: string; title?: string; graded?: Graded }

type Run = { from: number; to: number; owner: Graded['ids'][number] | null }

/** 同じ型の印が続く文字をひとまとまりにする (まとまりごとに角丸で塗る) */
function runsOf(owners: (Graded['ids'][number] | null)[]): Run[] {
  return owners.reduce<Run[]>((runs, owner, i) => {
    const last = runs[runs.length - 1]
    return last && last.owner === owner
      ? [...runs.slice(0, -1), { ...last, to: i + 1 }]
      : [...runs, { from: i, to: i + 1, owner }]
  }, [])
}

const Rankey = ({ value, title, graded }: Props) => {
  if (!value) return null
  const chars = [...value]
  const char = (ch: string, i: number) => (
    <span key={i} class={CLASS_OF[ch] ?? ''}>
      {ch}
    </span>
  )
  // 塗れるのは graded が同じ rankey を採点したものだけ (違えば素の表示)
  const owners = graded && graded.rankey === value ? charOwners(graded) : null
  const worst = graded ? worstIdOf(graded) : null
  return (
    <span class="rk" title={title ?? `rankey ${value}`}>
      {owners
        ? runsOf(owners).map(({ from, to, owner }) => {
            const inner = chars
              .slice(from, to)
              .map((ch, k) => char(ch, from + k))
            if (!owner) return inner
            const isWorst = owner === worst
            return (
              <span
                key={'m' + from}
                class={'rk-mark' + (isWorst ? ' is-worst' : ' is-weak')}
                style={
                  isWorst && graded
                    ? { background: gradeColor(graded.worst) }
                    : undefined
                }
                title={patternName(owner)}
              >
                {inner}
              </span>
            )
          })
        : chars.map(char)}
    </span>
  )
}

export default Rankey
