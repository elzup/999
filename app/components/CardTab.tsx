import { h } from 'preact'
import type { TestViewProps } from './SlideTestGroup'
import { useState, useMemo, useCallback, useEffect, useRef } from 'preact/hooks'
import type { CardEntry, CardStats, CardTrainSettings } from '../data/schema'
import type { Record as TestRecord } from '../data/schema'
import { SUIT_LABEL } from '../data/constants'
import {
  loadCardRecords,
  saveCardRecords,
  loadCardStats,
  saveCardStats,
  loadCardTrainSettings,
  saveCardTrainSettings,
} from '../data/storage'
import { formatCardId, pickCardPrompt, suitColor } from '../data/cards'
import { CardCell } from './Cells'
import CardDetailPanel from './CardDetailPanel'
import RecordPanel from './RecordPanel'
import ReviewPanel from './ReviewPanel'
import TestNavBar, { FinishPanel } from './TestNavBar'
import MarkButton from './MarkButton'
import { useReviewMarks, applyMarks } from '../lib/reviewMarks'
import type { ReviewItem } from './ReviewPanel'
import { vibrate } from '../lib/haptics'
import TestFeatureList from './TestFeatureList'
import { Segmented } from './Segmented'
import Screen, { DockBar, DockRow, QuitButton } from './Screen'
import { useSelection } from '../lib/useSelection'
import DetailSheet from './DetailSheet'

type Props = TestViewProps & {
  cards: CardEntry[]
  bookmarks: Set<string>
  onToggleBm: (key: string) => void
}

const SUIT_NAME: Record<string, string> = {
  S: 'スペード',
  H: 'ハート',
  C: 'クラブ',
  D: 'ダイヤ',
}

type Mode = 'view' | 'check' | 'train'

const GROUP_SIZE_OPTIONS = [
  { id: '2', label: '2枚' },
  { id: '3', label: '3枚' },
  { id: '4', label: '4枚' },
] as const
type GroupSizeId = (typeof GROUP_SIZE_OPTIONS)[number]['id']
const DIRECTION_OPTIONS = [
  { id: 'right', label: '右から' },
  { id: 'left', label: '左から' },
] as const

type TrainDirection = CardTrainSettings['direction']

type MatchItem = {
  card: CardEntry
  key: string
  value: string
  label: string
}

type MatchResult = {
  key: string
  correct: boolean
  time: number
}

