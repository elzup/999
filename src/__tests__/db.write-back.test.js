// 今の保存の口が作った記号 → 新しい表への変更
import { describe, expect, it } from 'vitest'
import { checkTables } from '../db/check.js'
import { convert } from '../db/convert.js'
import { applyChanges } from '../db/tables.js'
import { toLegacySymbols } from '../db/to-legacy.js'
import { targetOf, writeBack } from '../db/write-back.js'
import { toNumberDoc } from '../db4/to-legacy.js'

const word = (docId, text, extra = {}) => ({
  docId,
  text,
  labels: [],
  ...extra,
})
const { tables } = convert({
  tags: [{ docId: 't_ml', code: 'ml', title: 'ミリマス', short: 'ミリ' }],
  words: [
    word('w_maki', '真姫', { sourceId: 't_ml' }),
    word('w_ki', '木', { labels: ['j'] }),
  ],
  symbols: [
    {
      docId: 'num:009',
      kind: 'num',
      extras: {},
      rep: { picks: [{ wordId: 'w_ki' }], confirmed: true },
      links: [
        { wordId: 'w_maki', role: 'person', order: 0, kana: 'まき' },
        { wordId: 'w_ki', role: 'thing', order: 0, kana: 'き', rating: 1 },
      ],
    },
  ],
  imageSlots: [],
})
const now = '2026-11-29T00:00:00.000Z'
const current = () => {
  const { symbols, words } = toLegacySymbols(tables)
  return { symbol: symbols.find((s) => s.id === 'num:009'), words }
}
const save = (symbol, words) => {
  const changes = writeBack(tables, { symbol, words, now })
  return { changes, next: applyChanges(tables, changes) }
}

describe('targetOf', () => {
  it('10 月の日付は 001〜031 の peg に書く', () => {
    expect(targetOf('date:1005')).toEqual({
      pegId: 'dec:005',
      category: 'date',
    })
    expect(targetOf('card:SA')).toEqual({ pegId: 'card:SA', category: 'card' })
  })
})

describe('writeBack', () => {
  it('読んだものをそのまま書くと、何も変えない', () => {
    const { symbol, words } = current()
    expect(save(symbol, words).changes).toEqual([])
  })
  it('かなと評価の変更は、割り当て 1 行だけを書く', () => {
    const { symbol, words } = current()
    const links = symbol.links.map((l) =>
      l.wordId === 'w_ki' ? { ...l, kana: 'もく', rating: -1 } : l
    )
    const { changes } = save({ ...symbol, links }, words)
    expect(changes).toHaveLength(1)
    expect(changes[0].put).toMatchObject({ kana: 'もく', rating: -1 })
  })
  it('語を足して消すと、割り当てが入れ替わる', () => {
    const { symbol, words } = current()
    const links = [
      symbol.links.find((l) => l.wordId === 'w_ki'),
      { wordId: 'w_new', role: 'person', order: 0, kana: 'まい' },
    ]
    const { next } = save(
      { ...symbol, links },
      { ...words, w_new: { id: 'w_new', text: '麻衣', source: 'ml' } }
    )
    expect(next.assignments.map((a) => a.word_id).sort()).toEqual([
      'w_ki',
      'w_new',
    ])
    expect(next.words.find((w) => w.id === 'w_new')).toMatchObject({
      role: 'person',
      work_id: 't_ml',
    })
    expect(checkTables(next)).toEqual([])
  })
  it('人の語を物の欄にも置くと、区分ごとの別の語になる', () => {
    const { symbol, words } = current()
    const links = [
      ...symbol.links,
      { wordId: 'w_maki', role: 'thing', order: 1, kana: 'まき' },
    ]
    const { next } = save({ ...symbol, links }, words)
    expect(next.words.filter((w) => w.text === '真姫')).toHaveLength(2)
    expect(checkTables(next)).toEqual([])
  })
  it('代表を外すと順位と確定の印が消える', () => {
    const { symbol, words } = current()
    const { rep: _rep, ...rest } = symbol
    const { next } = save(rest, words)
    expect(next.assignments.every((a) => a.rep_rank === null)).toBe(true)
    expect(
      next.peg_categories.find(
        (r) => r.peg_id === 'dec:009' && r.category === 'number'
      ).rep_confirmed
    ).toBe(false)
  })
  it('知らない出典は黙って落とさず止める', () => {
    const { symbol, words } = current()
    const changed = { ...words, w_ki: { ...words.w_ki, source: 'zzz' } }
    expect(() => save(symbol, changed)).toThrow('works に無い出典')
  })
})

// 数字の動詞 (乗る など) はカードと同じ word を使い、役は行動 (D-0327 / QA-0208 の b)。
// 数字の画面は人と物の 2 つの側しか無いので、行動の word は物の側に出して、保存しても行動のまま残す
describe('数字の行動の word', () => {
  const withAction = {
    ...tables,
    words: tables.words.map((w) =>
      w.id === 'w_ki' ? { ...w, role: 'action' } : w
    ),
    category_roles: [
      ...tables.category_roles,
      { category: 'number', role: 'action' },
    ],
  }
  const read = () => {
    const { symbols, words } = toLegacySymbols(withAction)
    return { symbol: symbols.find((s) => s.id === 'num:009'), words }
  }

  it('物の側に並ぶ (画面と配信データから落ちない)', () => {
    const { symbol, words } = read()
    expect(symbol.links.find((l) => l.wordId === 'w_ki')).toMatchObject({
      role: 'thing',
      order: 0,
    })
    expect(String(toNumberDoc(symbol, words).mono)).toContain('木')
  })
  it('そのまま保存しても、割り当ても word も変えない', () => {
    const { symbol, words } = read()
    expect(writeBack(withAction, { symbol, words, now })).toEqual([])
  })
  it('かなを変えて保存しても、物の別 word を作らず行動の word のまま', () => {
    const { symbol, words } = read()
    const links = symbol.links.map((l) =>
      l.wordId === 'w_ki' ? { ...l, kana: 'もく' } : l
    )
    const changes = writeBack(withAction, {
      symbol: { ...symbol, links },
      words,
      now,
    })
    const next = applyChanges(withAction, changes)
    expect(next.words.find((w) => w.id === 'w_ki').role).toBe('action')
    expect(next.words.filter((w) => w.text === '木')).toHaveLength(1)
    expect(next.assignments.find((a) => a.word_id === 'w_ki').kana).toBe('もく')
    expect(checkTables(next)).toEqual([])
  })
})
