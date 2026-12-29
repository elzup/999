import { h } from 'preact'
import type { ComponentChildren } from 'preact'
import { useMemo, useState } from 'preact/hooks'
import NumDetailPanel from './NumDetailPanel'
import DetailSheet from './DetailSheet'
import { numOfBmKey, useNumberContext } from '../lib/numberContext'
import { useSelection } from '../lib/useSelection'
import { Segmented } from './Segmented'
import RecordRanking from './RecordRanking'
import RecordTrendChart from './RecordTrendChart'
import { formatSeconds } from '../lib/recordTrend'
import type { Record as TestRecord } from '../data/schema'

export type ReviewItem = {
  label: string
  /** label の代わりに出す表示 (トランプ) */
  face?: ComponentChildren
  correct: boolean
  userAnswer?: string
  rightAnswer: string
  /** ブックマークキー(例: 'n:573')。bookmarks/onToggleBm と揃ったとき★を出す。 */
  bmKey?: string
  /** テスト中に «あとで見返す» 印を付けた問題 */
  marked?: boolean
  /** タップで詳細パネルを開く番号。無ければ bmKey の番号を使う */
  num?: string
  /** 行の右端に添える一言 (年コードなら 2桁 XY の語) */
  note?: string
  /** 1 問ずつの成績を記録するキー (ChoiceQuestion.statKey) */
  statKey?: string
  /** 問題を出してから答えるまでの時間 */
  ms?: number
  /**
   * 答えが複数ある問題 (曜日の分解など) の列ごとの答え。渡すと 自分の答え→正解 の
   * 代わりに、列ごとの 正解 / スキップ / 不正解 を並べる
   */
  parts?: ReviewPart[]
}

export type ReviewPart = {
  label: string
  answer: string
  /** 選んだもの。選ばなかった (スキップ) は null */
  picked: string | null
}

type Props = {
  title: string
  score: number
  total: number
  time: number
  items: ReviewItem[]
  onClose: () => void
  /** ★トグルを出したいクイズは両方を渡す(番号系クイズの振り返り復習用)。 */
  bookmarks?: Set<string>
  onToggleBm?: (key: string) => void
  /**
   * 出題順に 1 列で並べる (Q1, Q2, …)。渡さなければ 間違えた問題 → 正解 に分ける
   */
  inOrder?: boolean
  /**
   * 一覧のほかの見せ方 (年コードのマップ・グループ)。渡すと «一覧 / …» の切替を出す。
   * open はタイルを押したときに詳細を開く (一覧の行を押したときと同じ)
   */
  views?: ReviewView[]
  /** そのテストの記録 (新しい順、今回の結果を先頭に含む)。渡すと直近の推移を出す */
  history?: TestRecord[]
}

export type ReviewView = {
  id: string
  label: string
  render: (open: (num: string) => void) => ComponentChildren
}

const LIST_VIEW = 'list'

const numOf = (item: ReviewItem) => item.num ?? numOfBmKey(item.bmKey)

