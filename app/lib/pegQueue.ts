// /db/ops への書き込みをすべて通す保存キュー。アプリで 1 本だけ持つ (pegQueue())。
// 原則:
// - 押した瞬間に積み、画面へ反映して黄 (保存待ち) にする。ボタンはロックしない
// - 画面に出す見え方 = サーバが返した最後の見え方 + まだ送っていない操作 (pegOps.ts の applyOp)
// - 送れたら緑。圏外・タイムアウト・5xx は黄のまま積んでおき、間隔を空けて送り直す
// - 積んだ操作は端末 (localStorage) にも書く。閉じても再読み込みしても続きから送る
// - 赤にするのは送り直しても通らない断り (4xx) だけ。そのときは読み直して画面をサーバに合わせる
// 操作は 1 列で順に送る (word の変更は複数の peg に効くので、peg ごとに分けると順番が崩れる)。
// 追加の ID はアプリが出すので、送り直しても二重に足されない (サーバの addAssignment)
import { createStore, type StoreApi } from 'zustand/vanilla'
import {
  applyOp,
  isAlreadyDone,
  keysOfOp,
  pegIdOfKey,
  type DbOp,
  type PegCategory,
  type PegView,
  type PegWork,
} from './pegOps'
import { fetchPegView, fetchPegViews, isRetryable, postOp } from './pegApi'
import { loadEditorToken } from './editorAuth'
import { useStoreSelector } from './storeHook'

export type SaveMark = 'pending' | 'saved' | 'error'

/** まとめ読み 1 回の上限 (GET /db/pegs?ids= の MAX_PEGS) */
const MANY_CHUNK = 120

type Entry = { seq: number; op: DbOp; message?: string }

export type PegQueueState = {
  /** サーバが返した最後の見え方 (peg × カテゴリ) */
  bases: Record<string, PegView>
  /** まだ送り終えていない操作 (先頭を送っている) */
  entries: Entry[]
  /** 保存の印 (markOf の key → 黄緑赤) */
  marks: Record<string, SaveMark>
  /** 通信できずに送り直しを待っている */
  retrying: boolean
}

export type PegQueueDeps = {
  send: (op: DbOp) => Promise<void>
  read: (pegId: string, category: PegCategory) => Promise<PegView>
  /** まとめて読む (無い peg は返さない)。1 回に渡す数は MANY_CHUNK まで */
  readMany?: (
    pegIds: string[],
    category: PegCategory
  ) => Promise<Record<string, PegView>>
  storage?: { load: () => string | null; save: (text: string) => void }
  /** 緑を見せておく時間 */
  savedMs?: number
  /** n 回目の送り直しまで待つ時間 */
  backoffMs?: (attempt: number) => number
  workOf?: (code: string) => PegWork
}

export type PegQueueListener = {
  /** 送り終えて読み直した (keys は読み直した見え方) */
  onSettled?: (keys: string[], message?: string) => void
  onError?: (message: string) => void
}

/** 保存の印の単位。画面はこの key で黄緑赤を出す */
export function markOf(op: DbOp): string {
  switch (op.op) {
    case 'reps':
      return `reps:${op.pegId}|${op.category}`
    case 'update':
      return op.rating !== undefined ? `rate:${op.id}` : `row:${op.id}`
    case 'word':
      return `word:${op.wordId}`
    default:
      return `row:${op.id}`
  }
}

const defaultBackoff = (attempt: number) =>
  Math.min(30_000, 1000 * 2 ** Math.max(0, attempt - 1))

const categoryOfKey = (key: string) => key.split('|')[1] as PegCategory

function loadEntries(deps: PegQueueDeps): Entry[] {
  try {
    const parsed = JSON.parse(deps.storage?.load() ?? '[]')
    return Array.isArray(parsed) ? parsed : []
  } catch (error) {
    // 壊れた保存 (古い形) は読めないので捨てる。送れなかった操作は画面に残らないが、サーバは変わっていない
    console.error('pegQueue: 端末に残した操作を読めませんでした', error)
    return []
  }
}

export type PegQueue = ReturnType<typeof createPegQueue>

