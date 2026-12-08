import { h } from 'preact'
import { useState } from 'preact/hooks'
import type { NumberEntry } from '../data/schema'
import D3Tab from './D3Tab'
import WeekdayCalcTab from './WeekdayCalcTab'
import YearMapTab from './YearMapTab'
import { useSlideTest } from './SlideLauncher'
import TestFeatureList from './TestFeatureList'
import { useD3CheckTest } from './D3CheckTest'
import { useCodeLapTest } from './CodeLapTest'
import { useWeekdayQuizTest } from './WeekdayQuizTest'
import SubTabGroup from './SubTabGroup'
import Screen, { DockRow } from './Screen'
import { Segmented } from './Segmented'
import { yearCodeDeck } from './slideDecks'

type Props = {
  numbers: NumberEntry[]
  bookmarks: Set<string>
  onToggleBm: (key: string) => void
}

// D3_LIST は定数なので、デッキは 1 度作れば足りる
const YEAR_CODE_DECK = yearCodeDeck()

// 曜日グループのテストはすべてここに並べる (年コード・曜日計算のタブには置かない)
const ENDLESS_KEY = 'weekdayTest.endless'

function WeekdayTestTab() {
  // 曜日テスト 2 つの問題数。エンドレスは «終了» を押すまで続く
  const [endless, setEndless] = useState(
    () => localStorage.getItem(ENDLESS_KEY) === '1'
  )
  const changeEndless = (on: boolean) => {
    setEndless(on)
    localStorage.setItem(ENDLESS_KEY, on ? '1' : '0')
  }
  const d3 = useD3CheckTest()
  const codeLap = useCodeLapTest()
  const weekday = useWeekdayQuizTest('whole', endless)
  const weekdayParts = useWeekdayQuizTest('parts', endless)
  const slide = useSlideTest({ deck: YEAR_CODE_DECK })
  return (
    <Screen
      main={null}
      dock={
        <>
          <DockRow>
            <span class="dock-row-label">曜日テスト</span>
            <Segmented
              ariaLabel="曜日テストの問題数"
              options={[
                { id: 'fixed', label: '10問' },
                { id: 'endless', label: 'エンドレス' },
              ]}
              value={endless ? 'endless' : 'fixed'}
              onChange={(id) => changeEndless(id === 'endless')}
            />
          </DockRow>
          <TestFeatureList
            features={[
              d3.feature,
              codeLap.feature,
              weekday.feature,
              weekdayParts.feature,
              slide.feature,
            ]}
          />
          {d3.overlay}
          {codeLap.overlay}
          {weekday.overlay}
          {weekdayParts.overlay}
          {slide.overlay}
        </>
      }
    />
  )
}

function WeekdayTab({ numbers, bookmarks, onToggleBm }: Props) {
  return (
    <SubTabGroup
      storageKey="subtab.weekday"
      tabs={[
        {
          id: 'code',
          label: '年コード',
          render: () => (
            <D3Tab
              numbers={numbers}
              bookmarks={bookmarks}
              onToggleBm={onToggleBm}
            />
          ),
        },
        {
          id: 'map',
          label: '年マップ',
          render: () => (
            <YearMapTab
              numbers={numbers}
              bookmarks={bookmarks}
              onToggleBm={onToggleBm}
            />
          ),
        },
        { id: 'calc', label: '曜日計算', render: () => <WeekdayCalcTab /> },
        {
          id: 'test',
          label: 'テスト',
          render: () => <WeekdayTestTab />,
        },
      ]}
    />
  )
}

export default WeekdayTab
