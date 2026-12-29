import type { TestViewProps } from './SlideTestGroup'
import { useState, useCallback, useMemo } from 'preact/hooks'
import type { KukuDanOrder, NumberEntry } from '../data/schema'
import TestFeatureList from './TestFeatureList'
import Screen, { DockBar, DockRow } from './Screen'
import { Segmented } from './Segmented'
import ChoiceQuiz, { type ChoiceQuestion, type QuizSummary } from './ChoiceQuiz'
import RecordPanel from './RecordPanel'
import ReviewPanel from './ReviewPanel'
import DetailSheet from './DetailSheet'
import NumDetailPanel from './NumDetailPanel'
import {
  KukuDanGrid,
  KukuDanTable,
  danAnsweredLabel,
  type DanIndex,
} from './KukuDan'
import { useSlideTest } from './SlideLauncher'
import { kukuDanDeck } from './slideDecks'
import { useQuizRecords } from '../lib/useQuizRecords'
import {
  buildQuiz,
  makeRng,
  getKukuItems,
  exprLeft,
  type KukuItem,
} from '../lib/kukuQuiz'
import { danItems, danList, danQuestions, kukuKey } from '../lib/kukuDan'
import { addKukuAnswers } from '../lib/kukuStats'
import {
  bakedLower,
  kukuHundreds,
  kukuParts,
  kukuRepOf,
  type KukuRep,
} from '../lib/kukuRep'
import { useHundredsRepSlots } from '../lib/useRepSlots'
import { useImageOverrides } from '../lib/imagePicker'
import { useSelection } from '../lib/useSelection'
import { nameOf } from '../lib/numberDetail'
import { wordImage } from '../lib/wordImage'
import {
  loadKukuDanOrder,
  loadKukuStats,
  saveKukuDanOrder,
  saveKukuStats,
} from '../data/storage'

const RECORDS_KEY = 'kuku999'

const QUIZ_LEN = 10

// 行の右の絵の表示幅 (style.css の .kuku-thumb と同じ)
const THUMB_PX = 44
// テスト面は一覧を描かないので代表を読まない (useHundredsRepSlots は同じ配列を渡し続ける必要がある)
const NO_HUNDREDS: readonly number[] = []

const TIERS = [
  { key: 'easy', label: '易', desc: '足し算なし系 + JI·E0' },
  { key: 'mid', label: '中', desc: 'JI（両位・足し算あり）' },
  { key: 'hard', label: '難', desc: '足し算が繰り上がる +' },
] as const

type TierKey = (typeof TIERS)[number]['key']

function groupByLabel(items: KukuItem[]) {
  const groups: { label: string; rows: KukuItem[] }[] = []
  for (const it of items) {
    const last = groups[groups.length - 1]
    if (last && last.label === it.label) last.rows.push(it)
    else groups.push({ label: it.label, rows: [it] })
  }
  return groups
}

function chunk<T>(arr: T[], size: number) {
  const out: T[][] = []
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size))
  return out
}

/** 左辺読みクイズを組んで ChoiceQuiz 用の設問に変換する */
function buildKukuQuestions(tier: TierKey): ChoiceQuestion[] {
  const pool = getKukuItems().filter((it) => it.tier === tier)
  return buildQuiz(pool, QUIZ_LEN, makeRng(Date.now())).map((q) => ({
    prompt: q.left,
    answer: q.answer,
    choices: q.choices,
    statKey: q.expr.split('=')[0],
  }))
}

type QuizRun = { questions: ChoiceQuestion[]; id: number; ab?: string }

type View = 'list' | 'lyrics' | 'dan'

const DAN_ORDERS: { id: KukuDanOrder; label: string }[] = [
  { id: 'order', label: '順番' },
  { id: 'random', label: 'ランダム' },
]

/** 段 → C → 問題。kuku.json は起動後に届くので、描くときに作る */
function buildDanIndex(items: readonly KukuItem[]): DanIndex {
  return new Map(
    danList(items).map((ab) => [
      ab,
      new Map(
        danItems(items, ab).map((item) => [
          Number(kukuKey(item).split('x')[1]),
          item,
        ])
      ),
    ])
  )
}

