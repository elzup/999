import { afterEach, describe, expect, it, vi } from 'vitest'
import { overlayEdited } from '../lib/cardApi'

const card = { suit: 'S', rank: '2', person: '古い' } as never

const store = (value: string) =>
  vi.stubGlobal('localStorage', { getItem: () => value })

describe('overlayEdited', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('届いたデータに、編集した欄を重ねる', () => {
    store(JSON.stringify({ 'card:S2': { person: '新しい' } }))
    expect(overlayEdited([card])[0].person).toBe('新しい')
  })

  it('前の版の配列の記録でも壊れない', () => {
    store('["card:S2"]')
    expect(overlayEdited([card])[0].person).toBe('古い')
  })
})
