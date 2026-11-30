// 1 番号の詳細カード。
//
// 複数枚を縦に積む面がある (π の 2 枚、2桁の 10 枚) ので、1 枚あたりの
// 情報量と縦幅を抑えることを優先する。カードが持つ操作は ★ / 編集 だけ。
// 閉じる・前へ / 次へ は DetailSheet (パネルの枠) の最下段に 1 つだけ置く。

import { useEffect, useState } from 'preact/hooks'
import Yomi from './Yomi'
import type { NumberEntry } from '../data/schema'
import Rankey from './Rankey'
import { IconEdit } from './Icons'
import { BookmarkButton } from './Screen'
import { parseTaggedItems } from '../lib/tags'
import { nameOf, REP_STATUS_LABEL } from '../lib/numberDetail'
import { candidateAt, slotOfPick } from '../lib/choice'
import { useNumberContext } from '../lib/numberContext'
import { useNumberDoc, usePendingCount } from '../lib/symbolStore'
import { baseWord, imageStore, slotKeyOf } from '../lib/imageStore'
import { marksMeaning, parseWord } from '../lib/wordTags'
import TaggedWord, { hasMarks } from './TaggedWord'
import { useLongTagNames } from '../lib/tagNames'
import { repRankOf, useRepInfo, type RepInfo } from '../lib/useRepSlots'
import { wordImage } from '../lib/wordImage'
import { rankeyOf } from '../lib/rankey'
import {
  IMAGE_SLOT_OF,
  useImageOverride,
  useImageSave,
} from '../lib/imagePicker'
import ImagePickerSheet from './ImagePickerSheet'
import TierCover from './TierCover'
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

type WordRow = {
  slot: string
  word: string
  kana?: string
  img?: string
  rk?: string
  dim?: boolean
}

/**
 * 表示する語の行を組み立てる。
 *
 * 2 枠目の穴埋め (mono が空なら人の 2 人目、hito が空なら物の 2 つ目) は
 * 元の表示規則をそのまま踏襲している。rankey を持つのは 1 番手だけ。
 */
function wordRows(d: NumberEntry): WordRow[] {
  const rows: WordRow[] = []
  // 新旧の列名 (wh1 / w1 など) の読み替えは candidateAt に任せる
  const wh1 = candidateAt(d, 'wh1')
  const wm1 = candidateAt(d, 'wm1')
  const wh2 = candidateAt(d, 'wh2')
  const wm2 = candidateAt(d, 'wm2')

  if (wh1) {
    rows.push({
      slot: 'wh1',
      word: wh1.word,
      kana: wh1.kana,
      img: wh1.img,
      rk: rankeyOf(wh1.kana, d.num, wh1.word),
    })
  }
  if (wm1) {
    rows.push({
      slot: 'wm1',
      word: wm1.word,
      kana: wm1.kana,
      img: wm1.img,
      rk: rankeyOf(wm1.kana, d.num, wm1.word),
      dim: true,
    })
  }
  if (!wm1 && wh2) {
    rows.push({ slot: 'wh2', word: wh2.word, img: wh2.img, dim: true })
  }
  if (!wh1 && wm2) {
    rows.push({ slot: 'wm2', word: wm2.word, img: wm2.img, dim: true })
  }
  return rows
}

/** 行に出す数 (1 番手 + 2 枠目)。代表があってもこの数は増やさない */
const SHOWN_ROWS = 2

/**
 * 代表 (①②) を先に出し、足りない分を枠の順 (wordRows) で埋める。
 * 以前は枠の位置 (人の 1 つ目・物の 1 つ目) だけで選び、wh2 や wm3 を代表にしても出なかった
 */
function shownRows(d: NumberEntry, rep: RepInfo | null): WordRow[] {
  const repRows = (rep?.picks ?? []).map((pick): WordRow => {
    const slot = slotOfPick(d, pick)
    const cand = candidateAt(d, slot)
    return {
      slot: slot ?? `rep:${pick.w}`,
      word: pick.w,
      kana: pick.k,
      img: cand?.img,
      rk: rankeyOf(pick.k, d.num, pick.w),
    }
  })
  const seen = new Set<string>()
  return [...repRows, ...wordRows(d)]
    .filter((row) => {
      if (seen.has(row.word)) return false
      seen.add(row.word)
      return true
    })
    .slice(0, SHOWN_ROWS)
    .map((row, i) => ({ ...row, dim: i > 0 }))
}

