// 番号 1 つの見え方 (GET /db/pegs/dec:NNN の PegView) を、代表選び・悪い順・統計が読む行にする。
// 語はタグと分けたまま持つ (表記は word.text、タグは work の code。D-0367)
import type { PegItem, PegView } from './pegOps'
import { decPegId, pegKeyOf } from './pegOps'

/** 番号と、その見え方 (代表の確定と割り当て) */
export type NumberView = {
  num: string
  repConfirmed: boolean
  items: PegItem[]
}

/** 候補 1 行 = 割り当て 1 つ */
export type CandRow = {
  /** 割り当ての ID */
  key: string
  /** 人 (h) か、物・動作 (m) か */
  side: 'h' | 'm'
  /** 表記 */
  word: string
  /** タグ (works の code) */
  work: string | null
  kana: string
  /** word の印と割り当ての印 (表示用) */
  labels: string[]
  imageUrl: string | null
  /** 画像の口の枠の位置 (サーバが添える。段 5 で消す) */
  imageSlot: string | null
  /** 未評価は null。0 (普通) と区別する */
  rating: number | null
  /** 代表の順位。1=①, 2=②, 0=代表でない */
  repRank: number
  /** 概念 (タグ g) の語。型を問わない */
  isConcept: boolean
}

export const numberKeyOf = (num: string) => pegKeyOf(decPegId(num), 'number')

export const numberViewOf = (num: string, view: PegView): NumberView => ({
  num,
  repConfirmed: view.repConfirmed,
  items: view.items,
})

/** 行は見え方の並び (代表 → 評価 → 登録順) のまま */
export function candRows(v: NumberView): CandRow[] {
  return v.items.map((item) => ({
    key: item.id,
    side: item.word.role === 'person' ? 'h' : 'm',
    word: item.word.text,
    work: item.word.work?.code ?? null,
    kana: item.kana,
    labels: [...item.word.marks, ...item.marks],
    imageUrl: item.imageUrl,
    imageSlot: item.imageSlot ?? null,
    rating: item.rating,
    repRank: item.repRank ?? 0,
    isConcept: item.word.work?.code === 'g',
  }))
}

/** 代表の行を ①② の順に */
export const repRows = (v: NumberView): CandRow[] =>
  candRows(v)
    .filter((row) => row.repRank > 0)
    .sort((a, b) => a.repRank - b.repRank)

/** 代表の決まり具合。open = 代表なし / held = 代表はあるが未確定 / confirmed = 確定 */
export type RepStatus = 'confirmed' | 'open' | 'held'

export function repStatusOf(
  v: Pick<NumberView, 'repConfirmed' | 'items'>
): RepStatus {
  if (v.repConfirmed) return 'confirmed'
  return v.items.some((item) => item.repRank) ? 'held' : 'open'
}

/** 番号 → 代表の決まり具合 (地図のマスの右上の印と、未確定の数) */
export function repStatusMap(
  entries: readonly NumberView[]
): Record<string, RepStatus> {
  return Object.fromEntries(entries.map((v) => [v.num, repStatusOf(v)]))
}

/** 番号の代表の決まり具合 (一覧・地図のマス用)。番号が無ければ undefined */
export const repStatusAt = (
  byNum: ReadonlyMap<string, Pick<NumberView, 'repConfirmed' | 'items'>>,
  num: string
): RepStatus | undefined => {
  const entry = byNum.get(num)
  return entry ? repStatusOf(entry) : undefined
}

/** 状態の表示。幅が変わらないよう 4 文字に揃える */
export const REP_STATUS_LABEL: Record<RepStatus, string> = {
  confirmed: '代表確定',
  open: '代表未確',
  held: '代表未確',
}
