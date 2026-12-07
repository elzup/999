// web 版の画像コンソール (hosting の /console/) の経路 (D-0073)。
//   GET  /console/state                      焼き込んだ対象一覧に、表の画像・印を重ねて返す
//   POST /console/keep {id,slot,on}          ロックの印
//   POST /console/redo {id,slot,on}          撮り直しの印
//   POST /console/redo-now {id,slot}         その場で語から検索して取り直す (段階 5)
//   POST /console/search-custom {id,slot,query}  検索ワードを指定して取り直す
//   POST /console/recrop {id,slot,position?,rect?} 今の画像の元画像を寄せ方を決めて切り抜き直す
//                                       position: top / bottom / left / right / centre (既定 top)
//                                       rect: {x,y,w,h} 元画像に対する割合 (0〜1)。あれば position より優先
//   POST /console/candidates {id,slot,query?,reuse?} ピッカーに並べる候補を最大 6 枚取る (採用はしない。D-0088)
//                                       reuse なら前に取った候補が残っていれば検索せずに返す
//   POST /console/set-image {id,slot,image}  画像を採用する。今の画像・ピッカーに出した候補だけ
//   POST /console/upload {id,slot,data}      端末の画像 (base64) を上げ、ピッカーの候補の先頭に足す (採用はしない)
//                                       採用・切り抜きは検索の候補と同じく set-image / recrop で行う
//
// 取り直しの応答は { ok, image } / { ok: false, error }。
//
// 画像と印は表 (word_images / images / image_searches) にあり、word に付く。
// state は nr deploy のときに手元の buildState() を functions/private/console-state.json に
// 焼いたもの。語を含むので認証の後ろでだけ返す。使うのは対象 (targets / kinds) と表示用の名前だけ。
//
// slots は src/db/slot-store.js ({ listSlots, setMark, update })、docs は slot-docs.js
// ({ marksView, applyImage, applyChoices, findSlotImage, rejectedUrlsOf, slotDocId })、fetcher は画像の取得
// ({ queryOf, bySearch, candidates, recrop, upload }) を
// 引数で受け取る。Firestore・GCS・検索サイトにも、生成物の functions/lib にも頼らずにテストできるようにするため。

/** 切り抜きの寄せ方 (src/images/process.js の CROP_POSITIONS と同じ。functions/lib に頼らないため写す) */
const CROP_POSITIONS = ['top', 'bottom', 'left', 'right', 'centre']

/** 切り抜きの範囲 (src/images/process.js の isCropRect と同じ) */
function isCropRect(rect) {
  if (!rect || typeof rect !== 'object') return false
  const { x, y, w, h } = rect
  if (![x, y, w, h].every((v) => typeof v === 'number' && Number.isFinite(v)))
    return false
  const eps = 1e-6
  return (
    x >= 0 &&
    y >= 0 &&
    w > 0.01 &&
    h > 0.01 &&
    x + w <= 1 + eps &&
    y + h <= 1 + eps
  )
}

const INVALID_TARGET = 'id/slot が不正です。画面を再読み込みしてください'
const LOCKED = 'ロック中の枠です。取り直すならロックを外してから'
const NO_WORD =
  'この枠に今の語が見つかりません。語の保存が済んでから画面を再読み込みしてください'

/**
 * 枠の書き込みが通らなかった理由を返事にする。通ったなら null。
 * 語が無い (no_word) を見落とすと、候補は返るのに文書に残らず、次の採用が «載ったことのない画像» で落ちる
 */
function updateFailure(result) {
  if (result.error === 'locked')
    return { status: 409, payload: { error: LOCKED } }
  if (result.error === 'no_word')
    return { status: 400, payload: { error: NO_WORD } }
  return null
}

const MARK_OPS = { '/console/keep': 'keep', '/console/redo': 'redo' }
const IMAGE_PATHS = new Set([
  '/console/redo-now',
  '/console/search-custom',
  '/console/recrop',
  '/console/set-image',
  '/console/candidates',
  '/console/upload',
])

// 画面は長辺 1600px まで縮めて送る。それより大きい (縮めずに送られた) ものは断る
export const UPLOAD_MAX_BYTES = 8 * 1024 * 1024

