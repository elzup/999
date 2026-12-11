import { h } from 'preact'
import { DIGIT_COLORS } from '../data/constants'

// core kana for digits 0-6
export const Z_KANA: Record<string, string> = {
  '0': 'ん',
  '1': 'い',
  '2': 'に',
  '3': 'さ',
  '4': 'し',
  '5': 'こ',
  '6': 'ろ',
}

export type CodeGroup = {
  key: string
  items: string[]
  /** 箱と見出しの色 */
  color: string
  /** 見出しの番号の横に添える一言 (コードの読み・規則) */
  note: string
}

type Edges = Record<string, { rule: string; color: string }>

// up / down の箱の色は年マップの帯と同じ
const EDGE: Edges = {
  up: { rule: 'X=Z', color: '#e5e7eb' },
  down: { rule: 'Y=Z', color: '#6b7280' },
}

/**
 * MYコードの組 (D-0299)。月が Z と同じ up を足し、年頭の十の位 X・一の位 Y が Z と同じものを mid・down と呼ぶ。
 * mid・down の色は年コードの up・down と同じ (同じ見方なので)
 */
export const MY_EDGE: Edges = {
  up: { rule: '月=Z', color: '#f0abfc' },
  mid: EDGE.up,
  down: EDGE.down,
}

/** [組, 中身] の並びに箱の色と見出しの一言を付ける。edges に無い組はコード 0〜6 */
export function toCodeGroups(
  groups: [string, string[]][],
  edges: Edges = EDGE
): CodeGroup[] {
  return groups.map(([key, items]) => ({
    key,
    items,
    color: edges[key]?.color ?? DIGIT_COLORS[Number(key)],
    note: edges[key]?.rule ?? Z_KANA[key],
  }))
}

/**
 * コードごとの組を箱で囲み、中を 2 個ずつのペアで並べる (年コード・MYコードの «末尾グループ»)。
 * stack-up で下から積むので、groups の先頭が最下段になる
 */
function CodeGroups({
  groups,
  renderOne,
}: {
  groups: CodeGroup[]
  renderOne: (item: string) => h.JSX.Element
}) {
  return (
    <div class="stack-up" style={{ '--stack-gap': '8px' }}>
      {groups.map(({ key, items, color, note }) => {
        const pairs: string[][] = []
        for (let i = 0; i < items.length; i += 2) {
          pairs.push(items.slice(i, i + 2))
        }
        return (
          <section
            key={key}
            class="d3-z-section stack-up"
            style={{ '--c': color, '--stack-gap': '6px' }}
          >
            <div class="d3-z-label">
              <span style={{ color: 'var(--c)' }}>{key}</span>
              <span style={{ color: 'var(--text2)', marginLeft: '4px' }}>
                {note}
              </span>
              <span
                style={{
                  color: 'var(--text2)',
                  marginLeft: '4px',
                  fontSize: '11px',
                }}
              >
                ({items.length})
              </span>
            </div>
            <div class="d3-pairs">
              {pairs.map((pair, pi) => (
                <div key={pi} class="d3-pair">
                  {renderOne(pair[0])}
                  {pair[1] ? (
                    <>
                      <div class="d3-pair-sep" />
                      {renderOne(pair[1])}
                    </>
                  ) : null}
                </div>
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}

export default CodeGroups
