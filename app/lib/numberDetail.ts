// 統合ビューの表示行と操作の組み立て。
// spec: .vsdd/firestore-store/specs/spec-number-detail-view.md
//
// 画面から切り離してあるのは、保存の成否と state の更新がずれていないかを
// テストで確かめるため (console/rep-state.js を分けているのと同じ理由)。

import type {
  NumberDoc,
  NumberSlot,
  PatchOp,
  RepPick,
  Rating,
} from './numberApi'
import { parseWord } from './wordTags'
import type { NumberEntry } from '../data/schema'
import { candidatesOf, slotCandidates } from './choice'
import { rankeyOf } from './rankey'
import { splitVariants, variantTag } from './tagVariants'

/** 枠の名前。人 wh・物 wm の番号に上限は無い (D-0264) */
const SLOT_KEY = /^w([hm])([1-9]\d*)$/

/** 枠の名前を 人 → 物、それぞれ番号の順に並べる。枠でない名前は落とす */
export function orderSlots(slots: Iterable<string>): string[] {
  return [...slots]
    .map((slot) => ({ slot, m: slot.match(SLOT_KEY) }))
    .filter((x): x is { slot: string; m: RegExpMatchArray } => x.m !== null)
    .sort(
      (a, b) => a.m[1].localeCompare(b.m[1]) || Number(a.m[2]) - Number(b.m[2])
    )
    .map((x) => x.slot)
}

/** 主観評価の許容値。未評価はエントリを持たないことで表す */
export const RATING_VALUES = [-1, 0, 1, 2] as const

export type SlotRow = {
  /** 行の識別子。スロット名、タグ違いで分けた行は «スロット#タグ» */
  key: string
  slot: string
  /** タグ違いで分けた行の出典タグ (D-0039)。分けていない行は undefined */
  variant?: string
  word: string
  kana: string
  imageUrl?: string
  /** 画像の確定時点の語と現在の語がずれている (REQ-CON-005) */
  imageStale: boolean
  /** imageUrl は配信データから補った表示用。保存には載せない */
  imageDelivered?: boolean
  rankey?: string
  pt?: number | null
  /** 未評価は null。0 (普通) と区別する */
  rating: number | null
  /** 代表の順位。1=①, 2=②, 0=代表でない */
  repRank: number
}

const norm = (value: string | undefined) => String(value ?? '').normalize('NFC')

export const sameValue = (
  a: { k: string; w: string },
  b: { k: string; w: string }
) => norm(a.k) === norm(b.k) && norm(a.w) === norm(b.w)

/** 語からタグ・ラベルを落とした本体 (console-writes.js#nameOf と同じ規則) */
export function nameOf(word: string | undefined): string {
  if (!word) return ''
  return word
    .split('#')[0]
    .replace(/\s*-\w+\s*$/, '')
    .split(',')[0]
    .replace(/\([^)]*\)/g, '')
    .replace(/\s+/g, '')
    .trim()
}

/** 語 (k / w) の評価。未評価は null */
function ratingOfValue(doc: NumberDoc, value: RepPick): number | null {
  const hit = (doc.ratings ?? []).find((rating) => sameValue(rating, value))
  return hit ? hit.v : null
}

/** 語 (k / w) が代表の何番目か (1, 2)。代表でなければ 0 */
function repRankOfValue(doc: NumberDoc, value: RepPick): number {
  const index = (doc.rep?.picks ?? []).findIndex((pick) =>
    sameValue(pick, value)
  )
  return index < 0 ? 0 : index + 1
}

export function ratingOf(doc: NumberDoc, slot: string): number | null {
  const value = doc.slots?.[slot]
  if (!value) return null
  return ratingOfValue(doc, { k: value.kana, w: value.word })
}

export function repRankOf(doc: NumberDoc, slot: string): number {
  const value = doc.slots?.[slot]
  if (!value) return 0
  return repRankOfValue(doc, { k: value.kana, w: value.word })
}

