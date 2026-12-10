import { XY_TO_Z } from '../data/constants'
import { CENTURY_CODES } from './weekday'
import type { GroupKey } from './yearMap'

// 400 マップ: 頭 h (年頭 ÷ 4 の余り) と年足 XY を合わせた 3 桁 hXY → 年のコード Z (0〜6)。
// 曜日のずれは 400 年で一周するので、年頭は 4 で割った余りだけ見ればよく、足し算も要らない。
// 頭を 0〜3 でなく 1〜4 (余り 0 は 4) にするのは、0XY を年足だけの辞書 (年コード) のまま分けて使うため
export const HEADS: readonly number[] = [1, 2, 3, 4]

export function headOf(century: number): number {
  const rest = century % 4
  return rest === 0 ? 4 : rest
}

/** 頭ごとに年足のコードへ足す値 (その頭になる年頭の世紀コード)。3 は 0 なので 3XY は 0XY と同じコード */
export const HEAD_ADD: Record<number, number> = Object.fromEntries(
  Object.entries(CENTURY_CODES).map(([base, code]) => [
    headOf(Number(base) / 100),
    code,
  ])
)

export function headCode(hxy: string): string {
  const add = HEAD_ADD[Number(hxy[0])]
  return String((add + Number(XY_TO_Z[hxy.slice(1)])) % 7)
}

export const HEAD_LIST: string[] = HEADS.flatMap((head) =>
  Array.from({ length: 100 }, (_, n) => `${head}${String(n).padStart(2, '0')}`)
)

/**
 * 末尾の組。頭 (百の位) が Z と同じなら up、年足の X が同じなら mid、Y が同じなら down、それ以外は Z。
 * 2 つ以上が Z と同じときは up → mid → down の順で先に当たった組 (mid・down は年コードの up・down と同じ見方)
 */
export function classifyHead(hxy: string): GroupKey {
  const code = headCode(hxy)
  if (hxy[0] === code) return 'up'
  if (hxy[1] === code) return 'mid'
  if (hxy[2] === code) return 'down'
  return code
}
