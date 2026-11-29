// 合意した ER (db5) の画面を、手元の Firestore エミュレータで動かすための API (開発用)。
// 本番には読み書きしない。データは手元の書き出しを変換した tables.json を起動のたびに入れ直す
//   1. (cd scripts/db5-dev && firebase emulators:start --only firestore --project demo-999)
//   2. node scripts/db5-dev/server.ts            → http://127.0.0.1:8790
//   3. nr dev:raw                                → http://localhost:5173/peg.html
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { handleV5Request } from '../../functions/v5-route.js'
import * as ops from '../../src/db5/ops.js'
import * as store from '../../src/db5/store.js'
import * as view from '../../src/db5/view.js'

const PORT = 8790
const MAX_BODY = 4096
// 本番へ繋がないように、接続先はここで固定する (demo- の project はエミュレータ専用)
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8089'
const PROJECT = 'demo-999'

initializeApp({ projectId: PROJECT })
const db = getFirestore()

const cleared = await fetch(
  `http://127.0.0.1:8089/emulator/v1/projects/${PROJECT}/databases/(default)/documents`,
  { method: 'DELETE' }
)
if (!cleared.ok)
  throw new Error(`エミュレータを空にできない: ${cleared.status}`)
const tables = JSON.parse(
  readFileSync(
    new URL('../../.metarc/migration-v5/tables.json', import.meta.url),
    'utf8'
  )
)
console.log('投入', await store.writeAll(db, tables), '行')

const lib = { ops, store, view }

createServer(async (req, res) => {
  const send = (status: number, payload: unknown) => {
    res.writeHead(status, {
      'content-type': 'application/json',
      'cache-control': 'no-store',
    })
    res.end(JSON.stringify(payload))
  }
  try {
    const url = new URL(req.url ?? '/', 'http://local')
    const chunks: Buffer[] = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > MAX_BODY)
        return send(413, { ok: false, error: 'body_too_large' })
      chunks.push(chunk)
    }
    const raw = Buffer.concat(chunks).toString('utf8')
    const result = await handleV5Request({
      method: req.method ?? 'GET',
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      body: raw ? JSON.parse(raw) : {},
      db,
      now: new Date().toISOString(),
      lib,
    })
    send(result.status, result.payload)
  } catch (error) {
    console.error(error)
    send(500, { ok: false, error: 'server_error' })
  }
}).listen(PORT, '127.0.0.1', () =>
  console.log(`db5 dev API http://127.0.0.1:${PORT}`)
)