/** 1 番号ぶんの表示行。語が入っているスロットだけを 人 → 物 の番号順に返す */
export function slotRows(doc: NumberDoc): SlotRow[] {
  const slots = doc.slots ?? {}
  return orderSlots(Object.keys(slots).filter((slot) => slots[slot])).map(
    (slot) => {
      const value = doc.slots![slot]!
      return {
        key: slot,
        slot,
        word: value.word,
        kana: value.kana,
        imageUrl: value.imageUrl,
        imageStale: Boolean(
          value.imageUrl &&
            value.confirmedFor &&
            nameOf(value.confirmedFor) !== nameOf(value.word)
        ),
        rankey: rankeyOf(value.kana, doc.num, value.word),
        pt: doc.derived?.ptBySlot?.[slot],
        rating: ratingOf(doc, slot),
        repRank: repRankOf(doc, slot),
      }
    }
  )
}

/**
 * 代表を選ぶ・見る面の候補行。slotRows のうち、出典タグが 2 つ以上ある語を
 * タグ 1 つずつの行に分ける (D-0039)。編集フォームはスロット単位の slotRows を使う。
 *
 * 分けた行の画像はそのタグの画像 (tagImages) だけ。スロットの画像は
 * どのタグの人のものか分からないので流用しない (別人の画像を出さない)。
 */
export function candidateRows(doc: NumberDoc): SlotRow[] {
  return splitRows(slotRows(doc), doc)
}

/**
 * スロット単位の行を、出典タグ 1 つずつの行に分ける。編集画面も分けて出す (D-0133)。
 * 編集中の行 (下書き) も分けられるよう、行の語から分ける。代表・評価は doc の保存済みの値で引く
 */
export function splitRows(rows: SlotRow[], doc: NumberDoc): SlotRow[] {
  return rows.flatMap((row) => {
    const words = splitVariants(row.word)
    if (words.length < 2) return [row]
    const tagImages = doc.slots?.[row.slot]?.tagImages ?? {}
    return words.map((word) => {
      const variant = variantTag(word) ?? undefined
      const value = { k: row.kana, w: word }
      return {
        ...row,
        key: variant ? `${row.slot}#${variant}` : row.slot,
        variant,
        word,
        imageUrl: (variant && tagImages[variant]) || undefined,
        imageStale: false,
        rating: ratingOfValue(doc, value),
        repRank: repRankOfValue(doc, value),
      }
    })
  })
}

/**
 * 画像の正本は画像パイプラインの manifest で、numbers/{num} の imageUrl には
 * 入っていないことが多い (同期は imageUrl を書かない: spec:sheet-to-db-sync)。
 * 配信データはビルド時に manifest を合流しているので、そこから補う。
 *
 * 枠の位置ではなく語で当てる。並べ替えや書き換えの後に、位置で当てると
 * 別の語の画像が付いてしまう。
 *
 * 語は全文 (タグ込み) で当てる。本体 (nameOf) だけで当てると «ハブ#ｳｼｼﾞﾏ» と
 * «ハブ» が同じ語扱いになり、別の画像の片方が両方に付いた (082)。
 * 全文で当たらないとき (タグを付け替えた等) だけ本体で当て、その本体の画像が
 * 1 つに決まらなければ付けない (違う画像を付けるより、無いほうがまし)。
 */
export function withDeliveredImages(
  rows: SlotRow[],
  entry: NumberEntry | undefined
): SlotRow[] {
  if (!entry) return rows
  // 語の全文で当てるのを先にする。本体 (タグ抜き) だけで当てると、
  // ハブ#ｳｼｼﾞﾏ と ハブ、カレン#res と カレン#ｺｰﾄﾞｷﾞｱｽ が同じ画像になる
  const byWord = new Map<string, string>()
  const byName = new Map<string, Set<string>>()
  // 分けた語の候補に加え、分ける前の語 (編集フォームの行) の画像も引けるようにする
  for (const cand of [...candidatesOf(entry), ...slotCandidates(entry)]) {
    if (!cand.img) continue
    const word = norm(cand.word).trim()
    if (word && !byWord.has(word)) byWord.set(word, cand.img)
    const name = nameOf(cand.word)
    if (name) {
      byName.set(name, new Set([...(byName.get(name) ?? []), cand.img]))
    }
  }
  const imageFor = (row: SlotRow) => {
    const exact = byWord.get(norm(row.word).trim())
    if (exact) return exact
    // タグ違いで分けた行は全文が当たったときだけ (別人の画像を出さない)
    if (row.variant) return undefined
    // 本体での照合は、画像が 1 つに決まるときだけ (タグを付け替えた後など)
    const byBase = byName.get(nameOf(row.word))
    return byBase?.size === 1 ? [...byBase][0] : undefined
  }
  return rows.map((row) => {
    if (row.imageUrl) return row
    const img = imageFor(row)
    return img ? { ...row, imageUrl: img, imageDelivered: true } : row
  })
}

