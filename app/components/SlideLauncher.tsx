import { h } from 'preact'
import { useCallback, useState } from 'preact/hooks'
import type { SlideDeck } from '../lib/slideDeck'
import { useBackGuard } from '../lib/useBackGuard'
import SlidePlayer from './SlidePlayer'
import TestFeatureList, { type TestFeatureAction } from './TestFeatureList'

type Props = {
  deck: SlideDeck
  bookmarks?: Set<string>
  onToggleBm?: (key: string) => void
}

/**
 * スライドの入口 1 行 (feature) と、押すと全画面で重ねるプレイヤー (overlay) を返す。
 * ほかのテストと 1 つの一覧に並べたいときに使う
 */
export function useSlideTest({ deck, bookmarks, onToggleBm }: Props): {
  feature: TestFeatureAction
  overlay: h.JSX.Element | null
} {
  const [isOpen, setIsOpen] = useState(false)
  const close = useCallback(() => setIsOpen(false), [])
  // 端末の «戻る» でプレイヤーだけ閉じる (積まないと PWA ごと閉じる)
  useBackGuard(isOpen, close)

  return {
    feature: {
      id: `${deck.id}-slide`,
      title: deck.title,
      count: `${deck.items.length}件`,
      inputMethod: 'advance',
      onStart: () => setIsOpen(true),
    },
    overlay: isOpen ? (
      <SlidePlayer
        deck={deck}
        bookmarks={bookmarks}
        onToggleBm={onToggleBm}
        onQuit={close}
      />
    ) : null,
  }
}

// テスト一覧に「スライド」の入口を 1 行出し、押すと全画面のプレイヤーを重ねる。
// どのグループのテストサブタブにもデッキを渡すだけで置ける。
function SlideLauncher(props: Props) {
  const { feature, overlay } = useSlideTest(props)
  return (
    <>
      <TestFeatureList features={[feature]} />
      {overlay}
    </>
  )
}

export default SlideLauncher