export function createPegQueue(deps: PegQueueDeps) {
  const store: StoreApi<PegQueueState> = createStore<PegQueueState>(() => ({
    bases: {},
    entries: loadEntries(deps),
    marks: {},
    retrying: false,
  }))
  const listeners = new Set<PegQueueListener>()
  let seq = Math.max(0, ...store.getState().entries.map((e) => e.seq)) + 1
  let sending = false
  let attempt = 0
  let retryTimer: ReturnType<typeof setTimeout> | null = null
  const savedMs = deps.savedMs ?? 1500
  const backoff = deps.backoffMs ?? defaultBackoff

  const persist = () =>
    deps.storage?.save(JSON.stringify(store.getState().entries))

  // タグの名前 (code → 読む形)。配信データのタグ名が届いてから差し替える (setWorkOf)
  let workOf = deps.workOf
  // 見え方の計算は bases と entries が同じなら 1 回だけ (画面の selector が何度も呼ぶ)。
  // 保存の印 (marks) だけ変わったときに全部の見え方を作り直さないよう、state 全体では比べない
  let cachedBases: PegQueueState['bases'] | null = null
  let cachedEntries: Entry[] | null = null
  let cachedViews: Record<string, PegView> = {}
  const viewsOf = (state: PegQueueState) => {
    if (state.bases !== cachedBases || state.entries !== cachedEntries) {
      cachedBases = state.bases
      cachedEntries = state.entries
      cachedViews = state.entries.reduce(
        (views, e) => applyOp(views, e.op, workOf),
        state.bases
      )
    }
    return cachedViews
  }
  // 見え方ごとに、サーバから最後に読んだ時刻。配信データで上書きするときに、それより新しい読みを残す
  const loadedAt = new Map<string, number>()

  const setMark = (key: string, mark: SaveMark | null) =>
    store.setState((s) => {
      const { [key]: _, ...rest } = s.marks
      return { marks: mark ? { ...rest, [key]: mark } : rest }
    })

  /** 緑は少し見せてから消す (その間に同じ key の操作が積まれていたら消さない) */
  const showSaved = (key: string) => {
    setMark(key, 'saved')
    setTimeout(() => {
      if (store.getState().marks[key] === 'saved') setMark(key, null)
    }, savedMs)
  }

  async function load(pegId: string, category: PegCategory) {
    const view = await deps.read(pegId, category)
    loadedAt.set(`${pegId}|${category}`, Date.now())
    store.setState((s) => ({
      bases: { ...s.bases, [`${pegId}|${category}`]: view },
    }))
    return view
  }

  /** いくつもの peg をまとめて読む (一覧・代表選び)。読めた見え方だけ置く */
  async function loadMany(pegIds: string[], category: PegCategory) {
    const readMany =
      deps.readMany ??
      (async (ids: string[], cat: PegCategory) =>
        Object.fromEntries(
          await Promise.all(
            ids.map(async (id) => [id, await deps.read(id, cat)] as const)
          )
        ))
    const chunks = Array.from(
      { length: Math.ceil(pegIds.length / MANY_CHUNK) },
      (_, i) => pegIds.slice(i * MANY_CHUNK, (i + 1) * MANY_CHUNK)
    )
    const parts = await Promise.all(
      chunks.map((ids) => readMany(ids, category))
    )
    const found = Object.assign({}, ...parts) as Record<string, PegView>
    const now = Date.now()
    for (const id of Object.keys(found)) loadedAt.set(`${id}|${category}`, now)
    store.setState((s) => ({
      bases: {
        ...s.bases,
        ...Object.fromEntries(
          Object.entries(found).map(([id, view]) => [`${id}|${category}`, view])
        ),
      },
    }))
    return found
  }

  /** 送り終えた操作が触った見え方を読み直す (まだ同じ相手への操作が残っていれば後回し) */
  async function refresh(keys: string[]) {
    const { entries } = store.getState()
    const views = viewsOf(store.getState())
    const busy = new Set(entries.flatMap((e) => keysOfOp(views, e.op)))
    const idle = keys.filter((k) => !busy.has(k))
    await Promise.all(
      idle.map((k) =>
        load(pegIdOfKey(k), categoryOfKey(k)).catch((error) =>
          // 読み直せなくても保存は済んでいる。次に開いたときに読む
          console.error('pegQueue: 読み直し', k, error)
        )
      )
    )
    return idle
  }

  const finish = async (entry: Entry, keys: string[], failed?: string) => {
    store.setState((s) => ({
      entries: s.entries.filter((e) => e.seq !== entry.seq),
    }))
    persist()
    const key = markOf(entry.op)
    const samePending = store
      .getState()
      .entries.some((e) => markOf(e.op) === key)
    if (failed) setMark(key, 'error')
    else if (!samePending) showSaved(key)
    const read = await refresh(keys)
    if (failed) listeners.forEach((l) => l.onError?.(failed))
    else listeners.forEach((l) => l.onSettled?.(read, entry.message))
  }

  async function pump(): Promise<void> {
    if (sending) return
    const [entry] = store.getState().entries
    if (!entry) return
    sending = true
    // 送り終えた後は ID で探せない (消した行) ので、触る相手は送る前に決める
    const keys = keysOfOp(viewsOf(store.getState()), entry.op)
    try {
      await deps.send(entry.op)
      attempt = 0
      store.setState({ retrying: false })
      sending = false
      await finish(entry, keys)
    } catch (error) {
      sending = false
      const message = error instanceof Error ? error.message : String(error)
      if (isRetryable(error)) {
        attempt += 1
        store.setState({ retrying: true })
        retryTimer = setTimeout(() => {
          retryTimer = null
          void pump()
        }, backoff(attempt))
        return
      }
      await finish(
        entry,
        keys,
        isAlreadyDone(entry.op, message) ? undefined : message
      )
    }
    void pump()
  }

  /** 積む。代表は peg ごとに最後の 1 つだけ送る (送っている最中のものは残す) */
  function enqueue(ops: DbOp[], message?: string) {
    if (!ops.length) return
    const added = ops.map((op) => ({ seq: seq++, op, message }))
    const replaced = new Set(
      added.filter((e) => e.op.op === 'reps').map((e) => markOf(e.op))
    )
    store.setState((s) => {
      const [head, ...rest] = s.entries
      const keep = (e: Entry) =>
        !(e.op.op === 'reps' && replaced.has(markOf(e.op)))
      const kept = head
        ? sending
          ? [head, ...rest.filter(keep)]
          : [head, ...rest].filter(keep)
        : []
      return {
        entries: [...kept, ...added],
        marks: {
          ...s.marks,
          ...Object.fromEntries(added.map((e) => [markOf(e.op), 'pending'])),
        },
      }
    })
    persist()
    void pump()
  }

  /** 通信が戻った: 待たずに送り直す */
  /**
   * 配信データ (/api/app/data の db) から作った見え方をまとめて置く。
   * 取りに行った時刻 (startedAt) より後に 1 件ずつ読み直した見え方は、そちらが新しいので残す
   */
  function seed(views: Record<string, PegView>, startedAt: number) {
    store.setState((s) => ({
      bases: {
        ...s.bases,
        ...Object.fromEntries(
          Object.entries(views).filter(
            ([key]) => (loadedAt.get(key) ?? 0) <= startedAt
          )
        ),
      },
    }))
  }

  /** タグの code → 読む形を差し替える (見え方は次に作るときから効く) */
  function setWorkOf(next: (code: string) => PegWork) {
    workOf = next
    // 見え方を作り直させる (bases を新しくすると viewsOf が計算し直し、画面も描き直す)
    store.setState((s) => ({ bases: { ...s.bases } }))
  }

  function resume() {
    if (retryTimer) clearTimeout(retryTimer)
    retryTimer = null
    void pump()
  }

  // 端末に残っていた操作は作った時点から送り始める
  void pump()

  return {
    store,
    load,
    loadMany,
    seed,
    setWorkOf,
    enqueue,
    resume,
    viewsOf,
    view: (key: string) => viewsOf(store.getState())[key],
    pendingCount: (key?: string) => {
      const state = store.getState()
      if (!key) return state.entries.length
      const views = viewsOf(state)
      return state.entries.filter((e) => keysOfOp(views, e.op).includes(key))
        .length
    },
    listen: (listener: PegQueueListener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

// ---- アプリで 1 本 ----

const STORAGE_KEY = 'pegQueue999'
let shared: PegQueue | null = null

/** 通信 (pegApi) と端末 (localStorage) につないだキュー。初めて呼んだときに作る */
export function pegQueue(make: () => PegQueueDeps = defaultDeps): PegQueue {
  if (!shared) {
    shared = createPegQueue(make())
    window.addEventListener('online', () => shared?.resume())
  }
  return shared
}

function defaultDeps(): PegQueueDeps {
  return {
    send: (op) => postOp(op, loadEditorToken()),
    read: (pegId, category) => fetchPegView(pegId, category, loadEditorToken()),
    readMany: (pegIds, category) =>
      fetchPegViews(pegIds, category, loadEditorToken()),
    storage: {
      load: () => localStorage.getItem(STORAGE_KEY),
      save: (text) => localStorage.setItem(STORAGE_KEY, text),
    },
  }
}

// ---- 画面から読むフック ----

/** peg × カテゴリの見え方 (保存待ちの操作を当てたもの)。読んでいなければ undefined */
export function usePegView(key: string): PegView | undefined {
  const queue = pegQueue()
  return useStoreSelector(queue.store, (s) => queue.viewsOf(s)[key])
}

/** すべての見え方 (key → PegView)。保存待ちの操作を当てたもの */
export function usePegAllViews(): Record<string, PegView> {
  const queue = pegQueue()
  return useStoreSelector(queue.store, (s) => queue.viewsOf(s))
}

/** いくつもの見え方 (並びは keys のまま)。どれかが変わったときだけ描き直す */
export function usePegViews(keys: readonly string[]): (PegView | undefined)[] {
  const queue = pegQueue()
  return useStoreSelector(
    queue.store,
    (s) => keys.map((key) => queue.viewsOf(s)[key]),
    (a, b) => a.length === b.length && a.every((v, i) => v === b[i])
  )
}

/** その見え方に効く保存待ちの数 (key を省くとアプリ全体) */
export function usePegPending(key?: string): number {
  const queue = pegQueue()
  return useStoreSelector(queue.store, () => queue.pendingCount(key))
}

export function usePegMarks(): Record<string, SaveMark> {
  return useStoreSelector(pegQueue().store, (s) => s.marks)
}

export function usePegRetrying(): boolean {
  return useStoreSelector(pegQueue().store, (s) => s.retrying)
}
