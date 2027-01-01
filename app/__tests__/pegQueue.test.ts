import { describe, expect, it, vi } from 'vitest'
import { PegApiError } from '../lib/pegApi'
import {
  applyOp,
  issueAssignmentId,
  issueWordId,
  type DbOp,
  type PegItem,
  type PegView,
} from '../lib/pegOps'
import { createPegQueue, type PegQueueDeps } from '../lib/pegQueue'

const item = (
  id: string,
  text: string,
  extra: Partial<PegItem> = {}
): PegItem => ({
  id,
  word: { id: `w-${id}`, text, role: 'person', work: null, marks: [] },
  kana: '',
  rating: null,
  repRank: null,
  imageUrl: null,
  marks: [],
  ...extra,
})

const view = (items: PegItem[]): PegView => ({
  category: 'number',
  source: 'number',
  repConfirmed: false,
  items,
})

// 655 の ロココ (代表①) と ロダ。6♦ にも同じ ロダ の word が出る
const v655 = view([
  item('a_rococo', 'ロココ', { repRank: 1 }),
  item('a_roda', 'ロダ'),
])
const vD6 = {
  ...view([{ ...item('a_rodaD6', 'ロダ'), word: { ...v655.items[1].word } }]),
  category: 'card' as const,
  source: 'card' as const,
}
const views = { 'dec:655|number': v655, 'card:D6|card': vD6 }

describe('applyOp', () => {
  it('word の変更は、その word を出すすべての peg に出る', () => {
    const next = applyOp(views, {
      op: 'word',
      wordId: 'w-a_roda',
      marks: ['u'],
    })
    expect(next['dec:655|number'].items[1].word.marks).toEqual(['u'])
    expect(next['card:D6|card'].items[0].word.marks).toEqual(['u'])
  })

  it('assignment の印はその peg の出方だけ', () => {
    const next = applyOp(views, {
      op: 'update',
      pegId: 'dec:655',
      id: 'a_roda',
      marks: ['r'],
    })
    expect(next['dec:655|number'].items[1].marks).toEqual(['r'])
    expect(next['card:D6|card'].items[0].marks).toEqual([])
  })

  it('消すと代表を詰める。足すと末尾、同じ ID は 2 度足さない', () => {
    const removed = applyOp(views, {
      op: 'remove',
      pegId: 'dec:655',
      id: 'a_rococo',
    })
    expect(removed['dec:655|number'].items.map((i) => i.id)).toEqual(['a_roda'])
    const add: DbOp = {
      op: 'add',
      pegId: 'dec:655',
      category: 'number',
      id: 'a_new',
      kana: 'ろこ',
      newWord: {
        id: 'w_new',
        text: 'ロコ',
        role: 'object',
        work: 'mei',
        marks: [],
      },
    }
    const once = applyOp(views, add)
    expect(applyOp(once, add)['dec:655|number'].items).toHaveLength(3)
    expect(once['dec:655|number'].items[2].word.work?.code).toBe('mei')
  })

  it('代表は並びも変える (代表 → 評価)', () => {
    const next = applyOp(views, {
      op: 'reps',
      pegId: 'dec:655',
      category: 'number',
      ids: ['a_roda'],
      confirmed: true,
    })
    const v = next['dec:655|number']
    expect(v.items.map((i) => [i.id, i.repRank])).toEqual([
      ['a_roda', 1],
      ['a_rococo', null],
    ])
    expect(v.repConfirmed).toBe(true)
  })
})

describe('アプリが出す ID', () => {
  it('サーバと同じ形', () => {
    expect(issueAssignmentId()).toMatch(/^a_[0-9a-f]{12}$/)
    expect(issueWordId()).toMatch(/^w_[2-9a-km-np-z]{10}$/)
  })
})

function setup(send: PegQueueDeps['send']) {
  const saved: string[] = []
  const read = vi.fn(async () => v655)
  const queue = createPegQueue({
    send,
    read,
    storage: { load: () => null, save: (text) => saved.push(text) },
    savedMs: 0,
    backoffMs: () => 0,
  })
  return { queue, read, saved }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('pegQueue', () => {
  it('押した瞬間に見え方へ出し、送り終えたら読み直す', async () => {
    let release = () => {}
    const sent: DbOp[] = []
    const { queue, read } = setup(
      (op) =>
        new Promise<void>((resolve) => {
          sent.push(op)
          release = resolve
        })
    )
    await queue.load('dec:655', 'number')
    queue.enqueue([{ op: 'update', pegId: 'dec:655', id: 'a_roda', rating: 2 }])
    expect(queue.view('dec:655|number').items[0].id).toBe('a_rococo')
    expect(queue.view('dec:655|number').items[1].rating).toBe(2)
    expect(queue.store.getState().marks['rate:a_roda']).toBe('pending')
    expect(queue.pendingCount('dec:655|number')).toBe(1)
    release()
    await flush()
    await flush()
    expect(sent).toHaveLength(1)
    expect(read).toHaveBeenCalledTimes(2)
    expect(queue.pendingCount()).toBe(0)
  })

  it('圏外は積んだまま送り直す。断り (4xx) は赤にして捨てる', async () => {
    let calls = 0
    const { queue } = setup(async () => {
      calls += 1
      if (calls === 1) throw new PegApiError('圏外', 0, true)
      if (calls === 2) return
      throw new PegApiError('割り当ての ID が重なった', 400, false)
    })
    await queue.load('dec:655', 'number')
    const errors: string[] = []
    queue.listen({ onError: (m) => errors.push(m) })
    queue.enqueue([
      { op: 'update', pegId: 'dec:655', id: 'a_roda', kana: 'ろ' },
    ])
    for (let i = 0; i < 6; i += 1) await flush()
    expect(calls).toBe(2)
    queue.enqueue([{ op: 'update', pegId: 'dec:655', id: 'a_roda', rating: 1 }])
    for (let i = 0; i < 6; i += 1) await flush()
    expect(errors).toEqual(['割り当ての ID が重なった'])
    expect(queue.store.getState().marks['rate:a_roda']).toBe('error')
    expect(queue.pendingCount()).toBe(0)
  })

  it('送り直しで «もう消えていた» は成功とみなす', async () => {
    const { queue } = setup(async () => {
      throw new PegApiError('割り当てが無い', 400, false)
    })
    await queue.load('dec:655', 'number')
    const errors: string[] = []
    queue.listen({ onError: (m) => errors.push(m) })
    queue.enqueue([{ op: 'remove', pegId: 'dec:655', id: 'a_roda' }])
    for (let i = 0; i < 6; i += 1) await flush()
    expect(errors).toEqual([])
  })

  it('代表は peg ごとに最後の 1 つだけ送る', async () => {
    let release = () => {}
    const sent: DbOp[] = []
    const { queue } = setup(
      (op) =>
        new Promise<void>((resolve) => {
          sent.push(op)
          release = resolve
        })
    )
    await queue.load('dec:655', 'number')
    const reps = (ids: string[]): DbOp => ({
      op: 'reps',
      pegId: 'dec:655',
      category: 'number',
      ids,
      confirmed: true,
    })
    queue.enqueue([reps(['a_roda'])])
    queue.enqueue([reps(['a_rococo'])])
    queue.enqueue([reps(['a_rococo', 'a_roda'])])
    release()
    await flush()
    await flush()
    release()
    await flush()
    await flush()
    // 1 つ目は送っている最中だったので残り、2 つ目は 3 つ目に置き換わった
    expect(sent.map((op) => (op as { ids: string[] }).ids)).toEqual([
      ['a_roda'],
      ['a_rococo', 'a_roda'],
    ])
  })
})
