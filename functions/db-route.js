// 合意した ER の API。認証は呼ぶ側 (index.js) が済ませている。
//   GET  /db/pegs/:pegId?category=number  1 つの peg をカテゴリで見る
//   POST /db/ops  { op, ... }             操作 1 つ (src/db/ops.js)
// db は Firestore そのもの。lib = { ops, store, view } は呼ぶ側が渡す (テストは src から、Function は写しから)
import { randomUUID } from 'node:crypto'
import { z } from 'zod'

const pegId = z
  .string()
  .regex(/^(dec:\d{3,4}|hex:[0-9A-F]{2}|card:[SHCD](A|[2-9]|10|J|Q|K))$/)
const category = z.enum(['number', 'date', 'time', 'hex', 'card'])
const role = z.enum(['person', 'action', 'object'])
const id = z.string().min(1).max(64)
const kana = z.string().max(64)
// 印のコード (model.js の MARKS)。word と assignment のどちらに付けられるかは ops.js が見る
const marks = z.array(z.string().regex(/^[a-z]$/)).max(8)

const bodies = z.discriminatedUnion('op', [
  z
    .object({
      op: z.literal('add'),
      pegId,
      category,
      wordId: id.optional(),
      newWord: z
        .object({
          text: z.string().min(1).max(100),
          role,
          work_id: id.nullable(),
        })
        .optional(),
      kana: kana.optional(),
    })
    .strict(),
  z.object({ op: z.literal('remove'), pegId, id }).strict(),
  z
    .object({
      op: z.literal('update'),
      pegId,
      id,
      kana: kana.optional(),
      rating: z.number().nullable().optional(),
      marks: marks.optional(),
    })
    .strict(),
  z
    .object({ op: z.literal('reps'), pegId, category, ids: z.array(id) })
    .strict(),
  // word そのものの書き換え。その word を出すすべての peg に効く
  z
    .object({
      op: z.literal('word'),
      wordId: id,
      text: z.string().min(1).max(100).optional(),
      role: role.optional(),
      // タグは works の code。null で外す
      work: z.string().min(1).max(64).nullable().optional(),
      marks: marks.optional(),
    })
    .strict(),
  z
    .object({
      op: z.literal('move'),
      pegId,
      id,
      toPegId: pegId,
      toCategory: category.optional(),
    })
    .strict(),
  z.object({ op: z.literal('bookmark'), pegId, on: z.boolean() }).strict(),
])

const newId = (prefix) =>
  `${prefix}_${randomUUID().replaceAll('-', '').slice(0, 12)}`

/** 本文 → { pegs, operate, wordId }。ID と時刻はサーバが決める */
function planOf(ops, body, now) {
  const { op, ...args } = body
  if (op === 'add') {
    // 語の ID は今の形 (ids.js)。newId の 16 進 12 字は語には使わない (C8 で記号が保存できなくなる)
    const newWord = args.newWord && { id: ops.issueWordId(), ...args.newWord }
    return {
      pegs: [args.pegId],
      wordId: args.wordId,
      operate: (t) =>
        ops.addAssignment(t, { ...args, newWord, id: newId('a'), now }),
    }
  }
  if (op === 'move')
    return {
      pegs: [args.pegId, args.toPegId],
      operate: (t) => ops.moveAssignment(t, { ...args, newId: newId('a') }),
    }
  if (op === 'word')
    // peg は指定しない。その word を使う peg は runOperation が wordId から読む
    return {
      pegs: [],
      wordId: args.wordId,
      workCodes: args.work ? [args.work] : [],
      operate: (t) => ops.setWord(t, args),
    }
  const run = {
    remove: ops.removeAssignment,
    update: ops.updateAssignment,
    reps: ops.setReps,
    bookmark: (t, a) => ops.setBookmark(t, { ...a, now }),
  }[op]
  return {
    pegs: [args.pegId],
    operate: (t) => run(t, args),
  }
}

const reply = (status, payload) => ({ status, payload })
const bad = (status, error) => reply(status, { ok: false, error })

const viewOf = (view, tables, peg, cat) => ({
  ...view.pegView(tables, peg, cat),
  categories: tables.peg_categories
    .filter((r) => r.peg_id === peg)
    .map((r) => r.category),
  bookmarked: tables.bookmarks.some((b) => b.peg_id === peg),
})

export async function handleDbRequest({
  method,
  path,
  query,
  body,
  db,
  now,
  lib,
}) {
  const viewMatch = path.match(/^\/db\/pegs\/([^/]+)$/)
  if (viewMatch) {
    if (method !== 'GET') return bad(405, 'method_not_allowed')
    const peg = pegId.safeParse(decodeURIComponent(viewMatch[1]))
    const cat = category.safeParse(query.category ?? 'number')
    if (!peg.success || !cat.success) return bad(400, 'invalid_peg')
    const tables = await lib.store.loadPegs(db, [peg.data])
    if (!tables.pegs.length) return bad(404, 'not_found')
    return reply(200, {
      ok: true,
      view: viewOf(lib.view, tables, peg.data, cat.data),
    })
  }
  if (path !== '/db/ops') return bad(404, 'not_found')
  if (method !== 'POST') return bad(405, 'method_not_allowed')
  const parsed = bodies.safeParse(body)
  if (!parsed.success) return bad(400, 'invalid_body')
  const plan = planOf(lib.ops, parsed.data, now)
  const result = await lib.store.runOperation(db, plan.pegs, plan.operate, {
    wordId: plan.wordId,
    workCodes: plan.workCodes,
  })
  if (result.error) return bad(400, result.error)
  return reply(200, { ok: true })
}
