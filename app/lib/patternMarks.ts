// rankey の中で、当たる型ごとにどの文字が効いているか。格バッジの A-3 (rankey の当たる所を塗る、D-0234) に使う。
// 記号の意味は src/rankey.js の冒頭、型の判定は worstRank.ts の grade
import type { Graded, PatternId } from './worstRank'

export type CharRange = readonly [from: number, to: number]

type MarkKind =
  | 'omit'
  | 'zero'
  | 'sokuon'
  | 'sokuon2'
  | 'cross'
  | 'half'
  | 'youon'
  | 'double'
  | 'single'
  | 'mix'
  | 'restSoft'
  | 'rest'

/** rankey の文字の範囲を記号の種類ごとに集める。本体 (| の前) と接尾 (| の後) で読み方が違う */
function marksOf(rk: string): Record<MarkKind, CharRange[]> {
  const out = {} as Record<MarkKind, CharRange[]>
  const add = (kind: MarkKind, from: number, to: number) => {
    out[kind] = [...(out[kind] ?? []), [from, to] as const]
  }
  const bar = rk.includes('|') ? rk.indexOf('|') : rk.length
  for (let i = 0; i < bar; i++) {
    const mark = rk[i]
    const next = rk[i + 1]
    // 2 文字で 1 つの印 (tw / ?x / ww) は 2 文字ぶん取り、次の文字を飛ばす
    const pair: MarkKind | null =
      mark === 't' && next === 'w'
        ? 'sokuon2'
        : next === 'x'
          ? 'youon'
          : mark === 'w' && next === 'w'
            ? 'double'
            : null
    if (pair) {
      add(pair, i, i + 2)
      i++
    } else if (mark === '!') add('omit', i, i + 1)
    else if (mark === '_') add('zero', i, i + 1)
    else if (mark === 't') add('sokuon', i, i + 1)
    else if (mark === 'v') add('cross', i, i + 1)
    else if (mark === 'h') add('half', i, i + 1)
    else add('single', i, i + 1)
  }
  for (let i = bar + 1; i < rk.length; i++) {
    const mark = rk[i]
    if (mark === 'v') add('cross', i, i + 1)
    else if (mark === 'm') add('mix', i, i + 1)
    else if (mark === 'n' || mark === '-') add('restSoft', i, i + 1)
    else if (mark === '.') add('rest', i, i + 1)
  }
  return out
}

/** 型 → rankey の中で塗る範囲。概念 (語の属性) は rankey に印が無いので塗らない */
export function patternRanges(
  g: Pick<Graded, 'rankey' | 'ids'>
): Partial<Record<PatternId, CharRange[]>> {
  const m = marksOf(g.rankey)
  const first = (list: CharRange[] = []) => list.slice(0, 1)
  // 番号の形でしか分かれない型 (00 直音 / ジ拗音 / 0 読み / 00 片省略) も、効いている記号は rankey にある
  const of: Record<PatternId, CharRange[] | undefined> = {
    double: m.double,
    zeroDouble: first(m.double),
    youon: m.youon,
    jiDouble: m.youon,
    sokuon: m.sokuon,
    sokuon2: m.sokuon2,
    zeroFill: m.zero,
    zeroXY: m.zero,
    zeroHalf: m.zero,
    zeroRead: first(m.single),
    regular3: m.single,
    restSoft: m.restSoft,
    mix: m.mix,
    rest1: m.rest,
    rest2: m.rest,
    omitSokuon: m.omit,
    omit: m.omit,
    halfOverflow: m.cross,
    half: m.half,
    concept: [],
  }
  return Object.fromEntries(g.ids.map((id) => [id, of[id] ?? []]))
}

/**
 * rankey の文字ごとに、どの型の印か (塗らない文字は null)。
 * ids は良い順なので、同じ文字に複数の型が当たるときは後 (悪い方) が残る
 */
export function charOwners(
  g: Pick<Graded, 'rankey' | 'ids'>
): (PatternId | null)[] {
  const ranges = patternRanges(g)
  return [...g.rankey].map((_, i) =>
    g.ids.reduce<PatternId | null>(
      (owner, id) =>
        (ranges[id] ?? []).some(([from, to]) => i >= from && i < to)
          ? id
          : owner,
      null
    )
  )
}
