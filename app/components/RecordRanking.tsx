import { h } from 'preact'
import type { Record as TestRecord } from '../data/schema'
import { formatSeconds, rankRecords } from '../lib/recordTrend'

const dateLabel = (iso: string) => {
  const d = new Date(iso)
  return `${d.getMonth() + 1}/${d.getDate()}`
}

/** 結果画面の «過去の上位 + 今回»。比べる回が無ければ出さない */
function RecordRanking({ records }: { records: TestRecord[] }) {
  const rows = rankRecords(records)
  if (rows.length < 2) return null
  return (
    <table class="rank-table">
      <caption>同じ問題数の上位 (正答数 → タイム順)</caption>
      <tbody>
        {rows.map(({ record, rank, isLatest }) => (
          <tr key={rank} class={isLatest ? 'is-latest' : ''}>
            <td>{rank}位</td>
            <td class="rank-time">{formatSeconds(record.time)}</td>
            <td>
              {record.score}/{record.total}
            </td>
            <td class="rank-date">
              {isLatest ? '今回' : dateLabel(record.date)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export default RecordRanking
