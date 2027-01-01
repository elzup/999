// 合意した ER の API。認証は呼ぶ側 (index.js) が済ませている。
//   GET  /db/pegs/:pegId?category=number        1 つの peg をカテゴリで見る
//   GET  /db/pegs?ids=dec:600,dec:601&category=  複数の peg を同じカテゴリで見る (一覧・代表選び)
//   POST /db/ops  { op, ... }                   操作 1 つ (src/db/ops.js)。語を書くただ 1 つの口
// db は Firestore そのもの。lib = { ops, store, view, views?, delivered? } は呼ぶ側が渡す (テストは src から、Function は写しから)。
// views (views-refresh.js) を渡すと、書いた peg の旧の写し (画像の置き場など) も同じ transaction で作り直す。
// delivered (delivered.js) を渡すと、配信データの写し (構造化した語と割り当て) も同じ transaction で直す
import { randomUUID } from 'node:crypto'
import { z } from 'zod'

const pegId = z
  .string()
  .regex(/^(dec:\d{3,4}|hex:[0-9A-F]{2}|card:[SHCD](A|[2-9]|10|J|Q|K))$/)
const category = z.enum(['number', 'date', 'time', 'hex', 'card'])
const role = z.enum(['person', 'action', 'object'])
const id = z.string().min(1).max(64)
// アプリが出す ID。送り直しても同じ行を指すので二重に足さない (ops.js の addAssignment)
const assignmentId = z.string().regex(/^a_[0-9a-f]{12}$/)
const wordId = z.string().regex(/^w_[2-9a-km-np-z]{10}$/)
// 一度に読む peg の数 (代表選びの 100 件 + 余り)
const MAX_PEGS = 120
const kana = z.string().max(64)
// 印のコード (model.js の MARKS)。word と assignment のどちらに付けられるかは ops.js が見る
const marks = z.array(z.string().regex(/^[a-z]$/)).max(8)

/** 写しを作り直す関数をまとめる (読みを全部済ませてから書く文書を返す) */
function deriveOf(lib) {
  const derives = [
    lib.views?.deriveViews,
    lib.delivered?.deriveDelivered,
  ].filter(Boolean)
  if (!derives.length) return undefined
  return async (ctx) =>
    (await Promise.all(derives.map((derive) => derive(ctx)))).flat()
}

const bodies = z.discriminatedUnion('op', [
  z
    .object({
      op: z.literal('add'),
      pegId,
      category,
      id: assignmentId.optional(),
      wordId: id.optional(),
      newWord: z
        .object({
          id: wordId.optional(),
          text: z.string().min(1).max(100),
          role,
          // タグは works の code (word 操作と同じ)。work_id は古い形
          work: z.string().min(1).max(64).nullable().optional(),
          work_id: id.nullable().optional(),
          marks: marks.optional(),
        })
        .strict()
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
    .object({
      op: z.literal('reps'),
      pegId,
      category,
      ids: z.array(id),
      // 代表を «これでよい» と決めた (候補タブ)。渡さなければ確定の状態は変えない
      confirmed: z.boolean().optional(),
    })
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
    // 語の ID は今の形 (ids.js)。newId の 16 進 12 字は語には使わない (C8 で記号が保存できなくなる)。
    // アプリが ID を出していればそれを使う (送り直しで二重に足さない)
    const newWord = args.newWord && {
      ...args.newWord,
      id: args.newWord.id ?? ops.issueWordId(),
    }
    return {
      pegs: [args.pegId],
      wordId: args.wordId,
      extraWordIds: newWord ? [newWord.id] : [],
      workCodes: newWord?.work ? [newWord.work] : [],
      operate: (t) =>
        ops.addAssignment(t, {
          ...args,
          newWord,
          id: args.id ?? newId('a'),
          now,
        }),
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
    reps: (t, a) => ops.setReps(t, { ...a, now }),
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
  if (path === '/db/pegs') {
    if (method !== 'GET') return bad(405, 'method_not_allowed')
    const ids = z
      .array(pegId)
      .min(1)
      .max(MAX_PEGS)
      .safeParse(
        String(query.ids ?? '')
          .split(',')
          .filter(Boolean)
      )
    const cat = category.safeParse(query.category ?? 'number')
    if (!ids.success || !cat.success) return bad(400, 'invalid_peg')
    const tables = await lib.store.loadPegs(db, ids.data)
    const found = new Set(tables.pegs.map((p) => p.id))
    return reply(200, {
      ok: true,
      views: Object.fromEntries(
        ids.data
          .filter((peg) => found.has(peg))
          .map((peg) => [peg, viewOf(lib.view, tables, peg, cat.data)])
      ),
    })
  }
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
    extraWordIds: plan.extraWordIds,
    derive: deriveOf(lib),
    now,
  })
  if (result.error) return bad(400, result.error)
  return reply(200, { ok: true })
}
