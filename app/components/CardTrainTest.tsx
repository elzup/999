import { h } from 'preact'
import { useState, useMemo, useCallback, useEffect, useRef } from 'preact/hooks'
import type { CardPrompt } from '../data/cards'
import type { CardEntry, CardTrainSettings } from '../data/schema'
import { recallTimes } from '../lib/cardStats'
import { vibrate } from '../lib/haptics'
import { wordImage } from '../lib/wordImage'
import { CardFace } from './CardFace'
import Screen, { DockBar, QuitButton } from './Screen'

// カード連想テスト (D-0358)。札は «めくる» で常に右から 1 枚ずつ出す (開始の向きで
// 変わるのはグループの順だけ)。めくった間隔を札ごとの時間にする。
// めくった札は «× 分からない» で自己採点し、要復習に積む

type Props = {
  groups: CardEntry[][]
  direction: CardTrainSettings['direction']
  groupSize: number
  bookmarks: Set<string>
  onToggleBm: (key: string) => void
  answerOf: (card: CardEntry) => CardPrompt | null
  /** 1 グループを初めて先へ抜けたときの札ごとの時間 */
  onRecall: (times: [string, number][]) => void
  onFinish: (result: { total: number; score: number; time: number }) => void
  onQuit: () => void
}

const keyOf = (c: CardEntry) => c.suit + c.rank
// 答えの画像の表示幅 (style.css の .cm-train-answer-imgs の上限と同じ)。縮小版を選ぶのに使う
const ANSWER_IMG_PX = 120
const bmKeyOf = (c: CardEntry) => 'c:' + keyOf(c)

