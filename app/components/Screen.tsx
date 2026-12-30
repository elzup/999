import { h } from 'preact'
import type { ComponentChildren } from 'preact'
import { useLayoutEffect, useRef } from 'preact/hooks'
import { holdTestScreen } from '../lib/testScreens'
import { IconClose, IconStar, IconStarOutline } from './Icons'

// 全画面共通の枠。片手持ちで親指が画面の上半分へ伸びないことを最優先にする。
//
//   ┌ main  ─ 読むだけの領域。中身は下端に寄せ、はみ出したら上へスクロール
//   ├ panel ─ Detail Panel。触るものなので dock の直上
//   └ dock  ─ Header / テスト入口 / 設定 / 切り替え / 入力パッド
//
// 以前は DOM 順を変えずに CSS の order で個別クラスを下へ送っていたが、
// 列挙漏れのクラスや flex でない親 (.test-screen) で上に残るものが出た。
// 位置は DOM 順そのもので決め、order は使わない。

type Props = {
  main: ComponentChildren
  panel?: ComponentChildren
  dock?: ComponentChildren
  /** テスト中。Tab Bar ごと覆う全画面にする (.test-screen) */
  isTest?: boolean
  class?: string
  /** 画面全体のタップ (答えを見たあと «どこでも押して次へ» など) */
  onClick?: (e: MouseEvent) => void
}

// 上へまだ続きがあるか。column-reverse (既定) は scrollTop が下端で 0、上へ行くほど負。
// 上端から始める画面 (column) は scrollTop が上端で 0
function markOverflow(el: HTMLElement) {
  const reverse = getComputedStyle(el).flexDirection === 'column-reverse'
  const hiddenAbove = reverse
    ? el.scrollHeight - el.clientHeight - Math.abs(el.scrollTop) > 1
    : el.scrollTop > 1
  el.classList.toggle('is-overflow', hiddenAbove)
}

function Screen({ main, panel, dock, isTest, class: extra, onClick }: Props) {
  const cls = ['screen', isTest ? 'test-screen' : '', extra ?? '']
    .filter(Boolean)
    .join(' ')
  // テストの画面が開いている間は、PWA の入れ替え (読み込み直し) を待たせる。
  // useLayoutEffect なのは、テスト → 結果のように前の画面を閉じて次を開くとき、
  // 次の画面の数え始めを同じ描画の中に収めるため (useEffect だと描いた後になり、間が空く)
  useLayoutEffect(() => (isTest ? holdTestScreen() : undefined), [isTest])
  const mainRef = useRef<HTMLDivElement>(null)
  const lastCurrent = useRef<Element | null>(null)

  // 描くたびに 2 つ合わせる:
  // - 回答中の問題 (.current) が見えていなければ見える所までスクロールする
  // - 上へはみ出しているときだけ上端を薄く消す (.is-overflow)。続きが上にあると分かるように
  useLayoutEffect(() => {
    const el = mainRef.current
    if (!el) return
    // 問題が進んだときだけ動かす (タイマーの再描画で、自分で戻した位置を奪わない)
    const current = el.querySelector<HTMLElement>('.current')
    if (current && current !== lastCurrent.current) {
      current.scrollIntoView({ block: 'nearest' })
    }
    lastCurrent.current = current
    markOverflow(el)
  })

  const onScroll = (e: Event) => markOverflow(e.currentTarget as HTMLDivElement)

  return (
    <div class={cls} onClick={onClick}>
      {/* column-reverse のスクロール領域は初期位置が下端になる。中身を 1 つの
          子に包むので、中身自体の並び順は逆転しない */}
      <div class="screen-main" ref={mainRef} onScroll={onScroll}>
        <div class="screen-main-inner">{main}</div>
      </div>
      {panel ? <div class="screen-panel">{panel}</div> : null}
      {/* dock も main と同じく、画面に収まらないときは下端 (親指側) から見せて上へスクロールする */}
      {dock ? (
        <div class="screen-dock">
          <div class="screen-dock-inner">{dock}</div>
        </div>
      ) : null}
    </div>
  )
}

