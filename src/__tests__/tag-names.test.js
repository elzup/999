import { describe, it, expect } from 'vitest'
import { displayNamesOf, searchNamesOf } from '../firestore/tag-names.js'

const NAMES = {
  ipra: { title: 'アイドリープライド', short: 'ｱｲﾄﾞﾘｰﾌﾟﾗｲﾄﾞ' },
  g: { title: '概念', short: '' },
  ong: { title: '?', short: '' },
}

describe('displayNamesOf', () => {
  it('short → title の順。title が ? なら出さない', () => {
    expect(displayNamesOf(NAMES)).toEqual({
      ipra: 'ｱｲﾄﾞﾘｰﾌﾟﾗｲﾄﾞ',
      g: '概念',
    })
  })
})

describe('searchNamesOf', () => {
  it('検索には正式名 (title) を使う。title が ? なら出さない (tags.json と同じ)', () => {
    expect(searchNamesOf(NAMES)).toEqual({
      ipra: 'アイドリープライド',
      g: '概念',
    })
  })
})
