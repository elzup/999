import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  holdTestScreen,
  isTestScreenOpen,
  subscribeTestScreens,
} from '../lib/testScreens'

describe('testScreens', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.runAllTimers()
    vi.useRealTimers()
  })

  it('開いている間だけ open。閉じる関数を 2 回呼んでも 1 回分', () => {
    const releaseA = holdTestScreen()
    const releaseB = holdTestScreen()
    releaseA()
    releaseA()
    expect(isTestScreenOpen()).toBe(true)
    releaseB()
    expect(isTestScreenOpen()).toBe(false)
  })

  it('閉じてすぐ次の画面が開くと、知らせの時点では open のまま (入れ替えが走らない)', () => {
    const seen: boolean[] = []
    const stop = subscribeTestScreens(() => seen.push(isTestScreenOpen()))
    const release = holdTestScreen()
    seen.length = 0
    // テスト → 結果: 前の画面を閉じ、同じ描画の中で次を開く
    release()
    const releaseNext = holdTestScreen()
    vi.runAllTimers()
    expect(seen.at(-1)).toBe(true)
    releaseNext()
    vi.runAllTimers()
    expect(seen.at(-1)).toBe(false)
    stop()
  })

  it('購読をやめたら知らせない', () => {
    const fn = vi.fn()
    const stop = subscribeTestScreens(fn)
    stop()
    holdTestScreen()()
    vi.runAllTimers()
    expect(fn).not.toHaveBeenCalled()
  })
})
