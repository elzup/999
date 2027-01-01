// 1 番号の詳細カード。
//
// 複数枚を縦に積む面がある (π の 2 枚、2桁の 10 枚) ので、1 枚あたりの
// 情報量と縦幅を抑えることを優先する。カードが持つ操作は ★ / 編集 だけ。
// 閉じる・前へ / 次へ は DetailSheet (パネルの枠) の最下段に 1 つだけ置く。
//
// 語は割り当て (PegItem) のまま持つ。タグ・印は別の欄で、語の文字列につながない (D-0367)

import { useEffect, useState } from 'preact/hooks'
import Yomi from './Yomi'
import type { NumberEntry } from '../data/schema'
import Rankey from './Rankey'
import { IconEdit } from './Icons'
import { BookmarkButton } from './Screen'
import {
  isConcept,
  labelsOf,
  objectsOf,
  personsOf,
  workOf,
  type Candidate,
} from '../lib/choice'
import { useNumberContext } from '../lib/numberContext'
import { usePegPending } from '../lib/pegQueue'
import { numberKeyOf, REP_STATUS_LABEL, repStatusOf } from '../lib/numberView'
import { useItemImage } from '../lib/imageStore'
import { marksMeaning } from '../lib/wordTags'
import { StructuredWord } from './TaggedWord'
import { useLongTagNames } from '../lib/tagNames'
import { wordImage } from '../lib/wordImage'
import { rankeyOf } from '../lib/rankey'
import { useImageOverride, useImageSave } from '../lib/imagePicker'
import ImagePickerSheet from './ImagePickerSheet'
import TierCover from './TierCover'
import { WordLine, type Kind } from './WordLine'
import { headingOf, type ReadAs } from '../lib/dateKeys'

type Props = {
  d: NumberEntry
  /** 省略時は NumberContext の値を使う */
  bookmarks?: Set<string>
  onToggleBm?: (key: string) => void
  /**
   * この番号の編集を開く (REQ-NDV-012)。省略時は NumberContext の
   * openEditor (今のタブに重ねて開く) を使うので、どのタブでも鉛筆が出る
   */
  onEdit?: () => void
  /** 日付・時刻の画面から開いたとき、見出しをその表記にする */
  readAs?: ReadAs
}

type WordRow = { cand: Candidate; rk?: string; dim: boolean }

/** 行に出す数 (1 番手 + 2 枠目)。代表があってもこの数は増やさない */
const SHOWN_ROWS = 2

/**
 * 語の行に出す候補。代表 (①②) を先に出し、足りない分を
 * 人の先頭 → 物の先頭 → (物が無ければ) 人の 2 つ目 → (人が無ければ) 物の 2 つ目 で埋める
 */
function shownCands(d: NumberEntry): Candidate[] {
  const reps = d.items
    .filter((item) => item.repRank)
    .sort((a, b) => (a.repRank ?? 0) - (b.repRank ?? 0))
  const [p1, p2] = personsOf(d)
  const [o1, o2] = objectsOf(d)
  const fill = [p1, o1, o1 ? undefined : p2, p1 ? undefined : o2]
  const picked = [...reps, ...fill].filter(
    (cand): cand is Candidate => cand !== undefined
  )
  return picked
    .filter((cand, i) => picked.findIndex((c) => c.id === cand.id) === i)
    .slice(0, SHOWN_ROWS)
}

const hasMarks = (cand: Candidate) =>
  Boolean(workOf(cand)) || labelsOf(cand).length > 0

/**
 * 語の行の画像。ログインしていれば押すと候補のシートが開く (D-0088 E-1)。
 * 画像の口はまだ置き場の位置で書くので、位置 (imageSlot) を持つ候補だけ選ばせる
 */
