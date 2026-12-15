import {
  DOUBLE_DIGIT,
  LONG_DIGIT,
  kataToHira,
  normalizeDakuten,
  normalizeSmallVowel,
} from './table.js'
import { encode } from './encoder.js'

const isTwoChar = (kana) => [...kana].length === 2

/**
 * かな2文字の読み一覧。
 *   youon = 拗音・外来音 (ちゃ=58, ふぁ=28 …) / long = 長音 (かー=98, いー=11 …)
 */
export const TWO_CHAR_YOMI = [
  ...Object.entries(DOUBLE_DIGIT)
    .filter(([kana]) => isTwoChar(kana))
    .map(([kana, digits]) => ({ kana, digits, kind: 'youon' })),
  ...Object.entries(LONG_DIGIT)
    .filter(([kana]) => isTwoChar(kana))
    .map(([kana, digits]) => ({ kana, digits, kind: 'long' })),
]

const TWO_CHAR_KEYS = new Set(TWO_CHAR_YOMI.map((y) => y.kana))

/**
 * encode が返すトークンのかな → 表のキー。表に無ければ null。
 * encoder の lookup と同じ順で正規化を辿る (生 → 濁点畳み込み → ひらがな化 → 小書き母音)。
 * 順序を変えると じゃ (68) が ちゃ (58) に潰れるなど、意味が変わる。
 */
export function toYomiKey(token) {
  const hira = [...token].map(kataToHira).join('')
  const variants = [
    token,
    normalizeDakuten(token),
    hira,
    normalizeDakuten(hira),
    normalizeSmallVowel(normalizeDakuten(hira)),
  ]
  return variants.find((v) => TWO_CHAR_KEYS.has(v)) ?? null
}

// 長音を母音でつづった語 (かあ = かー) を長音の読みに数えるための、清音の段。
// 濁点は先に畳むので清音だけでよい。や行・わ行の空きは «・» で埋めて «位置 % 5 = 段» を保つ
const VOWELS = 'あいうえお'
const GOJUON =
  'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもや・ゆ・よらりるれろわ・・・を'

const plainOf = (kana) =>
  normalizeSmallVowel(normalizeDakuten([...kana].map(kataToHira).join('')))

function vowelOf(ch) {
  const at = GOJUON.indexOf(ch)
  return at < 0 || ch === '・' ? null : VOWELS[at % VOWELS.length]
}

/**
 * 隣り合う 1 字ずつのトークン «頭 + 頭の段の母音» を長音の読みのキーにする (か + あ → かー)。
 * 長音の表で同じ数字に読めるときだけ (こお = こー = 50 は数え、すう = 337 は すー = 37 と違うので数えない)。
 * 語のかなは長音を «ー» ではなく母音で書く (かー の語は読み «かあ» で登録される) ので、
 * これが無いと長音の読みがほとんど数えられない
 */
export function spelledLongKey(head, tail) {
  const h = plainOf(head.kana)
  if ([...h].length !== 1 || plainOf(tail.kana) !== vowelOf(h)) return null
  const key = toYomiKey(head.kana + 'ー')
  if (!key || LONG_DIGIT[key] !== String(head.value) + String(tail.value))
    return null
  return key
}

/**
 * 各2文字読みを実際に割り当てている「番号 × スロット」を集める。
 * 対象は本命語 (w1k) と対抗語 (w2k) のみ。予備語 (w1_2/w2_2) は編集途中の候補なので数えない。
 *
 * 番号だけでなく slot も残すのが要点。キーは濁点を畳んだ表キー (びょ → ひょ) なので、
 * 受け手がかなの部分一致でスロットを当て直すことはできない。番号だけ渡すと
 * 773 (本命 ななみん / 対抗 にゅさ) のように、読みを含まない語を出題してしまう。
 * @returns {Record<string, {num: string, slot: 'w1'|'w2'}[]>} かな → 割当先 (重複なし・番号昇順)
 */
export function buildYomiUse(entries) {
  const use = new Map(TWO_CHAR_YOMI.map((y) => [y.kana, new Map()]))

  for (const entry of entries) {
    for (const slot of ['w1', 'w2']) {
      const kana = entry[slot + 'k']
      if (!kana) continue
      let tokens
      try {
        tokens = encode(kana).tokens
      } catch {
        // 表に無いかなを含む語 (誤記・未整備) は数えない。check:errors 側の担当。
        continue
      }
      const hit = (key) =>
        use.get(key).set(entry.num + ':' + slot, { num: entry.num, slot })
      tokens.forEach((token, i) => {
        // 半指定 (チャ) は 2 字読みを 1 桁しか使っていないので、2 字読みの使用に数えない
        if (token.half) return
        const key = toYomiKey(token.kana)
        if (key) hit(key)
        const next = tokens[i + 1]
        const long = next && !next.half ? spelledLongKey(token, next) : null
        if (long) hit(long)
      })
    }
  }

  return Object.fromEntries(
    [...use].map(([kana, hits]) => [
      kana,
      [...hits.values()].sort(
        (a, b) => a.num.localeCompare(b.num) || a.slot.localeCompare(b.slot)
      ),
    ])
  )
}
