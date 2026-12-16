import { beforeEach, describe, expect, it } from 'vitest'
import { loadRecords, mergeRecordsOnce, saveRecords } from '../data/storage'

const memory = () => {
  const values = new Map<string, string>()
  return {
    get length() {
      return values.size
    },
    clear: () => values.clear(),
    getItem: (key: string) => values.get(key) ?? null,
    key: (index: number) => [...values.keys()][index] ?? null,
    removeItem: (key: string) => void values.delete(key),
    setItem: (key: string, value: string) => void values.set(key, value),
  } satisfies Storage
}

const rec = (date: string) => ({ date, score: 1, total: 1, time: 1 })

beforeEach(() => {
  globalThis.localStorage = memory()
})

describe('mergeRecordsOnce', () => {
  it('merges newest first, keeps sources, and runs only once', () => {
    saveRecords('all', [rec('2026-12-03')])
    saveRecords('a', [rec('2026-12-05'), rec('2026-12-01')])
    saveRecords('b', [rec('2026-12-04'), rec('2026-12-03')])
    mergeRecordsOnce('all', ['a', 'b'], 3)
    expect(loadRecords('all').map((r) => r.date)).toEqual([
      '2026-12-05',
      '2026-12-04',
      '2026-12-03',
    ])
    expect(loadRecords('a')).toHaveLength(2)

    saveRecords('a', [rec('2026-12-09')])
    mergeRecordsOnce('all', ['a', 'b'], 3)
    expect(loadRecords('all')[0].date).toBe('2026-12-05')
  })
})
