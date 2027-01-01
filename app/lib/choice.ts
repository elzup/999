// 番号 1 件の候補 = 割り当て 1 つ (PegItem)。並びは代表 → 評価 → 登録順 (サーバの byOrder)。
// 語はタグ・印と分けたまま持つ (表記は word.text、タグは word.work、印は word.marks と marks。D-0367)
import type { NumberEntry } from '../data/schema'
import type { PegItem } from './pegOps'

export type Candidate = PegItem

/** 語のある候補。並びのまま */
export const candidatesOf = (entry: NumberEntry): Candidate[] => entry.items

/** 先頭の候補 (代表①、代表が無ければ評価の高い順の先頭)。語が無ければ null */
export const leadOf = (entry: NumberEntry): Candidate | null =>
  entry.items[0] ?? null

/** 人の候補 (並びのまま) */
export const personsOf = (entry: NumberEntry): Candidate[] =>
  entry.items.filter((item) => item.word.role === 'person')

/** 物の候補 (並びのまま) */
export const objectsOf = (entry: NumberEntry): Candidate[] =>
  entry.items.filter((item) => item.word.role === 'object')

/** 割り当ての ID で引く */
export const candidateById = (
  entry: NumberEntry,
  id: string | null | undefined
): Candidate | null =>
  (id ? entry.items.find((item) => item.id === id) : undefined) ?? null

/** 表示・検索に出す印 (word の印と割り当ての印) */
export const labelsOf = (cand: Candidate): string[] => [
  ...cand.word.marks,
  ...cand.marks,
]

/** 概念 (タグ g) の語か。画像に枠を付ける */
export const isConcept = (cand: Pick<Candidate, 'word'>): boolean =>
  cand.word.work?.code === 'g'

/** タグ (works の code)。無ければ null */
export const workOf = (cand: Candidate): string | null =>
  cand.word.work?.code ?? null
