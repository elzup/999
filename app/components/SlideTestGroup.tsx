import { h } from 'preact'
import type { ComponentChildren } from 'preact'
import type { SlideDeck } from '../lib/slideDeck'
import SlideLauncher from './SlideLauncher'
import SubTabGroup from './SubTabGroup'
import Screen from './Screen'

/** 本体とテストを 1 つの部品で描き分けるタブの props (カード・π・年号・九九) */
export type TestViewProps = {
  /** main: 本体 (一覧と詳細) / test: テストの設定・一覧・記録 (テストサブタブ) */
  view?: 'main' | 'test'
  /** テストサブタブで一覧の下に置くスライドの入口 */
  slide?: ComponentChildren
}

type Props = {
  // 'subtab.<group>' の <group>。サブタブの選択状態の保存先になる。
  group: string
  mainLabel: string
  deck: SlideDeck
  bookmarks?: Set<string>
  onToggleBm?: (key: string) => void
  children: ComponentChildren
  /**
   * テストサブタブの中身。渡すとスライドの入口 (slide) をそのタブのテスト一覧の下に置いてもらう
   * (数字タブと同じく、テストはすべてテストサブタブに並べる)。省略するとスライドの入口だけ
   */
  test?: (slide: ComponentChildren) => ComponentChildren
}

// サブタブを持たないグループに、下サブタブ「<本体> / テスト」を足す。
// 本体 (children) は元のタブをそのまま置き、テスト側にそのタブのテストとスライドの入口を出す。
function SlideTestGroup({
  group,
  mainLabel,
  deck,
  bookmarks,
  onToggleBm,
  children,
  test,
}: Props) {
  const slide = (
    <SlideLauncher deck={deck} bookmarks={bookmarks} onToggleBm={onToggleBm} />
  )
  return (
    <SubTabGroup
      storageKey={`subtab.${group}`}
      tabs={[
        { id: 'main', label: mainLabel, render: () => children },
        {
          id: 'test',
          label: 'テスト',
          render: () =>
            test ? test(slide) : <Screen main={null} dock={slide} />,
        },
      ]}
    />
  )
}

export default SlideTestGroup
