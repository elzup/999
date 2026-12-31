// トランプ (♠♥♣♦ × A〜K) に名前を当てる規則。決めたのは D-0243 / D-0245 / D-0246 / D-0247。
// アプリ (カードの編集画面の格・読みの ⚠) と tier-score の skill が同じこのファイルを読む
//
// - 1 拍目がランク、2 拍目がスート。拍は拗音 (てぃ) を 1 拍に数える
// - 1 拍目と 2 拍目のあいだの ー・っ は読まない。999 の 抜 (ー)・抜促 (っ) と同じ型
// - 2 拍目の後ろは余り。999 の 余ン (ん・ー が 1 つ)・余・余多 と同じ型
// - 999 と同じ性質の型は、999 の id・格記号・順位をそのまま使う。トランプだけの型 (直・副・濁) は
//   その上に置く (副・濁 の位置は仮。規則決めの artifact の T-5)

export const RANKS = [
  'A',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'J',
  'Q',
  'K',
]
export const SUITS = ['S', 'H', 'C', 'D']
const SUIT_MARK = { S: '♠', H: '♥', C: '♣', D: '♦' }

/** @typedef {{ main: string[], sub: string[], bad?: string[], badRanks?: string[] }} Reading */

/**
 * ランク。2〜10 は 999 の 1 桁の読み (主・副とも) とその濁音で、999 と同じ。
 * A は HEX の A と揃えて あ を主、今の語に多い え を副 (D-0243)。え (6)・あ (8) は 999 では bad の読みで、
 * トランプの数字には使わないので A とぶつからない (D-0246)
 * @type {Record<string, Reading>}
 */
const RANK_READ = {
  A: { main: ['あ'], sub: ['え'] },
  2: { main: ['に', 'ふ', 'ぶ', 'ぷ'], sub: [] },
  3: { main: ['さ', 'み', 'ざ'], sub: [] },
  4: { main: ['し', 'よ', 'じ'], sub: [] },
  5: { main: ['こ', 'ら', 'ご'], sub: [] },
  6: { main: ['ろ', 'る'], sub: [] },
  7: { main: ['な', 'う'], sub: [] },
  8: { main: ['は', 'や', 'ば', 'ぱ'], sub: [] },
  9: { main: ['き', 'く', 'ぎ', 'ぐ'], sub: [] },
  10: { main: ['と', 'ど'], sub: [] },
  J: { main: ['り'], sub: [] },
  Q: { main: ['て', 'で', 'てぃ'], sub: [] },
  K: { main: ['け', 'げ'], sub: [] },
}
/**
 * スート。core ♠ す・♥ は・♣ く・♦ た、副 ♠ さ・♥ ふ・♣ か・♦ つ (D-0245)。イ段は読まない。
 * K♣ の き・ぎ だけを bad として読む (ケーキ = けき、D-0356・D-0357)。濁音・半濁音は main に置き
 * 濁 の型で下げる。ゔぁ は ♥ に入れない (エヴァ は えば と読む、D-0339)
 * @type {Record<string, Reading>}
 */
const SUIT_READ = {
  S: { main: ['す', 'ず'], sub: ['さ', 'ざ'] },
  H: { main: ['は', 'ば', 'ぱ'], sub: ['ふ', 'ぶ', 'ぷ'] },
  // き は K♣ (ケーキ) だけ。ほかのランクでは読まない (D-0356)
  C: {
    main: ['く', 'ぐ'],
    sub: ['か', 'が'],
    bad: ['き', 'ぎ'],
    badRanks: ['K'],
  },
  D: { main: ['た', 'だ'], sub: ['つ', 'づ'] },
}

// --- 型 ---------------------------------------------------------------------
/** @typedef {{ id: string, short: string, desc: string, colorAt: number }} Pattern */

/**
 * トランプだけの型。999 の型より上に置く (D-0247) ので、色の位置 (999 の順位の目盛り) は
 * 999 の 直 (1) と 拗 (3) のあいだに並べる
 * @type {Pattern[]}
 */
