// 合意した ER (.metarc/er/er-agreed.md) の固定の表。ここは «表の中身の初期値» で、DB には表として書く。
//
// ER からの補いは 2 つ:
//   - pegs は space (dec / hex / card) を持つ。数字の «10» と FF の «10»、FF の «CA» とクラブの A が
//     同じキーになるため、キーだけでは peg を一意に決められない
//   - archive カテゴリ: 10 月を 001〜031 に移したので、1001〜1031 の割り当てはどの画面にも出ない。
//     割り当ては (peg, category) を参照するので、消さずに残すための置き場が要る
import { allDateKeys } from '../date-keys.js'

const pad = (n, width) => String(n).padStart(width, '0')
const range = (from, to, width) =>
  Array.from({ length: to - from + 1 }, (_, i) => pad(from + i, width))

export const SUITS = ['S', 'H', 'C', 'D']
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

/** 時刻 (12 時間制) の hhmm。10 時台は 000〜059 の peg を使う */
const timeKeys = () =>
  [...Array.from({ length: 12 }, (_, i) => i + 1)].flatMap((h) =>
    range(0, 59, 2).map((mm) => (h === 10 ? `0${mm}` : `${h}${mm}`))
  )

/** 日付の mmdd。10 月は 001〜031 の peg を使う */
const dateKeys = () =>
  allDateKeys().map((k) =>
    k.length === 4 && k.startsWith('10') ? `0${k.slice(2)}` : k
  )

const OCTOBER_4 = range(1001, 1031, 4)

export const CATEGORIES = Object.freeze([
  { code: 'number', label: '番号', space: 'dec', keys: range(0, 999, 3) },
  { code: 'date', label: '日付', space: 'dec', keys: dateKeys() },
  { code: 'time', label: '時刻', space: 'dec', keys: timeKeys() },
  {
    code: 'hex',
    label: 'FF',
    space: 'hex',
    keys: range(0, 255, 1).map((n) =>
      pad(Number(n).toString(16).toUpperCase(), 2)
    ),
  },
  {
    code: 'card',
    label: 'トランプ',
    space: 'card',
    keys: SUITS.flatMap((s) => RANKS.map((r) => s + r)),
  },
  { code: 'archive', label: '保管', space: 'dec', keys: OCTOBER_4 },
])

export const ROLES = Object.freeze([
  { code: 'person', label: '人' },
  { code: 'action', label: '行動' },
  { code: 'object', label: '物' },
])

// 行動はどのカテゴリにも置ける。番号の動詞 (乗る など) をカードと同じ word にし、役を行動にするため (QA-0208 の b)。
// 番号・日付の画面は人と物の 2 つの側しか無いので、行動の word は物の側に並ぶ (to-legacy.js の linksOf)
const PAO = ['person', 'action', 'object']
export const CATEGORY_ROLES = Object.freeze(
  CATEGORIES.flatMap(({ code }) =>
    PAO.map((role) => ({ category: code, role }))
  )
)

export const MARKS = Object.freeze([
  { code: 'j', label: '熟語', target: 'word' },
  { code: 'u', label: '愛称', target: 'word' },
  { code: 'f', label: 'お気に入り', target: 'word' },
  { code: 'x', label: '語呂強引', target: 'assignment' },
  { code: 'r', label: '連想', target: 'assignment' },
])

export const pegIdOf = (space, key) => `${space}:${key}`

/** 全 peg と所属カテゴリ (定義から決まる) */
export function allPegs() {
  const byId = CATEGORIES.reduce((acc, c) => {
    for (const key of c.keys) {
      const id = pegIdOf(c.space, key)
      const prev = acc.get(id) ?? { id, space: c.space, key, categories: [] }
      acc.set(id, { ...prev, categories: [...prev.categories, c.code] })
    }
    return acc
  }, new Map())
  return [...byId.values()]
}