type DockBarProps = {
  title?: ComponentChildren
  sub?: ComponentChildren
  /** 右端に置く操作 (終了 など)。左端には置かない */
  children?: ComponentChildren
}

// dock の 1 行目 (旧 .pi-header / .year-header)。タイトルは左、操作は右に寄せる
export function DockBar({ title, sub, children }: DockBarProps) {
  return (
    <div class="dock-bar">
      {title || sub ? (
        <div class="dock-bar-text">
          {title ? <span class="dock-bar-title">{title}</span> : null}
          {sub ? <span class="dock-bar-sub">{sub}</span> : null}
        </div>
      ) : null}
      {children ? <div class="dock-bar-actions">{children}</div> : null}
    </div>
  )
}

/**
 * panel に詳細カードを複数枚積むとき (2桁グループの 10 枚、π の 2 枚)。
 * 各カードが自前の ★ / 編集 を持つので、積んだまま見せると上のカードの操作が
 * 画面上半分に来る。枠を先頭カード visible 枚分の高さにしてカード単位でスナップさせ、
 * 先頭のカードを下端 (親指側) に置く。高さはカードごとに違うので実測する。
 * π は 2 枚とも見えないと複数あることが分かりにくいので 2 枚分 (D-0104)
 */
export function PanelCards({
  children,
  visible = 1,
}: {
  children: ComponentChildren
  visible?: number
}) {
  const frameRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const frame = frameRef.current
    const cards = [...(frame?.querySelectorAll('.stack-up > *') ?? [])]
      .slice(0, visible)
      .filter((el): el is HTMLElement => el instanceof HTMLElement)
    if (!frame || cards.length === 0) return
    const height = cards.reduce((sum, el) => sum + el.offsetHeight, 0)
    frame.style.maxHeight = height + 'px'
  })

  return (
    <div class="panel-cards" ref={frameRef}>
      <div class="stack-up">{children}</div>
    </div>
  )
}

/** dock 内の 1 段 (設定の行、切り替えボタン群など) */
export function DockRow({ children }: { children: ComponentChildren }) {
  return <div class="dock-row">{children}</div>
}

/**
 * テスト画面の終了ボタン。全テストで同じ見た目・同じ位置 (DockBar の右端)。
 * «採点» や «一覧へ戻る» のように閉じるのでない操作は icon={false} で × を外す
 */
export function QuitButton({
  onClick,
  label = '終了',
  icon = true,
}: {
  onClick: () => void
  label?: string
  icon?: boolean
}) {
  return (
    <button class="filter-btn quit-btn" onClick={onClick}>
      {icon ? <IconClose /> : null}
      <span>{label}</span>
    </button>
  )
}

/** 詳細パネル最下段の «閉じる» (DetailSheet が置く)。前へ / 次へ より一回り広く目立たせる */
export function CloseButton({ onClick }: { onClick: () => void }) {
  return (
    <button class="detail-act act-close" onClick={onClick}>
      <IconClose />
      <span>閉じる</span>
    </button>
  )
}

/**
 * ブックマークの切り替え。番号カード・トランプカード・2桁グループで同じ見た目。
 * label は «登録済み / ブックマーク» の代わりに出す文言 (2桁: «12_ をブックマーク»)
 */
export function BookmarkButton({
  on,
  onToggle,
  label,
}: {
  on: boolean
  onToggle: () => void
  label?: { on: string; off: string }
}) {
  return (
    <button
      class={'detail-act act-bm' + (on ? ' on' : '')}
      onClick={onToggle}
      aria-pressed={on}
      aria-label={on ? 'ブックマークを外す' : 'ブックマークに追加'}
    >
      {on ? <IconStar /> : <IconStarOutline />}
      <span>
        {on ? (label?.on ?? '登録済み') : (label?.off ?? 'ブックマーク')}
      </span>
    </button>
  )
}

export default Screen
