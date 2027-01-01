// 番号単位の編集画面。汎用の /db の口で読み書きする (GET /db/pegs/dec:NNN、POST /db/ops)。
// 設計: .metarc/er/peg-api-design.md の段 2。語・タグ・印は構造化した形のまま扱い、文字列につながない (D-0367)
//
// 表記・よみ は下書きに持ち «保存» (と画面を離れるとき) にまとめて積む。
// 代表・評価・タグ・印・人/物・移動・削除は押した瞬間に積む。積んだ操作は保存キュー (pegQueue.ts) が裏で送る。
// 並びは代表 → 評価で決まる (DB は並びを持たないので、並べ替えのドラッグは無い。D-0370)

import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { headingOf, type ReadAs } from '../lib/dateKeys'
import { nextRatingValue } from '../lib/numberDetail'
import type { NumberEntry, RulesData } from '../data/schema'
import {
  checkReading,
  readingOf,
  tablesFromRules,
  type ReadingCheck,
  type ReadingTables,
} from '../lib/reading'
import { useKnownTags } from '../lib/knownTags'
import type { TagSuggestion, WordTags } from '../lib/wordTags'
import { tagOps, tagsOf } from '../lib/cardWords'
import {
  decPegId,
  pegKeyOf,
  type DbOp,
  type PegCategory,
  type PegRole,
} from '../lib/pegOps'
import {
  markOf,
  pegQueue,
  usePegMarks,
  usePegPending,
  usePegRetrying,
  usePegView,
  type SaveMark,
} from '../lib/pegQueue'
import {
  editRows,
  focusKeyOf,
  loadKept,
  newDraft,
  repPickIds,
  repStateOf,
  saveKept,
  saveOps,
  type Draft,
  type EditRow,
  type RepState,
} from '../lib/pegEditor'
import Rankey from './Rankey'
import GradeBadge from './GradeBadge'
import { grade } from '../lib/worstRank'
import { rankeyOf } from '../lib/rankey'
import { repMark as rankMark } from '../lib/repMark'
import Screen, { DockBar, QuitButton } from './Screen'
import { IconStar, IconStarOutline } from './Icons'
import { wordImage } from '../lib/wordImage'
import { useImageOverride, useImageSave } from '../lib/imagePicker'
import { useImageStore } from '../lib/imageStore'
import ImagePickerSheet from './ImagePickerSheet'
import TagRow from './TagRow'
import WordCardMenu from './WordCardMenu'
import WordEditCard, {
  ImageRank,
  RatingGroup,
  RepRankGroup,
  repRanksFor,
} from './WordEditCard'
import { useNumberContext } from '../lib/numberContext'

const CATEGORY: PegCategory = 'number'

/** 欄の «⋯» で選べる側 (番号は 人・物。行動の word は物の側に並べる) */
const NUMBER_SIDES = [
  { id: 'h', label: '人' },
  { id: 'm', label: '物' },
]
const sideOf = (role: PegRole) => (role === 'person' ? 'h' : 'm')

/** 状態の表示。幅が変わらないよう 4 文字に揃える */
const REP_STATE_LABEL: Record<RepState, string> = {
  confirmed: '代表確定',
  open: '代表未確',
  held: '代表未確',
}

/** dock の上に出す知らせ。failed なら失敗の理由 (次の操作まで残す) */
type Note = { status: string; failed?: boolean }
const EMPTY_NOTE: Note = { status: '' }

/** 保存状態の class (黄 = 保存待ち / 緑 = 保存済み / 赤 = 失敗) */
const saveClass = (mark?: SaveMark) => (mark ? ' save-' + mark : '')

// 成功の知らせを出しておく時間。失敗の理由は次の操作まで残す
const NOTICE_MS = 2000

const IMAGE_BUSY: Note = {
  status: '画像の保存を送り終えてから移動・削除・人物の切り替えをしてください',
  failed: true,
}

