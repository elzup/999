// 画像の対象 (console の state.targets) の番号の分に、DB の最新の語を重ねる。
//
// state は nr deploy のときに手元の words.tsv から焼いた写しなので、アプリで足した・直した語は
// «DB → シート → nr sync → nr deploy» を全部通るまで画像の候補タブに出てこなかった。
// /app/data が DB の語を重ねているのと同じく、/console/state でも DB を正本にする。
// 日付は DB の写し (snapshots/dates) から作る。カードは焼いた写しのまま使う。
//
// Function からも読む (functions/lib/images に写す)。fs に頼らないこと。

import { IMAGE_KINDS, buildTargets } from './targets.js'

const WORD_KEYS = ['wh1', 'wh2', 'wh3', 'wm1', 'wm2', 'wm3']
/** 4 つ目以降の枠 (wh4 / wm4 …。D-0264) */
const EXTRA_KEY = /^w[hm][1-9]\d*$/

/** 番号文書 (numbers/{num}) を words.tsv の 1 行と同じ形 ({num, wh1, wh1k, …}) にする */
export function wordRowOf(num, doc) {
  const slots = doc?.slots ?? {}
  const keys = [
    ...WORD_KEYS,
    ...Object.keys(slots).filter(
      (key) => EXTRA_KEY.test(key) && !WORD_KEYS.includes(key)
    ),
  ]
  return Object.fromEntries([
    ['num', num],
    ...keys.flatMap((key) => [
      [key, slots[key]?.word ?? ''],
      [`${key}k`, slots[key]?.kana ?? ''],
    ]),
  ])
}

/**
 * 焼いた対象のうち kind ('num' / 'date') の分を DB の文書から作り直す。
 * DB に無い ID (読めなかった等) は焼いた対象を残す
 */
function liveTargetsOf(kind, baked, docs) {
  const rows = Object.entries(docs).map(([num, doc]) => wordRowOf(num, doc))
  const live = new Map(
    buildTargets(kind === 'date' ? { dates: rows } : { words: rows }).map(
      (target) => [target.id, target]
    )
  )
  const bakedOfKind = baked.filter((t) => t.kind === kind)
  const ids = [
    ...new Set([...bakedOfKind.map((t) => t.id), ...live.keys()]),
  ].sort()
  return ids.flatMap((id) => {
    if (live.has(id)) return [live.get(id)]
    // DB に文書はあるが語が 1 つも無い ID は対象から外す (語を全部消した)
    if (id in docs) return []
    return bakedOfKind.filter((t) => t.id === id)
  })
}

/**
 * 焼いた state の番号 (と日付) の対象を、DB の文書から作り直した対象に置き換える。
 * 日付は配信データと同じく DB の写し (snapshots/dates) が正本になり、焼いた写しには
 * 日付が 1 件も無い (words.tsv の日付をやめた)。dateDocs を渡さなければ焼いた日付のまま。
 * 並びは番号 → 日付 → カードのまま
 * @param {{ targets: Array<{ id: string, kind: string }> }} state
 * @param {Record<string, { slots?: Record<string, { word?: string, kana?: string }> }>} docs
 * @param {Record<string, { slots?: Record<string, { word?: string, kana?: string }> }> | null} [dateDocs]
 */
export function withLiveNumberTargets(state, docs, dateDocs = null) {
  const baked = state.targets ?? []
  const dateTargets = dateDocs
    ? liveTargetsOf('date', baked, dateDocs)
    : baked.filter((t) => t.kind === 'date')
  return {
    ...state,
    kinds: state.kinds ?? IMAGE_KINDS,
    targets: [
      ...liveTargetsOf('num', baked, docs),
      ...dateTargets,
      ...baked.filter((t) => t.kind === 'card'),
    ],
  }
}
