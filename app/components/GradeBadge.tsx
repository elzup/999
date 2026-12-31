// 語の格 (悪い順と同じ判定: worstRank.ts) を色付きのバッジで出す (D-0171)。
// 文字は一番悪い型の短い名前 (余・跨 など、D-0236)。順位の番号は出さない (D-0233)。触れると «[|.] 語末の余り: 1 拍»
import {
  cardColorAt,
  cardDesc,
  cardShort,
  type CardGrade,
} from '../../src/card-rules.js'
import { gradeColor } from '../lib/gradeColor'
import {
  grade,
  patternName,
  patternShort,
  worstIdOf,
  type Graded,
} from '../lib/worstRank'

type Props =
  | { graded: Graded }
  | { num: string; kana: string; rankey: string; word: string }

const gradedOf = (props: Props): Graded =>
  'graded' in props
    ? props.graded
    : grade(props.num, props.kana, props.rankey, /#g\b/.test(props.word))

function GradeBadge(props: Props) {
  if (!('graded' in props) && !props.rankey) return null
  const g = gradedOf(props)
  const id = worstIdOf(g)
  return (
    <span
      class="grade-badge"
      style={{ background: gradeColor(g.worst) }}
      title={patternName(id)}
    >
      {patternShort(id)}
    </span>
  )
}

/** カードの読みの格 (src/card-rules.js)。色は 999 と同じ目盛りで塗る */
export function CardGradeBadge({ grade }: { grade: CardGrade }) {
  const id = grade.ids.at(-1)
  return (
    <span
      class="grade-badge"
      style={{ background: gradeColor(cardColorAt(id)) }}
      title={cardDesc(id)}
    >
      {cardShort(id)}
    </span>
  )
}

export default GradeBadge
