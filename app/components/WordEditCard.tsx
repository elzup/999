// 編集画面の 1 つの欄 (word 1 つ)。番号 (NumberDetailTab) とカード (CardEditor) で同じ枠と部品を使う。
// 欄ごとの中身 (画像の選び直し・読みの ⚠・保存の印など) は呼ぶ側が渡す
import type { ComponentChildren } from 'preact'
import { RATING_VALUES } from '../lib/numberDetail'
import { repMark } from '../lib/repMark'

const RATING_LABEL: Record<number, string> = {
  [-1]: '−1',
  [0]: '0',
  [1]: '+1',
  [2]: '+2',
}

/** 代表の順位のボタン。代表は上限なし (D-0170) なので、今の数 + 1 まで (最低 ①②) */
export const repRanksFor = (count: number) =>
  Array.from({ length: Math.max(2, count + 1) }, (_, i) => i + 1)

type Field = { value: string; onInput: (value: string) => void }

type Props = {
  /** 代表の欄か (画像に順位を重ねるのは呼ぶ側。D-0362) */
  isRep?: boolean
  /** 保存していない欄 (注意色の破線で囲う) */
  isDraft?: boolean
  isDragging?: boolean
  onDragOver?: (event: DragEvent) => void
  onDrop?: () => void
  /** ⠿ (番号の並べ替え) */
  handle?: ComponentChildren
  /** 側の名前 (人・物・動作) と、その下の目印 (未保存・読みの ⚠) */
  slot: ComponentChildren
  image: ComponentChildren
  word: Field & { autoFocus?: boolean }
  kana: Field
  menu: ComponentChildren
  /** 欄の下に足す行 (タグ・移動の欄) */
  below?: ComponentChildren
  foot: ComponentChildren
}

export default function WordEditCard(props: Props) {
  const cls = [
    'nd-card',
    props.isRep ? 'rep' : '',
    props.isDraft ? 'draft' : '',
    props.isDragging ? 'dragging' : '',
  ]
    .filter(Boolean)
    .join(' ')
  return (
    <li class={cls} onDragOver={props.onDragOver} onDrop={props.onDrop}>
      <div class="nd-card-head">
        {props.handle}
        <span class="nd-slot">{props.slot}</span>
        {props.image}
        <div class="nd-fields">
          <input
            class="nd-input"
            value={props.word.value}
            placeholder="語"
            autoFocus={props.word.autoFocus}
            onInput={(event) => props.word.onInput(event.currentTarget.value)}
          />
          <input
            class="nd-input kana"
            value={props.kana.value}
            placeholder="よみ"
            onInput={(event) => props.kana.onInput(event.currentTarget.value)}
          />
        </div>
        {props.menu}
      </div>
      {props.below}
      <div class="nd-card-foot">{props.foot}</div>
    </li>
  )
}

/** 画像の左上に重ねる代表の順位 (D-0362)。代表でなければ何も出さない */
export function ImageRank({ rank }: { rank: number | null | undefined }) {
  return rank ? (
    <span class="nd-img-rank" aria-hidden="true">
      {rank}
    </span>
  ) : null
}

/** 代表の順位のボタン (①②…)。同じ順位を押すと外す */
export function RepRankGroup({
  ranks,
  value,
  disabled,
  extraClass = '',
  onPick,
}: {
  ranks: number[]
  value: number | null | undefined
  disabled: boolean
  /** 保存の印 (save-pending など) */
  extraClass?: string
  onPick: (rank: number) => void
}) {
  return (
    <div class={'nd-rank-group' + extraClass} role="group" aria-label="代表">
      {ranks.map((rank) => (
        <button
          key={rank}
          class={'nd-rank' + (value === rank ? ' on' : '')}
          disabled={disabled}
          aria-pressed={value === rank}
          onClick={() => onPick(rank)}
          title={`代表${repMark(rank)}にする / 外す`}
        >
          {repMark(rank)}
        </button>
      ))}
    </div>
  )
}

/** 評価のボタン (−1・0・+1・+2) */
export function RatingGroup({
  value,
  disabled,
  extraClass = '',
  onRate,
}: {
  value: number | null | undefined
  disabled: boolean
  extraClass?: string
  onRate: (value: number) => void
}) {
  return (
    <div class={'nd-rate' + extraClass}>
      {RATING_VALUES.map((rating) => (
        <button
          key={rating}
          class={'nd-rate-btn' + (value === rating ? ' on' : '')}
          disabled={disabled}
          onClick={() => onRate(rating)}
        >
          {RATING_LABEL[rating]}
        </button>
      ))}
    </div>
  )
}
