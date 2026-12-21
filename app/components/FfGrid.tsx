import { useMemo } from 'preact/hooks'
import Screen from './Screen'
import DetailSheet from './DetailSheet'
import { useSelection } from '../lib/useSelection'
import { getFfRows, type FfRow } from '../lib/ffQuiz'

// HEX › 確認 の 16×16 の格子 (D-0318, A-2)。行 = 上位桁、列 = 下位桁。
// マスを押すと詳細パネルに語・10 進・2 進を出す。

const DIGITS = '0123456789ABCDEF'.split('')
// 一覧と同じく先頭 (0_) を下端 (親指側) に置くので、上の行は F_ から描く
const ROWS_TOP_DOWN = [...DIGITS].reverse()
// 44px のマスに 10px の字で収まるのが 3 字
const CELL_KANA_CHARS = 3

export const FF_TYPE_COLOR: Record<string, string> = {
  NN: 'var(--green, #34d399)',
  NC: 'var(--blue, #60a5fa)',
  CN: 'var(--amber, #fbbf24)',
  CC: 'var(--pink, #f472b6)',
}

const TYPE_LABEL: Record<string, string> = {
  NN: '数・数',
  NC: '数・字',
  CN: '字・数',
  CC: '字・字',
}

export function TypeBadge({ type }: { type: string }) {
  return (
    <span
      class="ff-type-badge"
      style={{ '--t': FF_TYPE_COLOR[type] ?? 'var(--text2)' }}
    >
      {type} {TYPE_LABEL[type] ?? ''}
    </span>
  )
}

/** 英字の桁だけ色を変える (数字の桁と見分ける) */
export function HexDigits({ hex }: { hex: string }) {
  return (
    <>
      {[...hex].map((ch, i) =>
        /[A-F]/.test(ch) ? (
          <span key={i} class="ff-hex-letter">
            {ch}
          </span>
        ) : (
          ch
        )
      )}
    </>
  )
}

const cellKana = (row: FfRow) =>
  [...(row.kana || row.word || '—')].slice(0, CELL_KANA_CHARS).join('')

function FfDetail({ row }: { row: FfRow }) {
  return (
    <div class="detail-panel ff-detail">
      <div class="ff-detail-word">
        {row.word || '—'}
        {row.kana && row.kana !== row.word ? (
          <span class="ff-detail-kana">{row.kana}</span>
        ) : null}
      </div>
      <dl class="ff-detail-facts">
        <dt>10進</dt>
        <dd>{row.exp}</dd>
        <dt>2進</dt>
        <dd>
          {row.bin.slice(0, 4)} {row.bin.slice(4)}
        </dd>
        <dt>読み</dt>
        <dd>{row.read}</dd>
      </dl>
    </div>
  )
}

function FfGrid() {
  // 語データは描画前に注入済み (App の applyData)。マウント中は変わらない
  const rows = useMemo(getFfRows, [])
  const byHex = useMemo(() => new Map(rows.map((r) => [r.hex, r])), [rows])
  const order = useMemo(() => rows.map((r) => r.hex), [rows])
  const { selected, toggle, clear, nav } = useSelection<string>(order)
  const selRow = selected === null ? null : (byHex.get(selected) ?? null)

  const main = (
    <div class="ff-grid-scroll">
      <table class="ff-grid">
        <tbody>
          {ROWS_TOP_DOWN.map((hi) => (
            <tr key={hi}>
              <th>{hi}</th>
              {DIGITS.map((lo) => {
                const row = byHex.get(hi + lo)
                if (!row) return <td key={lo} />
                return (
                  <td key={lo}>
                    <button
                      type="button"
                      class={
                        'ff-cell' + (selected === row.hex ? ' selected' : '')
                      }
                      style={{ '--t': FF_TYPE_COLOR[row.type] }}
                      onClick={() => toggle(row.hex)}
                    >
                      <span class="ff-cell-hex">{row.hex}</span>
                      <span class="ff-cell-kana">{cellKana(row)}</span>
                    </button>
                  </td>
                )
              })}
            </tr>
          ))}
          <tr>
            <th />
            {DIGITS.map((lo) => (
              <th key={lo}>{lo}</th>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  )

  const panel = selRow ? (
    <DetailSheet
      head={{
        id: <HexDigits hex={selRow.hex} />,
        sub: <TypeBadge type={selRow.type} />,
      }}
      nav={nav}
      onClose={clear}
    >
      <FfDetail row={selRow} />
    </DetailSheet>
  ) : null

  return <Screen main={main} panel={panel} />
}

export default FfGrid
