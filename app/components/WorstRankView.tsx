// 候補タブ 代表 > 悪い順。1000 番号を悪い方から PAGE_SIZE ずつのページで出す (D-0238。ページ送りは Dock の WorstPager)。
// 並び: 語なし → 評価 -1 しか無い → 代表 ①② の良い方 (代表が無ければ一番良い語) の型が悪い順。
// 開くとティアカバーと、表から作った良い当て方を出す。判定は app/lib/worstRank.ts
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { NumberEntry } from '../data/schema'
import type { NumberView } from '../lib/numberView'
import { useNumberContext } from '../lib/numberContext'
import { useReadingTables } from '../lib/reading'
import {
  LEVEL,
  patternName,
  readingIdeas,
  worstIdOf,
  worstRows,
  type Graded,
  type GradedWord,
  type WorstRow,
} from '../lib/worstRank'
import GradeBadge from './GradeBadge'
import Rankey from './Rankey'
import { StructuredWord } from './TaggedWord'
import TierCover from './TierCover'
import { DockRow } from './Screen'
import { repMark } from '../lib/repMark'

/** 1 ページの番号の数。直す相手を探す画面なので、1 画面で見渡せるくらい (1000 を並べても見ない) */
export const PAGE_SIZE = 30
/** 悪い順に並べる番号の数 (000〜999。worstRows がいつも全部を返す) */
const NUMBER_COUNT = 1000
export const PAGE_COUNT = Math.ceil(NUMBER_COUNT / PAGE_SIZE)
/** 番号を開いたときのティアカバーの倍率。ミニ表示 (約 82px) のままだと格子が読めず、拡大表示ほどは要らない */
const TIER_COVER_SCALE = 1.5

const pageRange = (page: number) => {
  const from = page * PAGE_SIZE
  return { from, to: Math.min(from + PAGE_SIZE, NUMBER_COUNT) }
}

/**
 * Dock のページ送り ‹ 前 / 31–60 / 1000 / 次 › (P-1、D-0238)。
 *   先頭のページ: ‹ 前 は押せない / 途中: 両方押せる / 最後のページ: 次 › は押せない
 * 読み込み中は出さない (呼ぶ側が出し分ける)
 */
export function WorstPager({
  page,
  onPage,
}: {
  page: number
  onPage: (page: number) => void
}) {
  const { from, to } = pageRange(page)
  return (
    <DockRow>
      <div class="wr-pager">
        <button
          type="button"
          class="filter-btn"
          disabled={page === 0}
          onClick={() => onPage(page - 1)}
        >
          ‹ 前
        </button>
        <span class="wr-pager-range">
          {from + 1}–{to} / {NUMBER_COUNT}
        </span>
        <button
          type="button"
          class="filter-btn"
          disabled={page >= PAGE_COUNT - 1}
          onClick={() => onPage(page + 1)}
        >
          次 ›
        </button>
      </div>
    </DockRow>
  )
}

const worstOf = (g: Graded) => patternName(worstIdOf(g))

/** 登録語・良い当て方の 1 行 (B-4、D-0237): 格バッジ + 語 + rankey の塗り、下に当たる型を «[呼び名] 説明» で */
function GradeLine({ g, word }: { g: Graded; word?: GradedWord }) {
  return (
    <li class={'wr-line' + (word?.rating === -1 ? ' is-bad' : '')}>
      <GradeBadge graded={g} />
      {word ? (
        <>
          {word.repRank ? (
            <span class="wr-rep">{repMark(word.repRank)}</span>
          ) : null}
          <StructuredWord
            text={word.word}
            work={word.work}
            labels={word.labels}
          />
          {word.rating === -1 ? <span class="wr-rate">-1</span> : null}
        </>
      ) : null}
      <span class="wr-kana">{g.kana}</span>
      <Rankey value={g.rankey} graded={g} />
      <span class="wr-pat">
        {g.ids.map(patternName).join(' · ')} / 格 {g.tier}
      </span>
    </li>
  )
}

