// 型の並びと呼び名は scripts/worst-rank.mjs (分析ページ・tier-score) と app/lib/worstRank.ts (アプリ) の
// 2 か所に書いてある。片方だけ直すと画面と分析で名前がずれるので、同じであることを確かめる
import { describe, expect, it } from 'vitest'
import { ORDER, PATTERN_KEY } from '../../scripts/worst-rank.mjs'
import {
  PATTERN_KEY as APP_KEY,
  PATTERN_ORDER,
  PATTERN_SHORT,
} from '../../app/lib/worstRank.ts'

describe('型の並びと呼び名 (D-0233)', () => {
  it('worst-rank.mjs とアプリで並びと説明が同じ', () => {
    expect(PATTERN_ORDER.map(([id, desc]) => [id, desc])).toEqual(ORDER)
  })

  it('worst-rank.mjs とアプリで呼び名が同じ', () => {
    expect(APP_KEY).toEqual(PATTERN_KEY)
  })

  it('呼び名と短い名前は型ごとに 1 つずつで、重ならない', () => {
    const ids = PATTERN_ORDER.map(([id]) => id)
    for (const names of [APP_KEY, PATTERN_SHORT]) {
      expect(Object.keys(names).sort()).toEqual([...ids].sort())
      expect(new Set(Object.values(names)).size).toBe(ids.length)
    }
  })

  it('短い名前に順位の数字を使わない', () => {
    for (const name of Object.values(PATTERN_SHORT))
      expect(name).not.toMatch(/[0-9０-９]/)
  })
})