/**
 * 語の行の画像。ログインしていれば押すと候補のシートが開く (D-0088 E-1)。
 * 選び直した画像は次のデプロイまで配信データに無いので、この画面では override で見せる
 */
function RowImage({ num, row }: { num: string; row: WordRow }) {
  const ctx = useNumberContext()
  const slot = IMAGE_SLOT_OF[row.slot]
  const override = useImageOverride(num, slot ?? row.slot, row.word)
  const [isOpen, setIsOpen] = useState(false)
  const url = override?.url ?? row.img
  // 保存キューの変化 (並べ替え・移動の送信) はストアの購読で描き直す
  const doc = useNumberDoc(num)
  const pendingCount = usePendingCount(num)
  // この行の枠の位置は配信データの並び。DB で並べ替えた後はずれていることがあるので、
  // DB (保存キューが読んだ文書) か画像の正本で、その枠に今この語がいるときだけ選ばせる
  const savedWord =
    doc?.slots?.[row.slot]?.word ??
    imageStore.getState().server[slotKeyOf(num, slot ?? row.slot)]?.word
  const inPlace =
    savedWord === undefined || baseWord(savedWord) === baseWord(row.word)
  // 並べ替え・移動を送り終えるまでは枠が決まらないので選ばせない (画像は枠の位置で持つ)
  const canPick = Boolean(ctx?.token && slot && inPlace && pendingCount === 0)
  const save = useImageSave(num, slot ?? row.slot)
  const image = url ? (
    <img
      class="wl-img"
      loading="lazy"
      {...wordImage(url, 34, row.word)}
      alt={row.word}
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
        aria-label={`${row.word} の画像を選び直す`}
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
          word={row.word}
          // 選び直した画像は元画像つき。無ければ表示用の URL だけ渡し、ピッカーが取り直す
          current={override ?? (url ? { url, hash: '' } : null)}
          onClose={() => setIsOpen(false)}
          onEditWord={ctx ? () => ctx.openEditor(num, row.slot) : undefined}
        />
      ) : null}
    </>
  )
}

type Kind = 'kind-h' | 'kind-m' | 'kind-g'
const kindOf = (slot: string): Kind =>
  slot.startsWith('wm') ? 'kind-m' : 'kind-h'
const KIND_LABEL: Record<Kind, string> = {
  'kind-h': '人',
  'kind-m': '物',
  'kind-g': '念',
}
const KIND_OF_LABEL: Record<string, Kind> = {
  人: 'kind-h',
  物: 'kind-m',
  念: 'kind-g',
}

type ExtraItem = { name: string; tags: string[]; labels: string[] }

/** タグ・ラベルを語の記法に戻す (TaggedWord に渡す) */
const toWord = (item: ExtraItem) =>
  item.name +
  item.tags.map((t) => '#' + t).join('') +
  item.labels.map((l) => ' -' + l).join('')

/**
 * 人 / 物 / 念 の 1 欄 ("信長,空海#a -n") から、語の行に出ていない語を取り出す。
 * "ニーナ#a,#b" のように同じ語が続くものは 1 つにまとめてタグを合わせる
 */