function Detail({
  row,
  entry,
}: {
  row: WorstRow
  entry: NumberEntry | undefined
}) {
  const tables = useReadingTables()
  const ctx = useNumberContext()
  const ideas = useMemo(
    () => (tables ? readingIdeas(tables.rules, row.num) : []),
    [tables, row.num]
  )
  return (
    <div class="wr-detail">
      {/* 図はミニ表示の 1.5 倍で左、右に凡例 (T-3、D-0238)。幅いっぱいの正方形にはしない */}
      {entry ? <TierCover d={entry} scale={TIER_COVER_SCALE} legend /> : null}
      <h4>登録語 (良い順。左は一番悪い型)</h4>
      {row.words.length ? (
        <ul class="wr-lines">
          {row.words.map((w) => (
            <GradeLine key={w.key} g={w} word={w} />
          ))}
        </ul>
      ) : (
        <p class="wr-empty">まだ語がありません</p>
      )}
      <h4>良い当て方 (表から作った読み。語ではない)</h4>
      <ul class="wr-lines">
        {ideas.map((g) => (
          <GradeLine key={g.kana} g={g} />
        ))}
      </ul>
      {ctx ? (
        <button
          type="button"
          class="filter-btn"
          onClick={() => ctx.openEditor(row.num)}
        >
          ✎ 語を編集
        </button>
      ) : null}
    </div>
  )
}

function Summary({ row }: { row: WorstRow }) {
  if (row.level === LEVEL.none) return <span class="wr-best none">語なし</span>
  if (row.level === LEVEL.onlyBad)
    return <span class="wr-best none">評価 -1 の語しか無い</span>
  const basis = row.basis
  if (!basis) return null
  return (
    <span class="wr-best">
      <span class="wr-word">
        {row.fromRep ? repMark(basis.repRank) : '代表なし'}{' '}
        <StructuredWord
          text={basis.word}
          work={basis.work}
          labels={basis.labels}
        />
      </span>
      <span class="wr-pat">{worstOf(basis)}</span>
    </span>
  )
}

export default function WorstRankView({
  views,
  entries,
  loadedHundreds,
  page,
}: {
  /** DB の番号文書 (代表・評価を見る)。百の位 10 個を読み終えるまでは途中の分 */
  views: NumberView[]
  entries: Map<string, NumberEntry>
  loadedHundreds: number
  /** 何ページ目か (0 始まり)。ページ送りは Dock の WorstPager */
  page: number
}) {
  const [open, setOpen] = useState<string | null>(null)
  // ページを替えたら開いていた番号は閉じる (前のページの番号が開いたまま残らないように)
  useEffect(() => setOpen(null), [page])
  const isLoading = loadedHundreds < 10
  // 親は描くたびに配列を作り直すので、中身の文書が同じなら前の配列を使う
  // (開け閉めのたびに 1000 番号を採点し直さない)
  const stable = useRef<NumberView[]>([])
  if (
    views.length !== stable.current.length ||
    views.some((v, i) => v !== stable.current[i])
  )
    stable.current = views
  const current = stable.current
  // 1000 番号の採点は文書が変わったときだけ。ページ送りは切り出すだけ
  const all = useMemo(
    () => (isLoading ? [] : worstRows(current)),
    [current, isLoading]
  )
  const { from, to } = pageRange(page)
  const rows = all.slice(from, to)
  if (isLoading)
    return <div class="screen-empty">読み込み中 {loadedHundreds}/10</div>
  return (
    // 一覧は下から上へ (一番悪い番号が親指側)
    <div class="wr stack-up" style={{ '--stack-gap': '4px' }}>
      <p class="wr-note">
        悪い方から {from + 1}–{to} 番目 / {NUMBER_COUNT}。語なし → 評価 -1
        しか無い → 代表 ①② の良い方 (代表が無ければ一番良い語)
        の型が悪い順。型の点は仮
      </p>
      <ul class="wr-list stack-up" style={{ '--stack-gap': '4px' }}>
        {rows.map((row) => {
          const isOpen = open === row.num
          return (
            <li key={row.num} class={'wr-row' + (isOpen ? ' open' : '')}>
              <button
                type="button"
                class="wr-head"
                aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? null : row.num)}
              >
                <span class="wr-num">{row.num}</span>
                <Summary row={row} />
              </button>
              {isOpen ? (
                <Detail row={row} entry={entries.get(row.num)} />
              ) : null}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
