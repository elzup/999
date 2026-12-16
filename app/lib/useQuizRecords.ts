import { useState, useCallback, useEffect, useMemo } from 'preact/hooks'
import type { Record as TestRecord } from '../data/schema'
import { loadRecords, saveRecords } from '../data/storage'

export const MAX_RECORDS = 50
// 同じキーを複数の画面が使う (曜日テストの 3 つの答え方は 1 本の記録)。書いたら他の画面へ知らせる
const CHANGED = 'quiz-records-changed'

/**
 * テスト記録(スコア履歴)の共有エンジン。
 * storageKey ごとに localStorage 永続化し、追加/削除/全消し・前回/最高を提供。
 * RecordPanel と組み合わせて各テストの「記録」を共通化する。
 */
export function useQuizRecords(storageKey: string) {
  const [records, setRecords] = useState<TestRecord[]>(() =>
    loadRecords(storageKey)
  )

  useEffect(() => {
    const reload = (event: Event) => {
      if ((event as CustomEvent<string>).detail === storageKey)
        setRecords(loadRecords(storageKey))
    }
    window.addEventListener(CHANGED, reload)
    return () => window.removeEventListener(CHANGED, reload)
  }, [storageKey])

  // 手元の state ではなく保存済みの値に重ねる: 同じキーの別の画面が書いた記録を消さないため
  const persist = useCallback(
    (updater: (prev: TestRecord[]) => TestRecord[]) => {
      const next = updater(loadRecords(storageKey))
      saveRecords(storageKey, next)
      setRecords(next)
      window.dispatchEvent(new CustomEvent(CHANGED, { detail: storageKey }))
    },
    [storageKey]
  )

  const addRecord = useCallback(
    (r: { score: number; total: number; time: number }) => {
      const rec: TestRecord = {
        date: new Date().toISOString(),
        score: r.score,
        total: r.total,
        time: r.time,
        mode: 'check',
      }
      persist((prev) => [rec, ...prev].slice(0, MAX_RECORDS))
    },
    [persist]
  )

  const deleteRecord = useCallback(
    (idx: number) => persist((prev) => prev.filter((_, i) => i !== idx)),
    [persist]
  )

  const clearRecords = useCallback(() => persist(() => []), [persist])

  const last = records[0] ?? null
  const best = useMemo(
    () =>
      records.reduce<TestRecord | null>(
        (b, r) => (!b || r.score > b.score ? r : b),
        null
      ),
    [records]
  )

  return { records, addRecord, deleteRecord, clearRecords, last, best }
}
