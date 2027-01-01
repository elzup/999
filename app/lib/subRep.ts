import { useState } from 'preact/hooks'
import type { NumberEntry } from '../data/schema'
import { isConcept, type Candidate } from './choice'
import type { ImageStoreState } from './imageStore'
import { tileImageOf, type MapTile, type RenderedCell } from './yearMap'

// 地図に代表を全部載せるモード (R-1 を広げた D-0314)。代表①の下に、代表に付けた ②③… を
// 縦に割って並べる。代表でない語では埋めない (代表②が無い番号は ① だけ)

/** 代表②以降 (代表の順位の順)。マスに出している候補 (mainId) は除く */
export function restRepsOf(
  entry: NumberEntry,
  mainId: string | null
): Candidate[] {
  return entry.items
    .filter((item) => (item.repRank ?? 0) >= 2 && item.id !== mainId)
    .sort((a, b) => (a.repRank ?? 0) - (b.repRank ?? 0))
}

function withRest(
  tile: MapTile,
  byNum: ReadonlyMap<string, NumberEntry>,
  images?: ImageStoreState
): MapTile {
  const entry = byNum.get(tile.num)
  if (!entry) return tile
  const rest = restRepsOf(entry, tile.id).map((cand) => ({
    img: tileImageOf(tile.num, cand, images),
    word: cand.word.text,
    concept: isConcept(cand),
  }))
  return rest.length > 0 ? { ...tile, rest } : tile
}

/** 区画の全部のマスに代表②以降を足す (持つマスは縦に割って ① の下に並べる) */
export function withAllReps(
  cells: readonly RenderedCell[],
  byNum: ReadonlyMap<string, NumberEntry>,
  images?: ImageStoreState
): RenderedCell[] {
  return cells.map((cell) => ({
    ...cell,
    tiles: cell.tiles.map((tile) => withRest(tile, byNum, images)),
  }))
}

const MODE_KEY = 'map.subRep'

/** «代表① / 代表全部» の切り替え。地図どうしで共有し、端末に残す */
export function useSubRepMode(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => localStorage.getItem(MODE_KEY) === '1')
  const change = (next: boolean) => {
    setOn(next)
    localStorage.setItem(MODE_KEY, next ? '1' : '0')
  }
  return [on, change]
}
