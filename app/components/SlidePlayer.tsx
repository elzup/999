import { h } from 'preact'
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks'
import {
  loadSlideSettings,
  saveSlideSettings,
  loadSlideOk,
  saveSlideOk,
  type SlideSettings,
} from '../data/storage'
import {
  ANSWER_DELAY_MIN,
  PROMPT_DELAY_MIN,
  SLIDE_DELAY_MAX,
  SLIDE_DELAY_STEP,
  advance,
  canGoBack,
  currentId,
  goBack,
  initSlide,
  initialPhase,
  phaseDelay,
  type SlideMode,
  type SlidePhase,
  type SlideState,
} from '../lib/slideshow'
import { deckHasBookmarks, type SlideDeck } from '../lib/slideDeck'
import { vibrate } from '../lib/haptics'
import {
  primeSpeech,
  speak,
  speechSupported,
  speechText,
  stopSpeech,
} from '../lib/slideSpeech'
import { useWakeLock } from '../lib/wakeLock'
import Screen, { DockBar, DockRow, QuitButton } from './Screen'

type Props = {
  deck: SlideDeck
  bookmarks?: Set<string>
  onToggleBm?: (key: string) => void
  // 渡すとテスト画面 (Screen isTest) として全画面で開き、DockBar に終了ボタンを出す。
  onQuit?: () => void
}

const MS_PER_SEC = 1000
const formatSec = (ms: number) => `${(ms / MS_PER_SEC).toFixed(1)}秒`

function DelaySlider({
  label,
  value,
  min,
  onChange,
}: {
  label: string
  value: number
  min: number
  onChange: (ms: number) => void
}) {
  return (
    <label class="slide-range">
      <span class="slide-range-label">{label}</span>
      <input
        type="range"
        min={min}
        max={SLIDE_DELAY_MAX}
        step={SLIDE_DELAY_STEP}
        value={value}
        onInput={(e) => onChange(Number(e.currentTarget.value))}
      />
      <span class="slide-range-val">{formatSec(value)}</span>
    </label>
  )
}

