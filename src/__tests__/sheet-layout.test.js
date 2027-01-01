import { describe, expect, it } from 'vitest'
import { SIDE_SLOTS, SLOT_KEYS } from '../sheet-layout.js'

describe('スロットの並び', () => {
  it('人/物ごとと、人→物でまとめた並び', () => {
    expect(SIDE_SLOTS).toEqual({
      hito: ['wh1', 'wh2', 'wh3'],
      mono: ['wm1', 'wm2', 'wm3'],
    })
    expect(SLOT_KEYS).toEqual(['wh1', 'wh2', 'wh3', 'wm1', 'wm2', 'wm3'])
  })
})
