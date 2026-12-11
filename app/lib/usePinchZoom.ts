import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'

// 要素の中身を指 2 本のピンチ (と Mac のトラックパッドのピンチ = ctrl + wheel) で拡大縮小する。
// 1 本指はブラウザのスクロールに任せ (touch-action: pan-x pan-y)、拡大の中心にある点が指の下に残るように
// スクロール位置を合わせる。アプリは viewport で user-scalable=no なので、ページ全体の拡大は起きない

type Options = { min: number; max: number }

// トラックパッドのピンチは deltaY が小さく細かく来る。1 あたり約 1% の拡大にする
const WHEEL_RATE = 0.01

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value))

type Anchor = { x: number; y: number; px: number; py: number }

export function usePinchZoom<T extends HTMLElement>({ min, max }: Options) {
  const ref = useRef<T>(null)
  const [zoom, setZoom] = useState(1)
  const zoomRef = useRef(zoom)
  zoomRef.current = zoom
  // 拡大の中心: 中身の座標 (拡大前の単位) と、それを置きたい要素の中の位置
  const anchor = useRef<Anchor | null>(null)

  useLayoutEffect(() => {
    const el = ref.current
    const at = anchor.current
    if (!el || !at) return
    el.scrollLeft = at.x * zoom - at.px
    el.scrollTop = at.y * zoom - at.py
  }, [zoom])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const zoomAround = (next: number, clientX: number, clientY: number) => {
      const rect = el.getBoundingClientRect()
      const px = clientX - rect.left
      const py = clientY - rect.top
      const current = zoomRef.current
      anchor.current = {
        x: (el.scrollLeft + px) / current,
        y: (el.scrollTop + py) / current,
        px,
        py,
      }
      setZoom(clamp(next, min, max))
    }
    const spread = (t: TouchList) =>
      Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)
    let start: { spread: number; zoom: number } | null = null

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        start = { spread: spread(e.touches), zoom: zoomRef.current }
      }
    }
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 2 || !start) return
      e.preventDefault()
      const [a, b] = [e.touches[0], e.touches[1]]
      zoomAround(
        (start.zoom * spread(e.touches)) / start.spread,
        (a.clientX + b.clientX) / 2,
        (a.clientY + b.clientY) / 2
      )
    }
    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) start = null
    }
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return
      e.preventDefault()
      zoomAround(
        zoomRef.current * Math.exp(-e.deltaY * WHEEL_RATE),
        e.clientX,
        e.clientY
      )
    }
    // Safari の独自のピンチ (gesture*) はページの拡大に使われるので止める
    const stopGesture = (e: Event) => e.preventDefault()

    el.addEventListener('touchstart', onTouchStart, { passive: true })
    el.addEventListener('touchmove', onTouchMove, { passive: false })
    el.addEventListener('touchend', onTouchEnd)
    el.addEventListener('touchcancel', onTouchEnd)
    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('gesturestart', stopGesture)
    return () => {
      el.removeEventListener('touchstart', onTouchStart)
      el.removeEventListener('touchmove', onTouchMove)
      el.removeEventListener('touchend', onTouchEnd)
      el.removeEventListener('touchcancel', onTouchEnd)
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('gesturestart', stopGesture)
    }
  }, [min, max])

  return { ref, zoom }
}