/** base64 (data: URL でもよい) を Buffer に。空・大きすぎるものは理由を返す */
function decodeUpload(data) {
  if (typeof data !== 'string' || !data) return { error: '画像が空です' }
  const b64 = data.replace(/^data:[^,]*,/, '')
  // base64 は 4 文字で 3 バイト。デコードする前に大きさを見る
  if ((b64.length * 3) / 4 > UPLOAD_MAX_BYTES)
    return { error: '画像が大きすぎます (8MB まで)' }
  const buffer = Buffer.from(b64, 'base64')
  if (buffer.length === 0) return { error: '画像が空です' }
  return { buffer }
}

/** 端末の画像を上げて候補の先頭に足す。今の候補は消さない (検索の候補と並べて選べるように) */
async function handleUpload({ body, slots, docs, fetcher, now }) {
  const { id, slot } = body
  const key = docs.slotDocId(id, slot)
  const current = pinnedDoc(await slots.listSlots({ now }), key, body)
  if (current?.keep) return { status: 409, payload: { error: LOCKED } }
  const decoded = decodeUpload(body.data)
  if (decoded.error) return { status: 400, payload: { error: decoded.error } }

  let image
  try {
    image = await fetcher.upload({ buffer: decoded.buffer })
  } catch (err) {
    console.error('console upload', key, err)
    return fail(`画像として読めませんでした: ${errorText(err)}`)
  }
  const result = await slots.update(id, slot, (doc) => {
    const kept = (doc?.choices ?? []).filter((c) => c?.hash !== image.hash)
    return docs.applyChoices(doc, {
      id,
      slot,
      choices: [image, ...kept],
      now,
    })
  })
  const failure = updateFailure(result)
  if (failure) return failure
  return { status: 200, payload: { ok: true, image } }
}

/**
 * 今の置き場の文書。wordId があればその word の文書だけを見る (位置がずれても別の word を見ない)。
 * wordId を持たない古い写しだけは位置で引く (その番号を一度書けば作り直される)
 */
function pinnedDoc(all, key, { id, wordId }) {
  const atKey = all[key] ?? null
  if (typeof wordId !== 'string' || !wordId) return atKey
  const pinned = Object.values(all).find(
    (doc) => doc?.id === id && doc.wordId === wordId
  )
  return pinned ?? (atKey && !atKey.wordId ? atKey : null)
}

/** 画面が送った wordId に書き込み先を固定する (位置から探し直さない) */
const pinTo = (slots, wordId) =>
  typeof wordId === 'string' && wordId
    ? {
        ...slots,
        update: (id, slot, fn) => slots.update(id, slot, fn, { wordId }),
        setMark: (mark) => slots.setMark(mark, { wordId }),
      }
    : slots

function findTarget(state, { id, slot }) {
  if (typeof id !== 'string' || typeof slot !== 'string') return null
  return state.targets.find((t) => t.id === id) ?? null
}

/** «w1_2#res» → 'w1_2' (タグ違いで分けた枠の元の枠) */
const baseSlotOf = (slot) => slot.split('#')[0]

/**
 * targets にある枠を受け付ける。タグ違いで分けた枠 (w1_2#res) は t.slots に載る。
 *
 * 語にタグを足した・外した直後は、画面 (保存を待たずに分け直す) とここ (DB の写しから作る)
 * とで分け方が食い違うことがある (例: 画面は wh3#a / wh3#b、ここはまだ wh3 だけ)。
 * 元の枠 (wh3) に語がある限り、分けた枠・分ける前の枠のどちらの名前でも受け付ける。
 * 枠の名前は置き場のキーになるだけなので、語の無い枠を作らなければよい
 */
function isValidTarget(state, body) {
  const target = findTarget(state, body)
  if (!target) return false
  const slots = target.slots ?? state.kinds[target.kind]?.slots ?? []
  if (slots.includes(body.slot)) return true
  const base = baseSlotOf(body.slot)
  const baseSlots = state.kinds[target.kind]?.slots ?? []
  return baseSlots.includes(base) && Boolean(target[base])
}

/**
 * 断った理由の手がかり: 送られた id/slot と、ここが知っているその番号の枠。
 * 画面とここで枠の分け方が食い違ったとき、どちらが古いかを見分けるため
 */