function shuffle<T>(arr: readonly T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function groupCards(
  cards: CardEntry[],
  groupSize: CardTrainSettings['groupSize'],
  _direction: TrainDirection
): CardEntry[][] {
  const out: CardEntry[][] = []
  for (let i = 0; i < cards.length; i += groupSize) {
    out.push(cards.slice(i, i + groupSize))
  }
  return out
}

function pickCardValue(c: CardEntry): { value: string; label: string } | null {
  return pickCardPrompt(c)
}

const SUITS = ['S', 'H', 'C', 'D'] as const

function CardTab({
  cards,
  bookmarks,
  onToggleBm,
  view = 'main',
  slide,
}: Props) {
  // 前へ / 次へ はグリッドの並び (スートごと) で送る
  const order = useMemo(
    () =>
      SUITS.flatMap((s) =>
        cards.filter((c) => c.suit === s).map((c) => s + c.rank)
      ),
    [cards]
  )
  const { selected, select: setSelected, toggle, nav } = useSelection(order)
  const [mode, setMode] = useState<Mode>('view')

  // Test state
  const [allItems, setAllItems] = useState<MatchItem[]>([])
  const [trainGroups, setTrainGroups] = useState<CardEntry[][]>([])
  const [checkIdx, setCheckIdx] = useState(0)
  const [results, setResults] = useState<MatchResult[]>([])
  const [startTime, setStartTime] = useState<number | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const [finished, setFinished] = useState(false)
  const [records, setRecords] = useState<TestRecord[]>(loadCardRecords)
  const [stats, setStats] = useState<CardStats>(loadCardStats)
  const [showRecords, setShowRecords] = useState(false)
  const [reviewItems, setReviewItems] = useState<ReviewItem[] | null>(null)
  const [reviewMeta, setReviewMeta] = useState({ score: 0, total: 0, time: 0 })
  const marks = useReviewMarks()
  const [trainSettings, setTrainSettings] = useState<CardTrainSettings>(
    loadCardTrainSettings
  )
  const [trainGroupIdx, setTrainGroupIdx] = useState(0)
  const [trainStopped, setTrainStopped] = useState(false)
  // 連想テスト中に答えを表示したカード (suit+rank)。答えを見ると自動で要復習にする。
  const [revealedKeys, setRevealedKeys] = useState<Set<string>>(new Set())
  const timerRef = useRef<number | null>(null)
  const questionStartRef = useRef<number>(0)
  // 全問答えた時刻 (0 は回答中)。結果の時間はここまで
  const finishedAtRef = useRef(0)

  // 全問答えて «結果を見る» 待ち (時計は止める)
  const allAnswered =
    mode === 'check' && allItems.length > 0 && checkIdx >= allItems.length

  useEffect(() => {
    const running =
      (mode === 'check' && !finished && !allAnswered) ||
      (mode === 'train' && !trainStopped)
    if (running) {
      timerRef.current = window.setInterval(() => {
        setElapsed(startTime ? Math.round((Date.now() - startTime) / 1000) : 0)
      }, 1000)
    }
    return () => {
      if (timerRef.current !== null) {
        clearInterval(timerRef.current)
        timerRef.current = null
      }
    }
  }, [mode, finished, allAnswered, startTime, trainStopped])

  const selectedCard = useMemo(() => {
    if (selected === null) return null
    return cards.find((c) => c.suit + c.rank === selected) || null
  }, [cards, selected])

  const currentItem = useMemo(() => {
    return allItems[checkIdx] ?? null
  }, [allItems, checkIdx])

  const currentOptions = useMemo(() => {
    if (!currentItem) return []
    const distractors = allItems.filter((item) => item.key !== currentItem.key)
    const picked = shuffle(distractors).slice(0, 5)
    return shuffle([currentItem, ...picked])
  }, [allItems, currentItem])

  const currentTrainGroup = useMemo(() => {
    return trainGroups[trainGroupIdx] ?? null
  }, [trainGroups, trainGroupIdx])

  const trainAtFirst = trainGroupIdx <= 0
  const trainAtLast = trainGroupIdx >= trainGroups.length - 1

  const updateTrainSettings = useCallback(
    (patch: Partial<CardTrainSettings>) => {
      setTrainSettings((prev) => {
        const next = { ...prev, ...patch }
        saveCardTrainSettings(next)
        return next
      })
    },
    []
  )

  const buildTrainGroups = useCallback(() => {
    return groupCards(
      shuffle(cards),
      trainSettings.groupSize,
      trainSettings.direction
    )
  }, [cards, trainSettings.groupSize, trainSettings.direction])

  const startCheck = useCallback(() => {
    const items: MatchItem[] = []
    for (const c of cards) {
      const picked = pickCardValue(c)
      if (picked) {
        items.push({
          card: c,
          key: c.suit + c.rank,
          value: picked.value,
          label: picked.label,
        })
      }
    }
    setAllItems(shuffle(items))
    setCheckIdx(0)
    setResults([])
    finishedAtRef.current = 0
    questionStartRef.current = Date.now()
    setStartTime(Date.now())
    setElapsed(0)
    setFinished(false)
    setMode('check')
    setSelected(null)
    marks.reset()
  }, [cards, marks.reset])

  const startTrain = useCallback(() => {
    const groups = buildTrainGroups()
    if (groups.length === 0) return
    setTrainGroups(groups)
    setTrainGroupIdx(
      trainSettings.direction === 'right' ? groups.length - 1 : 0
    )
    setStartTime(Date.now())
    setElapsed(0)
    setTrainStopped(false)
    setRevealedKeys(new Set())
    setMode('train')
    setSelected(null)
  }, [buildTrainGroups, trainSettings.direction])

  // 答えの表示/非表示を切り替える。初めて表示するとき、まだ★でなければ自動で要復習に。
  const toggleReveal = useCallback(
    (key: string, bmKey: string, currentlyRevealed: boolean, isBm: boolean) => {
      vibrate()
      setRevealedKeys((prev) => {
        const next = new Set(prev)
        if (next.has(key)) next.delete(key)
        else next.add(key)
        return next
      })
      if (!currentlyRevealed && !isBm) onToggleBm(bmKey)
    },
    [onToggleBm]
  )

  const endCheck = useCallback(
    (finalResults?: MatchResult[]) => {
      const used = finalResults ?? results
      const elapsedTime = startTime
        ? Math.round(((finishedAtRef.current || Date.now()) - startTime) / 1000)
        : 0
      const correctCount = used.filter((r) => r.correct).length
      const record: TestRecord = {
        date: new Date().toISOString(),
        score: correctCount,
        total: used.length,
        time: elapsedTime,
        mode: 'check',
      }
      const newRecords = [record, ...records].slice(0, 50)
      setRecords(newRecords)
      saveCardRecords(newRecords)

      // Aggregate per-card stats
      const newStats: CardStats = { ...stats }
      for (const r of used) {
        const prev = newStats[r.key] ?? {
          attempts: 0,
          wrong: 0,
          totalTime: 0,
        }
        newStats[r.key] = {
          attempts: prev.attempts + 1,
          wrong: prev.wrong + (r.correct ? 0 : 1),
          totalTime: prev.totalTime + r.time,
        }
      }
      setStats(newStats)
      saveCardStats(newStats)

      // Build review items
      const items: ReviewItem[] = used.map((r) => {
        const card = allItems.find((item) => item.key === r.key)
        return {
          label: card ? formatCardId(card.card) : r.key,
          correct: r.correct,
          rightAnswer: card?.value ?? '',
        }
      })
      setReviewItems(applyMarks(items, marks.marks))
      setReviewMeta({
        score: correctCount,
        total: used.length,
        time: elapsedTime,
      })

      setMode('view')
      setFinished(true)
    },
    [startTime, results, records, stats, allItems, marks.marks]
  )

  const tapChoice = useCallback(
    (choiceKey: string) => {
      if (!currentItem || finished) return
      const isCorrect = choiceKey === currentItem.key
      const now = Date.now()
      const time = now - questionStartRef.current
      const newResults = [
        ...results,
        { key: currentItem.key, correct: isCorrect, time },
      ]
      setResults(newResults)
      const nextIdx = checkIdx + 1
      // 最後の問題は結果へ飛ばず、答えた画面のまま «結果を見る» を待つ
      if (nextIdx >= allItems.length) {
        finishedAtRef.current = now
        setElapsed(startTime ? Math.round((now - startTime) / 1000) : 0)
        setCheckIdx(nextIdx)
        return
      }
      questionStartRef.current = now
      setCheckIdx(nextIdx)
    },
    [currentItem, finished, results, checkIdx, allItems.length, startTime]
  )

  // 直前の回答を取り消して1問前に戻る（選択ミスの救済）
  const prevQuestion = useCallback(() => {
    if (results.length === 0) return
    vibrate()
    finishedAtRef.current = 0
    questionStartRef.current = Date.now()
    setCheckIdx(results.length - 1)
    setResults(results.slice(0, -1))
  }, [results])

  const deleteRecord = useCallback(
    (idx: number) => {
      const newRecords = records.filter((_, i) => i !== idx)
      setRecords(newRecords)
      saveCardRecords(newRecords)
    },
    [records]
  )

  const clearRecords = useCallback(() => {
    setRecords([])
    saveCardRecords([])
  }, [])

  const stopTrain = useCallback(() => {
    setMode('view')
  }, [])

  const stopTrainTimer = useCallback(() => {
    setTrainStopped((prev) => {
      if (prev) return prev
      const elapsedTime = startTime
        ? Math.round((Date.now() - startTime) / 1000)
        : 0
      const total = trainGroups.reduce((sum, g) => sum + g.length, 0)
      const record: TestRecord = {
        date: new Date().toISOString(),
        score: 0,
        total,
        time: elapsedTime,
        mode: 'train',
      }
      const newRecords = [record, ...records].slice(0, 50)
      setRecords(newRecords)
      saveCardRecords(newRecords)
      return true
    })
  }, [startTime, trainGroups, records])

  const flipLeft = useCallback(() => {
    setTrainGroupIdx((idx) => Math.min(trainGroups.length - 1, idx + 1))
  }, [trainGroups.length])

  const flipRight = useCallback(() => {
    setTrainGroupIdx((idx) => Math.max(0, idx - 1))
  }, [])

  const correctCount = results.filter((r) => r.correct).length
  const lastRecord = records.length > 0 ? records[0] : null
  const bestRecord =
    records.length > 0
      ? records.reduce(
          (best, r) => (r.score > best.score ? r : best),
          records[0]
        )
      : null

  if (mode === 'train') {
    const main = (
      <div class="cm-train-wrap">
        <div class="cm-train-head">
          <div class="cm-train-order">
            グループ {trainGroupIdx + 1} / {trainGroups.length}
          </div>
          <div class="cm-train-note">
            連想できたら矢印で進む。あいまいなら答えを見て確認（見ると自動で要復習に）。最後まで行ったら停止。
          </div>
        </div>

        <div
          class="cm-train-grid"
          style={{
            gridTemplateColumns: `repeat(${
              currentTrainGroup?.length ?? trainSettings.groupSize
            }, minmax(0, 1fr))`,
          }}
        >
          {currentTrainGroup?.map((card) => {
            const key = card.suit + card.rank
            const bmKey = 'c:' + key
            const isBm = bookmarks.has(bmKey)
            const revealed = revealedKeys.has(key)
            const prompt = pickCardValue(card)
            return (
              <div key={key} class="cm-train-cardwrap">
                <div
                  class={'cm-train-card ' + card.suit}
                  style={{ color: suitColor(card.suit) }}
                >
                  {formatCardId(card)}
                </div>
                <div
                  class={'cm-train-answer' + (revealed ? ' shown' : '')}
                  onClick={() =>
                    !revealed && toggleReveal(key, bmKey, revealed, isBm)
                  }
                >
                  {revealed ? (prompt?.value ?? '—') : '答えを見る'}
                </div>
                <div class="cm-train-cardtools">
                  <button
                    class={'cm-train-mark' + (isBm ? ' on' : '')}
                    onClick={() => onToggleBm(bmKey)}
                    aria-pressed={isBm}
                  >
                    {isBm ? '★' : '☆'} 要復習
                  </button>
                  {revealed ? (
                    <button
                      class="cm-train-hide"
                      onClick={() => toggleReveal(key, bmKey, revealed, isBm)}
                    >
                      答えを隠す
                    </button>
                  ) : null}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    )

    const dock = (
      <>
        <DockBar
          title="カード連想テスト"
          sub={
            <>
              <span
                style={{
                  color: trainStopped ? 'var(--text2)' : 'var(--accent)',
                  fontFamily: 'var(--font-mono)',
                }}
              >
                {elapsed}秒{trainStopped ? ' (停止)' : ''}
              </span>{' '}
              {Math.min(trainGroupIdx + 1, trainGroups.length)}/
              {trainGroups.length} {trainSettings.groupSize}枚 /{' '}
              {trainSettings.direction === 'right'
                ? '右から開始'
                : '左から開始'}
            </>
          }
        >
          <QuitButton onClick={() => stopTrain()} />
        </DockBar>
        <div class="cm-train-nav">
          <button
            class="cm-train-arrow"
            disabled={trainAtLast}
            onClick={flipLeft}
            aria-label="左にめくる"
          >
            ←
          </button>
          <button
            class="cm-train-stop"
            disabled={trainStopped}
            onClick={stopTrainTimer}
          >
            {trainStopped ? '停止済' : '⏱ 停止'}
          </button>
          <button
            class="cm-train-arrow"
            disabled={trainAtFirst}
            onClick={flipRight}
            aria-label="右にめくる"
          >
            →
          </button>
        </div>
      </>
    )

    return <Screen isTest main={main} dock={dock} />
  }

  if (mode === 'check') {
    // 全問答えたら最後のカードを ○ / × つきで残す
    const lastItem = allAnswered ? allItems[allItems.length - 1] : null
    const lastResult = allAnswered ? results[results.length - 1] : null
    const main = lastItem ? (
      <div class="cm-card-prompt">
        <div class="cm-card-order">
          {allItems.length} / {allItems.length}{' '}
          <span style={{ color: lastResult?.correct ? '#4ade80' : '#f87171' }}>
            {lastResult?.correct ? '○ 正解' : '× 不正解'}
          </span>
        </div>
        <div
          class={'cm-card-face ' + lastItem.card.suit}
          style={{ color: suitColor(lastItem.card.suit) }}
        >
          {formatCardId(lastItem.card)}
        </div>
        <div class="cm-card-order">{lastItem.value}</div>
      </div>
    ) : currentItem ? (
      <div class="cm-card-prompt">
        <div class="cm-card-order">
          {checkIdx + 1} / {allItems.length}
        </div>
        <div
          class={'cm-card-face ' + currentItem.card.suit}
          style={{ color: suitColor(currentItem.card.suit) }}
        >
          {formatCardId(currentItem.card)}
        </div>
      </div>
    ) : null

    // 選択肢は答える操作なので dock (親指側)。問題のカードだけ main に残す
    const dock = (
      <>
        <DockBar
          title="カード"
          sub={
            <>
              <span
                style={{
                  color: 'var(--accent)',
                  fontFamily: 'var(--font-mono)',
                }}
              >
                {elapsed}秒 {correctCount}/{results.length}
              </span>{' '}
              {Math.min(checkIdx + 1, allItems.length)}/{allItems.length}
            </>
          }
        >
          {!finished && currentItem ? (
            <MarkButton
              on={marks.marks.has(formatCardId(currentItem.card))}
              onToggle={() => marks.toggle(formatCardId(currentItem.card))}
            />
          ) : null}
          <QuitButton onClick={() => endCheck()} />
        </DockBar>
        {/* 1問戻る */}
        <TestNavBar onPrev={prevQuestion} prevDisabled={results.length === 0} />
        {allAnswered ? (
          <FinishPanel
            score={correctCount}
            total={results.length}
            onShow={() => endCheck()}
          />
        ) : null}
        {currentItem ? (
          <div class="cm-choice-list">
            {currentOptions.map((item, idx) => (
              <button
                key={'v-' + item.key}
                class="cm-choice-btn"
                onClick={() => tapChoice(item.key)}
              >
                <span class="cm-choice-index">
                  {String.fromCharCode(65 + idx)}
                </span>
                <span class="cm-choice-value">{item.value}</span>
              </button>
            ))}
          </div>
        ) : null}
      </>
    )

    return <Screen isTest main={main} dock={dock} />
  }

  const panel = selectedCard ? (
    <DetailSheet nav={nav} onClose={() => setSelected(null)}>
      <CardDetailPanel
        c={selectedCard}
        bookmarks={bookmarks}
        onToggleBm={onToggleBm}
      />
    </DetailSheet>
  ) : null

  // スートの見出しは grid-up が行ごと占有させる。先頭のスペードが下端 (親指側)
  const main = (
    <div class="card-grid grid-up" style={{ '--cols': 4, '--gap': '6px' }}>
      {SUITS.map((s) => (
        <>
          <div class="card-suit-header" key={'h' + s}>
            {SUIT_LABEL[s]} {SUIT_NAME[s]}
          </div>
          {cards
            .filter((c) => c.suit === s)
            .map((c) => {
              const key = s + c.rank
              return (
                <CardCell
                  key={key}
                  c={c}
                  selected={selected === key}
                  stat={stats[key]}
                  onSelect={() => toggle(key)}
                />
              )
            })}
        </>
      ))}
    </div>
  )

  const dock = (
    <>
      <DockBar
        title="カード"
        sub={
          lastRecord ? (
            <>
              前回:
              <span style={{ color: 'var(--accent)' }}>
                {lastRecord.score}/{lastRecord.total}
              </span>
              {bestRecord ? (
                <>
                  {' '}
                  最高:
                  <span style={{ color: 'var(--warn)' }}>
                    {bestRecord.score}/{bestRecord.total}
                  </span>
                </>
              ) : null}
            </>
          ) : null
        }
      />
      {/* テストは数字タブと同じくテストサブタブにだけ出す */}
      {view === 'test' ? (
        <>
          <DockRow>
            <span class="dock-row-label">枚数</span>
            <Segmented
              ariaLabel="連想テストの枚数"
              options={GROUP_SIZE_OPTIONS}
              value={String(trainSettings.groupSize) as GroupSizeId}
              onChange={(id) =>
                updateTrainSettings({
                  groupSize: Number(id) as CardTrainSettings['groupSize'],
                })
              }
            />
          </DockRow>
          <DockRow>
            <span class="dock-row-label">送り</span>
            <Segmented
              ariaLabel="連想テストの送り"
              options={DIRECTION_OPTIONS}
              value={trainSettings.direction}
              onChange={(direction) => updateTrainSettings({ direction })}
            />
          </DockRow>
          {/* 記録は 2 つのテストで 1 本の履歴を共有しているので、どちらの «記録» からも
          同じパネルを開く */}
          <TestFeatureList
            features={[
              {
                id: 'card-train',
                title: '連想テスト',
                inputMethod: 'advance',
                onStart: startTrain,
                hasRecords: records.some((r) => r.mode === 'train'),
                onShowRecords: () => setShowRecords(true),
              },
              {
                id: 'card-choice',
                title: '選択テスト',
                inputMethod: 'choice',
                onStart: startCheck,
                hasRecords: records.some((r) => r.mode !== 'train'),
                onShowRecords: () => setShowRecords(true),
              },
            ]}
          />
          {slide}

          {showRecords ? (
            <RecordPanel
              title="カード"
              records={records}
              onDelete={deleteRecord}
              onClear={clearRecords}
              onClose={() => setShowRecords(false)}
            />
          ) : null}

          {reviewItems ? (
            <ReviewPanel
              title="カード"
              history={records}
              score={reviewMeta.score}
              total={reviewMeta.total}
              time={reviewMeta.time}
              items={reviewItems}
              onClose={() => setReviewItems(null)}
            />
          ) : null}
        </>
      ) : null}
    </>
  )

  return view === 'test' ? (
    <Screen main={null} dock={dock} />
  ) : (
    <Screen main={main} panel={panel} dock={dock} />
  )
}

export default CardTab
