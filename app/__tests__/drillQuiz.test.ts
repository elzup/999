import { describe, it, expect } from 'vitest'
import {
  MOD7_MAX,
  MOD7_MIN,
  leapQuestionOf,
  leapReason,
  mod7Answer,
  mod7Formula,
  mod7Question,
  sumAnswer,
  sumQuestion,
  trickyLeapYear,
} from '../lib/drillQuiz'
import { isLeapYear } from '../lib/weekday'

/** 決まった並びを返す乱数 (0 以上 1 未満を順に) */
const seq = (values: number[]) => {
  let i = 0
  return () => values[i++ % values.length]
}

describe('うるう年 ○× (D-0317)', () => {
  it('年は 1500〜2500 で、00 の年と «見た目で迷う» 下 2 桁だけを出す', () => {
    const tricky = new Set([
      // 十の位が奇数で 2・6 (うるう年) / 0・4・8 (平年)、偶数で 2・6 (平年) / 0・4・8 (うるう年)
      ...[1, 3, 5, 7, 9].flatMap((t) => [0, 2, 4, 6, 8].map((u) => t * 10 + u)),
      ...[0, 2, 4, 6, 8].flatMap((t) => [0, 2, 4, 6, 8].map((u) => t * 10 + u)),
    ])
    for (let i = 0; i < 2000; i++) {
      const year = trickyLeapYear()
      expect(year).toBeGreaterThanOrEqual(1500)
      expect(year).toBeLessThanOrEqual(2500)
      expect(tricky.has(year % 100)).toBe(true)
    }
  })

  it('00 の年は 400 の決まりで判定する', () => {
    // 最初の 0 で組 «century» を、次の値で年頭を選ぶ
    expect(trickyLeapYear(seq([0, 0.5]))).toBe(2000)
    expect(leapQuestionOf(1900).isLeap).toBe(false)
    expect(leapQuestionOf(2000).isLeap).toBe(true)
    expect(leapReason(1900)).toContain('400 で割り切れない')
  })

  it('答えは isLeapYear と同じ。理由の文は下 2 桁と十の位の偶奇を言う', () => {
    for (const year of [1912, 1934, 1936, 2010, 2024, 1966]) {
      expect(leapQuestionOf(year).isLeap).toBe(isLeapYear(year))
    }
    expect(leapReason(1936)).toBe(
      '下 2 桁 36 は 4 で割り切れる (十の位 3 が奇数、一の位 6)'
    )
    expect(leapReason(1904)).toContain('下 2 桁 04')
  })
})

describe('4 つの足し算 (mod 7)', () => {
  it('3 つは 0〜6、4 つ目は 1〜31 で、答えは合計を 7 で割った余り', () => {
    for (let i = 0; i < 500; i++) {
      const q = sumQuestion()
      const [a, b, c, d] = q.terms
      for (const code of [a, b, c]) {
        expect(code).toBeGreaterThanOrEqual(0)
        expect(code).toBeLessThanOrEqual(6)
      }
      expect(d).toBeGreaterThanOrEqual(1)
      expect(d).toBeLessThanOrEqual(31)
      expect(sumAnswer(q)).toBe((a + b + c + d) % 7)
    }
    expect(sumAnswer({ terms: [3, 5, 2, 27] })).toBe(2)
  })
})

describe('7 の余り', () => {
  it('8〜31 を出し、答えは 7 で割った余り', () => {
    const seen = new Set<number>()
    for (let i = 0; i < 2000; i++) {
      const q = mod7Question()
      expect(q.n).toBeGreaterThanOrEqual(MOD7_MIN)
      expect(q.n).toBeLessThanOrEqual(MOD7_MAX)
      expect(mod7Answer(q)).toBe(q.n % 7)
      seen.add(q.n)
    }
    expect(seen.size).toBe(MOD7_MAX - MOD7_MIN + 1)
  })

  it('乱数の端で 8 と 31', () => {
    expect(mod7Question(seq([0])).n).toBe(8)
    expect(mod7Question(seq([0.9999])).n).toBe(31)
  })

  it('解説の式', () => {
    expect(mod7Formula({ n: 23 })).toBe('23 = 7 × 3 + 2')
    expect(mod7Formula({ n: 28 })).toBe('28 = 7 × 4 + 0')
  })
})
