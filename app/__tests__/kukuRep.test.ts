import { describe, it, expect } from 'vitest'
import type { KukuItem } from '../lib/kukuQuiz'
import { bakedLower, kukuParts, kukuRepOf, productNum } from '../lib/kukuRep'
import { item as pegItem, viewOf } from './numberViewFixture'

const item = (expr: string, yomi: string, prob: string): KukuItem => ({
  tier: 'easy',
  expr,
  label: 'Ji·G0',
  yomi,
  prob,
})

const i102 = item('51x2=102', 'こいんにとに', 'こいんに')

describe('九九の式と下の句', () => {
  it('式を AB / C / 積 に分け、積は 3 桁の番号にする', () => {
    expect(kukuParts(i102)).toEqual({ ab: '51', c: '2', prod: '102' })
    expect(productNum(item('25x2=050', 'ふぃんにこ', 'ふぃんに'))).toBe('050')
  })

  it('下の句は yomi から上の句 (prob) を除いた残り', () => {
    expect(bakedLower(i102)).toBe('とに')
  })
})

describe('kukuRepOf (積の番号の代表から下の句を読む)', () => {
  const tony = pegItem('トニースターク', 'とに+ーす', {
    work: 'mcu',
    imageUrl: 'img-tony',
  })
  const tobu = pegItem('飛びば', 'とぶ')
  const byNum = new Map([['102', viewOf('102', [tony, tobu])]])

  it('代表が焼き込みと同じ読みなら印を付けない (語尾の + 以降は読まない)', () => {
    const rep = kukuRepOf(i102, byNum)
    expect(rep.lower).toBe('とに')
    expect(rep.isDrift).toBe(false)
    expect(rep.word).toBe('トニースターク')
    expect(rep.img).toBe('img-tony')
  })

  it('代表を選び直して読みが変わったら、下の句は代表のよみで、焼き込みとの違いに印', () => {
    const chosen = new Map([
      ['102', viewOf('102', [{ ...tobu, repRank: 1 }, tony])],
    ])
    const rep = kukuRepOf(i102, chosen)
    expect(rep.lower).toBe('とぶ')
    expect(rep.baked).toBe('とに')
    expect(rep.isDrift).toBe(true)
  })

  it('辞書に無い番号は焼き込みのまま', () => {
    const rep = kukuRepOf(item('53x2=106', 'こさんにとろ', 'こさんに'), byNum)
    expect(rep.entry).toBeNull()
    expect(rep.lower).toBe('とろ')
    expect(rep.isDrift).toBe(false)
  })
})