/**
 * 同じ値をもう一度押したら未評価に戻す (代表語コンソールと同じ操作感)。
 * 未評価と 0 は別状態なので、戻し先は 0 ではなく null。
 */
export function nextRatingValue(
  current: number | null,
  pressed: number
): number | null {
  return current === pressed ? null : pressed
}

/**
 * 今ある枠に当たっている代表だけ。語を書き換えたり消したりした後の pick は
 * 値として残る (捨てない) が、件数表示や確定可否には数えない。
 */
export function livePicks(doc: NumberDoc): RepPick[] {
  // 候補は分けた後の語。分ける前の語 (カレン#res#ｺｰﾄﾞｷﾞｱｽ) を指す代表は
  // どちらのカレンか決まらないので、当たらない (要再確認) として選び直してもらう
  const rows = candidateRows(doc)
  return (doc.rep?.picks ?? []).filter((pick) =>
    rows.some((row) => sameValue(pick, { k: row.kana, w: row.word }))
  )
}

/**
 * 表示順のスロットを、保存する slots マップに組み直す。
 *
 * 並べ替えは «語ごと別のキーへ移す» ことなので、wh 系と wm 系それぞれの
 * 先頭から順に詰め直す。画像と確定時点の語は語に付いて回る (同じ
 * オブジェクトを運ぶ) 必要があり、キーだけ入れ替えると画像が別の語に付く。
 */
export function slotsFromRows(
  rows: Array<Pick<SlotRow, 'slot' | 'word' | 'kana'> & Partial<SlotRow>>,
  source: NumberDoc
): Record<string, NumberSlot> {
  const groups: Record<'wh' | 'wm', number> = { wh: 0, wm: 0 }
  const next: Record<string, NumberSlot> = {}

  for (const row of rows) {
    const word = row.word.trim()
    const kana = row.kana.trim()
    if (!word && !kana) continue

    const family: 'wh' | 'wm' = row.slot.startsWith('wm') ? 'wm' : 'wh'
    // 枠の数に上限は無い (D-0264)
    groups[family] += 1

    const before = source.slots?.[row.slot]
    next[`${family}${groups[family]}`] = {
      ...before,
      word,
      kana,
      imageUrl:
        (row.imageDelivered ? undefined : row.imageUrl) ??
        before?.imageUrl ??
        '',
    }
  }
  return next
}

export type SlotFamily = 'wh' | 'wm'

/**
 * 人 (wh) / 物 (wm) の指定した側で次に使える枠。数に上限は無い (D-0264)。
 * 件数 + 1 で名付けると wh1・wh3 だけ残っているときに wh3 と衝突するので、空いている番号を探す。
 */
export function nextFreeSlot(rows: SlotRow[], family: SlotFamily): string {
  const used = new Set(rows.map((row) => row.slot))
  let index = 1
  while (used.has(`${family}${index}`)) index++
  return `${family}${index}`
}

export type MovePlan =
  | {
      ok: true
      /** 移動先に書く slots の最終形 */
      targetSlots: Record<string, NumberSlot>
      /** 移動先で入る枠 */
      targetSlot: string
      /** 移動元に書く slots の最終形 (動かした語を抜いたもの) */
      sourceSlots: Record<string, NumberSlot>
      /** 移動先に付け直す評価。未評価なら null */
      rating: Rating | null
      /** 動かした語が代表だったときの、移動元の代表の付け直し。代表でなければ null */
      sourceRep: { picks: RepPick[]; confirmed: boolean } | null
    }
  | { ok: false; error: string }

/**
 * 語を 1 つ別の番号へ付け替える書き込みの組み立て。
 *
 * 2 文書にまたがるが API は 1 番号 1 操作なので、画面は «移動先に足す → 移動元から抜く»
 * の順に送る。途中で失敗しても語が両方に残るだけで、消えはしない順番。
 * 評価と画像 (確定時点の語ごと) は語に付いて回る。代表は番号ごとの判断なので運ばない。
 */
