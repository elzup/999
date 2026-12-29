import { isLeapYear } from './weekday'

// 曜日の暗算の下ごしらえのドリル (D-0317)。どれも答えは 1 つで、10 問かエンドレスで出す

type Random = () => number

const pick = <T>(list: readonly T[], random: Random): T =>
  list[Math.floor(random() * list.length)]

// ─── うるう年 ○ / × ───
// 下 2 桁が 4 で割り切れるかは «十の位が奇数なら一の位 2・6、偶数なら 0・4・8» で決まる。
// 見た目で迷うのはその逆の組 (1910・1934 は平年、1912・1936 はうるう年) と、00 の年 (400 で割り切れるか)
const ODD_TENS = [1, 3, 5, 7, 9]
const EVEN_TENS = [0, 2, 4, 6, 8]
/** 年頭 (上 2 桁)。00 の年以外は 1500〜2499 */
const HEADS = [15, 16, 17, 18, 19, 20, 21, 22, 23, 24]
/** 00 の年は 1500〜2500 */
const CENTURY_HEADS = [...HEADS, 25]

type LeapKind = 'century' | 'odd26' | 'odd048' | 'even26' | 'even048'
const LEAP_KINDS: readonly LeapKind[] = [
  'century',
  'odd26',
  'odd048',
  'even26',
  'even048',
]

function tailOf(kind: Exclude<LeapKind, 'century'>, random: Random): number {
  const tens = pick(kind.startsWith('odd') ? ODD_TENS : EVEN_TENS, random)
  const units = pick(kind.endsWith('26') ? [2, 6] : [0, 4, 8], random)
  const tail = tens * 10 + units
  // 00 は «century» の組で出す (400 の決まりで見る年)
  return tail === 0 ? 4 : tail
}

/** 迷いやすい年を 1 つ。5 つの組を同じ割合で出す */
export function trickyLeapYear(random: Random = Math.random): number {
  const kind = pick(LEAP_KINDS, random)
  if (kind === 'century') return pick(CENTURY_HEADS, random) * 100
  return pick(HEADS, random) * 100 + tailOf(kind, random)
}

export const LEAP_CHOICES = ['○', '×']

/** 解説の 1 行目 (なぜそうなるか) */
export function leapReason(year: number): string {
  const tail = year % 100
  if (tail === 0) {
    return year % 400 === 0
      ? `${year} は 400 で割り切れる`
      : `${year} は 100 で割り切れて 400 で割り切れない`
  }
  const tens = Math.floor(tail / 10)
  const units = tail % 10
  const parity = tens % 2 === 0 ? '偶数' : '奇数'
  const by4 = tail % 4 === 0 ? '割り切れる' : '割り切れない'
  return `下 2 桁 ${String(tail).padStart(2, '0')} は 4 で${by4} (十の位 ${tens} が${parity}、一の位 ${units})`
}

export type LeapQuestion = { year: number; isLeap: boolean }

export const leapQuestionOf = (year: number): LeapQuestion => ({
  year,
  isLeap: isLeapYear(year),
})

// ─── 4 つの足し算 (mod 7) ───
// 年頭・年足・月のコード (0〜6) 3 つと、日 (1〜31) を足して 7 で割った余り

export type SumQuestion = { terms: [number, number, number, number] }

export function sumQuestion(random: Random = Math.random): SumQuestion {
  const code = () => Math.floor(random() * 7)
  const day = 1 + Math.floor(random() * 31)
  return { terms: [code(), code(), code(), day] }
}

export const sumOf = (q: SumQuestion) => q.terms.reduce((a, b) => a + b, 0)
export const sumAnswer = (q: SumQuestion) => sumOf(q) % 7
export const sumPrompt = (q: SumQuestion) => q.terms.join(' + ')

// ─── 7 の余り ───
// 日 (1〜31) を先に 7 で割っておくと曜日の足し算が楽になる。0〜7 は見れば分かるので 8 から出す
export const MOD7_MIN = 8
export const MOD7_MAX = 31

export type Mod7Question = { n: number }

export function mod7Question(random: Random = Math.random): Mod7Question {
  return {
    n: MOD7_MIN + Math.floor(random() * (MOD7_MAX - MOD7_MIN + 1)),
  }
}

export const mod7Answer = (q: Mod7Question) => q.n % 7

/** 解説の 1 行目: 23 = 7 × 3 + 2 */
export const mod7Formula = (q: Mod7Question) =>
  `${q.n} = 7 × ${Math.floor(q.n / 7)} + ${mod7Answer(q)}`
