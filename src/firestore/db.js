// Firestore を writeNumber が期待する最小の口に包む薄い層。
// spec: .vsdd/firestore-store/specs/design-firestore-schema.md
//
// writeNumber は { runTransaction } しか知らない。こうしておくと
// テストで «読んだ後に他の面が書いた» 状況を作れる (実 DB では作れない)。
//
// 認証は Admin SDK。rules を迂回するので、不変条件を守るのは
// writeNumber と validateNumberDoc の責任になる。

import { cert, getApps, initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createDb4Reader } from '../db4/reader.js'
import { legacyStore } from '../db/legacy-store.js'
import { TAGS as DB4_TAGS } from '../db4/tag-codec.js'
import {
  commitNumberWrite,
  prepareNumberWrite,
  SYMBOLS as DB4_SYMBOLS,
  WORDS as DB4_WORDS,
} from '../db4/write-layer.js'

/**
 * 認証情報を解決する。GOOGLE_SERVICE_ACCOUNT_PATH は画像アップロードと
 * 用途が違うので流用しない (それで 403 を踏んだ前例がある)。
 */
function credential() {
  const path = process.env.FIRESTORE_KEY
  if (path && existsSync(path)) {
    return { credential: cert(JSON.parse(readFileSync(path, 'utf8'))) }
  }
  // 未指定なら ADC (gcloud auth application-default login)
  return {}
}

/**
 * gcloud auth print-access-token で取ったトークン。
 * ADC (application-default) と gcloud のログインは別物で、ADC だけ別プロジェクトの
 * アカウントを指していることがある。FIRESTORE_ACCESS_TOKEN は Firestore だけに効かせる。
 * GOOGLE_OAUTH_ACCESS_TOKEN は google-sheets.js も拾うので、シートと別アカウントのときに使えない
 */
const accessToken = () =>
  process.env.FIRESTORE_ACCESS_TOKEN || process.env.GOOGLE_OAUTH_ACCESS_TOKEN

/**
 * トークンで繋ぐ Firestore。firebase-admin の Firestore は鍵 (cert) か ADC しか受け付けず、
 * getAccessToken だけの credential を渡すと invalid-credential で落ちる (firebase-admin 14)。
 * なので firebase-admin が内部で使う @google-cloud/firestore をトークン付きで直接作る。
 * require を呼ぶのはこの経路だけ (functions の同梱物にはこの 2 つが入っていないので、
 * 読み込み時に import すると Function が起動できない)
 */
function tokenStore(projectId, token) {
  const require = createRequire(import.meta.url)
  const { Firestore } = require('@google-cloud/firestore')
  const { OAuth2Client } = require('google-auth-library')
  const authClient = new OAuth2Client()
  authClient.setCredentials({ access_token: token })
  return new Firestore({ projectId, authClient })
}

function openStore(projectId) {
  const token = accessToken()
  // 鍵ファイルがあればそちらを優先する (credential() と同じ順)
  const key = process.env.FIRESTORE_KEY
  const hasKey = Boolean(key) && existsSync(key)
  if (token && !hasKey) return tokenStore(projectId, token)
  const app = getApps()[0] ?? initializeApp({ projectId, ...credential() })
  return getFirestore(app)
}

/** .firebaserc の default を既定にする。env 未設定でも別プロジェクトを向かない */
function defaultProjectId() {
  if (process.env.FIREBASE_PROJECT_ID) return process.env.FIREBASE_PROJECT_ID
  const path = new URL('../../.firebaserc', import.meta.url)
  try {
    return JSON.parse(readFileSync(path, 'utf8')).projects?.default
  } catch {
    return undefined
  }
}

export function connect({ projectId = defaultProjectId() } = {}) {
  if (!projectId)
    throw new Error('project id が解決できない (.firebaserc を確認)')
  const base = openStore(projectId)
  // symbols / words / tags は合意した ER の表から組み立てて読み書きする (src/db/legacy-store.js)
  const store = legacyStore(base)
  const symbols = createDb4Reader(store)
  // array-contains-any は 1 回 30 値まで (Firestore の上限)
  const ANY_LIMIT = 30
  const adminIo = (tx) => ({
    getDocs: async (col, ids) => {
      if (!ids.length) return []
      const snaps = await tx.getAll(
        ...ids.map((id) => store.collection(col).doc(id))
      )
      return snaps.map((s) =>
        s.exists ? { id: s.id, ...s.data() } : undefined
      )
    },
    listTags: async () =>
      (await tx.get(store.collection(DB4_TAGS))).docs.map((d) => ({
        id: d.id,
        ...d.data(),
      })),
    findWordsByText: async (texts) => {
      const chunks = Array.from(
        { length: Math.ceil(texts.length / ANY_LIMIT) },
        (_, i) => texts.slice(i * ANY_LIMIT, (i + 1) * ANY_LIMIT)
      )
      const snaps = await Promise.all(
        chunks.map((chunk) =>
          tx.get(store.collection(DB4_WORDS).where('text', 'in', chunk))
        )
      )
      return snaps.flatMap((snap) =>
        snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      )
    },
    findSymbolsUsing: async (wordIds) => {
      const chunks = Array.from(
        { length: Math.ceil(wordIds.length / ANY_LIMIT) },
        (_, i) => wordIds.slice(i * ANY_LIMIT, (i + 1) * ANY_LIMIT)
      )
      const snaps = await Promise.all(
        chunks.map((chunk) =>
          tx.get(
            store
              .collection(DB4_SYMBOLS)
              .where('wordIds', 'array-contains-any', chunk)
          )
        )
      )
      const docs = snaps.flatMap((snap) =>
        snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      )
      return [...new Map(docs.map((d) => [d.id, d])).values()]
    },
    set: (col, id, data) => tx.set(store.collection(col).doc(id), data),
    remove: (col, id) => tx.delete(store.collection(col).doc(id)),
  })

  return {
    raw: store,
    /** 素の Firestore (表を直接読む口が使う) */
    base,

    /** 新しい形だけを 1 transaction で読み書きする (カードの保存など)。fn(io) は write-layer の口を受け取る */
    runDb4Transaction: (fn) => store.runTransaction((tx) => fn(adminIo(tx))),

    async runTransaction(fn) {
      return store.runTransaction(async (tx) => {
        return fn({
          // 保存の前の読み (競合検出)
          get: (num) => symbols.readInTransaction(tx, num),
          // 番号の文書 (旧 DB の形) は書かない。表へは mirror が書く
          set: async () => {},
          prepareMirror: (num, doc) =>
            prepareNumberWrite(adminIo(tx), num, doc),
          mirror: async (_num, doc, plan) => {
            commitNumberWrite(adminIo(tx), plan, doc)
          },
        })
      })
    },

    /** 1 件だけ読む。書き込み前の現在値取得と統合ビューの表示に使う */
    async readNumber(num) {
      return (await symbols.readNumbers([num]))[num]
    },

    /** 指定した番号をまとめて読む。無い番号は結果に含めない */
    async readNumbers(nums) {
      if (!nums.length) return []
      return Object.values(await symbols.readNumbers(nums))
    },

    /** 番号 → 文書。iso が null なら全件、あれば updatedAt がそれより新しいものだけ */
    readChangedSince: (iso) => symbols.readChangedSince(iso),

    /** 番号 → 文書。無い番号は含めない */
    readNumberMap: (nums) => symbols.readNumbers(nums),
  }
}
