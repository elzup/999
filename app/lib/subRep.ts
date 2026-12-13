import { useState } from 'preact/hooks'
import type { NumberEntry } from '../data/schema'
import { candidateAt, candidatesOf, type Slot } from './choice'
import type { ImageStoreState } from './imageStore'
import { tileImageOf, type MapTile, type RenderedCell } from './yearMap'

// 地図に代表②も載せるモード (R-1, D-0307)。マスを上下に割って、上に代表①、下に代表②を出す

const sideOf = (slot: Slot | null) => (slot?.startsWith('wm') ? 'wm' : 'wh')

/**
 * 代表②の枠。代表②がまだ無い番号は、確定したときに入る既定と同じく ① と反対側 (人 ↔ 物) の
 * 1 番手 (RepCard の既定)。反対側が無ければ ① 以外の 1 番手
 */
export function subSlotOf(
  entry: NumberEntry,
  mainSlot: Slot | null,
  subSlots: Readonly<Record<string, Slot>>
): Slot | null {
  const cands = candidatesOf(entry).filter((cand) => cand.slot !== mainSlot)
  const picked = subSlots[entry.num]
  if (picked && cands.some((cand) => cand.slot === picked)) return picked
  const other = cands.find((cand) => sideOf(cand.slot) !== sideOf(mainSlot))
  return (other ?? cands[0])?.slot ?? null
}

function withSub(
  tile: MapTile,
  byNum: ReadonlyMap<string, NumberEntry>,
  subSlots: Readonly<Record<string, Slot>>,
  images?: ImageStoreState
): MapTile {
  const entry = byNum.get(tile.num)
  if (!entry) return { ...tile, sub: {} }
  const cand = candidateAt(entry, subSlotOf(entry, tile.slot, subSlots))
  return {
    ...tile,
    sub: { img: tileImageOf(tile.num, cand, images), word: cand?.word },
  }
}

/** 区画の全部のマスに代表②を足す (マスは «sub» を持つと上下に割って描く) */
export function withSubReps(
  cells: readonly RenderedCell[],
  byNum: ReadonlyMap<string, NumberEntry>,
  subSlots: Readonly<Record<string, Slot>>,
  images?: ImageStoreState
): RenderedCell[] {
  return cells.map((cell) => ({
    ...cell,
    tiles: cell.tiles.map((tile) => withSub(tile, byNum, subSlots, images)),
  }))
}

const MODE_KEY = 'map.subRep'

/** «代表① / ①②» の切り替え。地図どうしで共有し、端末に残す */
export function useSubRepMode(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => localStorage.getItem(MODE_KEY) === '1')
  const change = (next: boolean) => {
    setOn(next)
    localStorage.setItem(MODE_KEY, next ? '1' : '0')
  }
  return [on, change]
}