/** 式は大きく、× と = は薄く (C-3 で «数式はもっと大きく») */
function KukuExpr({ item }: { item: KukuItem }) {
  const { ab, c, prod } = kukuParts(item)
  return (
    <span class="kuku-expr">
      {ab}
      <i>×</i>
      {c}
      <i>=</i>
      {prod}
    </span>
  )
}

/** 上の句 (左辺の読み) + 下の句 (積の読み。代表から読んだもの) */
function KukuYomi({ item, lower }: { item: KukuItem; lower: string }) {
  return (
    <span class="kuku-yomi">
      {item.prob}
      <span class="kuku-lower">{lower}</span>
    </span>
  )
}

/** 一覧の 1 行 (C-3): 式と読み、右に積の番号の代表の語と絵 */
function KukuRow({
  item,
  rep,
  selected,
  onToggle,
}: {
  item: KukuItem
  rep: KukuRep | undefined
  selected: boolean
  onToggle: (expr: string) => void
}) {
  return (
    <div
      class={'kuku-row' + (selected ? ' selected' : '')}
      onClick={() => onToggle(item.expr)}
    >
      <div class="kuku-row-main">
        <KukuExpr item={item} />
        <KukuYomi item={item} lower={rep?.lower ?? bakedLower(item)} />
      </div>
      <div class="kuku-row-rep">
        <span class="kuku-rep-word">{nameOf(rep?.word) || '—'}</span>
        {rep?.isDrift ? (
          <span class="kuku-drift">⚠ 歌詞 {rep.baked}</span>
        ) : null}
      </div>
      {rep?.img ? (
        <img
          class="kuku-thumb"
          loading="lazy"
          {...wordImage(rep.img, THUMB_PX, rep.word)}
          alt=""
        />
      ) : (
        <span class="kuku-thumb is-empty" />
      )}
    </div>
  )
}

type Props = TestViewProps & {
  numbers: NumberEntry[]
  bookmarks: Set<string>
  onToggleBm: (key: string) => void
}

