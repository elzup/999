import { describe, expect, test } from 'vitest'
import { collectNumberTags } from '../lib/tags'
import { item, viewOf } from './numberViewFixture'

describe('collectNumberTags', () => {
  test('割り当ての word のタグ (work) を数える。多い順、同数は code の順', () => {
    const result = collectNumberTags([
      viewOf('123', [
        item('真姫', 'まき', { work: 'll' }),
        item('オンキ', 'おんき', { work: 'shingetsu' }),
        item('羽', 'はね', { role: 'object' }),
      ]),
      viewOf('124', [item('絵里', 'えり', { work: 'll' })]),
    ])
    expect(result).toEqual([
      { tag: 'll', count: 2 },
      { tag: 'shingetsu', count: 1 },
    ])
  })

  test('タグの無い語と空の番号は数えない', () => {
    expect(
      collectNumberTags([viewOf('001', []), viewOf('002', [item('A', 'あ')])])
    ).toEqual([])
  })
})
