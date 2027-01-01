// 候補タブの «代表» の «カード» 表示の 1 枚。詳細カード (NumDetailPanel) と同じ見た目で、
// 候補 (割り当て) を全部縦に並べ、語の行をタップして ①② を選ぶ。
// 選んだ時点で確定する (行表示のチップと同じ «選ぶ = 確定»)。
//
// 代表がまだ無い番号は、«確定» で入る既定 (① 人の 1 番手 ② 物の 1 番手) を
// 薄い ①② で先に見せる。押す前に何が確定されるか分かるように。
import { h } from 'preact'
import Yomi from './Yomi'
import {
  candRows,
  REP_STATUS_LABEL,
  repStatusOf,
  type NumberView,
} from '../lib/numberView'
import { confirmOp, defaultPickIds } from '../lib/repPicker'
import { rankeyOf } from '../lib/rankey'
import Rankey from './Rankey'
import { StructuredWord } from './TaggedWord'
import { IconEdit } from './Icons'
import type { SaveMark } from '../lib/pegQueue'
import { wordImage } from '../lib/wordImage'
import { useImageOverrides, withCandImages } from '../lib/imagePicker'
import { repMark } from '../lib/repMark'

const SAVE_LABEL: Record<SaveMark, string> = {
  pending: '保存待ち',
  saved: '保存済み',
  error: '保存失敗',
}

type Props = {
  view: NumberView
  /** 保存の状態 (黄 = 保存待ち / 緑 = 保存済み / 赤 = 失敗)。押せなくはしない */
  mark?: SaveMark
  onPick: (key: string) => void
  onConfirm: () => void
  onOpen?: () => void
}

function RepCard({ view, mark, onPick, onConfirm, onOpen }: Props) {
  const status = repStatusOf(view)
  const images = useImageOverrides()
  const rows = withCandImages(candRows(view), view.num, images)
  const hasPicks = rows.some((row) => row.repRank > 0)
  // 代表が空なら、確定で入る既定の候補を薄く見せる
  const ghost = hasPicks ? [] : defaultPickIds(view)
  const canConfirm = confirmOp(view) !== null

  return (
    <div
      class={'detail-panel rep-card ' + status + (mark ? ' save-' + mark : '')}
      data-num={view.num}
    >
      <div class="detail-row1">
        <div class="detail-idcol">
          <span class="detail-id">{view.num}</span>
          <span class={'detail-rep ' + status}>{REP_STATUS_LABEL[status]}</span>
          {mark ? (
            <span class={'rep-save ' + mark}>{SAVE_LABEL[mark]}</span>
          ) : null}
        </div>
        <div class="word-list">
          {rows.map((row) => {
            const kind = row.side === 'm' ? 'kind-m' : 'kind-h'
            const ghostRank = ghost.indexOf(row.key) + 1
            const rankey = rankeyOf(row.kana, view.num, row.word)
            return (
              <button
                key={row.key}
                class={'word-line rep-line open ' + kind}
                aria-pressed={row.repRank > 0}
                onClick={() => onPick(row.key)}
              >
                {/* 人 / 物 は詳細パネルの語の行と同じく、画像の形と左上の色丸で示す */}
                <span class="wl-img-wrap">
                  {row.imageUrl ? (
                    <img
                      class="wl-img"
                      {...wordImage(row.imageUrl, 34, row.work === 'g')}
                      alt=""
                      loading="lazy"
                    />
                  ) : (
                    <span class="wl-img empty" />
                  )}
                  <span class="wl-kind-badge">
                    {kind === 'kind-m' ? '物' : '人'}
                  </span>
                </span>
                {/* 代表を選ぶ場面なので、ヨミは最初から見せる */}
                <span class="detail-main-word">
                  <span class="yomi-host">
                    <StructuredWord
                      text={row.word}
                      work={row.work}
                      labels={row.labels}
                    />
                    <Yomi class="yomi" kana={row.kana} />
                  </span>
                </span>
                {row.repRank ? (
                  <span class={'wl-rep ' + status}>{repMark(row.repRank)}</span>
                ) : ghostRank ? (
                  <span class="wl-rep ghost" title="確定で入る既定">
                    {repMark(ghostRank)}
                  </span>
                ) : null}
                {rankey ? (
                  <span class="wl-meta">
                    <Rankey value={rankey} />
                  </span>
                ) : null}
              </button>
            )
          })}
        </div>
      </div>
      <div class="detail-foot-actions">
        <button
          class="detail-act act-confirm"
          disabled={!canConfirm}
          onClick={onConfirm}
        >
          <span>
            {status === 'confirmed'
              ? '確定済み'
              : hasPicks
                ? 'この代表で確定'
                : '既定 (①②) で確定'}
          </span>
        </button>
        {onOpen ? (
          <button class="detail-act act-edit" onClick={onOpen}>
            <IconEdit />
            <span>編集</span>
          </button>
        ) : null}
      </div>
    </div>
  )
}

export default RepCard
