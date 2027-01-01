import { readFileSync } from 'node:fs'
import { onRequest } from 'firebase-functions/v2/https'
import { defineSecret } from 'firebase-functions/params'
import {
  handleNumbersRangeRequest,
  handleNumbersRequest,
} from './numbers-route.js'
import {
  deriveSessionKey,
  handlePasskeyRequest,
  resolveAuth,
} from './passkey-route.js'
import { handleConsoleRequest } from './console-route.js'

const EDIT_TOKEN = defineSecret('EDIT_TOKEN')
const REGION = process.env.FUNCTION_REGION || 'asia-northeast1'

export const api = onRequest(
  {
    region: REGION,
    secrets: [EDIT_TOKEN],
    // web 版 console の取り直し (/console/redo-now など) が画像の DL と sharp の変換を待つため
    memory: '1GiB',
    timeoutSeconds: 120,
  },
  async (req, res) => {
    setNoStore(res)

    if (req.method === 'OPTIONS') {
      res.status(204).send('')
      return
    }

    try {
      const path = normalizeApiPath(req.path)
      const editToken = EDIT_TOKEN.value()
      // 通行証の署名鍵は合言葉から作る。未設定のまま固定値で署名すると
      // 誰でも通行証を作れてしまうので、設定漏れは全経路を止める
      if (!editToken) {
        const error = new Error('edit_token_unset')
        error.statusCode = 500
        throw error
      }
      const passkeyCtx = {
        key: deriveSessionKey(editToken),
        store: passkeyStore,
        now: Date.now(),
      }
      const auth = await resolveAuth({
        ...passkeyCtx,
        bearer: getBearerToken(req),
        editToken,
      })

      // ログイン (パスキー認証) は未認証で叩く経路なので、認証必須の判定より前
      const passkeyResult = await handlePasskeyRequest({
        ...passkeyCtx,
        method: req.method,
        path,
        body: req.body || {},
        auth,
        rp: passkeyRp(),
        webauthn: path.startsWith('/auth/') ? await loadWebAuthn() : null,
      })
      if (passkeyResult) {
        res.status(passkeyResult.status).json(passkeyResult.payload)
        return
      }

      requireAuth(auth)

      // web 版の画像コンソール (/console/)。画像と印は表 (word_images / images / image_searches) を読み書きする
      if (path.startsWith('/console/')) {
        const result = await handleConsoleRequest({
          method: req.method,
          path,
          body: req.body || {},
          state: await withLiveTargets(
            await withLiveSearchTagNames(readPrivateJson('console-state.json'))
          ),
          ...(await loadImageSlots()),
          now: new Date().toISOString(),
        })
        if (result) {
          res.status(result.status).json(result.payload)
          return
        }
      }

      if (req.method === 'GET' && path === '/editor/session') {
        res.json({ ok: true })
        return
      }

      // 辞書本体 (私的連想 + 画像URL)。認証済みブラウザだけが取得できる。
      if (req.method === 'GET' && path === '/app/data') {
        // 配信データは deploy のときの写し。アプリ・シートで直した語とタグ名は DB の最新を重ねる
        const data = await withLiveCards(
          await withLiveDates(
            await withLiveNumbers(readPrivateJson('data.json'))
          )
        )
        res.json(await withLiveTagNames(data))
        return
      }

      // 番号 1 件を配信データの形で返す。アプリが保存の後に、読み込み済みの一覧を差し替えるのに使う
      const entryMatch = path.match(/^\/app\/numbers\/(\d{3})$/)
      if (req.method === 'GET' && entryMatch) {
        const entry = await liveNumberEntry(entryMatch[1])
        if (!entry) {
          res.status(404).json({ ok: false, error: 'not_found' })
          return
        }
        res.json({ ok: true, entry })
        return
      }

      // 統計ページ (visualize-words) 用データ。同じく私的語を含むため認証必須。
      if (req.method === 'GET' && path === '/app/stats') {
        res.json(readPrivateJson('visualize-words.data.json'))
        return
      }

      // 合意した ER の読み書き
      if (path.startsWith('/db/')) {
        const [{ db }, route, ops, store, view, views] = await Promise.all([
          loadFirestoreLib(),
          import('./db-route.js'),
          import('./lib/db/ops.js'),
          import('./lib/db/store.js'),
          import('./lib/db/view.js'),
          import('./lib/db/views-refresh.js'),
        ])
        const { status, payload } = await route.handleDbRequest({
          method: req.method,
          path,
          query: req.query ?? {},
          body: req.body || {},
          db: db.base,
          now: new Date().toISOString(),
          lib: { ops, store, view, views },
        })
        res.status(status).json(payload)
        return
      }

      // 百の位 1 つぶんの読み取り (REQ-NAPI-008)。代表語ピッカーの一覧用
      if (path === '/numbers') {
        const { db } = await loadFirestoreLib()
        const { status, payload } = await handleNumbersRangeRequest({
          method: req.method,
          hundred: String(req.query?.hundred ?? ''),
          db,
        })
        res.status(status).json(payload)
        return
      }

      // タグ 1 つの名前 (title / short) を直す (D-0174)
      const tagMatch = path.match(/^\/tags\/([^/]+)$/)
      if (tagMatch && req.method === 'PATCH') {
        const [{ db }, tagNamesLib] = await Promise.all([
          loadFirestoreLib(),
          import('./lib/firestore/tag-names.js'),
        ])
        const result = await tagNamesLib.saveTagName(
          db,
          decodeURIComponent(tagMatch[1]),
          req.body || {},
          new Date().toISOString()
        )
        res.status(result.ok ? 200 : 400).json(result)
        return
      }

      // カード 1 枚を直す (正本は DB の card:*。D-0174)。本文は直す欄だけ
      const cardMatch = path.match(/^\/cards\/([SHCD](?:A|[2-9]|10|J|Q|K))$/)
      if (cardMatch && req.method === 'PATCH') {
        const [{ db }, cards] = await Promise.all([
          loadFirestoreLib(),
          loadCardsLib(),
        ])
        const result = await cards.saveCard(
          db.runDb4Transaction,
          cardMatch[1],
          req.body || {}
        )
        liveCards = null
        res.status(result.ok ? 200 : 400).json(result)
        return
      }

      // 番号 1 件の読み書き (spec:number-api)。統合ビューはここだけを見る
      const numberMatch = path.match(/^\/numbers\/(\d{3}|1[0-2]\d{2})$/)
      if (numberMatch) {
        const { db, writes } = await loadFirestoreLib()
        const { status, payload } = await handleNumbersRequest({
          method: req.method,
          num: numberMatch[1],
          body: req.body || {},
          db,
          writes,
          now: new Date().toISOString(),
        })
        if (req.method === 'PATCH' && status === 200) {
          // 語を消すと即時反映が枠を詰めて文書を書き直し、updatedAt が進む。
          // 書き直す前の文書を返すと、画面が古い updatedAt で次の保存をして 409 になる
          const latest = await handleNumbersRequest({
            method: 'GET',
            num: numberMatch[1],
            db,
          })
          res
            .status(status)
            .json(latest.status === 200 ? latest.payload : payload)
          return
        }
        res.status(status).json(payload)
        return
      }

      res.status(404).json({ ok: false, error: 'not_found' })
    } catch (error) {
      const status = Number(error.statusCode || 500)
      console.error(error)
      res.status(status).json({
        ok: false,
        error: status >= 500 ? 'internal_error' : error.message,
      })
    }
  }
)

