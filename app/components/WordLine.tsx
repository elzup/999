// 詳細パネルの語の 1 行 (画像 + 区分の丸 + 語)。数字とカードの詳細で共通に使う
import { h, type ComponentChildren } from 'preact'

export type Kind = 'kind-h' | 'kind-m' | 'kind-g' | 'kind-a'

export const KIND_LABEL: Record<Kind, string> = {
  'kind-h': '人',
  'kind-m': '物',
  'kind-g': '念',
  'kind-a': '動',
}

type Props = {
  kind: Kind
  image: ComponentChildren
  word: ComponentChildren
  dim?: boolean
  open?: boolean
  onClick?: () => void
  /** 行の右側 (代表の印・rankey) */
  children?: ComponentChildren
}

export function WordLine({
  kind,
  image,
  word,
  dim,
  open,
  onClick,
  children,
}: Props) {
  return (
    <div class={'word-line ' + kind + (open ? ' open' : '')} onClick={onClick}>
      {/* 区分は画像の形と左上の色丸で示す。色はチップの 人 / 物 と同じ */}
      <span class="wl-img-wrap">
        {image}
        <span class="wl-kind-badge">{KIND_LABEL[kind]}</span>
      </span>
      <span class={'detail-main-word' + (dim ? ' dim' : '')}>{word}</span>
      {children}
    </div>
  )
}
