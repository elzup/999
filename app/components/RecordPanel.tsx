import { useMemo, useState } from 'preact/hooks'
import type { Record } from '../data/schema'
import { buildTrend } from '../lib/recordTrend'
import RecordTrendChart from './RecordTrendChart'
import { Segmented } from './Segmented'

const VIEW_OPTIONS = [
  { id: 'chart', label: 'グラフ' },
  { id: 'list', label: 'リスト' },
] as const
type View = (typeof VIEW_OPTIONS)[number]['id']

type Props = {
  title: string
  records: Record[]
  onDelete: (index: number) => void
  onClear: () => void
  onClose: () => void
}

function RecordPanel({ title, records, onDelete, onClear, onClose }: Props) {
  // グラフは 2 回以上 (途中でやめた回を除いて) あるときだけ。無ければリストだけ出す
  const hasChart = useMemo(
    () => buildTrend(records).points.length >= 2,
    [records]
  )
  const [view, setView] = useState<View>('chart')
  const shown = hasChart ? view : 'list'
  return (
    <div
      class="rec-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div class="rec-panel">
        {hasChart ? (
          <div class="rec-view-switch">
            <Segmented
              ariaLabel="記録の見せ方"
              options={VIEW_OPTIONS}
              value={shown}
              onChange={setView}
            />
          </div>
        ) : null}
        {shown === 'chart' ? (
          <RecordTrendChart records={records} latestLabel="最新" />
        ) : (
          <RecordList records={records} onDelete={onDelete} />
        )}
        {/* 閉じる・全削除はシートの最下段 (親指側) */}
        <div class="rec-panel-header">
          <h3>
            {title} 記録 ({records.length}件)
          </h3>
          {records.length > 0 && (
            <button class="rec-btn danger" onClick={onClear}>
              全削除
            </button>
          )}
          <button class="rec-btn" onClick={onClose}>
            閉じる
          </button>
        </div>
      </div>
    </div>
  )
}

type RecordListProps = {
  records: Record[]
  onDelete: (index: number) => void
}

function RecordList({ records, onDelete }: RecordListProps) {
  if (records.length === 0) {
    return (
      <div class="rec-panel-list">
        <div
          style={{
            textAlign: 'center',
            color: 'var(--text2)',
            padding: '20px 0',
          }}
        >
          記録なし
        </div>
      </div>
    )
  }

  return (
    <div class="rec-panel-list">
      {records.map((r, i) => (
        <div key={i} class="rec-row">
          <span class="rec-date">{r.date.slice(5, 16).replace('T', ' ')}</span>
          <span class="rec-mode">{r.mode === 'train' ? '連想' : '選択'}</span>
          <span
            class="rec-score"
            style={{ color: i === 0 ? 'var(--accent)' : 'var(--text)' }}
          >
            {r.mode === 'train' ? `${r.total}枚` : `${r.score}/${r.total}`}
          </span>
          <span class="rec-time">{r.time}秒</span>
          <button class="rec-del" onClick={() => onDelete(i)}>
            ×
          </button>
        </div>
      ))}
    </div>
  )
}

export default RecordPanel
