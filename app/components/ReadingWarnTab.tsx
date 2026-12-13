import { h } from 'preact'
import { useMemo } from 'preact/hooks'
import type { NumberEntry, RulesData } from '../data/schema'
import { tablesFromRules } from '../lib/reading'
import {
  buildReadingWarns,
  slotLabelOf,
  type ReadingWarn,
} from '../lib/readingWarn'
import { useNumberContext } from '../lib/numberContext'
import Screen, { DockBar } from './Screen'

// 設定 › 読み: 読みが怪しい (⚠) 語の一覧 (W-2, D-0307)。読みルールで読んだ番号 (移す先) ごとにまとめる。
// 押すとその番号の編集をその枠に当てて開く (カードの ⚠ から移せる)

type Props = {
  numbers: NumberEntry[]
  dates: NumberEntry[]
  rules: RulesData
}

/** 語の表示名。タグ (#ｺｰﾄﾞｷﾞｱｽ など) は落とす */
const nameOf = (word: string) => word.replace(/#.*$/, '')

function ReadingWarnTab({ numbers, dates, rules }: Props) {
  const ctx = useNumberContext()
  const groups = useMemo(
    () => buildReadingWarns(tablesFromRules(rules), numbers, dates),
    [rules, numbers, dates]
  )
  const total = groups.reduce((n, group) => n + group.items.length, 0)

  const open = (item: ReadingWarn) =>
    ctx?.openEditor(item.num, item.slot, item.isDate ? 'date' : undefined)

  // 一覧は下 (親指側) から、読みの番号の小さい組が一番下
  const main =
    total === 0 ? (
      <div class="screen-empty">読みが怪しい語はありません</div>
    ) : (
      <div class="stack-up rwarn" style={{ '--stack-gap': '8px' }}>
        {groups.map((group) => (
          <section key={group.read ?? '?'} class="rwarn-group">
            <div class="rwarn-head">
              {group.read ? (
                <>
                  読みでは <b class="rwarn-read">{group.read}</b>
                </>
              ) : (
                '読みルールに無いかなを含む'
              )}
            </div>
            {group.items.map((item) => (
              <button
                key={`${item.num}:${item.slot}`}
                class="rwarn-row"
                onClick={() => open(item)}
              >
                <span class="rwarn-num">{item.num} →</span>
                <span class="rwarn-word">{nameOf(item.word)}</span>
                <span class="rwarn-kana">{item.kana}</span>
                <span class="rwarn-slot">{slotLabelOf(item.slot)}</span>
              </button>
            ))}
          </section>
        ))}
      </div>
    )

  return (
    <Screen
      main={main}
      dock={<DockBar title="読み ⚠" sub={`${total} 件 ・ 押すと編集`} />}
    />
  )
}

export default ReadingWarnTab
