// 代表語 (representative) 選択の永続化。各番号 000-999 について、代表を
// 候補(人 wh1-3 / 物 wm1-3)から順序付き最大2枠(①②)で記録する。
// 既定は [wh1(人トップ), wm1(物トップ)] だが、wh1+wh2 のような同種ペアも選べる。
//
// 保存はスロット位置(wh1等)ではなく「読み+語」の値で持つ(picks)。原本(words.tsv)
// の候補が並び替わっても代表はズレず、語そのものが消えた/変わった時だけ stale として
// 再確認を促す(黙って別語にすり替わらない)。
//
// さらに候補語 1 件ずつに主観評価 (-1/0/+1/+2) を持つ(scores)。scorer.js の機械スコア
// (pt) とは別軸で、「人間から見てこの語呂はアリか」を記録する。未評価(null)と 0(普通)
// は別状態として扱う。picks と同じく値(読み+語)で保存するので並び替えに強い。
//   word-rep.json:
//   { version:2,
//     rep:    { "051": { picks:[{k:"こい",w:"鯉"},{k:"らび",w:"ラビ#lom"}],
//                        confirmed:true } },
//     scores: { "051": [{k:"こい",w:"鯉",v:2},{k:"こいぬ",w:"子犬",v:-1}] } }

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadManifest, readJson, writeJson } from './images/store.js'
import { rankey } from './rankey.js'
import { scoreWithLabel } from './scorer.js'

const srcDir = dirname(fileURLToPath(import.meta.url))
const dataDir = join(srcDir, 'data')
const privateDir = join(srcDir, '..', 'private')
const wordsPath = join(dataDir, 'words.tsv')

// 代表語と主観評価は «読み + 語» の組なので、辞書そのものと同じ私的データ。
// このリポジトリは public なので src/data/ に置くとコミットで公開されてしまう
// (実際に 2026-08-31 まで追跡されていた)。gitignore 済みの private/ に置く。
export const REP_PATH = join(privateDir, 'word-rep.json')

// 表示順(人→物でグループ) / 既定の代表優先順(人トップ→物トップ→2番手…)
export const SLOT_ORDER = ['wh1', 'wh2', 'wh3', 'wm1', 'wm2', 'wm3']
export const DEFAULT_PRIORITY = ['wh1', 'wm1', 'wh2', 'wm2', 'wh3', 'wm3']
// 画像 manifest は 1・2 番手を旧スロットで保存(w1=人1, w1_2=人2, w2=物1, w2_2=物2)。3 番手は wh3 / wm3
const SLOT_IMG = {
  wh1: 'w1',
  wh2: 'w1_2',
  wh3: 'wh3',
  wm1: 'w2',
  wm2: 'w2_2',
  wm3: 'wm3',
}
const MAX_REP = 2

// 主観評価の許容値。未評価は null(キー自体を持たない)で、0(普通)とは区別する。
export const RATINGS = [-1, 0, 1, 2]
export const STORE_VERSION = 2

const slotKind = (slot) => (slot.startsWith('wh') ? 'hito' : 'mono')
const slotRank = (slot) => Number(slot.slice(2))

export function loadRep() {
  const store = readJson(REP_PATH, {})
  return { version: STORE_VERSION, rep: {}, scores: {}, ...store }
}

export function loadWordsTsv() {
  const text = readFileSync(wordsPath, 'utf-8')
  const lines = text.split('\n').filter((l) => l.trim() !== '')
  const header = lines[0].split('\t')
  return lines.slice(1).map((line) => {
    const cols = line.split('\t')
    const e = {}
    header.forEach((k, i) => {
      e[k] = cols[i]?.trim() || ''
    })
    return e
  })
}

/** 読みが埋まっている候補スロットを表示順で返す */
export function availableSlots(word) {
  return SLOT_ORDER.filter((s) => word[`${s}k`])
}

/** 未設定時の既定代表順: 優先順に存在する先頭2つ */
export function defaultOrder(word) {
  return DEFAULT_PRIORITY.filter((s) => word[`${s}k`]).slice(0, MAX_REP)
}

/** 候補がちょうど1つの場合だけ、選択余地がないので自動確定する。 */
export function isAutoConfirmed(word) {
  return availableSlots(word).length === 1
}

/** 候補の表示情報(語・読み・スコア・rankey・画像URL) */
function slotView(word, slot, imagesForNum) {
  const w = word[slot] || ''
  const k = word[`${slot}k`] || ''
  if (!k) return null
  const imgSlot = SLOT_IMG[slot]
  return {
    slot,
    kind: slotKind(slot),
    rank: slotRank(slot),
    word: w,
    k,
    score: scoreWithLabel(k, w).score,
    rk: rankey(k, word.num, w), // 3桁の内訳。色付きで表示する
    img: (imgSlot && imagesForNum?.[imgSlot]?.url) || null,
  }
}

/** picks(値) を現在の候補スロットに解決する。マッチしないものは stale。*/
function resolvePicks(word, picks) {
  const avail = availableSlots(word)
  const order = []
  const stale = []
  const used = new Set()
  for (const p of picks || []) {
    const slot = avail.find(
      (s) =>
        !used.has(s) && word[`${s}k`] === p.k && (word[s] || '') === (p.w || '')
    )
    if (slot) {
      used.add(slot)
      order.push(slot)
    } else {
      stale.push(p)
    }
  }
  return { order: order.slice(0, MAX_REP), stale }
}

/** entry(picks) or 既定 から代表順と stale を得る (gen とも共有) */
export function resolveOrder(word, entry) {
  if (entry && Array.isArray(entry.picks))
    return resolvePicks(word, entry.picks)
  return { order: defaultOrder(word), stale: [] }
}

/** order(スロット配列) を picks(値) に変換して保存形へ */
function orderToPicks(word, order) {
  const seen = new Set()
  return (order || [])
    .filter((s) => word[`${s}k`] && !seen.has(s) && (seen.add(s), true))
    .slice(0, MAX_REP)
    .map((s) => ({ k: word[`${s}k`], w: word[s] || '' }))
}