function SlidePlayer({ deck, bookmarks, onToggleBm, onQuit }: Props) {
  const [settings, setSettings] = useState<SlideSettings>(loadSlideSettings)
  const [okSet, setOkSet] = useState<Set<string>>(() => loadSlideOk(deck.id))
  const [playing, setPlaying] = useState(false)

  const canBookmark = Boolean(bookmarks && onToggleBm) && deckHasBookmarks(deck)
  const bmOnly = canBookmark && settings.bmOnly

  // 表示対象プール (item id の配列)。★のみ / OK除外 で絞り込む。
  const pool = useMemo(
    () =>
      deck.items
        .filter((item) => !bmOnly || bookmarks?.has(item.bmKey ?? ''))
        .filter((item) => !settings.skipOk || !okSet.has(item.id))
        .map((item) => item.id),
    [deck.items, bmOnly, bookmarks, settings.skipOk, okSet]
  )

  const byId = useMemo(
    () => new Map(deck.items.map((item) => [item.id, item])),
    [deck.items]
  )

  const [state, setState] = useState<SlideState>(() =>
    initSlide(pool, settings.mode)
  )
  const [phase, setPhase] = useState<SlidePhase>(() => initialPhase(settings))

  const curId = currentId(state)
  const cur = curId ? (byId.get(curId) ?? null) : null

  const persist = useCallback((next: SlideSettings) => {
    setSettings(next)
    saveSlideSettings(next)
  }, [])

  // 1 段進める。問題面なら答えを出し、答え面なら次の 1 枚へ。
  const step = useCallback(() => {
    if (phase === 'prompt') {
      setPhase('answer')
      return
    }
    setState((s) => advance(s, pool, settings.mode))
    setPhase(initialPhase(settings))
  }, [phase, pool, settings])

  const handleBack = useCallback(() => {
    setPlaying(false)
    vibrate()
    setState((s) => goBack(s))
    // 戻るのは見直すためなので、答えを隠し直さない。
    setPhase('answer')
  }, [])

  // プールが変わって現在アイテムが消えた場合などは作り直す。
  const poolKey = pool.join(',')
  const prevPoolKey = useRef(poolKey)
  useEffect(() => {
    if (prevPoolKey.current === poolKey) return
    prevPoolKey.current = poolKey
    if (curId && pool.includes(curId)) return
    setState(initSlide(pool, settings.mode))
    setPhase(initialPhase(settings))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poolKey])

  // 読み上げ。1 枚・1 段ごとに読み、読み終わるまで自動送りを待たせる。
  const canSpeak = useMemo(speechSupported, [])
  const speechOn = canSpeak && settings.speech
  const [speaking, setSpeaking] = useState(false)
  // 直前に問題面を読んだ 1 枚。答え面で問題面から読み直すかを決める。
  const promptSpokenId = useRef<string | null>(null)
  useEffect(() => {
    if (!speechOn || !cur) {
      setSpeaking(false)
      return
    }
    const text = speechText(
      cur.speech,
      phase,
      promptSpokenId.current === cur.id,
      settings.speechPrompt
    )
    promptSpokenId.current = phase === 'prompt' ? cur.id : null
    if (!text) {
      setSpeaking(false)
      return
    }
    setSpeaking(true)
    return speak(text, () => setSpeaking(false))
    // cur は curId と byId から決まるので curId で見る
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speechOn, settings.speechPrompt, curId, phase])

  // 画面を閉じたら読みかけも止める。
  useEffect(() => stopSpeech, [])

  useWakeLock(playing)

  // 自動送り。playing 中は段階ごとの待ち時間で 1 段ずつ進む (読み上げ中は読み終わってから数える)。
  const delay = phaseDelay(phase, settings)
  useEffect(() => {
    if (!playing || pool.length === 0 || speaking) return
    const id = setTimeout(step, delay)
    return () => clearTimeout(id)
  }, [playing, pool.length, state, delay, step, speaking])

  const setMode = (mode: SlideMode) => persist({ ...settings, mode })

  const toggleOk = useCallback(() => {
    if (!curId) return
    vibrate()
    setOkSet((prev) => {
      const next = new Set(prev)
      if (next.has(curId)) next.delete(curId)
      else next.add(curId)
      saveSlideOk(deck.id, next)
      return next
    })
  }, [curId, deck.id])

  const bmKey = canBookmark ? cur?.bmKey : undefined
  const isBm = bmKey ? Boolean(bookmarks?.has(bmKey)) : false
  const isOk = curId ? okSet.has(curId) : false
  const isRevealed = phase === 'answer'

  const main = (
    <div class="slide-stage" onClick={cur ? step : undefined}>
      {cur ? (
        <div class="slide-card">
          <div class="slide-prompt">{cur.prompt}</div>
          {/* 隠している間も場所を確保し、答えが出た瞬間に問題面が動かないようにする */}
          <div class={'slide-answer' + (isRevealed ? '' : ' is-hidden')}>
            {cur.answer}
          </div>
        </div>
      ) : (
        <div class="slide-empty">
          {bmOnly ? '★ブックマークがありません' : '表示できる項目がありません'}
        </div>
      )}
      <div class="slide-count">
        {pool.length > 0
          ? `${pool.length}件${okSet.size ? ` / OK ${okSet.size}` : ''}`
          : ''}
      </div>
    </div>
  )

  // 設定 → 操作の順に積み、毎回押す 戻る / 次へ を最下段 (親指側) に置く
  const dock = (
    <>
      {onQuit ? (
        <DockBar title={deck.title}>
          <QuitButton onClick={onQuit} />
        </DockBar>
      ) : null}
      <DockRow>
        <div class="slide-seg">
          <button
            class={
              'slide-seg-btn' + (settings.mode === 'order' ? ' active' : '')
            }
            onClick={() => setMode('order')}
          >
            順番
          </button>
          <button
            class={
              'slide-seg-btn' + (settings.mode === 'random' ? ' active' : '')
            }
            onClick={() => setMode('random')}
          >
            ランダム
          </button>
        </div>
        {canBookmark ? (
          <button
            class={'slide-chip-btn' + (settings.bmOnly ? ' active' : '')}
            onClick={() => persist({ ...settings, bmOnly: !settings.bmOnly })}
          >
            ★のみ
          </button>
        ) : null}
        <button
          class={'slide-chip-btn' + (settings.skipOk ? ' active' : '')}
          onClick={() => persist({ ...settings, skipOk: !settings.skipOk })}
        >
          OK除外
        </button>
        {canSpeak ? (
          <button
            class={'slide-chip-btn' + (settings.speech ? ' active' : '')}
            onClick={() => {
              if (!settings.speech) primeSpeech()
              else stopSpeech()
              persist({ ...settings, speech: !settings.speech })
            }}
          >
            {settings.speech ? '🔊 読上' : '🔇 読上'}
          </button>
        ) : null}
        {speechOn ? (
          // 読み上げが off の間は意味が無いので出さない
          <button
            class={'slide-chip-btn' + (settings.speechPrompt ? ' active' : '')}
            aria-pressed={settings.speechPrompt}
            onClick={() =>
              persist({ ...settings, speechPrompt: !settings.speechPrompt })
            }
          >
            元式読み
          </button>
        ) : null}
        <DelaySlider
          label="答えまで"
          value={settings.promptMs}
          min={PROMPT_DELAY_MIN}
          onChange={(promptMs) => persist({ ...settings, promptMs })}
        />
        <DelaySlider
          label="次まで"
          value={settings.answerMs}
          min={ANSWER_DELAY_MIN}
          onChange={(answerMs) => persist({ ...settings, answerMs })}
        />
      </DockRow>
      <DockRow>
        <button
          class="slide-btn"
          disabled={!canGoBack(state)}
          onClick={handleBack}
        >
          ← 戻る
        </button>
        <button
          class={'slide-btn ok' + (isOk ? ' active' : '')}
          disabled={!curId}
          onClick={toggleOk}
        >
          {isOk ? '✓ OK済' : 'OK印'}
        </button>
        {canBookmark ? (
          <button
            class={'slide-btn star' + (isBm ? ' active' : '')}
            disabled={!bmKey}
            onClick={() => {
              if (!bmKey) return
              vibrate()
              onToggleBm?.(bmKey)
            }}
          >
            {isBm ? '★' : '☆'}
          </button>
        ) : null}
        <button
          class={'slide-btn play' + (playing ? ' active' : '')}
          disabled={pool.length === 0}
          onClick={() => {
            if (!playing && speechOn) primeSpeech()
            setPlaying((p) => !p)
          }}
        >
          {playing ? '⏸ 停止' : '▶ 再生'}
        </button>
        <button
          class="slide-btn next"
          disabled={pool.length === 0}
          onClick={() => {
            vibrate()
            step()
          }}
        >
          {isRevealed ? '次へ →' : '答え'}
        </button>
      </DockRow>
    </>
  )

  return (
    <Screen
      isTest={Boolean(onQuit)}
      class="slide-screen"
      main={main}
      dock={dock}
    />
  )
}

export default SlidePlayer
