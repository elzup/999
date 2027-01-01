import { useState, useCallback, useEffect, useMemo, useRef } from 'preact/hooks'
import { validateAppData } from './data/parse'
import {
  loadBookmarks,
  saveBookmarks,
  loadBookmarkViews,
  saveBookmarkViews,
  loadTab,
  saveTab,
  loadTabVisibility,
  saveTabVisibility,
  loadAppDataCache,
  saveAppDataCache,
  clearAppDataCache,
} from './data/storage'
import type { AppData, CardEntry } from './data/schema'
import { CARD_SAVED_EVENT, overlayEdited } from './lib/cardApi'
import { TAG_SAVED_EVENT, type TagName } from './lib/tagApi'
import type { TabId } from './data/constants'
import { BAR_TAB_LABELS, VALID_TABS } from './data/constants'
import type { TabVisibility } from './data/storage'
import { lazy, Suspense } from 'preact/compat'
import NumGroupTab from './components/NumGroupTab'
import SlideTestGroup from './components/SlideTestGroup'
import {
  cardDeck,
  gogenDeck,
  kukuDeck,
  piDeck,
  yearDeck,
} from './components/slideDecks'
import NumberDetailTab from './components/NumberDetailTab'
import type { ReadAs } from './lib/dateKeys'
import LockedScreen from './components/LockedScreen'
import { consumeEditorTokenFromUrl } from './lib/editorAuth'
import { refreshSessionToken } from './lib/passkeyApi'
import {
  fetchAppData,
  fetchAppNumberEntry,
  UnauthorizedError,
  type AppDataProgress,
} from './lib/appDataApi'
import { setFfRows, type FfRow } from './lib/ffQuiz'
import { setKukuItems } from './lib/kukuQuiz'
import type { KukuItem } from './lib/kukuQuiz'
import { isBookmarkReviewDue } from './lib/bookmarkReview'
import { useBackGuard } from './lib/useBackGuard'
import { listenWriteQueue } from './lib/writeQueue'
import { pegQueue } from './lib/pegQueue'
import {
  ensureServerImages,
  imageSaveQueue,
  refreshServerImages,
} from './lib/imagePicker'
import { parseNumberEntry, withNumberEntry } from './lib/liveEntry'
import { NumberContext, type NumberContextValue } from './lib/numberContext'
import { TAB_ICONS } from './components/tabIcons'
import { TagNamesContext, TagTitlesContext } from './lib/tagNames'
import { ReadingTablesContext, tablesFromRules } from './lib/reading'

// 起動直後に開かないタブは別ファイルに分け、開いたときに読む (初回の JS を減らす)。
// 既定の num と、どの画面からも開く編集 (NumberDetailTab) は先に読んでおく
const DateTab = lazy(() => import('./components/DateTab'))
const CardTab = lazy(() => import('./components/CardTab'))
const PiTab = lazy(() => import('./components/PiTab'))
const YearTab = lazy(() => import('./components/YearTab'))
const WeekdayTab = lazy(() => import('./components/WeekdayTab'))
const MiscTab = lazy(() => import('./components/MiscTab'))
const KukuTab = lazy(() => import('./components/KukuTab'))
const SlideshowTab = lazy(() => import('./components/SlideshowTab'))
const GogenTab = lazy(() => import('./components/GogenTab'))
const BookmarkTab = lazy(() => import('./components/BookmarkTab'))
const FFTab = lazy(() => import('./components/FFTab'))
const PickTab = lazy(() => import('./components/PickTab'))
const TagFilterTab = lazy(() => import('./components/TagFilterTab'))

// 配信データにタグ名が無いとき用。毎描画で新しい {} を作ると context の購読側が全部描き直すので固定する
const NO_TAG_NAMES: Record<string, string> = {}