const CARD_ONLY = [
  {
    id: 'cardStraight',
    short: '直',
    desc: 'ランク・スートとも主の清音で、2 拍ちょうど',
    colorAt: 1,
  },
  {
    id: 'cardSub',
    short: '副',
    desc: 'ランクかスートを副の読みで読む (A の え、♠ さ・♥ ふ・♣ か・♦ つ)',
    colorAt: 1.5,
  },
  {
    id: 'cardVoiced',
    short: '濁',
    desc: 'ランクかスートを濁音・半濁音で読む',
    colorAt: 2,
  },
  {
    id: 'cardBad',
    short: 'bad',
    desc: 'スートを bad の読みで読む (K♣ の き だけ)',
    colorAt: 2.5,
  },
]
/**
 * 999 と同じ型。良い順・格記号・順位は 999 のまま (scripts/worst-rank.mjs の ORDER / PATTERN_SHORT。
 * 食い違えば app/__tests__/cardRules.test.ts が落ちる)。説明だけトランプの言い方にする
 * @type {Pattern[]}
 */
const SHARED = [
  {
    id: 'youon',
    short: '拗',
    desc: 'ランクかスートを拗音・外来音で読む (てぃ)',
    colorAt: 3,
  },
  {
    id: 'restSoft',
    short: '余ン',
    desc: '2 拍の後ろに ん か ー が 1 つ',
    colorAt: 10,
  },
  { id: 'rest1', short: '余', desc: '2 拍の後ろに 1 拍余る', colorAt: 12 },
  {
    id: 'omitSokuon',
    short: '抜促',
    desc: '1 拍目と 2 拍目のあいだの っ を読まない',
    colorAt: 13,
  },
  {
    id: 'rest2',
    short: '余多',
    desc: '2 拍の後ろに 2 拍以上余る',
    colorAt: 14,
  },
  {
    id: 'omit',
    short: '抜',
    desc: '1 拍目と 2 拍目のあいだの ー を読まない',
    colorAt: 19,
  },
]

/** 良い順 */
export const CARD_PATTERNS = [...CARD_ONLY, ...SHARED]
const POS = new Map(CARD_PATTERNS.map((p, i) => [p.id, i]))
const BY_ID = new Map(CARD_PATTERNS.map((p) => [p.id, p]))
/** @param {string | undefined} id */
export const cardShort = (id) => (id ? (BY_ID.get(id)?.short ?? id) : '-')
/** @param {string | undefined} id */
export const cardDesc = (id) => (id ? (BY_ID.get(id)?.desc ?? id) : '-')
/** 格のバッジの色の位置 (999 の順位の目盛り 1〜20)。@param {string | undefined} id */
export const cardColorAt = (id) => (id ? (BY_ID.get(id)?.colorAt ?? 1) : 1)
/** @param {string} key 札の記号 (SA, D10 など) */
export const cardLabel = (key) =>
  `${SUIT_MARK[key[0]] ?? key[0]}${key.slice(1)}`

// --- 判定 -------------------------------------------------------------------
const SMALL = new Set([...'ゃゅょぁぃぅぇぉゎ'])
const SKIPPABLE = new Set(['ー', 'っ'])
const VOICED = /[がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽゔ]/

/** 拍に分ける。ー・っ・ん も 1 拍、小さいかなは前と合わせて 1 拍。@param {string} kana */
const moraList = (kana) =>
  [...kana].reduce(
    (acc, ch) =>
      SMALL.has(ch) && acc.length
        ? [...acc.slice(0, -1), acc.at(-1) + ch]
        : [...acc, ch],
    /** @type {string[]} */ ([])
  )

/**
 * @param {Record<string, Reading>} table
 * @param {string} mora
 * @returns {[string, Reading] | undefined}
 */
const readsAs = (table, mora) =>
  Object.entries(table).find(
    ([, r]) =>
      r.main.includes(mora) ||
      r.sub.includes(mora) ||
      Boolean(r.bad?.includes(mora))
  )

/**
 * @typedef {object} CardGrade
 * @property {string} key 読んだ札 (SA, D10 など)
 * @property {string} kana
 * @property {string} head 1 拍目・2 拍目 (切り出し)
 * @property {string[]} ids 当たる型 (良い順)
 * @property {number} worst 一番悪い型の位置
 * @property {number} rest 余りの拍数
 */