function ReviewPanel({
  title,
  score,
  total,
  time,
  items,
  onClose,
  bookmarks,
  onToggleBm,
  inOrder,
  views,
  history,
}: Props) {
  const ctx = useNumberContext()
  const [onlyMarked, setOnlyMarked] = useState(false)
  const [view, setView] = useState(LIST_VIEW)
  const other = views?.find((v) => v.id === view)

  const markedCount = items.filter((i) => i.marked).length
  const shown = onlyMarked ? items.filter((i) => i.marked) : items
  const wrongItems = shown.filter((i) => !i.correct)
  const correctItems = shown.filter((i) => i.correct)
  const wrongTotal = items.filter((i) => !i.correct).length

  // 前へ / 次へ は一覧の並び (不正解 → 正解) で、番号を持つ行だけを送る
  const order = useMemo(() => {
    const nums = (inOrder ? shown : [...wrongItems, ...correctItems])
      .map((item) => (ctx ? numOf(item) : null))
      .filter((num): num is string => Boolean(num))
    return [...new Set(nums)]
    // wrongItems / correctItems は items と onlyMarked から決まる
  }, [items, onlyMarked, ctx, inOrder])
  const { selected: detailNum, select: setDetailNum, nav } = useSelection(order)
  const detail = detailNum
    ? ctx?.numbers.find((entry) => entry.num === detailNum)
    : undefined

  const renderStar = (item: ReviewItem) => {
    if (!onToggleBm || !item.bmKey) return null
    const on = bookmarks ? bookmarks.has(item.bmKey) : false
    const key = item.bmKey
    return (
      <span
        class={'bm-star review-bm ' + (on ? 'on' : '')}
        onClick={(event) => {
          event.stopPropagation()
          onToggleBm(key)
        }}
      >
        {on ? '★' : '☆'}
      </span>
    )
  }

  const rowProps = (item: ReviewItem, kind: 'wrong' | 'correct') => {
    const num = ctx ? numOf(item) : null
    return {
      class:
        'review-item ' +
        kind +
        (item.marked ? ' is-marked' : '') +
        (num ? ' is-openable' : ''),
      onClick: num ? () => setDetailNum(num) : undefined,
    }
  }

  const note = (item: ReviewItem) =>
    item.note ? <span class="review-note">{item.note}</span> : null

  const mark = (item: ReviewItem) =>
    item.marked ? <span class="review-mark">⚑</span> : null

  // 列ごとの答え: 見出しの下に 正解 (緑) / スキップ (点線・正解を薄く) / 不正解 (選んだもの→正解)
  const partChips = (parts: ReviewPart[]) => (
    <span class="review-parts">
      {parts.map((p, i) => {
        const kind =
          p.picked === null ? 'skip' : p.picked === p.answer ? 'ok' : 'ng'
        return (
          <span key={i} class={'review-part is-' + kind}>
            <span class="review-part-label">{p.label}</span>
            <span class="review-part-value">
              {kind === 'ng' ? <s>{p.picked}</s> : null}
              {p.answer}
            </span>
          </span>
        )
      })}
    </span>
  )

  // 出題順に並べる 1 行 (Q 番号・問題・○/×・答え)
  const orderedRow = (item: ReviewItem, i: number) => (
    <div key={'o' + i} {...rowProps(item, item.correct ? 'correct' : 'wrong')}>
      {mark(item)}
      <span class="review-no">Q{i + 1}</span>
      <span class="review-label">{item.face ?? item.label}</span>
      <span class={'review-ox ' + (item.correct ? 'is-ok' : 'is-ng')}>
        {item.correct ? '○' : '×'}
      </span>
      {item.parts ? (
        partChips(item.parts)
      ) : item.correct ? (
        <span class="review-right">{item.rightAnswer}</span>
      ) : (
        <>
          <span class="review-user">{item.userAnswer}</span>
          <span class="review-arrow">&rarr;</span>
          <span class="review-right">{item.rightAnswer}</span>
        </>
      )}
      {note(item)}
      {renderStar(item)}
    </div>
  )

  return (
    <div
      class="rec-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div class="review-panel">
        {other ? (
          <div class="review-map">{other.render(setDetailNum)}</div>
        ) : null}
        <div
          class={'review-list' + (inOrder ? ' is-ordered' : '')}
          hidden={Boolean(other)}
        >
          {inOrder ? (
            shown.map((item) => orderedRow(item, items.indexOf(item)))
          ) : (
            <>
              {wrongItems.length > 0 ? (
                <>
                  <div class="review-section-label">間違えた問題</div>
                  {wrongItems.map((item, i) => (
                    <div key={'w' + i} {...rowProps(item, 'wrong')}>
                      {mark(item)}
                      <span class="review-label">
                        {item.face ?? item.label}
                      </span>
                      <span class="review-user">{item.userAnswer}</span>
                      <span class="review-arrow">&rarr;</span>
                      <span class="review-right">{item.rightAnswer}</span>
                      {note(item)}
                      {renderStar(item)}
                    </div>
                  ))}
                </>
              ) : null}
              <div class="review-section-label">
                正解 ({correctItems.length})
              </div>
              {correctItems.map((item, i) => (
                <div key={'c' + i} {...rowProps(item, 'correct')}>
                  {mark(item)}
                  <span class="review-label">{item.face ?? item.label}</span>
                  <span class="review-right">{item.rightAnswer}</span>
                  {note(item)}
                  {renderStar(item)}
                </div>
              ))}
            </>
          )}
        </div>
        {history ? <RecordRanking records={history} /> : null}
        {history ? <RecordTrendChart records={history} /> : null}
        <div class="review-summary">
          <span class="review-score">
            {score}/{total}
          </span>
          <span class="review-time">{formatSeconds(time)}</span>
          {wrongTotal > 0 ? (
            <span class="review-wrong-count">{wrongTotal}問ミス</span>
          ) : (
            <span class="review-perfect">全問正解</span>
          )}
          {markedCount > 0 ? (
            <button
              class={'review-mark-filter' + (onlyMarked ? ' on' : '')}
              aria-pressed={onlyMarked}
              onClick={() => setOnlyMarked((prev) => !prev)}
            >
              ⚑ 印のみ {markedCount}
            </button>
          ) : null}
          {views?.length ? (
            <span class="review-view-switch">
              <Segmented
                ariaLabel="結果の見せ方"
                options={[{ id: LIST_VIEW, label: '一覧' }, ...views]}
                value={view}
                onChange={setView}
              />
            </span>
          ) : null}
        </div>
        {/* 閉じるはシートの最下段 (親指側) */}
        <div class="rec-panel-header">
          <h3>{title} 結果</h3>
          <button class="rec-btn" onClick={onClose}>
            閉じる
          </button>
        </div>
      </div>

      {detail && ctx ? (
        <div
          class="review-detail"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDetailNum(null)
          }}
        >
          <div class="review-detail-body">
            <DetailSheet nav={nav} onClose={() => setDetailNum(null)}>
              <NumDetailPanel
                d={detail}
                bookmarks={ctx.bookmarks}
                onToggleBm={ctx.onToggleBm}
              />
            </DetailSheet>
          </div>
        </div>
      ) : null}
    </div>
  )
}

export default ReviewPanel