export function App() {
  const [tab, _setTab] = useState<TabId>(loadTab)
  const [token] = useState(consumeEditorTokenFromUrl)
  const setTab = useCallback((t: TabId) => {
    saveTab(t)
    _setTab(t)
  }, [])
  const [data, setData] = useState<AppData | null>(null)
  // 保存の購読は描画の外で動くので、最新の辞書データを ref で読めるようにする
  const dataRef = useRef<AppData | null>(null)
  useEffect(() => {
    dataRef.current = data
  }, [data])
  const [locked, setLocked] = useState(false)
  const [progress, setProgress] = useState<AppDataProgress>({
    phase: 'connecting',
  })
  const [revalidating, setRevalidating] = useState(false)
  const [bookmarks, setBookmarks] = useState(loadBookmarks)
  const [bmViews, setBmViews] = useState(loadBookmarkViews)
  const [visibility, setVisibility] = useState(loadTabVisibility)
  const updateVisibility = useCallback((next: TabVisibility) => {
    saveTabVisibility(next)
    setVisibility(next)
  }, [])

  useEffect(() => {
    // 辞書本体は認証付き Function 経由でのみ取得。トークンが無ければロック画面へ。
    if (!token) {
      setLocked(true)
      return
    }

    let cancelled = false
    let hasData = false
    let cachedText: string | null = null

    const applyData = (raw: unknown) => {
      const parsed = validateAppData(raw)
      // ff / kuku は公開バンドルに焼かず、この認証付き payload で届く。
      // 描画前に注入しないと出題側が空データで動いてしまう
      setFfRows((parsed.ff ?? []) as unknown as FfRow[])
      setKukuItems((parsed.kuku ?? []) as unknown as KukuItem[])
      setData({ ...parsed, cards: overlayEdited(parsed.cards) })
      hasData = true
    }

    // SWR: 前回取得したキャッシュがあれば即表示し、裏で最新を取り直す。
    // 辞書は日次同期なので、表示中に数秒遅れで差し替わる程度は許容する
    const cached = loadAppDataCache()
    if (cached) {
      try {
        applyData(JSON.parse(cached))
        cachedText = cached
        setRevalidating(true)
      } catch {
        // キャッシュが壊れていてもネットワーク取得に倒せばよい
        clearAppDataCache()
      }
    }

    fetchAppData(token, (next) => {
      if (!cancelled) setProgress(next)
    })
      .then(({ text, json }) => {
        if (cancelled) return
        setRevalidating(false)
        // 開くたびに通行証の期限を延ばす。使い続けている限りパスキーを求めない
        void refreshSessionToken(token)
        // キャッシュと完全一致なら再描画も再保存も要らない
        if (text === cachedText) return
        saveAppDataCache(text)
        applyData(json)
      })
      .catch((error) => {
        if (cancelled) return
        setRevalidating(false)
        // 401 はトークン失効なのでキャッシュ表示中でもロックする。
        // オフライン等の通信失敗でキャッシュ表示済みなら、そのまま使い続ける
        if (error instanceof UnauthorizedError || !hasData) setLocked(true)
      })

    return () => {
      cancelled = true
    }
  }, [token])

  // 保存が済んだ番号は、読み込み済みの辞書データ (一覧・詳細・テストが読む) も差し替える。
  // 辞書データは deploy のときの写しなので、差し替えないと次の起動まで古い語のまま出る
  // カードを保存したら、配信データのカードをその場で差し替える (画像の欄は残す)
  useEffect(() => {
    const onSaved = (event: Event) => {
      const card = (event as CustomEvent<CardEntry>).detail
      const current = dataRef.current
      if (!current || !card) return
      const next = {
        ...current,
        cards: current.cards.map((c) =>
          c.suit === card.suit && c.rank === card.rank ? { ...c, ...card } : c
        ),
      }
      dataRef.current = next
      saveAppDataCache(JSON.stringify(next))
      setData(next)
    }
    // タグの名前: 表示用 (略称 → 正式名) と正式名の表を差し替える (サーバの withLiveTagNames と同じ規則)
    const onTagSaved = (event: Event) => {
      const saved = (event as CustomEvent<TagName>).detail
      const current = dataRef.current
      if (!current || !saved) return
      const { [saved.tag]: _n, ...names } = current.tagNames ?? {}
      const { [saved.tag]: _t, ...titles } = current.tagTitles ?? {}
      const display = saved.short || (saved.title === '?' ? '' : saved.title)
      const next = {
        ...current,
        tagNames: display ? { ...names, [saved.tag]: display } : names,
        tagTitles:
          saved.title && saved.title !== '?'
            ? { ...titles, [saved.tag]: saved.title }
            : titles,
      }
      dataRef.current = next
      saveAppDataCache(JSON.stringify(next))
      setData(next)
    }
    window.addEventListener(CARD_SAVED_EVENT, onSaved)
    window.addEventListener(TAG_SAVED_EVENT, onTagSaved)
    return () => {
      window.removeEventListener(CARD_SAVED_EVENT, onSaved)
      window.removeEventListener(TAG_SAVED_EVENT, onTagSaved)
    }
  }, [])

  useEffect(() => {
    if (!token) return
    // 画像の正本 (imageSlots) も読み込み、どの画面も同じ画像を出す (imageStore.ts)
    ensureServerImages(token)
    // 端末に残った画像の保存は、画像の画面を開かなくても起動した時点で送り始める
    imageSaveQueue()
    const refreshNumber = (num: string) => {
      // 移動・削除はサーバが画像を語と同じ枠へ動かすので読み直す
      refreshServerImages(token)
      fetchAppNumberEntry(num, token)
        .then((raw) => {
          const entry = parseNumberEntry(raw)
          if (!entry) return
          const current = dataRef.current
          if (!current) return
          const next = withNumberEntry(current, entry)
          if (next === current) return
          dataRef.current = next
          // 差し替えた中身もキャッシュへ書く。書かないと、次の起動で保存前の語に戻って見える
          saveAppDataCache(JSON.stringify(next))
          setData(next)
        })
        // 差し替えられなくても保存は済んでいる。次に開いたときサーバが最新を重ねて返す
        .catch((error) => console.error('app/numbers', num, error))
    }
    const stopNumbers = listenWriteQueue({ onSettled: refreshNumber })
    // /db/ops で書いた番号も、サーバが配信データの写しを作り直しているので取り直す
    const stopPegs = pegQueue().listen({
      onSettled: (keys) =>
        keys
          .map((key) => key.match(/^dec:(\d{3})\|number$/)?.[1])
          .filter((num): num is string => Boolean(num))
          .forEach(refreshNumber),
    })
    return () => {
      stopNumbers()
      stopPegs()
    }
  }, [token])

  const toggleBm = useCallback(
    (key: string) => {
      const adding = !bookmarks.has(key)
      setBookmarks((prev) => {
        const next = new Set(prev)
        if (adding) next.add(key)
        else next.delete(key)
        saveBookmarks(next)
        return next
      })
      // 追加時は「今見た」扱いで閲覧時刻を記録 (新規が即光らないように)。削除時は掃除。
      setBmViews((prev) => {
        const next = { ...prev }
        if (adding) next[key] = Date.now()
        else delete next[key]
        saveBookmarkViews(next)
        return next
      })
    },
    [bookmarks]
  )

  // ブックマークの詳細を開いたら閲覧時刻を更新 (復習グローのリセット)。
  const recordBookmarkView = useCallback((key: string) => {
    setBmViews((prev) => {
      const next = { ...prev, [key]: Date.now() }
      saveBookmarkViews(next)
      return next
    })
  }, [])

  // 番号の編集 (REQ-NDV-012)。編集のタブは持たず、今のタブの上に重ねて開く。
  // タブを切り替えるとテストの結果ビューなどが消えるので、閉じたら元の画面へ戻す
  const [overlayEdit, setOverlayEdit] = useState<{
    num: string
    slot?: string
    readAs?: ReadAs
  } | null>(null)
  const overlayEditNum = overlayEdit?.num ?? null
  const openOverlayEditor = useCallback(
    (num: string, slot?: string, readAs?: ReadAs) =>
      setOverlayEdit({ num, slot, readAs }),
    []
  )
  // 編集を閉じたときの読み直しはもう要らない (マップ・詳細カードはストアから読む: symbolStore.ts)。
  // 端末の «戻る» で閉じる。積まないと PWA ではアプリごと閉じて編集中の内容が消える
  // (Android のジェスチャーナビで実際に踏んだ)
  const closeOverlayEditor = useCallback(() => setOverlayEdit(null), [])
  useBackGuard(Boolean(overlayEditNum), closeOverlayEditor)

  const readingTables = useMemo(
    () => (data?.rules ? tablesFromRules(data.rules) : null),
    [data?.rules]
  )

  const numberCtx = useMemo<NumberContextValue>(
    () => ({
      numbers: data?.numbers ?? [],
      bookmarks,
      onToggleBm: toggleBm,
      openEditor: openOverlayEditor,
      tagNames: data?.tagNames,
      tagTitles: data?.tagTitles,
      token,
    }),
    [data, bookmarks, toggleBm, openOverlayEditor, token]
  )

  // サブタブを持たないグループのスライド用デッキ。kuku は applyData で注入済みの
  // データを読むので、data が差し替わったら作り直す
  const slideDecks = useMemo(
    () =>
      data
        ? {
            card: cardDeck(data.cards),
            pi: piDeck(data.numbers),
            year: yearDeck(),
            kuku: kukuDeck(),
            gogen: gogenDeck(),
          }
        : null,
    [data]
  )

  const bmReviewDue = isBookmarkReviewDue(bookmarks, bmViews, Date.now())

  if (locked) {
    return <LockedScreen invalid={Boolean(token)} />
  }

  if (!data || !slideDecks) {
    return <LoadingScreen progress={progress} />
  }

  return (
    <NumberContext.Provider value={numberCtx}>
      <TagNamesContext.Provider value={data.tagNames ?? NO_TAG_NAMES}>
        <TagTitlesContext.Provider value={data.tagTitles ?? NO_TAG_NAMES}>
          <ReadingTablesContext.Provider value={readingTables}>
            {revalidating && <div class="revalidating-note">更新を確認中…</div>}
            {/* 遅延タブの読み込み中も Tab Bar は出したままにする (fallback は空) */}
            <Suspense fallback={null}>
              {tab === 'num' && (
                <NumGroupTab
                  numbers={data.numbers}
                  bookmarks={bookmarks}
                  onToggleBm={toggleBm}
                  rules={data.rules}
                  yomiUse={data.yomiUse}
                />
              )}
              {tab === 'date' && (
                <DateTab
                  numbers={data.numbers}
                  dates={data.dates}
                  bookmarks={bookmarks}
                  onToggleBm={toggleBm}
                />
              )}
              {tab === 'card' && (
                <SlideTestGroup
                  group="card"
                  mainLabel="カード"
                  deck={slideDecks.card}
                  bookmarks={bookmarks}
                  onToggleBm={toggleBm}
                  test={(slide) => (
                    <CardTab
                      view="test"
                      slide={slide}
                      cards={data.cards}
                      bookmarks={bookmarks}
                      onToggleBm={toggleBm}
                    />
                  )}
                >
                  <CardTab
                    cards={data.cards}
                    bookmarks={bookmarks}
                    onToggleBm={toggleBm}
                  />
                </SlideTestGroup>
              )}
              {tab === 'pi' && (
                <SlideTestGroup
                  group="pi"
                  mainLabel="π"
                  deck={slideDecks.pi}
                  bookmarks={bookmarks}
                  onToggleBm={toggleBm}
                  test={(slide) => (
                    <PiTab
                      view="test"
                      slide={slide}
                      numbers={data.numbers}
                      bookmarks={bookmarks}
                      onToggleBm={toggleBm}
                    />
                  )}
                >
                  <PiTab
                    numbers={data.numbers}
                    bookmarks={bookmarks}
                    onToggleBm={toggleBm}
                  />
                </SlideTestGroup>
              )}
              {tab === 'year' && (
                <SlideTestGroup
                  group="year"
                  mainLabel="年号"
                  deck={slideDecks.year}
                  test={(slide) => (
                    <YearTab
                      view="test"
                      slide={slide}
                      numbers={data.numbers}
                      bookmarks={bookmarks}
                      onToggleBm={toggleBm}
                    />
                  )}
                >
                  <YearTab
                    numbers={data.numbers}
                    bookmarks={bookmarks}
                    onToggleBm={toggleBm}
                  />
                </SlideTestGroup>
              )}
              {tab === 'weekday' && (
                <WeekdayTab
                  numbers={data.numbers}
                  dates={data.dates}
                  bookmarks={bookmarks}
                  onToggleBm={toggleBm}
                />
              )}
              {tab === 'kuku' && (
                <SlideTestGroup
                  group="kuku"
                  mainLabel="九九"
                  deck={slideDecks.kuku}
                  test={(slide) => (
                    <KukuTab
                      view="test"
                      slide={slide}
                      numbers={data.numbers}
                      bookmarks={bookmarks}
                      onToggleBm={toggleBm}
                    />
                  )}
                >
                  <KukuTab
                    numbers={data.numbers}
                    bookmarks={bookmarks}
                    onToggleBm={toggleBm}
                  />
                </SlideTestGroup>
              )}
              {tab === 'gogen' && (
                <SlideTestGroup
                  group="gogen"
                  mainLabel="語源"
                  deck={slideDecks.gogen}
                >
                  <GogenTab />
                </SlideTestGroup>
              )}
              {tab === 'slide' && (
                <SlideshowTab
                  numbers={data.numbers}
                  bookmarks={bookmarks}
                  onToggleBm={toggleBm}
                />
              )}
              {tab === 'bm' && (
                <BookmarkTab
                  numbers={data.numbers}
                  cards={data.cards}
                  bookmarks={bookmarks}
                  onToggleBm={toggleBm}
                  onView={recordBookmarkView}
                />
              )}
              {tab === 'tag' && <TagFilterTab numbers={data.numbers} />}
              {tab === 'hex' && <FFTab />}
              {tab === 'cand' && (
                <PickTab token={token} numbers={data.numbers} />
              )}
              {tab === 'misc' && (
                <MiscTab
                  numbers={data.numbers}
                  dates={data.dates}
                  rules={data.rules}
                  visibility={visibility}
                  onVisibilityChange={updateVisibility}
                  onSelectTab={setTab}
                />
              )}
            </Suspense>
            <div class="bottom-bar">
              {VALID_TABS.filter((id) => visibility[id] || tab === id).map(
                (id) => (
                  <TabButton
                    key={id}
                    id={id}
                    current={tab}
                    onSelect={setTab}
                    icon={TAB_ICONS[id]}
                    label={BAR_TAB_LABELS[id]}
                    highlight={id === 'bm' ? bmReviewDue : undefined}
                  />
                )
              )}
            </div>
            {overlayEditNum ? (
              <div class="edit-overlay">
                <NumberDetailTab
                  token={token}
                  initialNum={overlayEditNum}
                  focusSlot={overlayEdit?.slot}
                  readAs={overlayEdit?.readAs}
                  numbers={data.numbers}
                  rules={data.rules}
                  onClose={closeOverlayEditor}
                />
              </div>
            ) : null}
          </ReadingTablesContext.Provider>
        </TagTitlesContext.Provider>
      </TagNamesContext.Provider>
    </NumberContext.Provider>
  )
}

