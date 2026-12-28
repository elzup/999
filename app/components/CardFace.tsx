// スートの印。フォントの字形は大きさがそろわない (♥ が大きく出る) ので、同じ枠の図形で描く
import { h } from 'preact'
import { SUIT_LABEL } from '../data/constants'
import type { CardEntry } from '../data/schema'

const PATHS: Record<string, string> = {
  S: 'M12 2C9 7 3 9.500 3 14.500a4.500 4.500 0 0 0 8 2.800C10.800 19.500 10 21 8.500 22h7C14 21 13.200 19.500 13 17.300a4.500 4.500 0 0 0 8-2.800C21 9.500 15 7 12 2Z',
  H: 'M12 22C8 18.500 2 13.800 2 8a5.200 5.200 0 0 1 10-2a5.200 5.200 0 0 1 10 2C22 13.800 16 18.500 12 22Z',
  C: 'M12 2a4.600 4.600 0 0 0-3.300 7.800A4.600 4.600 0 1 0 11 17c-.200 2.300-1 4-2.500 5h7C14 21 13.200 19.300 13 17a4.600 4.600 0 1 0 2.300-7.200A4.600 4.600 0 0 0 12 2Z',
  D: 'M12 1.500L20.500 12L12 22.500L3.500 12Z',
}

function SuitMark({ suit }: { suit: string }) {
  return (
    <svg class="suit-mark" viewBox="0 0 24 24" aria-label={SUIT_LABEL[suit]}>
      <path d={PATHS[suit]} />
    </svg>
  )
}

/** トランプの表示はカードタブのどこでもこれ: 白地に赤か黒、数字の下にスート */
export function CardFace({ c }: { c: Pick<CardEntry, 'suit' | 'rank'> }) {
  return (
    <span class={'card-face ' + c.suit}>
      <span>{c.rank}</span>
      <SuitMark suit={c.suit} />
    </span>
  )
}
