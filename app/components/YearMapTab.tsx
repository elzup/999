import { h } from 'preact'
import { useCallback, useMemo } from 'preact/hooks'
import type { NumberEntry } from '../data/schema'
import { buildYearMap, getMapBounds } from '../lib/yearMap'
import type { Slot } from '../lib/choice'
import MapView, { MapGrid } from './MapView'
import { useRepSlots } from '../lib/useRepSlots'

type Props = {
  numbers: NumberEntry[]
  bookmarks: Set<string>
  onToggleBm: (key: string) => void
}

function YearMapTab({ numbers, bookmarks, onToggleBm }: Props) {
  const build = useCallback(
    (repSlots: Record<string, Slot>) => ({
      cells: buildYearMap(numbers, repSlots),
      bounds: getMapBounds(),
    }),
    [numbers]
  )

  return (
    <MapView
      numbers={numbers}
      bookmarks={bookmarks}
      onToggleBm={onToggleBm}
      build={build}
      hundred={0}
      hint="2桁数字をタップで詳細 ・ 色=年コード ・ 絵は代表①"
    />
  )
}

export default YearMapTab

/**
 * 年コードテストの結果を年マップで見せる。間違えた番号 (0XY) 以外は透過の黒で覆う。
 * タイルを押すと結果の一覧と同じ詳細を開く
 */
export function YearResultMap({
  numbers,
  wrong,
  onOpen,
}: {
  numbers: NumberEntry[]
  /** 間違えた番号 (0XY) */
  wrong: ReadonlySet<string>
  onOpen: (num: string) => void
}) {
  const { slots: repSlots } = useRepSlots(0, numbers)
  const cells = useMemo(
    () => buildYearMap(numbers, repSlots),
    [numbers, repSlots]
  )
  return (
    <MapGrid
      cells={cells}
      bounds={getMapBounds()}
      selected={null}
      onSelect={onOpen}
      dim={(num) => !wrong.has(num)}
    />
  )
}
