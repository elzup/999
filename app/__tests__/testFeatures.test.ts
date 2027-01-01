import { describe, expect, it } from 'vitest'
import { TEST_INPUT_METHOD_LABEL, type TestFeature } from '../lib/testFeatures'

describe('testFeatures', () => {
  it('入力方法ラベルを定義する', () => {
    expect(TEST_INPUT_METHOD_LABEL).toEqual({
      number: '数字入力',
      choice: '選択肢',
      advance: '送るだけ',
    })
  })
})