function invalidDetail(state, body) {
  const sent = `${String(body.id ?? '')} ${String(body.slot ?? '')}`
  const target = findTarget(state, body)
  if (!target) return `${sent}: この番号は画像の対象にない`
  const slots = target.slots ?? state.kinds[target.kind]?.slots ?? []
  const known = slots.filter((slot) => target[slot]).join(', ')
  return `${sent}: ここが知っている枠 ${known || 'なし'}`
}

/**
 * 枠の語。分け方が食い違っている枠 (isValidTarget) は、元の枠の語の本体に、送られた枠のタグを付けて代える。
 * 元の枠の語をそのまま使うと、別の出典の語で検索してしまう (凪#シノネク を 凪#akiba で探した)
 */
function wordOfSlot(state, body) {
  const target = findTarget(state, body)
  if (!target) return ''
  const slots = target.slots ?? state.kinds[target.kind]?.slots ?? []
  if (slots.includes(body.slot)) return target[body.slot] ?? ''
  const base = target[baseSlotOf(body.slot)] ?? ''
  const tag = body.slot.split('#')[1]
  if (!tag || !base) return base
  return `${base.split('#')[0].trim()}#${tag}`
}

const fail = (error) => ({ status: 200, payload: { ok: false, error } })
const errorText = (err) => String(err?.message || err).slice(0, 200)

/** ピッカーの候補を取って文書に残す。検索ワードを渡せばそれで、無ければ語から作る (D-2) */
async function handleCandidates({ body, state, slots, docs, fetcher, now }) {
  const { id, slot } = body
  const key = docs.slotDocId(id, slot)
  const current = (await slots.listSlots({ now }))[key] ?? null
  if (current?.keep) return { status: 409, payload: { error: LOCKED } }
  const word = wordOfSlot(state, body)
  // auto: 画面が語から作った検索ワード。ここでタグの最新の正式名で作り直すので、打った語とは扱わない
  // (画面も展開して送るのは、この経路を知らない古い Function でも展開済みの語で探させるため)
  const typed =
    !body.auto && typeof body.query === 'string' ? body.query.trim() : ''
  const query =
    typed || (word ? await fetcher.queryOf(word, state.tagNames ?? {}) : '')
  // reuse: 前に取った候補が残っていれば検索せずに返す (開き直すたびに取り直さない)。
  // ただし、その候補を取ったときの検索ワードが今と同じときだけ。タグを展開できなかった頃の
  // 候補 (ミミ pr で取った分) や、語を直す前の候補を出し続けないため
  if (body.reuse && !typed && current?.candidate?.query === query) {
    const kept = (current?.choices ?? []).filter(
      (c) => c?.hash !== current?.image?.hash
    )
    if (kept.length > 0)
      return {
        status: 200,
        payload: {
          ok: true,
          query: current?.candidate?.query ?? '',
          current: current?.image ?? null,
          candidates: kept,
          reused: true,
        },
      }
  }
  // reuseOnly: 前に取った候補を出すだけ。使える候補が無ければ検索せずに空で返す
  // (ピッカーを開いただけで検索の回数を使わない)
  if (body.reuseOnly)
    return {
      status: 200,
      payload: {
        ok: true,
        query,
        current: current?.image ?? null,
        candidates: [],
      },
    }
  if (!query) return fail('この枠に語が無い。検索ワードを入れてください')

  let choices
  try {
    choices = await fetcher.candidates({
      query,
      rejected: docs.rejectedUrlsOf(current),
    })
  } catch (err) {
    console.error('console candidates', key, err)
    return fail(errorText(err))
  }
  if (choices.length === 0)
    return fail('見つからない。検索ワードを変えてください')
  const candidate = word
    ? { ...current?.candidate, word, query, status: 'ok' }
    : undefined
  const result = await slots.update(id, slot, (doc) =>
    docs.applyChoices(doc, { id, slot, choices, candidate, now })
  )
  const failure = updateFailure(result)
  if (failure) return failure
  return {
    status: 200,
    payload: {
      ok: true,
      query,
      current: current?.image ?? null,
      candidates: choices,
    },
  }
}