// functions/lib は scripts/sync-functions-lib.sh が作る src/ の写し (ESM)。
// 初回に触ったリクエストでだけ読む。Sheets しか使わない経路に Firestore の
// 初期化コストを負わせないため、モジュールごと遅延させる
let imageSlots = null

// 画像の置き場の口 (src/db/slot-store.js)。1 枠ずつ transaction で書く
async function loadImageSlots() {
  if (!imageSlots) {
    const [{ db }, docs, tableSlots] = await Promise.all([
      loadFirestoreLib(),
      import('./lib/images/slot-docs.js'),
      import('./lib/db/slot-store.js'),
    ])
    // 画像は word に付く。置き場の口だけを表の上に作る
    const slots = tableSlots.createTableSlotStore({ db: db.base })
    imageSlots = { slots, docs, fetcher: createImageFetcher() }
  }
  return imageSlots
}

// 取り直し (検索 → DL → webp → GCS) の口。sharp を読むのは取り直しを叩いたときだけ。
// バケットはこの関数のサービスアカウント (ADC) で開く。Admin SDK の初期化は loadFirestoreLib が先に済ませている
function createImageFetcher() {
  let lib = null
  const load = async () => {
    if (!lib) {
      const [{ getStorage }, uploader, fetchOne, query] = await Promise.all([
        import('firebase-admin/storage'),
        import('./lib/images/uploader.js'),
        import('./lib/images/fetch-one.js'),
        import('./lib/images/query.js'),
      ])
      const { uploadWebp, saveOnce } = uploader.createUploader(() =>
        getStorage().bucket(uploader.BUCKET)
      )
      // 元画像は縮小版を作らずに 1 ファイルだけ上げる (切り抜き直しにしか使わない)
      lib = { uploadWebp, saveOriginal: saveOnce, fetchOne, query }
    }
    return lib
  }
  return {
    // tagMap は焼いた state の tagNames (略語タグ → 正式名)。Mac の search-word-images と同じ展開にする
    async queryOf(word, tagMap) {
      return (await load()).query.buildSearchWord(word, tagMap)
    },
    async bySearch({ query, rejected }) {
      const { uploadWebp, saveOriginal, fetchOne } = await load()
      return fetchOne.fetchBySearch({
        query,
        rejected,
        uploadWebp,
        saveOriginal,
      })
    },
    async candidates({ query, rejected }) {
      const { uploadWebp, saveOriginal, fetchOne } = await load()
      return fetchOne.fetchCandidates({
        query,
        rejected,
        uploadWebp,
        saveOriginal,
      })
    },
    async upload({ buffer }) {
      const { uploadWebp, saveOriginal, fetchOne } = await load()
      return fetchOne.fromUpload({ buffer, uploadWebp, saveOriginal })
    },
    async recrop({ image, position, rect }) {
      const { uploadWebp, saveOriginal, fetchOne } = await load()
      return fetchOne.recropAt({
        image,
        uploadWebp,
        saveOriginal,
        position,
        rect,
      })
    },
  }
}

