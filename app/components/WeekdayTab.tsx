import { h } from 'preact'
import { useState } from 'preact/hooks'
import type { NumberEntry } from '../data/schema'
import D3Tab from './D3Tab'
import WeekdayCalcTab from './WeekdayCalcTab'
import YearMapTab from './YearMapTab'
import WeekMapTab from './WeekMapTab'
import WeekCodeTab from './WeekCodeTab'
import { YM_CODE_SPEC, YM_MAP_SPEC } from './weekCodeSpecs'
import {
  LEAP_DRILL,
  MOD7_DRILL,
  SUM_DRILL,
  useDrillTest,
} from './DrillQuizTest'
import { useSlideTest } from './SlideLauncher'
import TestFeatureList, { TestFeatureSection } from './TestFeatureList'
import { useD3CheckTest } from './D3CheckTest'
import { useYmCheckTest } from './YmCheckTest'
import { useCodeLapTest } from './CodeLapTest'
import { centuryLapItems, monthLapItems } from '../lib/codeLap'
import { useWeekdayQuizTest } from './WeekdayQuizTest'
import SubTabGroup from './SubTabGroup'
import Screen, { DockRow } from './Screen'
import { Segmented } from './Segmented'
import { yearCodeDeck, ymCodeDeck } from './slideDecks'

type Props = {
  numbers: NumberEntry[]
  /** 10〜12 月の日付の辞書 (MYマップの 1015〜1224 の絵) */
  dates: NumberEntry[]
  bookmarks: Set<string>
  onToggleBm: (key: string) => void
}

// D3_LIST は定数なので、デッキは 1 度作れば足りる
const YEAR_CODE_DECK = yearCodeDeck()
const YM_CODE_DECK = ymCodeDeck()

// 曜日計算の表ごとの 1 周テスト。表は混ぜない
const CENTURY_LAP = {
  id: 'century-lap',
  title: '年頭 1周',
  recordsKey: 'centuryLap999',
  items: centuryLapItems,
}
const MONTH_LAP = {
  id: 'month-lap',
  title: '月コード 1周',
  recordsKey: 'monthLap999',
  items: () => monthLapItems(),
}

// 曜日グループのテストはすべてここに並べる (年コード・曜日計算のタブには置かない)
const ENDLESS_KEY = 'weekdayTest.endless'
// 分解の答え方: 年頭・月 を別々に (hm) か、YMコード 1 つで (ym)
const PARTS_KEY = 'weekdayTest.parts'

/** 端末に残す 2 択の切り替え。まだ選んだことが無ければ byDefault */
function useStoredFlag(
  key: string,
  on: string,
  byDefault = false
): [boolean, (next: boolean) => void] {
  const [value, setValue] = useState(() => {
    const stored = localStorage.getItem(key)
    return stored === null ? byDefault : stored === on
  })
  const change = (next: boolean) => {
    setValue(next)
    localStorage.setItem(key, next ? on : '')
  }
  return [value, change]
}

function WeekdayTestTab() {
  // 曜日テスト 2 つの問題数。エンドレスは «終了» を押すまで続く
  const [endless, setEndless] = useStoredFlag(ENDLESS_KEY, '1')
  // 分解の答えは YM が既定 (D-0316)。«年頭・月» を選んだ端末はそのまま
  const [partsYm, setPartsYm] = useStoredFlag(PARTS_KEY, 'ym', true)
  const d3 = useD3CheckTest()
  const ym = useYmCheckTest()
  const centuryLap = useCodeLapTest(CENTURY_LAP)
  const monthLap = useCodeLapTest(MONTH_LAP)
  const slide = useSlideTest({ deck: YEAR_CODE_DECK })
  const ymSlide = useSlideTest({ deck: YM_CODE_DECK })
  const weekday = useWeekdayQuizTest('whole', endless)
  // 記録が別なので両方持ち、切り替えで一覧に出す方を選ぶ
  const partsHm = useWeekdayQuizTest('parts', endless)
  const partsYmTest = useWeekdayQuizTest('partsYm', endless)
  const parts = partsYm ? partsYmTest : partsHm
  const leap = useDrillTest(LEAP_DRILL, endless)
  const sum = useDrillTest(SUM_DRILL, endless)
  const mod7 = useDrillTest(MOD7_DRILL, endless)
  return (
    <Screen
      main={null}
      dock={
        <>
          <TestFeatureSection label="コードを覚える">
            <TestFeatureList
              features={[
                d3.feature,
                ym.feature,
                centuryLap.feature,
                monthLap.feature,
                slide.feature,
                ymSlide.feature,
              ]}
            />
          </TestFeatureSection>
          <TestFeatureSection label="曜日を出す">
            <DockRow>
              <span class="dock-row-label">問題数</span>
              <Segmented
                ariaLabel="曜日テストの問題数"
                options={[
                  { id: 'fixed', label: '10問' },
                  { id: 'endless', label: 'エンドレス' },
                ]}
                value={endless ? 'endless' : 'fixed'}
                onChange={(id) => setEndless(id === 'endless')}
              />
            </DockRow>
            <DockRow>
              <span class="dock-row-label">分解の答え</span>
              <Segmented
                ariaLabel="分解の答え方"
                options={[
                  { id: 'hm', label: '年頭・月' },
                  { id: 'ym', label: 'YM' },
                ]}
                value={partsYm ? 'ym' : 'hm'}
                onChange={(id) => setPartsYm(id === 'ym')}
              />
            </DockRow>
            <TestFeatureList
              features={[
                weekday.feature,
                parts.feature,
                leap.feature,
                mod7.feature,
                sum.feature,
              ]}
            />
          </TestFeatureSection>
          {d3.overlay}
          {ym.overlay}
          {centuryLap.overlay}
          {monthLap.overlay}
          {slide.overlay}
          {ymSlide.overlay}
          {weekday.overlay}
          {partsHm.overlay}
          {partsYmTest.overlay}
          {leap.overlay}
          {sum.overlay}
          {mod7.overlay}
        </>
      }
    />
  )
}

function WeekdayTab({ numbers, dates, bookmarks, onToggleBm }: Props) {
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
        {
          id: 'ymcode',
          label: 'YMコード',
          render: () => (
            <WeekCodeTab
              spec={YM_CODE_SPEC}
              numbers={numbers}
              dates={dates}
              bookmarks={bookmarks}
              onToggleBm={onToggleBm}
            />
          ),
        },
        {
          id: 'ymmap',
          label: 'YMマップ',
          render: () => (
            <WeekMapTab
              spec={YM_MAP_SPEC}
              numbers={numbers}
              dates={dates}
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
