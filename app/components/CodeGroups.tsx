import { h } from 'preact'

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

/**
 * コードごとの組を箱で囲み、中を 2 個ずつのペアで並べる (年コード・下3桁の «末尾グループ»)。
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