function extraItems(raw: string, shownNames: Set<string>): ExtraItem[] {
  const out: ExtraItem[] = []
  for (const item of parseTaggedItems(raw)) {
    const { base, labels } = parseWord(item.base || item.label)
    const own = parseWord(item.label).labels
    if (shownNames.has(nameOf(base))) continue
    const allLabels = [...new Set([...labels, ...own])]
    const same = out.find((x) => x.name === base)
    if (same) {
      same.tags = [...new Set([...same.tags, ...item.tags])]
      same.labels = [...new Set([...same.labels, ...allLabels])]
    } else out.push({ name: base, tags: item.tags, labels: allLabels })
  }
  return out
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
  // 代表①② と確定状態 (編集画面で選ぶもの)。読めるまでは枠の順で出す
  const rep = useRepInfo(d.num)
  const rows = shownRows(d, rep)
  // 語の行にはタグ込みの語 (鯉#g) がそのまま出ている。同じものを
  // タグ行にもう一度出すと、1 枚のカードに同じ語が 2 回並ぶ
  const shownNames = new Set(rows.map((row) => nameOf(row.word)))
  // 人 / 物 / 念 のうち、上の語の行に大きく出していないものだけをチップにする。
  // 以前は 人 / 物 の生の文字列、wh1〜wm2 の枠、タグ付きの語 を別々に並べていて、
  // 代表の語が 1 枚のカードに 3〜4 回出ていた。タグはその語のチップの中に付ける
  const extras = (
    [
      ['人', d.hito],
      ['物', d.mono],
      ['念', d.gainen],
    ] as const
  )
    .map(([label, raw]) => [label, extraItems(raw, shownNames)] as const)
    .filter(([, items]) => items.length > 0)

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
    ...rows
      .filter((row) => open.has(row.slot) && hasMarks(row.word))
      .map((row) => row.word),
    ...extras.flatMap(([label, items]) =>
      items.filter((item) => open.has(`x:${label}:${item.name}`)).map(toWord)
    ),
  ].map((word) => {
    const { base, tags, labels } = parseWord(word)
    return { base, text: marksMeaning(tags, labels, tagNames).join(' ・ ') }
  })

  return (
    <div class="detail-panel">
      <div class="detail-row1">
        {/* 番号の下に代表の確定状態。編集画面の代表欄と同じ文言・色 */}
        <div class="detail-idcol">
          <span class="detail-id">{headingOf(d.num, props.readAs)}</span>
          {rep ? (
            <span class={'detail-rep ' + rep.status}>
              {REP_STATUS_LABEL[rep.status]}
            </span>
          ) : null}
        </div>

        <div class="word-list">
          {rows.map((row) => (
            <div
              key={row.slot}
              class={
                'word-line ' +
                kindOf(row.slot) +
                (open.has(row.slot) ? ' open' : '')
              }
              onClick={() => toggle(row.slot)}
            >
              {/* 人 (wh) か 物 (wm) かは画像の形 (人 = 丸 / 物 = 角丸) と左上の色丸で示す。
                  色はチップの 人 / 物 と同じ。札の列を無くして語の幅を取る */}
              <span class="wl-img-wrap">
                <RowImage num={d.num} row={row} />
                <span class="wl-kind-badge">
                  {KIND_LABEL[kindOf(row.slot)]}
                </span>
              </span>
              {/* ヨミはフリガナの位置。普段は見せずに場所だけ取っておき、
                  タップで出す (出し入れで行の高さ・幅が変わらない) */}
              <span class={'detail-main-word' + (row.dim ? ' dim' : '')}>
                <span class="yomi-host">
                  <TaggedWord word={row.word} showNames />
                  <Yomi class="yomi" kana={row.kana ?? ''} />
                </span>
              </span>
              {repRankOf(rep, row.word) ? (
                <span
                  class={'wl-rep ' + (rep?.status ?? '')}
                  title={`代表${repRankOf(rep, row.word) === 1 ? '①' : '②'}`}
                >
                  {repRankOf(rep, row.word) === 1 ? '①' : '②'}
                </span>
              ) : null}
              {/* 出すのは rankey だけ。スコアのチップ (min-width 120px) を
                  行に置くと縮む余地が無くなり、横スクロールが出ていた */}
              {row.rk ? (
                <span class="wl-meta">
                  <Rankey value={row.rk} />
                </span>
              ) : null}
            </div>
          ))}
        </div>
      </div>

      {extras.length > 0 ? (
        <div class="detail-extras">
          {extras.map(([label, items]) => (
            <div key={label} class={'detail-chip ' + KIND_OF_LABEL[label]}>
              <span class="dc-label">{label}</span>
              {items.map((item) => {
                const key = `x:${label}:${item.name}`
                const word = toWord(item)
                return (
                  <span
                    key={item.name}
                    class={'dc-val' + (hasMarks(word) ? ' tappable' : '')}
                    onClick={hasMarks(word) ? () => toggle(key) : undefined}
                  >
                    <TaggedWord word={word} showNames />
                  </span>
                )
              })}
            </div>
          ))}
        </div>
      ) : null}

      {meanings.length > 0 ? (
        <ul class="detail-meanings">
          {meanings.map((m) => (
            <li key={m.base}>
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
