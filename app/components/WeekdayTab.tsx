import { h } from 'preact'
import type { NumberEntry } from '../data/schema'
import D3Tab from './D3Tab'
import WeekdayCalcTab from './WeekdayCalcTab'
import YearMapTab from './YearMapTab'
import { useSlideTest } from './SlideLauncher'
import TestFeatureList from './TestFeatureList'
import { useD3CheckTest } from './D3CheckTest'
import { useWeekdayQuizTest } from './WeekdayQuizTest'
import SubTabGroup from './SubTabGroup'
import Screen from './Screen'
import { yearCodeDeck } from './slideDecks'

type Props = {
  numbers: NumberEntry[]
  bookmarks: Set<string>
  onToggleBm: (key: string) => void
}

// D3_LIST は定数なので、デッキは 1 度作れば足りる
const YEAR_CODE_DECK = yearCodeDeck()

// 曜日グループのテストはすべてここに並べる (年コード・曜日計算のタブには置かない)
function WeekdayTestTab() {
  const d3 = useD3CheckTest()
  const weekday = useWeekdayQuizTest('whole')
  const weekdayParts = useWeekdayQuizTest('parts')
  const slide = useSlideTest({ deck: YEAR_CODE_DECK })
  return (
    <Screen
      main={null}
      dock={
        <>
          <TestFeatureList
            features={[
              d3.feature,
              weekday.feature,
              weekdayParts.feature,
              slide.feature,
            ]}
          />
          {d3.overlay}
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
