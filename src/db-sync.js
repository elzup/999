// シート -> Firestore の同期と、代表語の移行、チャンク再構築をまとめた CLI。
// spec: .vsdd/firestore-store/specs/spec-sheet-to-db-sync.md ほか
//
//   node src/db-sync.js              全部を dry-run (既定。書き込まない)
//   node src/db-sync.js --apply      実際に書き込む
//   node src/db-sync.js --only sync  sync | migrate | bundles を個別に
//                                    (sync は --only sync のときだけ回る。design:sheet-bisync)
//
// 既定を dry-run にしているのは、この移行の目的が «失うと復元できないデータを
// 守ること» だから。書き込む前に必ず件数を目視できるようにする。

import { readFileSync } from 'node:fs'
import { availableSlots, loadWordsTsv, REP_PATH } from './rep-store.js'
import { buildAllBundles } from './firestore/bundles.js'
import { connect } from './firestore/db.js'
import { connectRest } from './firestore/rest.js'
import { planRepMigration, reconcile } from './firestore/rep-migration.js'
import { planSheetSync } from './firestore/sheet-to-db.js'
import { writeNumber } from './firestore/write.js'

const APPLY = process.argv.includes('--apply')
// DB に繋がずプランだけ出す。認証が通る前に投入内容を確認できる
const OFFLINE = process.argv.includes('--offline')
const only = (() => {
  const i = process.argv.indexOf('--only')
  return i >= 0 ? process.argv[i + 1] : null
})()
const wants = (step) => !only || only === step
// シート -> DB の片方向上書き。双方向同期 (nr sheet:bisync / Function sheetSync) に
// 置き換えたので既定では回さない。回すとアプリで直した語・かなをシートの値で潰す
const LEGACY_SYNC = only === 'sync'
const LEGACY_OVERWRITE = process.argv.includes('--legacy-overwrite')

/** .firebaserc の default を使う */
function projectIdOf() {
  if (process.env.FIREBASE_PROJECT_ID) return process.env.FIREBASE_PROJECT_ID
  return JSON.parse(
    readFileSync(new URL('../.firebaserc', import.meta.url), 'utf8')
  ).projects?.default
}

const now = new Date().toISOString()
const log = (...args) => console.log(...args)

async function applyWrites(db, writes, label) {
  let done = 0
  const failed = []
  for (const write of writes) {
    const result = await writeNumber(db, write)
    if (result.ok) done++
    else failed.push({ num: write.num, ...result })
  }
  log(`  ${label}: 書込 ${done} 件 / 失敗 ${failed.length} 件`)
  for (const f of failed.slice(0, 10)) log(`    ${f.num}: ${f.error}`)
  return { done, failed }
}

