// 合意した ER (.metarc/er/er-agreed.md) への変換
import { describe, expect, it } from 'vitest'
import { checkCoverage, checkTables } from '../db5/check.js'
import { convert } from '../db5/convert.js'
import { allPegs } from '../db5/model.js'

const word = (docId, text, extra = {}) => ({
  docId,
  text,
  labels: [],
  ...extra,
})
const link = (wordId, role, order, extra = {}) => ({
  wordId,
  role,
  order,
  kana: '',
  ...extra,
})
const symbol = (docId, links, extra = {}) => ({
  docId,
  kind: docId.split(':')[0],
  links,
  extras: {},
  ...extra,
})

const data = {
  tags: [{ docId: 't_ml', code: 'ml', title: 'ミリマス', short: 'ミリ' }],
  words: [
    word('w_maki', '真姫', { sourceId: 't_ml' }),
    word('w_maki2', '薪'),
    word('w_tono', 'トロ'),
    word('w_gai', '嫌', { attrs: ['g'], labels: ['j'] }),
    word('w_muni', 'むに', { attrs: ['i'], sourceId: 't_ml' }),
    word('w_nurу', '塗る'),
  ],
  symbols: [
    symbol(
      'num:009',
      [
        link('w_maki', 'person', 0, { kana: 'まき', rating: 2 }),
        link('w_maki2', 'thing', 0, { kana: 'まき', labels: ['r'] }),
      ],
      {
        rep: {
          picks: [{ wordId: 'w_maki2' }, { k: 'x', w: 'y' }],
          confirmed: true,
        },
      }
    ),
    symbol('num:018', [link('w_gai', 'thing', 0, { kana: 'いや' })]),
    symbol('num:632', [link('w_muni', 'person', 0, { kana: 'むに' })]),
    symbol('date:1001', [link('w_tono', 'thing', 0, { kana: 'とお' })]),
    symbol('card:S2', [link('w_maki2', 'thing', 0, { act: '塗る' })]),
    symbol('hex:00', [link('w_maki', 'hex', 0, { kana: 'まき' })], {
      extras: { type: 'NN' },
    }),
  ],
  imageSlots: [
    {
      docId: '009:w2',
      id: '009',
      slot: 'w2',
      keep: true,
      image: { url: 'u1', hash: 'h1' },
      candidate: { word: '薪', query: 'まき' },
    },
    {
      docId: '009:w1',
      id: '009',
      slot: 'w1',
      keep: false,
      image: { url: 'u2', hash: 'h2' },
      candidate: { word: '別の語' },
    },
  ],
}

const result = convert(data)
const t = result.tables
const wordsOf = (text) => t.words.filter((w) => w.text === text)
const kinds = result.unresolved.map((u) => u.kind)

describe('peg とカテゴリ', () => {
  const pegs = new Map(allPegs().map((p) => [p.id, p.categories]))
  it('10 月の日付と 10 時台は 0 始まりの peg を使う', () => {
    expect(pegs.get('dec:005')).toEqual(['number', 'date', 'time'])
    expect(pegs.get('dec:1005')).toEqual(['archive'])
    expect(pegs.get('dec:123')).toEqual(['number', 'date', 'time'])
    expect(pegs.get('dec:1230')).toEqual(['date', 'time'])
    expect(pegs.get('dec:1131')).toEqual(['time'])
  })
  it('同じキーでも体系が違えば別の peg', () => {
    expect(pegs.get('hex:CA')).toEqual(['hex'])
    expect(pegs.get('card:CA')).toEqual(['card'])
  })
})

describe('変換', () => {
  it('制約違反が無く、割り当て・代表・画像が落ちない', () => {
    expect(checkTables(t)).toEqual([])
    expect(checkCoverage(data, result)).toEqual([])
  })
  it('role は word が 1 つだけ持ち、物と行動の両方は別の word になる', () => {
    expect(
      wordsOf('薪')
        .map((w) => w.role)
        .sort()
    ).toEqual(['object'])
    expect(wordsOf('塗る').map((w) => w.role)).toEqual(['action'])
  })
  it('FF の語は番号の語の role を引き継ぐ', () => {
    expect(wordsOf('真姫')).toHaveLength(1)
    expect(wordsOf('真姫')[0].role).toBe('person')
  })
  it('概念は work になり、むには身内と作品の 2 word に分かれる', () => {
    expect(wordsOf('嫌')[0].work_id).toBe('t_concept')
    expect(
      wordsOf('むに')
        .map((w) => w.work_id)
        .sort()
    ).toEqual(['t_family', 't_ml'])
  })
  it('代表は順位になり、文字列だけの代表は人が見る一覧に残る', () => {
    const rep = t.assignments.find(
      (a) => a.peg_id === 'dec:009' && a.rep_rank === 1
    )
    expect(t.words.find((w) => w.id === rep.word_id).text).toBe('薪')
    expect(kinds).toContain('文字列だけの代表')
  })
  it('1001〜1031 の語は保管に残る', () => {
    expect(t.assignments.find((a) => a.peg_id === 'dec:1001').category).toBe(
      'archive'
    )
  })
  it('画像は語に付き、採取時の語が合わないものは決めない', () => {
    const maki = wordsOf('薪')[0].id
    expect(t.word_images).toEqual([
      { word_id: maki, image_hash: 'h1', state: 'current', locked: true },
    ])
    expect(kinds).toContain('画像の語が決まらない')
  })
})

describe('移った語の画像', () => {
  const slot = (id, name, taken, hash) => ({
    docId: `${id}:${name}`,
    id,
    slot: name,
    image: { url: hash, hash },
    candidate: { word: taken },
  })
  const done = convert({
    tags: data.tags,
    words: [
      word('w_choco', 'チョコ'),
      word('w_jim', 'ジム'),
      word('w_shimi', 'しみ'),
      word('w_umi', '海美', { sourceId: 't_ml' }),
      word('w_ima1', '今'),
      word('w_ima2', '今'),
    ],
    symbols: [
      symbol('num:545', [link('w_choco', 'person', 0)]),
      symbol('num:463', [link('w_jim', 'thing', 0)]),
      symbol('num:043', [link('w_shimi', 'thing', 0)]),
      symbol('num:733', [link('w_umi', 'person', 0)]),
      symbol('num:101', [link('w_ima1', 'person', 0)]),
      symbol('num:102', [link('w_ima2', 'person', 0)]),
    ],
    imageSlots: [
      slot('245', 'w2', 'チョコ', 'moved'),
      slot('463', 'w1', 'ジム', 'roleDiff'),
      slot('043', 'w2', 'シミ', 'kanaDiff'),
      slot('073', 'w1_2', '海美#ml', 'tagged'),
      slot('074', 'w1_2', '海美#sg', 'otherWork'),
      slot('100', 'w1', '今', 'ambiguous'),
    ],
  })
  const owner = (hash) => {
    const row = done.tables.word_images.find((x) => x.image_hash === hash)
    return row ? done.tables.words.find((w) => w.id === row.word_id).text : null
  }
  it('移った先が 1 つ・同じ番号の別の欄・かな違いは語に付ける', () => {
    expect(owner('moved')).toBe('チョコ')
    expect(owner('roleDiff')).toBe('ジム')
    expect(owner('kanaDiff')).toBe('しみ')
    expect(owner('tagged')).toBe('海美')
  })
  it('作品が食い違う語や、移った先が複数ある語には付けない', () => {
    expect(owner('otherWork')).toBeNull()
    expect(owner('ambiguous')).toBeNull()
    expect(
      done.unresolved.filter((u) => u.kind === '画像の語が決まらない')
    ).toHaveLength(2)
  })
})