function TabButton({
  id,
  current,
  onSelect,
  icon,
  label,
  highlight,
}: {
  id: TabId
  current: TabId
  onSelect: (t: TabId) => void
  icon: preact.JSX.Element
  label: preact.ComponentChildren
  highlight?: boolean
}) {
  return (
    <button
      class={
        'bar-tab' +
        (current === id ? ' active' : '') +
        (highlight ? ' glow' : '')
      }
      onClick={() => onSelect(id)}
    >
      {icon}
      <span>{label}</span>
    </button>
  )
}

function formatKb(bytes: number): string {
  return `${Math.round(bytes / 1024)} KB`
}

function LoadingScreen({ progress }: { progress: AppDataProgress }) {
  // totalBytes は gzip 配信 (chunked) では取れない。その場合は受信量だけ出す
  const ratio =
    progress.phase === 'downloading' && progress.totalBytes
      ? progress.loadedBytes / progress.totalBytes
      : progress.phase === 'parsing'
        ? 1
        : null

  const label =
    progress.phase === 'connecting'
      ? 'サーバーに接続中…'
      : progress.phase === 'downloading'
        ? progress.totalBytes
          ? `辞書データを受信中… ${Math.round(
              (progress.loadedBytes / progress.totalBytes) * 100
            )}%`
          : `辞書データを受信中… ${formatKb(progress.loadedBytes)}`
        : '辞書データを展開中…'

  return (
    <div class="loading-screen">
      <div class="loading-label">{label}</div>
      <div class="loading-bar">
        <div
          class={'loading-bar-fill' + (ratio === null ? ' indeterminate' : '')}
          style={ratio === null ? undefined : { width: `${ratio * 100}%` }}
        />
      </div>
    </div>
  )
}