export default function CardTrainTest({
  groups,
  direction,
  groupSize,
  bookmarks,
  onToggleBm,
  answerOf,
  onRecall,
  onFinish,
  onQuit,
}: Props) {
  const isFromRight = direction === 'right'
  // 右から開始は最後のグループから添字を減らして進む (前の作りと同じ)
  const step = isFromRight ? -1 : 1
  const [groupIdx, setGroupIdx] = useState(isFromRight ? groups.length - 1 : 0)
  const [revealed, setRevealed] = useState<Set<string>>(new Set())
  const [missed, setMissed] = useState<Set<string>>(new Set())
  const [stopped, setStopped] = useState(false)
  const [startTime] = useState(Date.now)
  const [elapsed, setElapsed] = useState(0)
  const groupShownRef = useRef(Date.now())
  const timedGroupsRef = useRef(new Set<number>())
  const flipsRef = useRef<{ key: string; at: number }[]>([])
  // × で要復習にした札 (× を外したときに、前からの要復習は残すため)
  const bmAddedRef = useRef(new Set<string>())

  useEffect(() => {
    if (stopped) return
    const timer = window.setInterval(
      () => setElapsed(Math.round((Date.now() - startTime) / 1000)),
      1000
    )
    return () => clearInterval(timer)
  }, [stopped, startTime])

  const group = groups[groupIdx] ?? []
  const flipOrder = useMemo(() => [...group].reverse(), [group])
  const nextHidden = flipOrder.find((c) => !revealed.has(keyOf(c))) ?? null
  const isLastGroup = groupIdx + step < 0 || groupIdx + step >= groups.length
  const total = groups.reduce((sum, g) => sum + g.length, 0)

  // 今のグループを離れる。時間を記録するのは、最初の 1 回を先へ進むか停止で終えたときだけ
  // (戻って見直した分は、見たばかりで短く出る)
  const leaveGroup = useCallback(
    (isForward: boolean) => {
      const now = Date.now()
      if (group.length && !stopped && !timedGroupsRef.current.has(groupIdx)) {
        timedGroupsRef.current.add(groupIdx)
        if (isForward)
          onRecall(
            recallTimes(
              group.map(keyOf),
              groupShownRef.current,
              flipsRef.current,
              now
            )
          )
      }
      groupShownRef.current = now
      flipsRef.current = []
    },
    [group, groupIdx, stopped, onRecall]
  )

  const go = useCallback(
    (delta: number) => {
      const to = groupIdx + delta
      if (to < 0 || to >= groups.length) return
      leaveGroup(delta === step)
      setGroupIdx(to)
    },
    [groupIdx, groups.length, step, leaveGroup]
  )

  const stop = useCallback(() => {
    if (stopped) return
    leaveGroup(true)
    setStopped(true)
    onFinish({
      total,
      score: total - missed.size,
      time: Math.round((Date.now() - startTime) / 1000),
    })
  }, [stopped, leaveGroup, onFinish, total, missed, startTime])

  const flipNext = useCallback(() => {
    if (!nextHidden) return
    vibrate()
    const key = keyOf(nextHidden)
    if (!flipsRef.current.some((f) => f.key === key))
      flipsRef.current.push({ key, at: Date.now() })
    setRevealed((prev) => new Set([...prev, key]))
  }, [nextHidden])

  const toggleMiss = useCallback(
    (card: CardEntry) => {
      const key = keyOf(card)
      const bmKey = bmKeyOf(card)
      const isOn = missed.has(key)
      setMissed(
        (prev) =>
          new Set(isOn ? [...prev].filter((k) => k !== key) : [...prev, key])
      )
      if (!isOn && !bookmarks.has(bmKey)) {
        bmAddedRef.current.add(bmKey)
        onToggleBm(bmKey)
      }
      if (isOn && bmAddedRef.current.has(bmKey) && bookmarks.has(bmKey)) {
        bmAddedRef.current.delete(bmKey)
        onToggleBm(bmKey)
      }
    },
    [missed, bookmarks, onToggleBm]
  )

  const primary = stopped
    ? { label: '停止済', onClick: () => {}, isDisabled: true }
    : nextHidden
      ? { label: 'めくる', onClick: flipNext, isDisabled: false }
      : isLastGroup
        ? { label: '終わる', onClick: stop, isDisabled: false }
        : { label: '次のグループ', onClick: () => go(step), isDisabled: false }

  const main = (
    <div class="cm-train-wrap">
      <div class="cm-train-head">
        <div class="cm-train-order">
          グループ {groupIdx + 1} / {groups.length}
        </div>
        <div class="cm-train-note">
          思い出してから «めくる» で右から 1
          枚ずつ確かめる。分からなかった・間違えた札は «× 分からない»
          (要復習に入る)。
        </div>
      </div>
      <div
        class="cm-train-grid"
        style={{
          gridTemplateColumns: `repeat(${group.length || groupSize}, minmax(0, 1fr))`,
        }}
      >
        {group.map((card) => {
          const key = keyOf(card)
          const isShown = revealed.has(key)
          const isMissed = missed.has(key)
          const answer = answerOf(card)
          return (
            <div key={key} class="cm-train-cardwrap">
              <div class="cm-train-card">
                <CardFace c={card} />
              </div>
              <div
                class={
                  'cm-train-answer' +
                  (isShown ? ' shown' : '') +
                  (nextHidden && keyOf(nextHidden) === key ? ' next' : '')
                }
              >
                {/* 画像はめくる前から置いて読み込んでおき、見せるのはめくってから
                    (めくった瞬間に出て、欄の高さも変わらない) */}
                {answer?.images.length ? (
                  <div class="cm-train-answer-imgs">
                    {answer.images.map((img) => (
                      <img
                        key={img.url}
                        class="cm-train-answer-img"
                        {...wordImage(img.url, ANSWER_IMG_PX, img.concept)}
                        alt={isShown ? img.word : ''}
                      />
                    ))}
                  </div>
                ) : null}
                <span>{isShown ? (answer?.value ?? '—') : '?'}</span>
              </div>
              <button
                class={'cm-train-miss' + (isMissed ? ' on' : '')}
                disabled={!isShown}
                aria-pressed={isMissed}
                onClick={() => toggleMiss(card)}
              >
                × 分からない
              </button>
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
                color: stopped ? 'var(--text2)' : 'var(--accent)',
                fontFamily: 'var(--font-mono)',
              }}
            >
              {elapsed}秒{stopped ? ' (停止)' : ''}
            </span>{' '}
            {groupIdx + 1}/{groups.length} {groupSize}枚 /{' '}
            {isFromRight ? '右から開始' : '左から開始'}
            {missed.size ? (
              <span class="cm-train-misscount"> × {missed.size}</span>
            ) : null}
          </>
        }
      >
        <button class="cm-train-stop-sm" disabled={stopped} onClick={stop}>
          {stopped ? '停止済' : '⏱ 停止'}
        </button>
        <QuitButton onClick={onQuit} />
      </DockBar>
      <div class="cm-train-nav">
        <button
          class="cm-train-arrow"
          disabled={groupIdx + 1 >= groups.length}
          onClick={() => go(1)}
          aria-label="左のグループへ"
        >
          ←
        </button>
        <button
          class="cm-train-flip"
          disabled={primary.isDisabled}
          onClick={primary.onClick}
        >
          {primary.label}
        </button>
        <button
          class="cm-train-arrow"
          disabled={groupIdx <= 0}
          onClick={() => go(-1)}
          aria-label="右のグループへ"
        >
          →
        </button>
      </div>
    </>
  )

  return <Screen isTest main={main} dock={dock} />
}
