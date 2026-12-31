// 編集画面の欄の «⋯» メニュー。側 (人・物・動作) の切り替えと、たまにしか使わない操作
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { Segmented } from './Segmented'

export type MenuItem = {
  label: string
  /** 選べない理由。null なら選べる */
  why: string | null
  danger?: boolean
  onSelect: () => void
}

/** 要素が見えている範囲: はみ出しを切る祖先と画面の重なり */
function visibleRect(el: HTMLElement) {
  let top = 0
  let bottom = window.innerHeight
  for (let p = el.parentElement; p; p = p.parentElement) {
    const { overflowY } = getComputedStyle(p)
    if (overflowY === 'visible') continue
    const rect = p.getBoundingClientRect()
    top = Math.max(top, rect.top)
    bottom = Math.min(bottom, rect.bottom)
  }
  return { top, bottom }
}

/** 側 (人・物・動作) の選択肢。番号は 人・物、カードは 人・物・動作 */
export type SideOption = { id: string; label: string }

/**
 * たまにしか使わない操作をまとめる «⋯»。外を押すか Esc で閉じる。
 * 番号とカードの編集画面の欄で同じものを使う
 */
export default function WordCardMenu({
  sides,
  side,
  sideWhy,
  onSwitchSide,
  items,
}: {
  sides: SideOption[]
  /** 今の側 (sides の id) */
  side: string
  /** 側を変えられない理由。null なら変えられる */
  sideWhy: string | null
  onSwitchSide: (next: string) => void
  items: MenuItem[]
}) {
  const [isOpen, setIsOpen] = useState(false)
  // 下に入りきらない (一番下のカード) ときは上に開く。見える範囲は、はみ出しを切る祖先 (一覧のスクロール) で決まる
  const [isUp, setIsUp] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!isOpen) {
      setIsUp(false)
      return
    }
    const anchor = box.current
    const menu = pop.current
    if (!anchor || !menu) return
    const view = visibleRect(anchor)
    const at = anchor.getBoundingClientRect()
    const height = menu.offsetHeight + 4
    const below = view.bottom - at.bottom
    const above = at.top - view.top
    setIsUp(below < height && above > below)
  }, [isOpen])
  useEffect(() => {
    if (!isOpen) return
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return
      if (
        event.type === 'pointerdown' &&
        box.current?.contains(event.target as Node)
      )
        return
      setIsOpen(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [isOpen])

  return (
    <div class="nd-menu" ref={box}>
      <button
        type="button"
        class={'nd-del' + (isOpen ? ' on' : '')}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label="その他の操作"
        title="その他の操作"
        onClick={() => setIsOpen((prev) => !prev)}
      >
        ⋯
      </button>
      {isOpen ? (
        <div ref={pop} class={'nd-menu-pop' + (isUp ? ' up' : '')} role="menu">
          <div class="nd-menu-side">
            <Segmented
              ariaLabel={sides.map((o) => o.label).join('か') + 'か'}
              options={sides}
              value={side}
              disabled={sideWhy !== null}
              onChange={(next) => {
                if (next === side) return
                setIsOpen(false)
                onSwitchSide(next)
              }}
            />
            {sideWhy ? <small>{sideWhy}</small> : null}
          </div>
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              class={'nd-menu-item' + (item.danger ? ' danger' : '')}
              disabled={item.why !== null}
              onClick={() => {
                setIsOpen(false)
                item.onSelect()
              }}
            >
              {item.label}
              {item.why ? <small>{item.why}</small> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
