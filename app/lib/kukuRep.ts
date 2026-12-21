import type { NumberEntry } from '../data/schema'
import type { ImageStoreState } from './imageStore'
import { readPart } from './kanaNotation'
import type { KukuItem } from './kukuQuiz'
import { pegFieldsOf } from './myMap'

// 九九の一覧の 1 行に出す «積の番号の代表» (D-0318, C-3)。
// kuku.json の yomi は作った時点の語で下の句 (積 XYZ の読み) を焼き込んでいて、代表を
// 選び直すとずれる (614 件中 48 件)。一覧は下の句をその場で代表のよみから読む。

export type KukuParts = { ab: string; c: string; prod: string }

/** "51x2=102" → AB / C / 積 */
export function kukuParts(item: KukuItem): KukuParts {
  const [ab, rest] = item.expr.split('x')
  const [c, prod] = rest.split('=')
  return { ab, c, prod }
}

/** 積の番号 (辞書のキー)。25×2 = 50 は 050 */
export const productNum = (item: KukuItem) =>
  kukuParts(item).prod.padStart(3, '0')

/** 下の句 = yomi から上の句 (左辺の読み prob) を除いた残り */
export const bakedLower = (item: KukuItem) => item.yomi.slice(item.prob.length)

/** 積の番号の百の位 (代表を読む単位)。描くたびに作り直さないよう呼び出し側で 1 回だけ作る */
export const kukuHundreds = (items: readonly KukuItem[]): number[] =>
  [...new Set(items.map((item) => Number(productNum(item)[0])))].sort(
    (a, b) => a - b
  )

export type KukuRep = {
  num: string
  entry: NumberEntry | null
  /** 代表の語 (タグ込み)。表示は nameOf で、絵の #g の枠は wordImage がタグで決める */
  word: string
  img?: string
  /** 今の代表から読んだ下の句。代表が無ければ焼き込みのまま */
  lower: string
  /** kuku.json に焼き込まれた下の句 (歌詞・スライドはまだこちら) */
  baked: string
  isDrift: boolean
}

export function kukuRepOf(
  item: KukuItem,
  byNum: ReadonlyMap<string, NumberEntry>,
  overrides: Readonly<Record<string, string>>,
  images?: ImageStoreState
): KukuRep {
  const peg = pegFieldsOf(productNum(item), byNum, overrides, images)
  const baked = bakedLower(item)
  const live = peg.kana ? readPart(peg.kana) : ''
  return {
    num: peg.num,
    entry: peg.entry,
    word: peg.word ?? '',
    img: peg.img,
    lower: live || baked,
    baked,
    isDrift: live !== '' && live !== baked,
  }
}