/**
 * ひらがなの読みから札と型を出す。ランクかスートに読めなければ null
 * @param {string} kana
 * @returns {CardGrade | null}
 */
export function cardOf(kana) {
  const ms = moraList(kana)
  const i1 = ms.findIndex((m) => !SKIPPABLE.has(m))
  const i2 = ms.findIndex((m, i) => i > i1 && !SKIPPABLE.has(m))
  if (i1 < 0 || i2 < 0) return null
  const [m1, m2] = [ms[i1], ms[i2]]
  const rank = readsAs(RANK_READ, m1)
  const suit = readsAs(SUIT_READ, m2)
  if (!rank || !suit) return null
  if (
    suit[1].bad?.includes(m2) &&
    suit[1].badRanks &&
    !suit[1].badRanks.includes(rank[0])
  )
    return null
  const between = ms.slice(i1 + 1, i2)
  const rest = ms.slice(i2 + 1)
  const hits = new Set(['cardStraight'])
  if (rank[1].sub.includes(m1) || suit[1].sub.includes(m2)) hits.add('cardSub')
  if (VOICED.test(m1 + m2)) hits.add('cardVoiced')
  if (suit[1].bad?.includes(m2)) hits.add('cardBad')
  if (m1.length > 1 || m2.length > 1) hits.add('youon')
  if (between.includes('っ')) hits.add('omitSokuon')
  if (between.includes('ー')) hits.add('omit')
  if (rest.length === 1)
    hits.add(rest[0] === 'ん' || rest[0] === 'ー' ? 'restSoft' : 'rest1')
  if (rest.length >= 2) hits.add('rest2')
  const ids = CARD_PATTERNS.map((p) => p.id).filter((id) => hits.has(id))
  return {
    key: suit[0] + rank[0],
    kana,
    head: ms.slice(i1, i2 + 1).join(''),
    ids,
    worst: POS.get(/** @type {string} */ (ids.at(-1))) ?? 0,
    rest: rest.length,
  }
}

const tierMark = (/** @type {Reading} */ r, /** @type {string} */ m) =>
  (r.main.includes(m) ? 'A' : r.sub.includes(m) ? 'B' : 'C') +
  (m.length > 1 ? 'x' : '')
const restMark = (/** @type {string[]} */ rest) => {
  if (rest.length === 0) return ''
  if (rest.length >= 2) return '..'
  return rest[0] === 'ん' ? 'n' : rest[0] === 'ー' ? '-' : '.'
}

/**
 * カードの rankey «ランク スート|余り» を 999 の記号だけで書く (D-0365)。主 A・副 B・bad C、
 * 拗音は後ろに x、間の ー・っ を読まなければ !、余りは ん n・ー -・1 拍 .・2 拍以上 ..。
 * 999 と同じく、抜 と 抜促 は ! で書いて格で見分ける。濁 も書かず格のバッジで見る
 * @param {string} kana ひらがなの読み
 * @returns {string | null} 札に読めなければ null
 */
export function cardRankey(kana) {
  if (!cardOf(kana)) return null
  const ms = moraList(kana)
  const i1 = ms.findIndex((m) => !SKIPPABLE.has(m))
  const i2 = ms.findIndex((m, i) => i > i1 && !SKIPPABLE.has(m))
  const rank = /** @type {[string, Reading]} */ (readsAs(RANK_READ, ms[i1]))
  const suit = /** @type {[string, Reading]} */ (readsAs(SUIT_READ, ms[i2]))
  const omit = i2 - i1 > 1 ? '!' : ''
  return `${tierMark(rank[1], ms[i1])}${omit}${tierMark(suit[1], ms[i2])}|${restMark(ms.slice(i2 + 1))}`
}

/**
 * 良い方が負。一番悪い型 → 余りの拍数 → 読みの長さ
 * @param {CardGrade} a
 * @param {CardGrade} b
 */
export const cardBetter = (a, b) =>
  a.worst - b.worst ||
  a.rest - b.rest ||
  [...a.kana].length - [...b.kana].length
