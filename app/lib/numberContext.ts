import type { ReadAs } from './dateKeys'
import { createContext } from 'preact'
import { useContext } from 'preact/hooks'
import type { NumberEntry } from '../data/schema'

/**
 * 結果ビューなど、どのタブの中からでも番号の詳細パネルと編集を開くための文脈。
 * テストのタブ 9 つに props を通さずに済ませる。
 */
export type NumberContextValue = {
  numbers: NumberEntry[]
  bookmarks: Set<string>
  onToggleBm: (key: string) => void
  /** 編集をオーバーレイで開く。今のタブ (テストの結果ビュー) は閉じない */
  /** slot を渡すとその枠のカードに入力を当てて開く (画像のピッカーの «✎ 語» から) */
  /** focus = 選んで開く行 (割り当ての ID。画像の画面からは枠の名前) */
  openEditor: (num: string, focus?: string, readAs?: ReadAs) => void
  /** タグの表示名 (res → アトリエ)。シートの tags タブから配信データに載せる */
  tagNames?: Record<string, string>
  /** タグの正式名 (title)。略称でなく正式名で見せたい所 (グループ画面) 用 */
  tagTitles?: Record<string, string>
  /** 編集用の通行証。詳細パネルの画像から候補のシートを開くのに使う (D-0088 E-1)。未ログインなら空 */
  token?: string
}

export const NumberContext = createContext<NumberContextValue | null>(null)

export const useNumberContext = () => useContext(NumberContext)

/** 'n:573' → '573'。番号以外のキー (カード等) は null */
export function numOfBmKey(key: string | undefined): string | null {
  const match = key?.match(/^n:(\d{3})$/)
  return match ? match[1] : null
}
