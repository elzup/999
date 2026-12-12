import { h } from 'preact'
import type { ComponentChildren } from 'preact'
import { useCallback, useEffect, useRef, useState } from 'preact/hooks'
import { loadSubTab, saveSubTab } from '../data/storage'

export type SubTabDef<Id extends string> = {
  id: Id
  label: string
  /** 見出しの前に出す小さなアイコン (設定 › タブ・一般 など、場所の目印にしたいものだけ) */
  icon?: ComponentChildren
  render: () => ComponentChildren
}

type Props<Id extends string> = {
  // 選択中のサブタブを覚えておく localStorage キー ('subtab.card' など)。
  storageKey: string
  tabs: readonly SubTabDef<Id>[]
  /** 未保存のときに開くタブ。省略時は先頭 */
  defaultId?: Id
}

// グループ共通の下サブタブ (.sub-tab-switch)。選んだタブの中身だけを描画し、
// 切り替えはその下 (Tab Bar の直上) に置く。
// テスト中は各タブの .test-screen がこの切り替えごと覆うので、状態の引き回しは要らない。
function SubTabGroup<Id extends string>({
  storageKey,
  tabs,
  defaultId,
}: Props<Id>) {
  const [sub, setSub] = useState<Id>(() =>
    loadSubTab(
      storageKey,
      tabs.map((tab) => tab.id),
      defaultId ?? tabs[0].id
    )
  )

  const handleSub = useCallback(
    (next: Id) => {
      saveSubTab(storageKey, next)
      setSub(next)
    },
    [storageKey]
  )

  const active = tabs.find((tab) => tab.id === sub) ?? tabs[0]

  // タブが幅に収まらず横にスクロールするとき、選んでいるタブを見える所へ寄せる
  const activeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [active.id])

  return (
    <div class="sub-tab-group">
      {active.render()}
      <div class="sub-tab-switch">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            ref={tab.id === active.id ? activeRef : undefined}
            class={'sub-tab-btn' + (tab.id === active.id ? ' active' : '')}
            onClick={() => handleSub(tab.id)}
          >
            {tab.icon ? (
              <span class="sub-tab-icon" aria-hidden="true">
                {tab.icon}
              </span>
            ) : null}
            {tab.label}
          </button>
        ))}
      </div>
    </div>
  )
}

export default SubTabGroup