// 表示の切り替え (一覧 / 歌詞 / 段) と名前がぶつかるので、本体 / テストは part と呼ぶ
function KukuTab({
  view: part = 'main',
  slide,
  numbers,
  bookmarks,
  onToggleBm,
}: Props) {
  const [tier, setTier] = useState<TierKey>('easy')
  const [view, setView] = useState<View>('list')
  const [run, setRun] = useState<QuizRun | null>(null)
  const [summary, setSummary] = useState<QuizSummary | null>(null)
  const [showRecords, setShowRecords] = useState(false)
  const [stats, setStats] = useState(loadKukuStats)
  const [danOrder, setDanOrder] = useState(loadKukuDanOrder)
  const rec = useQuizRecords(RECORDS_KEY)
  const items = useMemo(
    () => getKukuItems().filter((it) => it.tier === tier),
    [tier]
  )
  const active = TIERS.find((t) => t.key === tier)!

  // 下の句と絵は積の番号の代表から読む (D-0318)。代表は百の位ごとに Firestore から読む
  const hundreds = useMemo(() => kukuHundreds(getKukuItems()), [])
  const { slots } = useHundredsRepSlots(
    part === 'test' ? NO_HUNDREDS : hundreds,
    numbers
  )
  const images = useImageOverrides()
  const reps = useMemo(() => {
    const byNum = new Map(numbers.map((e) => [e.num, e]))
    return new Map(
      items.map((it) => [it.expr, kukuRepOf(it, byNum, slots, images)])
    )
  }, [items, numbers, slots, images])

  // kuku.json は起動後の配信で差し替わる (SWR) ので、配列が替われば作り直す
  const allKuku = getKukuItems()
  const danIndex = useMemo(() => buildDanIndex(allKuku), [allKuku])
  const dans = useMemo(() => [...danIndex.keys()], [danIndex])

  // 一覧は式、段のグリッドは段を選ぶ。表示を替えると選択は外す (changeView)
  const order = useMemo(
    () => (view === 'dan' ? dans : items.map((it) => it.expr)),
    [view, dans, items]
  )
  const { selected, toggle, clear, nav } = useSelection<string>(
    order,
    view === 'dan' ? (ab) => `${ab}の段` : exprLeft
  )
  const isDanView = part === 'main' && view === 'dan'
  const selDan = isDanView ? selected : null
  const selDanProblems = selDan ? danIndex.get(selDan) : undefined
  const danDeck = useMemo(
    () => kukuDanDeck(selDan ?? ''),
    // allKuku: 配信で問題が差し替わったらデッキも作り直す
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selDan, allKuku]
  )
  const danSlide = useSlideTest({ deck: danDeck })
  const changeDanOrder = (next: KukuDanOrder) => {
    setDanOrder(next)
    saveKukuDanOrder(next)
  }
  const changeTier = (next: TierKey) => {
    setTier(next)
    clear()
  }
  const changeView = (next: View) => {
    setView(next)
    clear()
  }

  const startQuiz = useCallback(() => {
    setSummary(null)
    setRun((prev) => ({
      questions: buildKukuQuestions(tier),
      id: (prev?.id ?? 0) + 1,
    }))
  }, [tier])

  const startDanQuiz = useCallback(
    (ab: string) => {
      setSummary(null)
      setRun((prev) => ({
        questions: danQuestions(ab, danOrder, makeRng(Date.now())),
        id: (prev?.id ?? 0) + 1,
        ab,
      }))
    },
    [danOrder]
  )

  const onComplete = useCallback(
    (s: QuizSummary) => {
      setSummary(s)
      // 読みテストも段のテストも 1 問ずつの成績に足す (段のグリッドの線と表の色になる)
      const answers = s.reviews.flatMap((r) =>
        r.statKey ? [{ key: r.statKey, correct: r.correct, ms: r.ms }] : []
      )
      setStats((prev) => {
        const next = addKukuAnswers(prev, answers)
        saveKukuStats(next)
        return next
      })
      // 前回・最高は 10 問の読みテストの記録。8 問の段のテストは混ぜない
      if (!run?.ab) rec.addRecord(s)
    },
    [rec, run]
  )

  // 全問終了 → summary が入ったら結果オーバーレイを自動表示。閉じるとタブ表示に戻る
  // (年号/年コード/カード/π と同じ流れ)。
  if (run && summary) {
    return (
      <ReviewPanel
        title={run.ab ? `九九 ${run.ab}の段` : '九九 読みテスト'}
        history={run.ab ? undefined : rec.records}
        score={summary.score}
        total={summary.total}
        time={summary.time}
        items={summary.reviews}
        onClose={() => {
          setRun(null)
          setSummary(null)
        }}
      />
    )
  }

  if (run) {
    return (
      <ChoiceQuiz
        key={run.id}
        title={
          run.ab
            ? `九九 ${run.ab}の段（${danOrder === 'random' ? 'ランダム' : '順番'}）`
            : `九九 読みテスト（${active.label}）`
        }
        questions={run.questions}
        promptClass="kuku-quiz-face"
        onQuit={() => setRun(null)}
        onComplete={onComplete}
      />
    )
  }

  // 一覧・歌詞・段のグリッドとも先頭を下端 (親指側) に置き上へ積む
  const main =
    view === 'list' ? (
      <div class="stack-up">
        {groupByLabel(items).map((g) => (
          // 見出しは節の下端。行は見出しの上へ積む
          <div key={g.label} class="kuku-group stack-up">
            <div class="kuku-group-head">
              <code>{g.label}</code>
              <span class="kuku-group-n">{g.rows.length}</span>
            </div>
            {g.rows.map((r) => (
              <KukuRow
                key={r.expr}
                item={r}
                rep={reps.get(r.expr)}
                selected={selected === r.expr}
                onToggle={toggle}
              />
            ))}
          </div>
        ))}
      </div>
    ) : view === 'lyrics' ? (
      <div class="kuku-lyrics stack-up" style={{ '--stack-gap': '6px' }}>
        {chunk(
          items.map((it) => it.yomi),
          4
        ).map((line, i) => (
          <div key={i} class="kuku-lyric-line">
            {line.join('　')}
          </div>
        ))}
      </div>
    ) : (
      // マスは段を選ぶだけ。テストとスライドは選んだ段の Dock から始める (D-0323)
      <KukuDanGrid
        index={danIndex}
        stats={stats}
        selected={selDan}
        onToggle={toggle}
      />
    )

  const dock = (
    <>
      <DockBar
        title="九九"
        sub={
          isDanView ? (
            `${dans.length}段`
          ) : (
            <>
              {items.length}件
              {rec.last ? (
                <span class="dock-rec">
                  前回 <b>{rec.last.score}</b>/{rec.last.total}
                  {rec.best ? (
                    <>
                      {' '}
                      最高 <b class="is-best">{rec.best.score}</b>/
                      {rec.best.total}
                    </>
                  ) : null}
                </span>
              ) : null}
            </>
          )
        }
      />
      {isDanView ? null : (
        <DockRow>
          <span class="dock-row-label">{active.desc}</span>
          <Segmented
            ariaLabel="難しさ"
            options={TIERS.map((t) => ({ id: t.key, label: t.label }))}
            value={tier}
            onChange={changeTier}
          />
        </DockRow>
      )}
      {part === 'main' ? (
        <>
          <DockRow>
            <Segmented
              ariaLabel="表示"
              options={[
                { id: 'list', label: '一覧' },
                { id: 'lyrics', label: '歌詞' },
                { id: 'dan', label: '段' },
              ]}
              value={view}
              onChange={changeView}
            />
          </DockRow>
          {selDan && selDanProblems ? (
            // 段を選ぶまではテスト・スライドを出さない (usecases.md の S0)
            <>
              <DockRow>
                <span class="dock-row-label">出す順</span>
                <Segmented
                  ariaLabel="出す順"
                  options={DAN_ORDERS}
                  value={danOrder}
                  onChange={changeDanOrder}
                />
              </DockRow>
              <TestFeatureList
                features={[
                  {
                    id: 'kuku-dan',
                    title: `${selDan}の段 テスト`,
                    count: `${selDanProblems.size}問`,
                    inputMethod: 'choice',
                    onStart: () => startDanQuiz(selDan),
                  },
                  danSlide.feature,
                ]}
              />
            </>
          ) : null}
        </>
      ) : (
        <>
          <TestFeatureList
            features={[
              {
                id: 'kuku-choice',
                title: `読みテスト（${active.label}）`,
                inputMethod: 'choice',
                onStart: startQuiz,
                hasRecords: rec.records.length > 0,
                onShowRecords: () => setShowRecords(true),
              },
            ]}
          />
          {slide}
        </>
      )}
    </>
  )

  const danPanel =
    selDan && selDanProblems ? (
      <DetailSheet
        head={{
          id: `${selDan}の段`,
          sub: danAnsweredLabel(selDanProblems, stats),
        }}
        nav={nav}
        onClose={clear}
      >
        <KukuDanTable ab={selDan} problems={selDanProblems} stats={stats} />
      </DetailSheet>
    ) : null

  const selItem =
    view === 'list' && selected !== null
      ? (items.find((it) => it.expr === selected) ?? null)
      : null
  const selRep = selItem ? reps.get(selItem.expr) : undefined
  const panel =
    selItem && selRep ? (
      <DetailSheet
        head={{
          id: <KukuExpr item={selItem} />,
          sub: (
            <>
              <KukuYomi item={selItem} lower={selRep.lower} />
              {selRep.isDrift ? (
                <span class="kuku-drift"> ⚠ 歌詞 {selRep.baked}</span>
              ) : null}
            </>
          ),
        }}
        nav={nav}
        onClose={clear}
      >
        {selRep.entry ? (
          <NumDetailPanel
            d={selRep.entry}
            bookmarks={bookmarks}
            onToggleBm={onToggleBm}
          />
        ) : (
          <div class="mymap-empty">{selRep.num} は辞書にまだありません</div>
        )}
      </DetailSheet>
    ) : null

  return (
    <>
      <Screen
        main={part === 'test' ? null : main}
        panel={part === 'test' ? null : (danPanel ?? panel)}
        dock={dock}
      />
      {danSlide.overlay}
      {showRecords ? (
        <RecordPanel
          title="九九 読みテスト"
          records={rec.records}
          onDelete={rec.deleteRecord}
          onClear={rec.clearRecords}
          onClose={() => setShowRecords(false)}
        />
      ) : null}
    </>
  )
}

export default KukuTab
