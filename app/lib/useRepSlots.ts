import { useEffect, useMemo, useState } from 'preact/hooks'
import type { NumberEntry } from '../data/schema'
import { slotOfRow, type Slot } from './choice'
import { parseWord } from './wordTags'
import { loadEditorToken } from './editorAuth'
import { decPegId } from './pegOps'
import { pegQueue, usePegView, usePegViews } from './pegQueue'
import {
  numberKeyOf,
  numberViewOf,
  repRows,
  repStatusOf,
  type RepStatus,
} from './numberView'

export type RepSlotsState = 'loading' | 'ready' | 'error'

/**
 * 代表 (①②) と確定状態は配信データ (data.json) に無いので、編集画面と同じ
 * 読み口 (GET /db/pegs?ids=) で百の位 1 つぶんずつ読む。
 *
 * 読んだ見え方は保存キュー (pegQueue) に入り、画面はキューから読む。
 * 編集・候補タブで代表を変えると、保存を待たずにマップと詳細カードにも出る。
 * 百の位はこのセッションで 1 回だけ読む。自分の保存はキューが返事の見え方で差し替える。
 */
const loads = new Map<number, Promise<void>>()

function loadHundred(hundred: number): Promise<void> {
  if (!loadEditorToken()) return Promise.reject(new Error('no token'))
  const hit = loads.get(hundred)
  if (hit) return hit
  const load = pegQueue()
    .loadMany(numsOfHundred(hundred).map(decPegId), 'number')
    .then(() => undefined)
  // 失敗は覚えない (次に開いたとき読み直す)
  load.catch(() => loads.delete(hundred))
  loads.set(hundred, load)
  return load
}

/** 百の位 1 つぶんを読み込む。読み込み済みならすぐ ready */
function useHundredLoad(hundred: number | null): RepSlotsState {
  const [state, setState] = useState<RepSlotsState>('loading')
  useEffect(() => {
    if (hundred === null) {
      setState('error')
      return
    }
    let alive = true
    setState('loading')
    loadHundred(hundred)
      .then(() => alive && setState('ready'))
      .catch(() => alive && setState('error'))
    return () => {
      alive = false
    }
  }, [hundred])
  return state
}

const numsOfHundred = (hundred: number) =>
  Array.from({ length: 100 }, (_, i) =>
    String(hundred * 100 + i).padStart(3, '0')
  )

/**
 * マップのタイルに出す «代表①» (num → スロット) と、番号ごとの確定状態。
 * 読めないときは空のまま (= 最初の候補) で描く。
 */
export function useRepSlots(hundred: number, numbers: NumberEntry[]) {
  const state = useHundredLoad(hundred)
  const nums = useMemo(() => numsOfHundred(hundred), [hundred])
  return useRepSlotsOf(nums, numbers, state)
}

/**
 * いくつかの百の位の代表① (MYマップのように何百にもまたがる一覧を 1 画面に並べるとき)。
 * hundreds は描くたびに作り直さない定数を渡す (変わると読み直す)
 */
export function useHundredsRepSlots(
  hundreds: readonly number[],
  numbers: NumberEntry[]
) {
  const [state, setState] = useState<RepSlotsState>('loading')
  useEffect(() => {
    let alive = true
    Promise.all(hundreds.map(loadHundred))
      .then(() => alive && setState('ready'))
      .catch(() => alive && setState('error'))
    return () => {
      alive = false
    }
  }, [hundreds])
  const nums = useMemo(() => hundreds.flatMap(numsOfHundred), [hundreds])
  return useRepSlotsOf(nums, numbers, state)
}

function useRepSlotsOf(
  nums: string[],
  numbers: NumberEntry[],
  state: RepSlotsState
) {
  const keys = useMemo(() => nums.map(numberKeyOf), [nums])
  const views = usePegViews(keys)
  return useMemo(() => {
    const byNum = new Map(numbers.map((n) => [n.num, n]))
    const slots: Record<string, Slot> = {}
    /** 代表②以降 (地図の «代表全部» で ① の下に並べる、D-0314) */
    const restSlots: Record<string, Slot[]> = {}
    const status: Record<string, RepStatus> = {}
    nums.forEach((num, i) => {
      const view = views[i]
      if (!view) return
      const v = numberViewOf(num, view)
      status[num] = repStatusOf(v)
      const entry = byNum.get(num)
      if (!entry) return
      const [first, ...rest] = repRows(v).flatMap((row) => {
        const slot = slotOfRow(entry, row)
        return slot ? [slot] : []
      })
      if (first) slots[num] = first
      if (rest.length > 0) restSlots[num] = rest
    })
    return { slots, restSlots, status, state }
  }, [nums, views, numbers, state])
}

export type RepInfo = {
  status: RepStatus
  /** 代表の表記とよみ (①, ② の順) */
  picks: { word: string; kana: string }[]
}

/**
 * 詳細カード用: 1 番号の代表と確定状態。3 桁でない番号 (10〜12 月の日付) は代表を
 * 持たないので null。読み込み中・読めないときも null (カードは代表なしで描く)
 */
export function useRepInfo(num: string): RepInfo | null {
  const hundred = /^\d{3}$/.test(num) ? Number(num[0]) : null
  useHundredLoad(hundred)
  const view = usePegView(numberKeyOf(num))
  return useMemo(() => {
    if (!view || hundred === null) return null
    const v = numberViewOf(num, view)
    return {
      status: repStatusOf(v),
      picks: repRows(v).map((row) => ({ word: row.word, kana: row.kana })),
    }
  }, [view, num, hundred])
}

/**
 * 配信データの語 (まだタグをつないだ形。段 4 で消す) が代表の何番目か (1, 2)。
 * 代表でなければ 0。表記の本体で比べる
 */
export function repRankOf(info: RepInfo | null, word: string): number {
  if (!info) return 0
  const base = parseWord(word).base
  return info.picks.findIndex((pick) => pick.word === base) + 1
}
