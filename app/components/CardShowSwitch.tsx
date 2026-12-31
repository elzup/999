// カード一覧の «文字 / 画像» と、画像のときの候補の数 (1 つ / 2 つ)。
// 年コード・曜日コードの «数字 / 画像» と同じ切り替えで、端末に残す
import { h } from 'preact'
import { useState } from 'preact/hooks'
import { Segmented, type SegOption } from './Segmented'

type Show = 'text' | 'image'
type Count = '1' | '2'

const SHOW_OPTIONS: SegOption<Show>[] = [
  { id: 'text', label: '文字' },
  { id: 'image', label: '画像' },
]
const COUNT_OPTIONS: SegOption<Count>[] = [
  { id: '1', label: '候補1つ' },
  { id: '2', label: '候補2つ' },
]

const SHOW_KEY = 'cardTab.show'
const COUNT_KEY = 'cardTab.imageCount'

/** 画像を出すなら候補の数、文字なら undefined (CardCell の imageCount に渡す) */
export function useCardShow() {
  const [show, setShow] = useState<Show>(() =>
    localStorage.getItem(SHOW_KEY) === 'image' ? 'image' : 'text'
  )
  const [count, setCount] = useState<Count>(() =>
    localStorage.getItem(COUNT_KEY) === '2' ? '2' : '1'
  )
  const changeShow = (next: Show) => {
    setShow(next)
    localStorage.setItem(SHOW_KEY, next)
  }
  const changeCount = (next: Count) => {
    setCount(next)
    localStorage.setItem(COUNT_KEY, next)
  }
  const imageCount: 1 | 2 | undefined =
    show === 'image' ? (count === '2' ? 2 : 1) : undefined
  const controls = (
    <>
      <Segmented
        ariaLabel="表示"
        options={SHOW_OPTIONS}
        value={show}
        onChange={changeShow}
      />
      {/* 候補の数は画像のときだけ効く。文字のときは 3 つ全部を並べている */}
      {show === 'image' ? (
        <Segmented
          ariaLabel="候補の数"
          options={COUNT_OPTIONS}
          value={count}
          onChange={changeCount}
        />
      ) : null}
    </>
  )
  return { imageCount, controls }
}
