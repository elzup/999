// model.js のうちアプリが使う口の型
export type PegSpace = 'dec' | 'hex' | 'card'

export const CATEGORIES: ReadonlyArray<{
  code: string
  label: string
  space: PegSpace
  keys: string[]
}>

export function allPegs(): Array<{
  id: string
  space: PegSpace
  key: string
  categories: string[]
}>
