// /db/ops で書いた peg の写し (snapshots と slot_views) を、旧の保存 (legacy-store.js) と同じ形で作り直す。
// 配信データ (/api/app/data) と画像の置き場 (/api/console) がまだ旧の形を読むあいだの橋。
// 設計 .metarc/er/peg-api-design.md の段 4 (配信データを PegItem で作る)・段 5 (画像を word で指す) で消す
import { SNAPSHOTS, snapshotEntryOf, snapshotIdOf } from '../db4/snapshot.js'
import {
  SLOT_VIEWS,
  prepareSlotViews,
  slotIdOfAssignment,
} from './slot-store.js'
import { legacySymbolId, toLegacySymbols } from './to-legacy.js'

/** 値から undefined を除く (Firestore は undefined を書けない。旧の形は欄を省くことがある) */
function withoutUndefined(value) {
  if (Array.isArray(value)) return value.map(withoutUndefined)
  if (value === null || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => [k, withoutUndefined(v)])
  )
}

const unique = (values) => [...new Set(values.filter(Boolean))]

/**
 * runOperation の derive に渡す。読みを先に済ませ (transaction は読んでから書く)、書く文書の並びを返す
 * @param ctx.after 操作後の表 (読んだ peg の分) / ctx.changes 行の変更
 * @returns [{ collection, id, data }]
 */
export async function deriveViews({ db, get, after, changes, now }) {
  const targets = after.peg_categories
  const symbolIds = unique(
    targets.map((r) => legacySymbolId(r.peg_id, r.category))
  )
  const snapIds = unique(symbolIds.map(snapshotIdOf))
  // 写しの文書は丸ごと書く (入れ子の merge は消えた枠を残してしまう)。今の中身を先に読む
  const current = await Promise.all(
    snapIds.map(async (id) => {
      const snap = await get(db.collection(SNAPSHOTS).doc(id))
      return [id, snap.exists ? (snap.data().docs ?? {}) : null]
    })
  )
  const buildSlots = await prepareSlotViews(
    db,
    get,
    targets.map(slotIdOfAssignment)
  )

  const { symbols, words } = toLegacySymbols(
    { ...after, hex_details: after.hex_details ?? [] },
    symbolIds
  )
  const wanted = new Set(symbolIds)
  const entries = symbols
    .filter((s) => wanted.has(s.id))
    .map((s) => [snapshotIdOf(s.id), snapshotEntryOf(s, words)])
    .filter(([snapId, entry]) => snapId && entry)
  const snapshotWrites = current
    // 写しがまだ無い束は作らない。1 件だけの束を作ると、読む側 (withLiveCards など) が
    // 正本を読まずにその 1 件だけを全部とみなす。作るのは移行スクリプトの役目
    .filter(([, docs]) => docs !== null)
    .map(([id, docs]) => ({
      collection: SNAPSHOTS,
      id,
      data: withoutUndefined({
        docs: {
          ...docs,
          ...Object.fromEntries(
            entries.filter(([snapId]) => snapId === id).map(([, e]) => e)
          ),
        },
      }),
    }))
  const slotWrites = buildSlots(changes, now).map((view) => ({
    collection: SLOT_VIEWS,
    id: view.id,
    data: withoutUndefined(view),
  }))
  return [...snapshotWrites, ...slotWrites]
}