function RowImage({ num, cand }: { num: string; cand: Candidate }) {
  const ctx = useNumberContext()
  const slot = cand.imageSlot ?? ''
  const override = useImageOverride(num, slot, cand.word.text)
  const url = useItemImage(num, cand)
  const [isOpen, setIsOpen] = useState(false)
  const pendingCount = usePegPending(numberKeyOf(num))
  // 追加・移動を送り終えるまでは置き場の位置が決まらないので選ばせない
  const canPick = Boolean(ctx?.token && slot && pendingCount === 0)
  const save = useImageSave(num, slot)
  const image = url ? (
    <img
      class="wl-img"
      loading="lazy"
      {...wordImage(url, 34, isConcept(cand))}
      alt={cand.word.text}
    />
  ) : (
    <span class="wl-img empty" />
  )
  if (!canPick) return image
  return (
    <>
      <button
        type="button"
        class={'wl-img-btn' + (save ? ' save-' + save.state : '')}
        aria-label={`${cand.word.text} の画像を選び直す`}
        onClick={(e) => {
          // 行のタップ (ヨミの出し入れ) と分ける
          e.stopPropagation()
          setIsOpen(true)
        }}
      >
        {image}
      </button>
      {isOpen ? (
        <ImagePickerSheet
          token={ctx?.token ?? ''}
          id={num}
          slot={slot}
          word={cand.word.text}
          work={workOf(cand)}
          // 選び直した画像は元画像つき。無ければ表示用の URL だけ渡し、ピッカーが取り直す
          current={override ?? (url ? { url, hash: '' } : null)}
          onClose={() => setIsOpen(false)}
          onEditWord={ctx ? () => ctx.openEditor(num, cand.id) : undefined}
        />
      ) : null}
    </>
  )
}

const kindOf = (cand: Candidate): Kind =>
  cand.word.role === 'person' ? 'kind-h' : 'kind-m'

type ExtraGroup = { label: '人' | '物'; kind: Kind; cands: Candidate[] }

/** 語の行に出していない候補を 人 / 物 (物・行動・概念) に分ける。同じ word は 1 回だけ */
function extraGroups(d: NumberEntry, shown: Candidate[]): ExtraGroup[] {
  const shownWords = new Set(shown.map((cand) => cand.word.id))
  const rest = d.items.filter(
    (item, i) =>
      !shownWords.has(item.word.id) &&
      d.items.findIndex((other) => other.word.id === item.word.id) === i
  )
  const groups: ExtraGroup[] = [
    {
      label: '人',
      kind: 'kind-h',
      cands: rest.filter((c) => c.word.role === 'person'),
    },
    {
      label: '物',
      kind: 'kind-m',
      cands: rest.filter((c) => c.word.role !== 'person'),
    },
  ]
  return groups.filter((group) => group.cands.length > 0)
}

