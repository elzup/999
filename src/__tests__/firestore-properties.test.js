// 不変条件を総当たりで確かめる (property-based)。手で選んだ fixture は «たまたま通る形» を選んでしまう

import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { withDerived } from '../firestore/derived.js'
import { validateNumberDoc } from '../firestore/number-doc.js'

const kana = fc.constantFrom(
  'こい',
  'こいん',
  'まつ',
  'ろっし',
  'しゅろ',
  'たま'
)
const num3 = fc
  .integer({ min: 0, max: 999 })
  .map((n) => String(n).padStart(3, '0'))

describe('firestore invariants (property-based)', () => {
  it('P4: validateNumberDoc returns an error rather than throwing, for any input', () => {
    fc.assert(
      fc.property(fc.anything(), (value) => {
        const result = validateNumberDoc('051', value)
        expect(typeof result).toBe('object')
        expect(result.ok === true || typeof result.error === 'string').toBe(
          true
        )
      }),
      { numRuns: 500 }
    )
  })

  it('P4: it also survives well-shaped documents with junk in the arrays', () => {
    const junk = fc.record({
      num: fc.constant('051'),
      source: fc.constantFrom('sheet', 'app', 'console'),
      slots: fc.constant({}),
      rep: fc.oneof(
        fc.anything(),
        fc.record({ picks: fc.array(fc.anything()) })
      ),
      ratings: fc.array(fc.anything(), { maxLength: 4 }),
    })

    fc.assert(
      fc.property(junk, (doc) => {
        expect(() => validateNumberDoc('051', doc)).not.toThrow()
      }),
      { numRuns: 300 }
    )
  })

  it('P3: derived is a pure function of num and slots', () => {
    fc.assert(
      fc.property(num3, kana, (num, k) => {
        const doc = {
          num,
          slots: { wh1: { word: 'X', kana: k, imageUrl: '' } },
        }

        expect(withDerived(doc).derived).toEqual(
          withDerived({ ...doc }).derived
        )
        // 呼び出し元が渡した derived は必ず捨てる
        expect(
          withDerived({ ...doc, derived: { ptBySlot: { wh1: 999 } } }).derived
        ).toEqual(withDerived(doc).derived)
      }),
      { numRuns: 200 }
    )
  })
})
