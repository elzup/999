import { describe, it, expect } from 'vitest'
import {
  candidateById,
  isConcept,
  labelsOf,
  leadOf,
  objectsOf,
  personsOf,
  workOf,
} from '../lib/choice'
import { item, viewOf } from './numberViewFixture'

const e = viewOf('079', [
  item('ナギ', 'なぎ', { repRank: 1 }),
  item('泣く', 'なく', { role: 'action' }),
  item('梨', 'なし', { role: 'object', work: 'g', wordMarks: ['u'] }),
])

describe('leadOf', () => {
  it('並びの先頭 (代表①) を返す', () => {
    expect(leadOf(e)?.word.text).toBe('ナギ')
  })

  it('割り当てが無ければ null', () => {
    expect(leadOf(viewOf('079', []))).toBeNull()
  })
})

describe('personsOf / objectsOf', () => {
  it('役で分ける。動作は人にも物にも入らない', () => {
    expect(personsOf(e).map((c) => c.word.text)).toEqual(['ナギ'])
    expect(objectsOf(e).map((c) => c.word.text)).toEqual(['梨'])
  })
})

describe('candidateById', () => {
  it('割り当ての ID で引く。無い ID と null は null', () => {
    expect(candidateById(e, 'a_泣く')?.kana).toBe('なく')
    expect(candidateById(e, 'a_無い')).toBeNull()
    expect(candidateById(e, null)).toBeNull()
  })
})

describe('タグ・印の欄', () => {
  const pear = e.items[2]

  it('タグは work の code、印は word と割り当ての印をつなげた配列', () => {
    expect(workOf(pear)).toBe('g')
    expect(workOf(e.items[0])).toBeNull()
    expect(labelsOf({ ...pear, marks: ['x'] })).toEqual(['u', 'x'])
  })

  it('概念はタグ g の語', () => {
    expect(isConcept(pear)).toBe(true)
    expect(isConcept(e.items[0])).toBe(false)
  })
})
