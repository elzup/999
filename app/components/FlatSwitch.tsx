import { h } from 'preact'
import { useState } from 'preact/hooks'
import { Segmented, type SegOption } from './Segmented'

// «up/dw あり / なし» (D-0313・D-0315)。YMコードと YMマップで同じキーを使い、片方で選ぶともう片方も揃う

const EDGE_OPTIONS: SegOption<'edge' | 'flat'>[] = [
  { id: 'edge', label: 'up/dw あり' },
  { id: 'flat', label: 'なし' },
]

/** 端末に残す。キーが無い画面は常に «あり» */
export function useFlatMode(
  key: string | undefined
): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() =>
    key ? localStorage.getItem(key) === '1' : false
  )
  const change = (next: boolean) => {
    setOn(next)
    if (key) localStorage.setItem(key, next ? '1' : '0')
  }
  return [on, change]
}

export function FlatSwitch({
  on,
  onChange,
}: {
  on: boolean
  onChange: (on: boolean) => void
}) {
  return (
    <Segmented
      ariaLabel="組"
      options={EDGE_OPTIONS}
      value={on ? 'flat' : 'edge'}
      onChange={(id) => onChange(id === 'flat')}
    />
  )
}
