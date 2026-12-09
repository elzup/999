import { h } from 'preact'
import { useCallback, useMemo, useState } from 'preact/hooks'
import type { NumberEntry } from '../data/schema'
import { DIGIT_COLORS } from '../data/constants'
import NumDetailPanel from './NumDetailPanel'
import Screen, { DockBar, DockRow } from './Screen'
import DetailSheet from './DetailSheet'
import { MapTileView } from './MapView'
import CodeGroups, { Z_KANA, type CodeGroup } from './CodeGroups'
import { navAround, useSelection } from '../lib/useSelection'
import { tileFromNum } from '../lib/yearMap'
import { useAllRepSlots } from '../lib/useRepSlots'
import {
  THOUSAND_CODES,
  YEAR_MAX,
  YEAR_MIN,
  YYY_GROUPS,
  YYY_LIST,
  yyyCode,
} from '../lib/yyyCode'

type Props = {
  numbers: NumberEntry[]
  bookmarks: Set<string>
  onToggleBm: (key: string) => void
}

type ViewMode = 'seq' | 'group'

const CODE_GROUPS: CodeGroup[] = YYY_GROUPS.map(([code, items]) => ({
  key: code,
  items,
  color: DIGIT_COLORS[Number(code)],
  note: Z_KANA[code],
}))
const GROUP_ORDER = YYY_GROUPS.flatMap(([, items]) => items)
const CODE_OF: Record<string, string> = Object.fromEntries(
  YYY_LIST.map((yyy) => [yyy, String(yyyCode(Number(yyy)))])
)
const THOUSAND_NOTE = Object.entries(THOUSAND_CODES)
  .map(([thousand, code]) => `${thousand}→${code}`)
  .join(' ・ ')

const IMAGES_KEY = 'yyyTab.images'

/** 画像のマス。絵は 999 の番号 YYY の代表①。出したときだけ 000〜999 を読む */
function ImageTiles({
  numbers,
  selected,
  onSelect,
  render,
}: {
  numbers: NumberEntry[]
  selected: string | null
  onSelect: (yyy: string) => void
  render: (renderOne: (yyy: string) => h.JSX.Element) => h.JSX.Element
}) {
  const { slots, status } = useAllRepSlots(numbers)
  const byNum = useMemo(
    () => new Map(numbers.map((entry) => [entry.num, entry])),
    [numbers]
  )
  return render((yyy) => {
    // tileFromNum は 0XY 用で下2桁をラベルにするので、3 桁に替える
    const tile = { ...tileFromNum(yyy, byNum, slots), xy: yyy }
    return (
      <div key={yyy} class="d3-img-cell">
        <MapTileView
          tile={tile}
          selected={selected === yyy}
          onSelect={() => onSelect(yyy)}
          rep={status[yyy]}
        />
      </div>
    )
  })
}

/** .YYY 辞書: 年の下3桁 YYY → コード 0〜6。年のコードは千の位のコードと足す */
function YyyTab({ numbers, bookmarks, onToggleBm }: Props) {
  const [revealed, setRevealed] = useState<Record<string, boolean>>({})
  const { selected, select: setSelected } = useSelection<string>()
  const [viewMode, setViewMode] = useState<ViewMode>('group')
  const [showImages, setShowImages] = useState(
    () => localStorage.getItem(IMAGES_KEY) === '1'
  )
  const changeShowImages = (on: boolean) => {
    setShowImages(on)
    localStorage.setItem(IMAGES_KEY, on ? '1' : '0')
  }

  const numMap = useMemo(
    () => new Map(numbers.map((entry) => [entry.num, entry])),
    [numbers]
  )

  const toggleReveal = useCallback((yyy: string) => {
    setRevealed((prev) => ({ ...prev, [yyy]: !prev[yyy] }))
    setSelected(yyy)
  }, [])

  const revealAll = useCallback(() => {
    setRevealed(Object.fromEntries(YYY_LIST.map((yyy) => [yyy, true])))
  }, [])

  const hideAll = useCallback(() => {
    setRevealed({})
    setSelected(null)
  }, [])

  // 前へ / 次へ は今の並び (数字順 / 末尾グループ) で送る
  const nav = useMemo(() => {
    if (selected === null) return undefined
    const order = viewMode === 'seq' ? YYY_LIST : GROUP_ORDER
    return navAround(order, selected, setSelected, (yyy) => yyy)
  }, [selected, viewMode, setSelected])

  const renderCell = (yyy: string) => {
    const isRevealed = !!revealed[yyy]
    return (
      <div
        key={yyy}
        class={
          'd3-cell' +
          (selected === yyy ? ' selected' : '') +
          (isRevealed ? ' revealed' : '')
        }
        onClick={() => toggleReveal(yyy)}
      >
        <span class="d3-prefix">{yyy}</span>
        <span class={'d3-suffix' + (isRevealed ? '' : ' hidden')}>
          {isRevealed ? CODE_OF[yyy] : '?'}
        </span>
      </div>
    )
  }

  const selectedEntry = selected === null ? null : numMap.get(selected)
  const panel =
    selected !== null && selectedEntry ? (
      <DetailSheet
        head={{
          id: selected,
          sub: <span class="d3-head-z">→ {CODE_OF[selected]}</span>,
        }}
        nav={nav}
        onClose={() => setSelected(null)}
      >
        <NumDetailPanel
          d={selectedEntry}
          bookmarks={bookmarks}
          onToggleBm={onToggleBm}
        />
      </DetailSheet>
    ) : null

  // 数字のセルと画像のマスで同じ並びを使う
  const views = (renderOne: (yyy: string) => h.JSX.Element) =>
    viewMode === 'seq' ? (
      <div class="d3-grid grid-up" style={{ '--cols': 10, '--gap': '3px' }}>
        {YYY_LIST.map((yyy) => renderOne(yyy))}
      </div>
    ) : (
      <CodeGroups groups={CODE_GROUPS} renderOne={renderOne} />
    )

  const main = showImages ? (
    <ImageTiles
      numbers={numbers}
      selected={selected}
      onSelect={setSelected}
      render={views}
    />
  ) : (
    views(renderCell)
  )

  const dock = (
    <>
      <DockBar
        title="下3桁"
        sub={
          <>
            千の位 {THOUSAND_NOTE} ({YEAR_MIN}〜{YEAR_MAX}年)
          </>
        }
      />
      <DockRow>
        <button
          class={'d2-mode-btn' + (viewMode === 'group' ? ' active' : '')}
          onClick={() => setViewMode('group')}
        >
          末尾グループ
        </button>
        <button
          class={'d2-mode-btn' + (viewMode === 'seq' ? ' active' : '')}
          onClick={() => setViewMode('seq')}
        >
          数字順
        </button>
        <button
          class={'d2-mode-btn' + (showImages ? ' active' : '')}
          onClick={() => changeShowImages(!showImages)}
        >
          画像
        </button>
        <button class="d2-mode-btn" onClick={revealAll}>
          全表示
        </button>
        <button class="d2-mode-btn" onClick={hideAll}>
          全隠す
        </button>
      </DockRow>
    </>
  )

  return <Screen main={main} panel={panel} dock={dock} />
}

export default YyyTab