let firestoreLib = null
async function loadFirestoreLib() {
  if (!firestoreLib) {
    const [{ connect }, writes] = await Promise.all([
      import('./lib/firestore/db.js'),
      import('./lib/firestore/console-writes.js'),
    ])
    // Cloud Functions の ADC はこの関数のサービスアカウントを指す。
    // .firebaserc は同梱されないので projectId は実行環境から取る
    const projectId =
      process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT
    firestoreLib = { db: connect({ projectId }), writes }
  }
  return firestoreLib
}

/**
 * 出典タグの名前 (works の code → { title, short })。tags は ER の works を写した口 (src/db/legacy-store.js)。
 * 読めなければ null (呼び出し側は deploy 時点の名前のまま出す)
 */
async function readTagNames() {
  const [{ db }, tagNames] = await Promise.all([
    loadFirestoreLib(),
    import('./lib/firestore/tag-names.js'),
  ])
  const snap = await db.raw.collection('tags').get()
  if (snap.empty) return null
  const names = Object.fromEntries(
    snap.docs.map((d) => {
      const t = d.data()
      return [t.code, { title: t.title ?? '', short: t.short ?? '' }]
    })
  )
  return {
    display: tagNames.displayNamesOf(names),
    search: tagNames.searchNamesOf(names),
  }
}

/**
 * console の state のタグ名 (焼いた tags.json = tag → 正式名) に、DB の最新の名前を重ねる。
 * 検索ワードの略語タグの展開 (#tri → トリッカル) に使うので、deploy 後に足したタグも効かせる
 */
async function withLiveSearchTagNames(state) {
  try {
    const names = await readTagNames()
    if (!names) return state
    return {
      ...state,
      // tagNames は検索用の正式名 (title)、tagShorts は表示用の略称 (short → title)
      tagNames: { ...(state.tagNames ?? {}), ...names.search },
      tagShorts: { ...(state.tagShorts ?? {}), ...names.display },
    }
  } catch (error) {
    // DB が読めなくても console は動かす。展開が deploy 時点の表になるだけ
    console.error('console(tagNames)', error)
    return state
  }
}