function NumDetailPanel(props: Props) {
  const { d } = props
  const ctx = useNumberContext()
  const tagNames = useLongTagNames()
  const bookmarks = props.bookmarks ?? ctx?.bookmarks
  const onToggleBm = props.onToggleBm ?? ctx?.onToggleBm
  const onEdit =
    props.onEdit ??
    (ctx ? () => ctx.openEditor(d.num, undefined, props.readAs) : undefined)
  const bmKey = 'n:' + d.num
  const isBm = bookmarks ? bookmarks.has(bmKey) : false
  // 代表①② と確定状態 (編集画面で選ぶもの)。語の行は代表を先に出す
  const status = repStatusOf(d)
  const rows: WordRow[] = shownCands(d).map((cand, i) => ({
    cand,
    rk: rankeyOf(cand.kana, d.num, cand.word.text),
    dim: i > 0,
  }))
  // 人 / 物 のうち、上の語の行に大きく出していないものだけをチップにする。
  // タグはその語のチップの中に付ける
  const extras = extraGroups(
    d,
    rows.map((row) => row.cand)
  )

  // タップで開いたもの。語の行はヨミと意味、チップの語は意味を出す。
  // 番号が変わったら (前へ / 次へ) 閉じた状態に戻す
  const [open, setOpen] = useState<Set<string>>(new Set())
  useEffect(() => setOpen(new Set()), [d.num])
  const toggle = (key: string) =>
    setOpen((cur) => {
      const next = new Set(cur)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  const meanings = [
    ...rows.map((row) => row.cand),
    ...extras.flatMap((group) => group.cands),
  ]
    .filter((cand) => open.has(cand.id) && hasMarks(cand))
    .map((cand) => {
      const work = workOf(cand)
      return {
        key: cand.id,
        base: cand.word.text,
        text: marksMeaning(work ? [work] : [], labelsOf(cand), tagNames).join(
          ' ・ '
        ),
      }
    })

  return (
    <div class="detail-panel">
      <div class="detail-row1">
        {/* 番号の下に代表の確定状態。編集画面の代表欄と同じ文言・色 */}
        <div class="detail-idcol">
          <span class="detail-id">{headingOf(d.num, props.readAs)}</span>
          <span class={'detail-rep ' + status}>{REP_STATUS_LABEL[status]}</span>
        </div>

        <div class="word-list">
          {rows.map(({ cand, rk, dim }) => (
            <WordLine
              key={cand.id}
              kind={kindOf(cand)}
              dim={dim}
              open={open.has(cand.id)}
              onClick={() => toggle(cand.id)}
              image={<RowImage num={d.num} cand={cand} />}
              // ヨミはフリガナの位置。普段は見せずに場所だけ取っておき、タップで出す
              word={
                <span class="yomi-host">
                  <StructuredWord
                    text={cand.word.text}
                    work={workOf(cand)}
                    labels={labelsOf(cand)}
                  />
                  <Yomi class="yomi" kana={cand.kana} />
                </span>
              }
            >
              {cand.repRank === 1 || cand.repRank === 2 ? (
                <span
                  class={'wl-rep ' + status}
                  title={`代表${cand.repRank === 1 ? '①' : '②'}`}
                >
                  {cand.repRank === 1 ? '①' : '②'}
                </span>
              ) : null}
              {/* 出すのは rankey だけ。スコアのチップを行に置くと横スクロールが出ていた */}
              {rk ? (
                <span class="wl-meta">
                  <Rankey value={rk} />
                </span>
              ) : null}
            </WordLine>
          ))}
        </div>
      </div>

      {extras.length > 0 ? (
        <div class="detail-extras">
          {extras.map((group) => (
            <div key={group.label} class={'detail-chip ' + group.kind}>
              <span class="dc-label">{group.label}</span>
              {group.cands.map((cand) => (
                <span
                  key={cand.id}
                  class={'dc-val' + (hasMarks(cand) ? ' tappable' : '')}
                  onClick={hasMarks(cand) ? () => toggle(cand.id) : undefined}
                >
                  <StructuredWord
                    text={cand.word.text}
                    work={workOf(cand)}
                    labels={labelsOf(cand)}
                  />
                </span>
              ))}
            </div>
          ))}
        </div>
      ) : null}

      {meanings.length > 0 ? (
        <ul class="detail-meanings">
          {meanings.map((m) => (
            <li key={m.key}>
              <span class="dm-word">{m.base}</span> {m.text}
            </li>
          ))}
        </ul>
      ) : null}

      {/* 下端: ★ / 編集 (横 1 列)。ティアカバーは DetailSheet の最下段の右端へ portal (D-0103)。
          閉じる・前へ / 次へ は DetailSheet の最下段 */}
      <div class="detail-foot">
        {onToggleBm || onEdit ? (
          <div class="detail-foot-actions">
            {onToggleBm && (
              <BookmarkButton on={isBm} onToggle={() => onToggleBm(bmKey)} />
            )}
            {onEdit && (
              <button
                class="detail-act act-edit"
                onClick={onEdit}
                aria-label={`${d.num} を編集`}
              >
                <IconEdit />
                <span>編集</span>
              </button>
            )}
          </div>
        ) : null}
        <TierCover d={d} />
      </div>
    </div>
  )
}

export default NumDetailPanel
