import { h } from 'preact'
import type { NumberEntry, RulesData } from '../data/schema'
import type { TabVisibility } from '../data/storage'
import StorageEstimatePanel from './StorageEstimatePanel'
import RulesPanel from './RulesPanel'
import RecallTab from './RecallTab'
import ActivatePanel from './ActivatePanel'
import SheetSyncPanel from './SheetSyncPanel'
import TabVisibilityPanel from './TabVisibilityPanel'
import SubTabGroup from './SubTabGroup'
import BuildStamp from './BuildStamp'
import OverlapMapTab from './OverlapMapTab'
import ReadingWarnTab from './ReadingWarnTab'
import Screen from './Screen'
import { IconGear, IconTabs } from './Icons'
import { SHEET_EDIT_URL } from '../data/constants'
import type { TabId } from '../data/constants'

type Props = {
  numbers: NumberEntry[]
  /** 日付の辞書 (読みの ⚠ の一覧で 4 桁の peg も見る) */
  dates: NumberEntry[]
  rules?: RulesData
  visibility: TabVisibility
  onVisibilityChange: (next: TabVisibility) => void
  onSelectTab: (id: TabId) => void
}

type SubTab =
  | 'tabs'
  | 'rules'
  | 'reading'
  | 'recall'
  | 'stats'
  | 'overlap'
  | 'general'

const SUB_KEY = 'subtab.misc'

function NoRules() {
  return (
    <Screen
      main={<div class="screen-empty">ルールデータが見つかりません</div>}
    />
  )
}

function MiscTab({
  numbers,
  dates,
  rules,
  visibility,
  onVisibilityChange,
  onSelectTab,
}: Props) {
  const tabSettings = (
    <TabVisibilityPanel
      visibility={visibility}
      onChange={onVisibilityChange}
      onSelectTab={onSelectTab}
    />
  )

  // 先頭のアクティベートを下端 (親指側) に置き、上へ積む
  const general = (
    <div class="settings-top stack-up" style={{ '--stack-gap': '8px' }}>
      <ActivatePanel />
      <SheetSyncPanel />
      <div class="activate-panel">
        <div class="activate-status">外部リンク</div>
        <p class="activate-desc">
          辞書の追加・編集・タグ付けは Google スプレッドシートで行います。
        </p>
        <a
          class="activate-link"
          href={SHEET_EDIT_URL}
          target="_blank"
          rel="noreferrer"
        >
          スプレッドシートを開く
        </a>
        {/* 同じ画面のまま開く (ホーム画面のアプリでもログインが引き継がれる)。D-0073 / D-0076 */}
        <a class="activate-link" href="/console/">
          画像コンソールを開く
        </a>
      </div>
      <StorageEstimatePanel />
      <BuildStamp />
    </div>
  )

  return (
    <SubTabGroup<SubTab>
      storageKey={SUB_KEY}
      // 並び順は変えずに、初回だけ «タブ» を開く (以前の既定)
      defaultId="tabs"
      tabs={[
        {
          id: 'tabs',
          label: 'タブ',
          icon: <IconTabs />,
          render: () => <Screen main={tabSettings} />,
        },
        {
          id: 'rules',
          label: 'ルール',
          render: () => (rules ? <RulesPanel rules={rules} /> : <NoRules />),
        },
        {
          id: 'reading',
          label: '読み',
          render: () =>
            rules ? (
              <ReadingWarnTab numbers={numbers} dates={dates} rules={rules} />
            ) : (
              <NoRules />
            ),
        },
        {
          id: 'recall',
          label: '想起',
          render: () =>
            rules ? <RecallTab numbers={numbers} rules={rules} /> : <NoRules />,
        },
        {
          id: 'stats',
          label: '統計',
          // iframe は自前で高さいっぱいに伸びる。Screen の main に入れると高さが決まらない
          render: () => <iframe class="stats-frame" src="./stats.html" />,
        },
        {
          id: 'overlap',
          label: 'タイル',
          render: () => <OverlapMapTab />,
        },
        {
          id: 'general',
          label: '一般',
          icon: <IconGear />,
          render: () => <Screen main={general} />,
        },
      ]}
    />
  )
}

export default MiscTab