export function planMove(
  source: NumberDoc,
  row: Pick<SlotRow, 'slot' | 'imageUrl'>,
  target: NumberDoc
): MovePlan {
  const value = source.slots?.[row.slot]
  if (!value) return { ok: false, error: '保存されていない候補は移せません' }
  if (target.num === source.num) {
    return { ok: false, error: '同じ番号には移せません' }
  }
  const moved = { k: value.kana, w: value.word }
  if (
    Object.values(target.slots ?? {}).some((other) =>
      sameValue({ k: other.kana, w: other.word }, moved)
    )
  ) {
    return { ok: false, error: `${target.num} に同じ語があります` }
  }

  const family: SlotFamily = row.slot.startsWith('wm') ? 'wm' : 'wh'
  const free = nextFreeSlot(slotRows(target), family)

  const targetSlots: Record<string, NumberSlot> = {
    ...target.slots,
    [free]: {
      ...value,
      // 配信データから補っていた画像も、移した先で見えるように保存に載せる
      imageUrl: value.imageUrl || row.imageUrl || '',
    },
  }

  const sourceSlots = slotsFromRows(
    slotRows(source).filter((other) => other.slot !== row.slot),
    source
  )

  const v = ratingOf(source, row.slot)
  const rank = repRankOf(source, row.slot)
  const picks = (source.rep?.picks ?? []).filter(
    (pick) => !sameValue(pick, moved)
  )

  return {
    ok: true,
    targetSlots,
    targetSlot: free,
    sourceSlots,
    rating: v === null ? null : { ...moved, v },
    sourceRep:
      rank > 0
        ? {
            picks,
            confirmed: Boolean(source.rep?.confirmed) && picks.length > 0,
          }
        : null,
  }
}

/**
 * 代表欄に出す状態。①② を押すと «選ぶ = 確定» で書くので (repPickOp)、
 * 確定フラグは代表があるかどうかとほぼ同じになる。ずれるのは次の 2 つだけ:
 * - stale: 代表にした語を後から書き換え・削除して、今の候補に当たらない
 * - held: 代表はあるが未確定 (確定を別操作にしていた頃のデータ)
 */
export type RepStatus = 'confirmed' | 'open' | 'stale' | 'held'

export function repStatus(doc: NumberDoc): RepStatus {
  const picks = doc.rep?.picks ?? []
  const live = livePicks(doc)
  if (live.length < picks.length) return 'stale'
  if (live.length === 0) return 'open'
  return doc.rep?.confirmed ? 'confirmed' : 'held'
}

/** 状態の表示。幅が変わらないよう 4 文字に揃える */
export const REP_STATUS_LABEL: Record<RepStatus, string> = {
  confirmed: '代表確定',
  open: '代表未確',
  held: '代表未確',
  stale: '要再確認',
}

/**
 * 送る前の操作を手元の文書に当てる (待たせない UI: 押した瞬間に画面へ出す)。
 * サーバが返す文書と同じ形になるのは rep / rating / slots / image の中身だけで、
 * derived (rankey など) や updatedAt は保存の返事で置き換わる。
 */
export function applyOpLocally(doc: NumberDoc, op: PatchOp): NumberDoc {
  switch (op.op) {
    case 'rep':
      return { ...doc, rep: { picks: op.picks, confirmed: op.confirmed } }
    case 'rating': {
      const others = (doc.ratings ?? []).filter(
        (rating) => !sameValue(rating, { k: op.k, w: op.w })
      )
      return {
        ...doc,
        ratings:
          op.v === null ? others : [...others, { k: op.k, w: op.w, v: op.v }],
      }
    }
    case 'slots':
      return { ...doc, slots: op.slots }
    case 'image': {
      const slot = doc.slots?.[op.slot]
      if (!slot) return doc
      const next = op.tag
        ? { ...slot, tagImages: { ...slot.tagImages, [op.tag]: op.imageUrl } }
        : { ...slot, imageUrl: op.imageUrl }
      return { ...doc, slots: { ...doc.slots, [op.slot]: next } }
    }
  }
}