export default function NumberDetailTab({
  readAs,
  token,
  initialNum = '000',
  focus,
  numbers,
  rules,
  onClose,
}: {
  /** 日付・時刻の画面から開いたとき、その表記を番号の横に出す */
  readAs?: ReadAs
  token: string
  /** 読みルール。かなが番号の読みになっているかの確認と、付け替え先の提案に使う */
  rules?: RulesData
  /** 配信データ。タグの候補を作るのに使う */
  numbers?: NumberEntry[]
  initialNum?: string
  /** 999 タブで語をタップして入ったとき、その語にカーソルを置く (REQ-NDV-012) */
  /** 開いたときに選ぶ行 (割り当ての ID。画像の画面からは枠の名前 wh1 など) */
  focus?: string
  onClose?: () => void
}) {
  const [num, setNum] = useState(initialNum)
  const [jump, setJump] = useState(initialNum)
  const [note, setNote] = useState<Note>(EMPTY_NOTE)
  const queue = pegQueue()
  const pegId = decPegId(num)
  const key = pegKeyOf(pegId, CATEGORY)
  const view = usePegView(key)
  const pendingCount = usePegPending(key)
  const marks = usePegMarks()
  const retrying = usePegRetrying()
  const keyRef = useRef(key)
  keyRef.current = key
  useEffect(
    () =>
      queue.listen({
        onSettled: (keys, message) => {
          if (keys.includes(keyRef.current))
            setNote({ status: message ?? '保存しました' })
        },
        onError: (message) => setNote({ status: message, failed: true }),
      }),
    [queue]
  )
  const [loading, setLoading] = useState(false)
  // 書きかけ (表記・よみ) と足した行。保存したら空に戻る
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const addSeq = useRef(0)
  // 別の番号へ移す欄を開いている行
  const [moving, setMoving] = useState<string | null>(null)
  // この番号に送り終えていない画像の保存がある。画像の口はまだ «番号:枠の位置» で受けるので、
  // その間に割り当てを動かすと枠の位置がずれる (画面が送る word の ID で書き先は固定されるが、念のため待つ)
  const imageBusy = useImageStore((state) =>
    Object.entries(state.saves).some(
      ([saveKey, mark]) =>
        saveKey.startsWith(`${num}:`) && mark.state === 'pending'
    )
  )
  const tables = useMemo(() => (rules ? tablesFromRules(rules) : null), [rules])
  const ctx = useNumberContext()
  const knownTags = useKnownTags(numbers)

  /**
   * 番号を開く。読んだことのある番号はすぐ出して読み直す。初めての番号だけ読み込みを待つ
   */
  const load = useCallback(
    (target: string) => {
      if (!token) return
      const isCached = Boolean(queue.view(pegKeyOf(decPegId(target), CATEGORY)))
      if (!isCached) setLoading(true)
      // 前に離れたとき送れずに残した下書き (語かよみが空の行) を戻す
      setDrafts(loadKept(target))
      setMoving(null)
      queue
        .load(decPegId(target), CATEGORY)
        .then(() => {
          if (!isCached) setNote(EMPTY_NOTE)
        })
        .catch((error) =>
          setNote({ status: String(error.message), failed: true })
        )
        .finally(() => setLoading(false))
    },
    [token, queue]
  )

  useEffect(() => load(num), [num, load])

  useEffect(() => {
    if (!note.status || note.failed) return
    const timer = setTimeout(() => setNote(EMPTY_NOTE), NOTICE_MS)
    return () => clearTimeout(timer)
  }, [note.status, note.failed])

  const send = useCallback(
    (ops: DbOp[], message?: string) => {
      if (!ops.length) return
      setNote(EMPTY_NOTE)
      queue.enqueue(ops, message)
    },
    [queue]
  )

  const rows = view ? editRows(view.items, drafts) : []
  const changedCount = rows.filter((r) => r.isChanged).length
  const isDirty = changedCount > 0
  const focusKey = useMemo(
    () => focusKeyOf(rows, focus),
    // 開いた番号の最初の並びで決める (並びが変わってもカーソルを動かさない)
    [focus, num, Boolean(view)]
  )
  const picks = (view?.items ?? [])
    .filter((i) => i.repRank)
    .sort((a, b) => (a.repRank ?? 0) - (b.repRank ?? 0))
  const repRanks = repRanksFor(picks.length)
  const repState = view ? repStateOf(view) : 'open'
  const repKey = markOf({
    op: 'reps',
    pegId,
    category: CATEGORY,
    ids: [],
  })
  const notice = loading
    ? '読み込み中…'
    : note.failed
      ? note.status
      : pendingCount
        ? `保存待ち ${pendingCount}${
            retrying ? ' ・通信待ち (つながったら送ります)' : ''
          }`
        : note.status

  /** 書きかけを積む。揃っていない行は端末に残す */
  const saveDrafts = (message: string) => {
    const { ops, keep } = saveOps(pegId, CATEGORY, rows)
    send(ops, message)
    setDrafts(keep)
    saveKept(num, keep)
  }

  // 番号を移る・読み直す・閉じる・戻るジェスチャー・タブ切り替えのどれでも、変更は黙って捨てない
  const autoSavedDrafts = useRef<Record<string, Draft> | null>(null)
  const autoSave = () => {
    if (!view || !isDirty) return
    // «閉じる» は leave で保存した直後に画面が消え、消えるときの保存がまだ古い下書きで
    // もう一度走る。同じ下書きは 2 度送らない
    if (autoSavedDrafts.current === drafts) return
    autoSavedDrafts.current = drafts
    saveDrafts('離れる前に保存しました')
  }
  const autoSaveRef = useRef(autoSave)
  autoSaveRef.current = autoSave
  useEffect(() => () => autoSaveRef.current(), [])

  const leave = (go: () => void) => {
    autoSave()
    go()
  }

  const handleJump = (value: string) => {
    const digits = value.replace(/\D/g, '').slice(0, 3)
    setJump(digits)
    if (digits.length === 3 && digits !== num) leave(() => setNum(digits))
  }

  const step = (delta: number) => {
    const next = String((Number(num) + delta + 1000) % 1000).padStart(3, '0')
    leave(() => {
      setNum(next)
      setJump(next)
    })
  }

  const editRow = (row: EditRow, patch: { text?: string; kana?: string }) =>
    setDrafts((prev) => ({
      ...prev,
      [row.key]: {
        key: row.key,
        role: row.role,
        text: patch.text ?? row.text,
        kana: patch.kana ?? row.kana,
      },
    }))

  const dropDraft = (rowKey: string) =>
    setDrafts(({ [rowKey]: _, ...rest }) => rest)

  const addRow = (role: PegRole) => {
    const draft = newDraft(role, addSeq.current++)
    setDrafts((prev) => ({ ...prev, [draft.key]: draft }))
  }

  /** 割り当てを動かす操作の前に見ること。動かせないなら理由を出して false */
  const canTouch = (row: EditRow) => {
    if (imageBusy) {
      setNote(IMAGE_BUSY)
      return false
    }
    if (row.isChanged && !row.isNew) {
      setNote({ status: 'この語の変更を先に保存してください', failed: true })
      return false
    }
    return true
  }

  const moveRow = (row: EditRow, to: string) => {
    if (!row.item || !canTouch(row)) return
    setMoving(null)
    send(
      [
        {
          op: 'move',
          pegId,
          id: row.item.id,
          toPegId: decPegId(to),
          toCategory: CATEGORY,
        },
      ],
      `「${row.item.word.text}」を ${to} に移しました`
    )
  }

  const deleteRow = (row: EditRow) => {
    // 足しただけの行は手元で消すだけ (サーバに送るものが無い)
    if (!row.item) {
      dropDraft(row.key)
      return
    }
    if (imageBusy) {
      setNote(IMAGE_BUSY)
      return
    }
    dropDraft(row.key)
    send([{ op: 'remove', pegId, id: row.item.id }], '削除しました')
  }

  const switchSide = (row: EditRow, side: string) => {
    if (!row.item || !canTouch(row)) return
    const role: PegRole = side === 'h' ? 'person' : 'object'
    if (role === row.role) return
    // word の側はその word を出すすべての peg で同じ
    send(
      [{ op: 'word', wordId: row.item.word.id, role }],
      `${role === 'person' ? '人' : '物'}に変えました`
    )
  }

  const pickRep = (row: EditRow, rank: number) => {
    if (!view || !row.item) return
    const ids = repPickIds(view.items, row.item.id, rank)
    // ①② を押した時点で «選ぶ = 確定» (確定の操作ボタンは置かない)
    send(
      [
        {
          op: 'reps',
          pegId,
          category: CATEGORY,
          ids,
          confirmed: ids.length > 0,
        },
      ],
      ids.length ? '代表を確定しました' : '代表を外しました'
    )
  }

  const rate = (row: EditRow, value: number) => {
    if (!row.item) return
    send(
      [
        {
          op: 'update',
          pegId,
          id: row.item.id,
          rating: nextRatingValue(row.item.rating, value),
        },
      ],
      '評価を保存しました'
    )
  }

  const retag = (row: EditRow, next: WordTags) => {
    if (!row.item) return
    const item = row.item
    send(
      tagOps(pegId, { id: item.id, wordId: item.word.id }, tagsOf(item), next),
      'タグ・印を保存しました'
    )
  }

  // 候補は優先順に下から積む (先頭が親指側)
  const main = view ? (
    <ul class="nd-cards stack-up" style={{ '--stack-gap': '8px' }}>
      {rows.map((row) => (
        <RowCard
          key={row.key}
          row={row}
          num={num}
          token={token}
          tables={tables}
          knownTags={knownTags}
          repRanks={repRanks}
          isFocused={row.key === focusKey}
          isMoveOpen={moving === row.key}
          isSettling={pendingCount > 0}
          isImageBusy={imageBusy}
          repMark={marks[repKey]}
          rateMark={row.item ? marks[`rate:${row.item.id}`] : undefined}
          onToggleMove={() =>
            setMoving((prev) => (prev === row.key ? null : row.key))
          }
          onMove={(to) => moveRow(row, to)}
          onSwitchSide={(side) => switchSide(row, side)}
          onEdit={(patch) => editRow(row, patch)}
          onDelete={() => deleteRow(row)}
          onPickRep={(rank) => pickRep(row, rank)}
          onRate={(value) => rate(row, value)}
          onRetag={(next) => retag(row, next)}
        />
      ))}
    </ul>
  ) : null

  const bmKey = 'n:' + num
  const isBm = ctx?.bookmarks?.has(bmKey) ?? false

  const dock = (
    <div class="nd-dock">
      {/* 編集欄の間に差し込むと出るたびに行がずれるので、画面の上端に重ねて出す (dock の真上は代表ボタンに被る) */}
      <p
        class={
          'nd-status' +
          (notice ? ' show' : '') +
          (note.failed && !loading ? ' error' : '') +
          (!note.failed && pendingCount && !loading ? ' pending' : '')
        }
        role="status"
        aria-live="polite"
      >
        {notice}
      </p>
      <DockBar>
        <button class="nd-step" onClick={() => step(-1)} aria-label="前の番号">
          −
        </button>
        <input
          class="nd-jump"
          inputMode="numeric"
          pattern="[0-9]*"
          value={jump}
          onInput={(event) => handleJump(event.currentTarget.value)}
        />
        <button class="nd-step" onClick={() => step(1)} aria-label="次の番号">
          ＋
        </button>
        {readAs ? (
          <span class="nd-read-as">{headingOf(num, readAs)}</span>
        ) : null}
        {/* 詳細カードの ★ と同じブックマーク (キーも同じ n:番号) */}
        {ctx?.onToggleBm ? (
          <button
            class={'nd-ghost nd-bm' + (isBm ? ' on' : '')}
            onClick={() => ctx.onToggleBm?.(bmKey)}
            aria-pressed={isBm}
            aria-label={isBm ? 'ブックマークを外す' : 'ブックマークに追加'}
            title={isBm ? 'ブックマークを外す' : 'ブックマークに追加'}
          >
            {isBm ? <IconStar /> : <IconStarOutline />}
          </button>
        ) : null}
        {/* 番号送り (− ＋) と同じ箱にすると見分けがつかないので、枠なしで置く */}
        <button
          class="nd-ghost nd-reload"
          onClick={() => leave(() => load(num))}
          aria-label="読み直す"
          title="読み直す"
        >
          ↻
        </button>
        {onClose ? (
          <QuitButton label="閉じる" onClick={() => leave(onClose)} />
        ) : null}
      </DockBar>
      {view ? (
        <>
          {/* 代表の状態はここ 1 か所にまとめる。①② を押した時点で «選ぶ = 確定» として保存される。
              代表はあるのに未確定 (確定を別操作にしていた頃のデータ) のときだけ、バッジを押して確定できる */}
          <section
            class={'nd-rep ' + repState + saveClass(marks[repKey])}
            aria-label="代表"
          >
            <button
              class={'nd-rep-state ' + repState}
              disabled={repState !== 'held'}
              title={
                repState === 'held'
                  ? '押すと今の代表で確定します'
                  : repState === 'open'
                    ? '候補の ①② を押すと代表に決まります'
                    : '①② を押すと代表を変更・解除できます'
              }
              onClick={() =>
                send(
                  [
                    {
                      op: 'reps',
                      pegId,
                      category: CATEGORY,
                      ids: picks.map((i) => i.id),
                      confirmed: true,
                    },
                  ],
                  '代表を確定しました'
                )
              }
            >
              {REP_STATE_LABEL[repState]}
            </button>
            {repRanksFor(picks.length - 1).map((rank) => {
              const pick = picks[rank - 1]
              return (
                <span key={rank} class={'nd-rep-pick' + (pick ? '' : ' none')}>
                  {rankMark(rank)} {pick ? pick.word.text : '—'}
                </span>
              )
            })}
          </section>
          {/* 追加と保存を 1 行にまとめる。未保存バーを別の行で出し入れすると、
              dock の高さが変わって画面全体が上下に揺れる */}
          <div class="nd-editrow">
            <button class="nd-add" onClick={() => addRow('person')}>
              ＋ 人
            </button>
            <button class="nd-add" onClick={() => addRow('object')}>
              ＋ 物
            </button>
            {isDirty ? (
              <>
                <span
                  class="nd-dirty"
                  role="status"
                  aria-label={`未保存の変更 ${changedCount} 件`}
                >
                  ● 未保存 {changedCount}
                </span>
                <button
                  class="nd-ghost"
                  onClick={() => {
                    setDrafts({})
                    saveKept(num, {})
                  }}
                >
                  戻す
                </button>
                <button
                  class="nd-save"
                  onClick={() => saveDrafts('保存しました')}
                >
                  保存
                </button>
              </>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  )

  return <Screen main={main} dock={dock} />
}

function RowCard({
  row,
  num,
  token,
  tables,
  knownTags,
  repRanks,
  isFocused,
  isMoveOpen,
  isSettling,
  isImageBusy,
  repMark,
  rateMark,
  onToggleMove,
  onMove,
  onSwitchSide,
  onEdit,
  onDelete,
  onPickRep,
  onRate,
  onRetag,
}: {
  row: EditRow
  /** この画面の番号。かながその読みになっているかを見る */
  num: string
  /** 画像のピッカーを開く通行証 */
  token: string
  tables: ReadingTables | null
  knownTags: TagSuggestion[]
  /** 代表の順位のボタン (1 始まり) */
  repRanks: number[]
  isFocused: boolean
  isMoveOpen: boolean
  /** この番号に送り終えていない操作がある (画像の枠の位置が決まるまで画像を選ばせない) */
  isSettling: boolean
  /** この番号の画像の保存を送っている (その間は移動・削除を止める) */
  isImageBusy: boolean
  /** 保存の状態 (黄 = 保存待ち / 緑 = 保存済み / 赤 = 失敗)。押せなくはしない */
  repMark?: SaveMark
  rateMark?: SaveMark
  onToggleMove: () => void
  onMove: (to: string) => void
  onSwitchSide: (side: string) => void
  onEdit: (patch: { text?: string; kana?: string }) => void
  onDelete: () => void
  onPickRep: (rank: number) => void
  onRate: (value: number) => void
  onRetag: (next: WordTags) => void
}) {
  const item = row.item
  // 書き換え中・足しただけの行は、代表と評価を付ける相手 (保存された割り当て) と画面の語がずれている
  const isPending = !item || row.isChanged
  // 入力中もその場で判定する。打ったかながどの番号の読みかが分かる
  const check: ReadingCheck | null = tables
    ? checkReading(tables, row.kana, num)
    : null
  const isSuspicious =
    check?.status === 'mismatch' || check?.status === 'unreadable'
  // 格 (悪い順と同じ判定)。概念 (タグ g) は型を問わない
  const rk = rankeyOf(row.kana, num, row.text)
  const graded = rk
    ? grade(num, row.kana, rk, item?.word.work?.code === 'g')
    : null
  const canMove = !isPending && !isImageBusy
  // 画像の口は «番号:枠の位置» で受ける。枠はサーバが割り当ての作った順から決めて添える (段 5 で消す)
  const imageSlot = item?.imageSlot ?? ''
  const picked = useImageOverride(num, imageSlot, item?.word.text)
  const imageSave = useImageSave(num, imageSlot)
  const [isPicking, setIsPicking] = useState(false)
  const canPickImage = Boolean(token && item && imageSlot && !isSettling)
  const imageUrl = picked?.url ?? item?.imageUrl ?? null
  const text = item?.word.text ?? row.text
  return (
    <WordEditCard
      isRep={Boolean(item?.repRank) && !isPending}
      isDraft={isPending}
      slot={
        <>
          {/* 人か物かだけ出す (順はカードの並びで分かる) */}
          {row.role === 'person' ? '人' : '物'}
          {isPending ? (
            <span class="nd-draft-tag">{item ? '未保存' : '新規'}</span>
          ) : null}
          {/* 読みルールで別の番号になるかなは目印を出す。押すと移動欄を開く */}
          {isSuspicious ? (
            <button
              class="nd-read-warn"
              disabled={!canMove}
              onClick={onToggleMove}
              title={
                check?.status === 'mismatch'
                  ? `読みルールでは ${check.suggest[0]}`
                  : '読みルールに無いかなを含む'
              }
            >
              ⚠{check?.status === 'mismatch' ? check.suggest[0] : '?'}
            </button>
          ) : null}
        </>
      }
      image={
        <>
          {/* サムネを押すと画像のピッカー (A-1)。右下の ✎ で押せると分かるようにする */}
          <button
            type="button"
            class={'nd-img-btn' + (imageSave ? ' save-' + imageSave.state : '')}
            disabled={!canPickImage}
            onClick={() => setIsPicking(true)}
            aria-label={`${text} の画像を選び直す`}
            title={
              canPickImage
                ? '画像を選び直す'
                : isSettling
                  ? '保存待ちの変更を送り終えると画像を選べます'
                  : '保存すると画像を選べます'
            }
          >
            {imageUrl ? (
              <img
                class="nd-img"
                loading="lazy"
                {...wordImage(imageUrl, 40, item?.word.work?.code === 'g')}
                alt={text}
              />
            ) : (
              <span class="nd-img empty" />
            )}
            <ImageRank rank={isPending ? null : item?.repRank} />
            {canPickImage ? (
              <span class="nd-img-badge" aria-hidden="true">
                ✎
              </span>
            ) : null}
          </button>
          {isPicking && item ? (
            <ImagePickerSheet
              key={`${num}:${imageSlot}:${item.word.id}`}
              token={token}
              id={num}
              slot={imageSlot}
              word={item.word.text}
              work={item.word.work?.code}
              current={
                picked ?? (imageUrl ? { url: imageUrl, hash: '' } : null)
              }
              onClose={() => setIsPicking(false)}
            />
          ) : null}
        </>
      }
      word={{
        value: row.text,
        autoFocus: isFocused,
        onInput: (value) => onEdit({ text: value }),
      }}
      kana={{ value: row.kana, onInput: (value) => onEdit({ kana: value }) }}
      menu={
        <WordCardMenu
          sides={NUMBER_SIDES}
          side={sideOf(row.role)}
          // 切り替えられないときは、理由をセグメントの下に出す
          sideWhy={isPending ? '保存してから変えられます' : null}
          onSwitchSide={onSwitchSide}
          items={[
            {
              label: '別の番号へ移す',
              why: isImageBusy
                ? '画像の保存を送り終えると移せます'
                : isPending
                  ? '保存してから移せます'
                  : null,
              onSelect: onToggleMove,
            },
            { label: '削除', why: null, danger: true, onSelect: onDelete },
          ]}
        />
      }
      below={
        <>
          <TagRow
            value={
              item ? tagsOf(item) : { work: null, wordMarks: [], marks: [] }
            }
            knownTags={knownTags}
            onChange={onRetag}
            readOnlyWhy={item ? undefined : '保存するとタグを付けられます'}
          />
          {isMoveOpen ? (
            <MovePanel
              num={num}
              kana={row.kana}
              tables={tables}
              onMove={onMove}
              onCancel={onToggleMove}
            />
          ) : null}
        </>
      }
      foot={
        <>
          {/* rankey の当たる所を塗り、格のバッジに一番悪い型の短い名前 (悪い順と同じ判定: D-0171 / D-0234) */}
          {graded && !isPending ? (
            <>
              <Rankey value={graded.rankey} graded={graded} />
              <GradeBadge graded={graded} />
            </>
          ) : null}
          {isPending ? (
            <span class="nd-pending-note">
              保存すると代表・評価を付けられます
            </span>
          ) : (
            <>
              <RepRankGroup
                ranks={repRanks}
                value={item?.repRank ?? null}
                disabled={!text}
                extraClass={saveClass(item?.repRank ? repMark : undefined)}
                onPick={onPickRep}
              />
              <RatingGroup
                value={item?.rating ?? null}
                disabled={!text}
                extraClass={saveClass(rateMark)}
                onRate={onRate}
              />
            </>
          )}
        </>
      }
    />
  )
}

/**
 * 別の番号へ移す欄。読みルールで読んだ番号 (と中間省略で読める番号) を候補に出し、
 * 押せばその番号が入る。手で打ってもよい
 */
function MovePanel({
  num,
  kana,
  tables,
  onMove,
  onCancel,
}: {
  num: string
  kana: string
  tables: ReadingTables | null
  onMove: (to: string) => void
  onCancel: () => void
}) {
  const reading = tables ? readingOf(tables, kana) : { num: null, omitted: [] }
  const suggestions = [
    ...(reading.num ? [{ num: reading.num, label: '読み' }] : []),
    ...reading.omitted.map((n) => ({ num: n, label: '省略' })),
  ].filter((item) => item.num !== num)
  const [to, setTo] = useState(suggestions[0]?.num ?? '')
  const valid = /^\d{3}$/.test(to) && to !== num

  return (
    <div class="nd-move" role="group" aria-label="別の番号へ移す">
      <div class="nd-move-row">
        <span class="nd-move-label">移動先</span>
        <input
          class="nd-move-input"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={3}
          value={to}
          onInput={(event) =>
            setTo(event.currentTarget.value.replace(/\D/g, '').slice(0, 3))
          }
        />
        <button class="nd-save" disabled={!valid} onClick={() => onMove(to)}>
          移す
        </button>
        <button class="nd-ghost" onClick={onCancel}>
          やめる
        </button>
      </div>
      {suggestions.length ? (
        <div class="nd-move-row">
          <span class="nd-move-label">候補</span>
          {suggestions.map((item) => (
            <button
              key={item.num}
              class={'nd-move-chip' + (to === item.num ? ' on' : '')}
              onClick={() => setTo(item.num)}
            >
              {item.num}
              <small>{item.label}</small>
            </button>
          ))}
        </div>
      ) : (
        <p class="nd-move-note">
          {reading.num === num
            ? 'このかなはこの番号の読みです'
            : '読みルールから番号を出せないかなです'}
        </p>
      )}
    </div>
  )
}
