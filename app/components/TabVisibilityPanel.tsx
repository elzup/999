import { h } from 'preact'
import { useCallback } from 'preact/hooks'
import { BAR_TAB_LABELS, TAB_GROUPS } from '../data/constants'
import type { TabId } from '../data/constants'
import type { TabVisibility } from '../data/storage'
import { TAB_ICONS } from './tabIcons'

type Props = {
  visibility: TabVisibility
  onChange: (next: TabVisibility) => void
  onSelectTab: (id: TabId) => void
}

// タブの表示切り替え。組ごとに 2 列で並べ、アイコンの色で組を見分ける。
// アイコンと名前を押すとそのタブへ移り、右のスイッチで表示を切り替える
function TabVisibilityPanel({ visibility, onChange, onSelectTab }: Props) {
  const toggle = useCallback(
    (id: TabId) => {
      if (id === 'misc') return
      onChange({ ...visibility, [id]: !visibility[id] })
    },
    [visibility, onChange]
  )

  const renderTab = (id: TabId) => {
    const disabled = id === 'misc'
    const on = visibility[id]
    return (
      <div key={id} class={'tab-visibility-row' + (on ? '' : ' off')}>
        <button
          type="button"
          class="tab-visibility-open"
          onClick={() => onSelectTab(id)}
        >
          {TAB_ICONS[id]}
          <span class="tab-visibility-label">{BAR_TAB_LABELS[id]}</span>
        </button>
        <button
          type="button"
          class={
            'toggle-switch' + (on ? ' on' : '') + (disabled ? ' disabled' : '')
          }
          onClick={() => toggle(id)}
          disabled={disabled}
          aria-pressed={on}
          aria-label={`${BAR_TAB_LABELS[id]}を${on ? '非表示' : '表示'}にする`}
        >
          <span class="toggle-knob" />
        </button>
      </div>
    )
  }

  return (
    <div class="tab-groups stack-up" style={{ '--stack-gap': '8px' }}>
      {TAB_GROUPS.map((group) => (
        <section key={group.id} class={'tab-group is-' + group.id}>
          <div class="tab-group-title">{group.label}</div>
          <div class="grid-up" style={{ '--cols': 2, '--gap': '6px' }}>
            {group.tabs.map(renderTab)}
          </div>
        </section>
      ))}
    </div>
  )
}

export default TabVisibilityPanel