async function readNumberDocs() {
  // 読む形の写し (snapshots/num_0〜9、10 回の読み)。保存のたびに同じ transaction で書き換わる。
  // 写しがまだ無ければ (作る前) 正本を全部読む
  const [{ db }, snapshot] = await Promise.all([
    loadFirestoreLib(),
    import('./lib/db4/snapshot.js'),
  ])
  const col = db.raw.collection(snapshot.SNAPSHOTS)
  const snaps = await db.raw.getAll(
    ...snapshot.NUMBER_SNAPSHOTS.map((id) => col.doc(id))
  )
  if (snaps.some((snap) => !snap.exists)) return db.readChangedSince(null)
  return Object.assign({}, ...snaps.map((snap) => snap.data().docs ?? {}))
}

let liveTargetsLib = null
const loadLiveTargetsLib = async () =>
  (liveTargetsLib ??= await import('./lib/images/live-targets.js'))

/** 日付 (10〜12 月) の文書の写し (snapshots/dates、1 回の読み)。写しがまだ無ければ null */
async function readDateDocs() {
  const { db } = await loadFirestoreLib()
  const snap = await db.raw.collection('snapshots').doc('dates').get()
  return snap.exists ? (snap.data().docs ?? {}) : null
}

/**
 * console の対象 (焼いた state.targets) の番号と日付の分を、DB の最新の語で作り直す。
 * アプリで足した語が、deploy を待たずに画像の候補タブに出るようにする。DB が読めなければ焼いたまま。
 * 日付は焼いた写しに 1 件も無い (words.tsv の日付をやめた) ので、DB から作らないと
 * 日付の枠が «この番号は画像の対象にない» で断られる
 */
async function withLiveTargets(state) {
  try {
    const [docs, dateDocs, lib] = await Promise.all([
      readNumberDocs(),
      readDateDocs(),
      loadLiveTargetsLib(),
    ])
    return lib.withLiveNumberTargets(state, docs, dateDocs)
  } catch (error) {
    console.error('console(targets)', error)
    return state
  }
}

let cardsLib = null
const loadCardsLib = async () =>
  (cardsLib ??= await import('./lib/db4/cards.js'))
// DB のカード (52 枚)。保存で捨てる。インスタンスが生きている間は読み直さない
// 保存の直後に読み直すための写し (インスタンスの間だけ)。保存で捨てる
let liveCards = null

/** 配信データのカードに、DB の最新の欄を重ねる (画像の欄は配信データのまま)。DB が読めなければ配信データのまま */
async function withLiveCards(data) {
  try {
    const [{ db }, lib] = await Promise.all([
      loadFirestoreLib(),
      loadCardsLib(),
    ])
    // 読む形の写し (snapshots/cards、1 回の読み)。無ければ正本から
    const snap = await db.raw.collection('snapshots').doc('cards').get()
    liveCards = snap.exists
      ? Object.values(snap.data().docs ?? {})
      : await lib.readCards(db.raw)
    const byId = new Map(liveCards.map((c) => [c.suit + c.rank, c]))
    const cards = (data.cards ?? []).map((card) => ({
      ...card,
      ...(byId.get(card.suit + card.rank) ?? {}),
    }))
    return { ...data, cards }
  } catch (error) {
    console.error('app/data(cards)', error)
    return data
  }
}

let appEntryLib = null
const loadAppEntryLib = async () =>
  (appEntryLib ??= await import('./lib/firestore/app-entry.js'))

/** 配信データの番号に、DB の最新の語・かな (とスコア) を重ねる。DB が読めなければ配信データのまま */
async function withLiveNumbers(data) {
  try {
    const [docs, lib] = await Promise.all([readNumberDocs(), loadAppEntryLib()])
    const { numbers, changed } = lib.numbersWithDocs(data.numbers ?? [], docs)
    if (changed) console.log('app/data(numbers)', changed)
    return { ...data, numbers }
  } catch (error) {
    console.error('app/data(numbers)', error)
    return data
  }
}

/** 番号 1 件の最新 (保存の直後に読むので写しを使わず DB から読む) */
async function liveNumberEntry(num) {
  const delivered = (readPrivateJson('data.json').numbers ?? []).find(
    (entry) => entry.num === num
  )
  if (!delivered) return null
  const [{ db }, lib] = await Promise.all([
    loadFirestoreLib(),
    loadAppEntryLib(),
  ])
  const doc = (await db.readNumberMap([num]))[num]
  return lib.entryWithDoc(delivered, doc)
}

