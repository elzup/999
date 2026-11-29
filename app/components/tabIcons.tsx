import { h } from 'preact'
import type { TabId } from '../data/constants'
import {
  IconNum,
  IconDate,
  IconCard,
  IconPi,
  IconYear,
  IconWeekday,
  IconKuku,
  IconBook,
  IconStats,
  IconStar,
  IconTag,
  IconSlide,
  IconHex,
  IconImage,
} from './Icons'

/** Tab Bar と 設定 > タブ で同じアイコンを使う */
export const TAB_ICONS: Record<TabId, preact.JSX.Element> = {
  num: <IconNum />,
  tag: <IconTag />,
  date: <IconDate />,
  card: <IconCard />,
  pi: <IconPi />,
  year: <IconYear />,
  weekday: <IconWeekday />,
  kuku: <IconKuku />,
  gogen: <IconBook />,
  slide: <IconSlide />,
  bm: <IconStar />,
  hex: <IconHex />,
  cand: <IconImage />,
  misc: <IconStats />,
}
