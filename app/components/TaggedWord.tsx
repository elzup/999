// タグ (#g) とラベル (-n) の付いた語を、文字を並べずに語の見た目で表す。
//
//   鯉#g -n  →  «鯉» を斜体 (概念) + 点線下線 (馴染みがない) にし、右肩に «g» «n» を小さく
//
// 右肩の 1 文字でどのタグ・ラベルかを見分け、特に区別したい 2 つ
// (概念 #g と 馴染みがない -n) は語そのものの見た目でも分かるようにする。
import { h } from 'preact'
import { parseWord } from '../lib/wordTags'
import { tagNameOf, useLongTagNames, useTagNames } from '../lib/tagNames'

/** 語の見た目を変えるタグ・ラベル。ほかは右肩の文字だけ */
const STYLE_OF_TAG: Record<string, string> = { g: 'tw-concept' }
const STYLE_OF_LABEL: Record<string, string> = { n: 'tw-unfamiliar' }

export function hasMarks(word: string): boolean {
  const { tags, labels } = parseWord(word)
  return tags.length > 0 || labels.length > 0
}

/**
 * 構造化した語 (表記・タグ・印を別々に持つ) をタグ付きの見た目で出す。DB から読んだ語はこちら (D-0367)
 */
export function StructuredWord({
  text,
  work,
  labels = [],
  short = false,
}: {
  text: string
  /** タグ (works の code) */
  work?: string | null
  /** 印 (word の印と割り当ての印) */
  labels?: readonly string[]
  short?: boolean
}) {
  return (
    <WordMarks
      base={text}
      tags={work ? [work] : []}
      labels={labels}
      short={short}
    />
  )
}

/**
 * 右肩のタグは id ではなく表示名で出す (ipra → アイドリープライド)。
 * 表示名はシートの title (正式名)、無ければ short_title (略称)。short の所だけ略称を先に引く。どちらも無いタグだけ id。
 * showNames={false} は id のまま出す (使う所は無くした。比べたいときの逃げ道)
 */
function TaggedWord({
  word,
  showNames = true,
  short = false,
}: {
  word: string
  showNames?: boolean
  /** 表示が狭い所 (一覧のマス・代表のチップ等) だけ略称 (short_title) で出す。既定は正式名 (title) */
  short?: boolean
}) {
  const { base, tags, labels } = parseWord(word)
  return (
    <WordMarks
      base={base}
      tags={tags}
      labels={labels}
      short={short}
      showNames={showNames}
    />
  )
}

function WordMarks({
  base,
  tags,
  labels,
  short,
  showNames = true,
}: {
  base: string
  tags: readonly string[]
  labels: readonly string[]
  short: boolean
  showNames?: boolean
}) {
  const shortNames = useTagNames()
  const longNames = useLongTagNames()
  const names = short ? shortNames : longNames
  const cls = [
    'tw-base',
    ...tags.map((t) => STYLE_OF_TAG[t]),
    ...labels.map((l) => STYLE_OF_LABEL[l]),
  ]
    .filter(Boolean)
    .join(' ')
  return (
    <span class="tw">
      <span class={cls}>{base}</span>
      {tags.length || labels.length ? (
        // 略号 (ipra 等) は読み上げると雑音なので隠すが、表示名は語の説明なので読ませる
        <span class="tw-marks" aria-hidden={showNames ? undefined : 'true'}>
          {tags.map((t) => (
            <span
              key={'t' + t}
              class={'tw-tag' + (showNames ? ' tw-tag--name' : '')}
            >
              {showNames ? tagNameOf(t, names) : t}
            </span>
          ))}
          {labels.map((l) => (
            <span key={'l' + l} class="tw-label">
              {l}
            </span>
          ))}
        </span>
      ) : null}
    </span>
  )
}

export default TaggedWord