/** 配信データの dates (10〜12 月) を DB の写し (snapshots/dates、1 回の読み) から作る。写しが無ければそのまま */
async function withLiveDates(data) {
  try {
    const [dateDocs, lib] = await Promise.all([
      readDateDocs(),
      loadAppEntryLib(),
    ])
    if (!dateDocs) return data
    return { ...data, dates: lib.dateEntriesFromDocs(dateDocs) }
  } catch (error) {
    console.error('app/data(dates)', error)
    return data
  }
}

/** 配信データのタグ名に、DB の最新の名前を重ねる (deploy 無しで直せるように) */
async function withLiveTagNames(data) {
  try {
    const names = await readTagNames()
    if (!names) return data
    return {
      ...data,
      // 表示用 (略称 → 正式名) と、検索・グループの見出し用 (正式名) の 2 つを最新にする
      tagNames: { ...(data.tagNames ?? {}), ...names.display },
      tagTitles: { ...(data.tagTitles ?? {}), ...names.search },
    }
  } catch (error) {
    // DB が読めなくても辞書は出す。名前が deploy 時点のものになるだけ
    console.error('app/data(tagNames)', error)
    return data
  }
}

// パスキーはドメインに結び付く。firebaseapp.com 側や独自ドメインから開くと
// 認証器が別サイトとして扱うので、ここに並べた origin でしか登録・ログインできない
const DEFAULT_RP_ID = 'anoz-memosupo.web.app'

function passkeyRp() {
  const id = process.env.PASSKEY_RP_ID || DEFAULT_RP_ID
  const origins = (process.env.PASSKEY_ORIGINS || `https://${id}`)
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
  return { id, origins }
}

let webauthnLib = null
async function loadWebAuthn() {
  webauthnLib ??= await import('@simplewebauthn/server')
  return webauthnLib
}

const PASSKEYS = 'passkeys'

// 登録済みパスキーの公開鍵。Admin SDK でしか触らない (rules で全面拒否)。
// 合言葉だけで来るリクエストに Firestore の初期化を負わせないよう、触るまで繋がない
async function passkeyCollection() {
  const { db } = await loadFirestoreLib()
  return db.raw.collection(PASSKEYS)
}

const passkeyStore = {
  async get(id) {
    const snap = await (await passkeyCollection()).doc(id).get()
    return snap.exists ? snap.data() : undefined
  },
  set: async (id, doc) => (await passkeyCollection()).doc(id).set(doc),
  update: async (id, patch) =>
    (await passkeyCollection()).doc(id).update(patch),
  delete: async (id) => (await passkeyCollection()).doc(id).delete(),
  async list() {
    const snap = await (await passkeyCollection()).get()
    return snap.docs.map((d) => ({ id: d.id, doc: d.data() }))
  },
}

function setNoStore(res) {
  res.set('cache-control', 'no-store')
  res.set('vary', 'authorization')
}

const privateJsonCache = new Map()

// functions/private/<name> をデプロイ時に同梱し、fs で読む (キャッシュ)。
// 公開 hosting には置かず、この認証付き関数経由でのみ配信する。
function readPrivateJson(name) {
  if (!privateJsonCache.has(name)) {
    try {
      // ESM なので __dirname は無い。name は呼び出し側の固定文字列だけ
      const path = new URL('./private/' + name, import.meta.url)
      const raw = readFileSync(path, 'utf8')
      privateJsonCache.set(name, JSON.parse(raw))
    } catch (cause) {
      const error = new Error('private_data_unavailable')
      error.statusCode = 500
      throw error
    }
  }
  return privateJsonCache.get(name)
}

function normalizeApiPath(path) {
  return String(path || '').replace(/^\/api(?=\/)/, '') || '/'
}

function requireAuth(auth) {
  if (!auth) {
    const error = new Error('unauthorized')
    error.statusCode = 401
    throw error
  }
}

function getBearerToken(req) {
  const header = String(req.get('authorization') || '')
  const match = header.match(/^Bearer\s+(.+)$/i)
  return match?.[1]?.trim() || ''
}
