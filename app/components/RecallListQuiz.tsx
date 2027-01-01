import { useState, useCallback, useMemo } from 'preact/hooks'
import Yomi from './Yomi'
import type { NumberEntry } from '../data/schema'
import { labelsOf, leadOf, workOf, type Candidate } from '../lib/choice'
import Screen, { DockBar, DockRow, QuitButton } from './Screen'
import { StructuredWord } from './TaggedWord'

type Props = {
  title: string
  entries: NumberEntry[]
  bookmarks: Set<string>
  onToggleBm: (key: string) => void
  onQuit: () => void
}

type Grade = 'o' | 'x'

type Row = { num: string; cand: Candidate; bmKey: string }

/** 代表① (無ければ先頭) のある番号だけを行にする */
function toRows(entries: NumberEntry[]): Row[] {
  return entries.flatMap((entry) => {
    const cand = leadOf(entry)
    return cand ? [{ num: entry.num, cand, bmKey: 'n:' + entry.num }] : []
  })
}

/**
 * 縦長の自己採点リスト。番号を見て頭で連想 → タップでめくって答え合わせ →
 * ○(わかった)/×(わからなかった)を付けていく。× は自動でブックマーク(復習リスト入り)。
 * 4択と違い「答えない・自己判断で送るだけ」のリコール練習。
 */
function RecallListQuiz({
  title,
  entries,
  bookmarks,
  onToggleBm,
  onQuit,
}: Props) {
  const rows = useMemo(() => toRows(entries), [entries])
  const [revealed, setRevealed] = useState<Set<string>>(() => new Set())
  const [grades, setGrades] = useState<Record<string, Grade>>({})
  const [onlyUngraded, setOnlyUngraded] = useState(false)

  const reveal = useCallback((num: string) => {
    setRevealed((prev) => {
      if (prev.has(num)) return prev
      const next = new Set(prev)
      next.add(num)
      return next
    })
  }, [])

  const revealAll = useCallback(() => {
    setRevealed(new Set(rows.map((r) => r.num)))
  }, [rows])

  const grade = useCallback(
    (row: Row, g: Grade) => {
      setRevealed((prev) => {
        if (prev.has(row.num)) return prev
        const next = new Set(prev)
        next.add(row.num)
        return next
      })
      setGrades((prev) => ({ ...prev, [row.num]: g }))
      // × (わからなかった) は復習用に自動ブックマーク。○では外さない。
      if (g === 'x' && !bookmarks.has(row.bmKey)) onToggleBm(row.bmKey)
    },
    [bookmarks, onToggleBm]
  )

  const reset = useCallback(() => {
    setRevealed(new Set())
    setGrades({})
  }, [])

  const counts = useMemo(() => {
    let o = 0
    let x = 0
    for (const g of Object.values(grades)) {
      if (g === 'o') o++
      else if (g === 'x') x++
    }
    return { o, x, done: o + x }
  }, [grades])

  const visibleRows = onlyUngraded ? rows.filter((r) => !grades[r.num]) : rows

  // 一覧は下から上へ積む: 先頭の番号が下端 (親指側)
  const main = (
    <div class="stack-up" style={{ '--stack-gap': '4px' }}>
      {visibleRows.map((row) => {
        const isRevealed = revealed.has(row.num)
        const g = grades[row.num]
        const isBm = bookmarks.has(row.bmKey)
        return (
          <div
            key={row.num}
            class={'rl-row' + (g ? ' rl-' + g : '')}
            onClick={() => !isRevealed && reveal(row.num)}
          >
            <span class="rl-num">{row.num}</span>
            <span class="rl-word">
              {isRevealed ? (
                <>
                  <StructuredWord
                    text={row.cand.word.text}
                    work={workOf(row.cand)}
                    labels={labelsOf(row.cand)}
                  />
                  {row.cand.kana ? (
                    <Yomi class="rl-kana" kana={row.cand.kana} />
                  ) : null}
                </>
              ) : (
                <span class="rl-hidden">タップで答え</span>
              )}
            </span>
            <span class="rl-actions">
              {isRevealed ? (
                <>
                  <button
                    class={'rl-mark-btn o' + (g === 'o' ? ' active' : '')}
                    onClick={(e) => {
                      e.stopPropagation()
                      grade(row, 'o')
                    }}
                  >
                    ○
                  </button>
                  <button
                    class={'rl-mark-btn x' + (g === 'x' ? ' active' : '')}
                    onClick={(e) => {
                      e.stopPropagation()
                      grade(row, 'x')
                    }}
                  >
                    ×
                  </button>
                  <span
                    class={'bm-star ' + (isBm ? 'on' : '')}
                    onClick={(e) => {
                      e.stopPropagation()
                      onToggleBm(row.bmKey)
                    }}
                  >
                    {isBm ? '★' : '☆'}
                  </span>
                </>
              ) : null}
            </span>
          </div>
        )
      })}
      {visibleRows.length === 0 ? (
        <div class="rl-empty">全部つけ終わりました</div>
      ) : null}
    </div>
  )

  return (
    <Screen
      isTest
      main={main}
      dock={
        <>
          <DockBar
            title={title}
            sub={
              <>
                <span class="rl-count o">○{counts.o}</span>{' '}
                <span class="rl-count x">×{counts.x}</span> {counts.done}/
                {rows.length}
              </>
            }
          >
            <QuitButton onClick={onQuit} />
          </DockBar>
          <DockRow>
            <button
              class={'filter-btn' + (onlyUngraded ? ' active' : '')}
              onClick={() => setOnlyUngraded((v) => !v)}
            >
              未回答のみ
            </button>
            <button class="filter-btn" onClick={revealAll}>
              全部めくる
            </button>
            <button class="filter-btn" onClick={reset}>
              リセット
            </button>
          </DockRow>
        </>
      }
    />
  )
}

export default RecallListQuiz
