// 編集画面 (番号) の行と、保存で積む /db/ops の操作。純粋関数。
// 書きかけの 表記・よみ は下書きに持ち、«保存» (と画面を離れるとき) にまとめて積む。
// 代表・評価・タグ・印・側・移動・削除は押した瞬間に積む (保存キューが裏で送る)
import {
  issueAssignmentId,
  issueWordId,
  type DbOp,
  type PegCategory,
  type PegItem,
  type PegRole,
  type PegView,
} from './pegOps'

/** 書きかけ。保存済みの行は割り当ての ID、足した行は new: で始まる key */
export type Draft = { key: string; role: PegRole; text: string; kana: string }

export type EditRow = {
  key: string
  /** 保存済みの割り当て (足しただけの行は無い) */
  item?: PegItem
  role: PegRole
  text: string
  kana: string
  /** 保存していない (足しただけ) */
  isNew: boolean
  /** 保存済みの内容から書き換えた */
  isChanged: boolean
}

export const NEW_PREFIX = 'new:'

/** 表示する行 = 保存済みの割り当て (代表 → 評価の順) + 書きかけを重ねたもの + 足した行 */
export function editRows(
  items: PegItem[],
  drafts: Record<string, Draft>
): EditRow[] {
  const saved = items.map((item) => {
    const draft = drafts[item.id]
    const text = draft?.text ?? item.word.text
    const kana = draft?.kana ?? item.kana
    return {
      key: item.id,
      item,
      role: item.word.role,
      text,
      kana,
      isNew: false,
      isChanged: text !== item.word.text || kana !== item.kana,
    }
  })
  const added = Object.values(drafts)
    .filter((d) => d.key.startsWith(NEW_PREFIX))
    .map((d) => ({ ...d, isNew: true, isChanged: true }))
  return [...saved, ...added]
}

export function newDraft(role: PegRole, seq: number): Draft {
  return { key: `${NEW_PREFIX}${Date.now()}-${seq}`, role, text: '', kana: '' }
}

/**
 * 書きかけを保存する操作。表記の書き換えは word の書き換え (同じ word のまま。画像・タグは残る)、
 * よみは割り当ての書き換え、足した行は新しい word と割り当て (ID はここで出す)。
 * 語とよみが揃っていない行は送らずに残す (keep)
 */
export function saveOps(
  pegId: string,
  category: PegCategory,
  rows: EditRow[]
): { ops: DbOp[]; keep: Record<string, Draft> } {
  const ops: DbOp[] = []
  const keep: Record<string, Draft> = {}
  for (const row of rows) {
    if (!row.isChanged) continue
    const text = row.text.trim()
    const kana = row.kana.trim()
    const draft = {
      key: row.key,
      role: row.role,
      text: row.text,
      kana: row.kana,
    }
    if (!text || !kana) {
      // 足しただけで何も書いていない行は捨てる (残しても開くたびに空の行が出るだけ)
      if (row.text || row.kana || !row.isNew) keep[row.key] = draft
      continue
    }
    if (row.isNew) {
      ops.push({
        op: 'add',
        pegId,
        category,
        id: issueAssignmentId(),
        kana,
        newWord: {
          id: issueWordId(),
          text,
          role: row.role,
          work: null,
          marks: [],
        },
      })
      continue
    }
    const item = row.item
    if (!item) continue
    if (text !== item.word.text)
      ops.push({ op: 'word', wordId: item.word.id, text })
    if (kana !== item.kana) ops.push({ op: 'update', pegId, id: item.id, kana })
  }
  return { ops, keep }
}

/** 代表の順位を押す: 同じ順位なら外し、違えばその順位に入れる (押す = 確定) */
export function repPickIds(items: PegItem[], id: string, rank: number) {
  const picks = items
    .filter((i) => i.repRank)
    .sort((a, b) => (a.repRank ?? 0) - (b.repRank ?? 0))
    .map((i) => i.id)
  const rest = picks.filter((k) => k !== id)
  if (picks.indexOf(id) === rank - 1) return rest
  return [...rest.slice(0, rank - 1), id, ...rest.slice(rank - 1)]
}

export type RepState = 'open' | 'held' | 'confirmed'

/** 代表の状態。代表はあるのに未確定なのは、確定を別操作にしていた頃のデータ */
export function repStateOf(view: PegView): RepState {
  if (!view.items.some((i) => i.repRank)) return 'open'
  return view.repConfirmed ? 'confirmed' : 'held'
}

/**
 * 999 タブで語を押して入ったときの枠 (wh1・wm2、旧の w1・w2) → その行。
 * 枠は 人・物 ごとの順番なので、同じ側の n 番目の行にする
 */
export function focusKeyOf(rows: EditRow[], focus?: string) {
  if (!focus) return undefined
  // 割り当ての ID で指されたらその行。画像の画面 (CandidateTab) は置き場の位置 (wh1) で指すので、人・物の何番目かで引く
  const byId = rows.find((r) => r.key === focus)
  if (byId) return byId.key
  const legacy: Record<string, string> = { w1: 'wh1', w2: 'wm1' }
  const slot = legacy[focus] ?? focus
  const match = slot.match(/^w([hm])(\d+)$/)
  if (!match) return undefined
  const role: PegRole = match[1] === 'h' ? 'person' : 'object'
  return rows.filter((r) => r.role === role)[Number(match[2]) - 1]?.key
}

// 足した行と書きかけは、揃っていないと送らない。画面を離れても消さないよう端末に残す
const KEPT_PREFIX = 'pegDrafts999:'

export function loadKept(num: string): Record<string, Draft> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEPT_PREFIX + num) ?? 'null')
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  } catch {
    // 読めない (プライベートモード・壊れた値) なら戻す下書きが無いだけ
    return {}
  }
}

export function saveKept(num: string, drafts: Record<string, Draft>) {
  try {
    if (Object.keys(drafts).length)
      localStorage.setItem(KEPT_PREFIX + num, JSON.stringify(drafts))
    else localStorage.removeItem(KEPT_PREFIX + num)
  } catch {
    // 書けない環境では残せないだけ (送れる行の保存は別に済んでいる)
  }
}