/** 1 枠の画像を差し替える操作。取得 (時間がかかる) は transaction の外で済ませてから書く */
async function handleImageRequest({
  path,
  body,
  state,
  slots,
  docs,
  fetcher,
  now,
}) {
  const { id, slot } = body
  const key = docs.slotDocId(id, slot)
  const current = (await slots.listSlots({ now }))[key] ?? null
  if (current?.keep) return { status: 409, payload: { error: LOCKED } }

  let image
  let candidate
  if (path === '/console/set-image') {
    // 画面から来た画像をそのまま書かない。この枠に一度載った画像 (今・出した候補) だけ
    image = docs.findSlotImage(current, body.image?.hash)
    if (!image)
      return {
        status: 400,
        payload: { error: 'この枠に出したことのない画像は選べない' },
      }
  } else {
    try {
      if (path === '/console/recrop') {
        const { originalUrl, sourceImageUrl } = current?.image ?? {}
        if (!originalUrl && !sourceImageUrl) return fail('元画像URLが無い')
        const position = body.position ?? 'top'
        if (!CROP_POSITIONS.includes(position))
          return {
            status: 400,
            payload: { error: '切り抜きの寄せ方が不正です' },
          }
        const rect = body.rect ?? null
        if (rect !== null && !isCropRect(rect))
          return {
            status: 400,
            payload: { error: '切り抜きの範囲が不正です' },
          }
        const { x, y, w, h } = rect ?? {}
        image = await fetcher.recrop({
          image: current.image,
          position,
          ...(rect ? { rect: { x, y, w, h } } : {}),
        })
      } else {
        let query
        if (path === '/console/redo-now') {
          const word = wordOfSlot(state, body)
          if (!word) return fail('この枠に語が無い')
          query = await fetcher.queryOf(word, state.tagNames ?? {})
          candidate = { ...current?.candidate, word, query, status: 'ok' }
        } else {
          query = typeof body.query === 'string' ? body.query.trim() : ''
          if (!query) return fail('検索ワードが空')
        }
        image = await fetcher.bySearch({
          query,
          rejected: docs.rejectedUrlsOf(current),
        })
        if (!image) return fail('見つからない')
      }
    } catch (err) {
      console.error('console', path, key, err)
      return fail(errorText(err))
    }
  }

  const result = await slots.update(id, slot, (doc) =>
    docs.applyImage(doc, { id, slot, image, candidate, now })
  )
  // 取得している間にロックされた
  const failure = updateFailure(result)
  if (failure) return failure
  return { status: 200, payload: { ok: true, image: result.doc.image } }
}

/**
 * @returns {Promise<{status: number, payload: object} | null>} 担当外の経路なら null
 */
export async function handleConsoleRequest({
  method,
  path,
  body,
  state,
  slots,
  docs,
  fetcher,
  now,
}) {
  if (path === '/console/state' && method === 'GET') {
    const current = docs.marksView(await slots.listSlots({ now }))
    // canFetch: この Function がその場の取り直しを受けられる印。画面はこれを見てボタンを出す
    return {
      status: 200,
      payload: {
        ...state,
        ...current,
        // 焼いた state の候補 (Mac が取った分) に、DB の最新を重ねる
        candidates: { ...state.candidates, ...current.candidates },
        canFetch: Boolean(fetcher),
      },
    }
  }

  const op = MARK_OPS[path]
  if (!op && !IMAGE_PATHS.has(path)) return null
  slots = pinTo(slots, body?.wordId)
  if (method !== 'POST') return { status: 405, payload: { error: 'POST だけ' } }
  if (!isValidTarget(state, body ?? {}))
    return {
      status: 400,
      payload: {
        error: `${INVALID_TARGET} (${invalidDetail(state, body ?? {})})`,
      },
    }

  if (path === '/console/candidates')
    return handleCandidates({ body, state, slots, docs, fetcher, now })
  if (path === '/console/upload')
    return handleUpload({ body, slots, docs, fetcher, now })
  if (!op)
    return handleImageRequest({ path, body, state, slots, docs, fetcher, now })

  const { id, slot } = body
  const result = await slots.setMark({
    id,
    slot,
    op,
    on: Boolean(body.on),
    reason: body.reason,
    now,
  })
  const failure = updateFailure(result)
  if (failure) return failure
  const current = docs.marksView(await slots.listSlots({ now }))
  return { status: 200, payload: { [op]: current[op] } }
}