async function main() {
  if (OFFLINE && APPLY) throw new Error('--offline と --apply は併用できない')

  // GOOGLE_OAUTH_ACCESS_TOKEN があれば REST 経由。Admin SDK は cert か ADC しか
  // 受け付けないので、gcloud のトークンを使うときはこちらに倒す
  const token = process.env.GOOGLE_OAUTH_ACCESS_TOKEN
  const db = OFFLINE
    ? null
    : token
      ? connectRest({ projectId: projectIdOf(), token })
      : connect()
  log(
    OFFLINE
      ? '=== offline (DB に繋がずプランだけ出す) ==='
      : APPLY
        ? '=== 適用モード ==='
        : '=== dry-run (--apply で書き込み) ==='
  )

  const existing = db ? await db.readAllNumbers() : {}
  log(`既存の numbers: ${Object.keys(existing).length} 件`)

  let syncPlan = { writes: [] }
  if (LEGACY_SYNC && APPLY && !LEGACY_OVERWRITE) {
    throw new Error(
      '[sync] はアプリの編集を潰すので止めている。nr sheet:bisync を使う (どうしても回すなら --legacy-overwrite)'
    )
  }
  if (LEGACY_SYNC || OFFLINE) {
    const rows = loadWordsTsv().filter((w) => availableSlots(w).length > 0)
    const plan = planSheetSync({ rows, existing, now })
    syncPlan = plan
    log('\n[sync] シート -> DB')
    log(`  書込対象 ${plan.writes.length} / 変更なし ${plan.unchanged}`)
    log(`  無視 ${plan.ignored} / 保持 ${plan.kept.length}`)
    if (plan.conflicts.length) log(`  ⚠ 重複 num: ${plan.conflicts.join(' ')}`)
    if (plan.refused.length)
      log(`  ⚠ 保護違反で拒否: ${plan.refused.length} 件`)
    if (APPLY) await applyWrites(db, plan.writes, 'sync')
  }

  if (wants('migrate')) {
    const store = JSON.parse(readFileSync(REP_PATH, 'utf8'))
    // sync 適用後の状態に対して移行を計画する。offline では sync の結果を使う
    const target = APPLY
      ? await db.readAllNumbers()
      : OFFLINE
        ? Object.fromEntries(syncPlan.writes.map((w) => [w.num, w.doc]))
        : existing
    const plan = planRepMigration({ store, existing: target, now })
    const checked = reconcile(plan, store)
    log('\n[migrate] word-rep.json -> numbers')
    log(`  書込対象 ${plan.writes.length}`)
    log(
      `  既に値あり ${plan.blocked.length} / 移行先なし ${plan.missing.length}`
    )
    log(`  件数照合: ${checked.ok ? 'OK' : JSON.stringify(checked)}`)
    if (!checked.ok) {
      log('  照合に失敗したので移行を中止する')
    } else if (APPLY) {
      await applyWrites(db, plan.writes, 'migrate')
    }
  }

  if (wants('bundles')) {
    const docs = Object.values(
      APPLY
        ? await db.readAllNumbers()
        : OFFLINE
          ? Object.fromEntries(syncPlan.writes.map((w) => [w.num, w.doc]))
          : existing
    )
    log('\n[bundles] 読み込み用チャンク再構築')
    if (docs.length === 0) {
      log('  numbers が空なのでチャンクは作らない')
    } else {
      const bundles = buildAllBundles(docs, { now })
      const max = Math.max(
        ...bundles.map((b) => Buffer.byteLength(JSON.stringify(b)))
      )
      log(`  ${bundles.length} 個 / 最大 ${(max / 1024).toFixed(0)} KB`)
      if (APPLY) log(`  書込 ${await db.writeChunks(bundles)} 個`)
    }
  }

  if (!APPLY) log('\n書き込んでいない。--apply で実行する')
}

/** よくある失敗を、次にやることが分かる形に言い換える */
function explain(error) {
  const message = String(error?.message ?? error)
  if (message.includes('Cloud Firestore API has not been used')) {
    return [
      'Firestore がまだ有効化されていない。',
      '',
      '  1. Firebase コンソールで Firestore データベースを作成する',
      '     https://console.firebase.google.com/project/anoz-memosupo/firestore',
      '  2. ロケーションは asia-northeast1 (Functions と同じ) を選ぶ',
      '     ※ ロケーションは後から変更できない',
      '  3. nr db:rules でセキュリティルールを反映する',
      '  4. nr db:plan で差分を確認してから nr db:push',
    ].join('\n')
  }
  if (message.includes('Missing or insufficient permissions')) {
    return [
      'Firestore への権限が無い認証情報を使っている。',
      '',
      'ADC は gcloud のログインアカウントを指す。別プロジェクトの',
      'アカウントだと、API が有効でもここで弾かれる。',
      '',
      '  A. 対象プロジェクトの権限があるアカウントで ADC を取り直す',
      '     gcloud auth application-default login',
      '  B. Firestore 権限のあるサービスアカウント鍵を指定する',
      '     FIRESTORE_KEY=<service account json> nr db:plan',
      '     ※ 鍵には roles/datastore.user が要る',
    ].join('\n')
  }
  if (message.includes('Could not load the default credentials')) {
    return [
      '認証情報が無い。次のどちらかを用意する。',
      '  - gcloud auth application-default login',
      '  - FIRESTORE_KEY=<service account json> を指定',
    ].join('\n')
  }
  return message
}

main().catch((error) => {
  console.error(explain(error))
  process.exit(1)
})
