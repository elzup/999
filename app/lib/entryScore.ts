// 一覧のマスの色に使う pt (語呂の型の良さ)。保存しない値なので画面で計算する
import { scoreOfAssignment } from '../../src/scorer.js'
import type { NumberEntry } from '../data/schema'
import { objectsOf, personsOf, type Candidate } from './choice'

/** 候補 1 つの pt。よみが空・表に無いかなを含むときは null */
export function candidateScore(cand: Candidate): number | null {
  if (!cand.kana) return null
  try {
    return scoreOfAssignment(cand).score
  } catch {
    // 表に無いかな (誤記・未整備) は点を付けない。読めない語の一覧は読みの警告 (readingWarn) が出す
    return null
  }
}

/** 番号の pt: 本命 (人の先頭)、無ければ対抗 (物の先頭) */
export function leadScoreOf(entry: NumberEntry): number | null {
  const lead = personsOf(entry)[0] ?? objectsOf(entry)[0]
  return lead ? candidateScore(lead) : null
}
