import { useMemo } from 'preact/hooks'
import type { NumberEntry } from '../data/schema'
import {
  CHUNK_DIGITS,
  diffChunks,
  layoutRows,
  type AnswerCells,
  type ChunkResult,
} from '../lib/mlNumbers'
import { useSelection } from '../lib/useSelection'
import DetailSheet from './DetailSheet'
import MLNumbersGrid from './MLNumbersGrid'
import NumDetailPanel from './NumDetailPanel'
import Screen, { DockBar, QuitButton } from './Screen'

type Props = {
  digits: string
  cells: AnswerCells
  score: number
  /** 記憶に使った秒 */
  memoTime: number
  numbers: NumberEntry[]
  onClose: () => void
}

const isFullChunk = (chunk: ChunkResult) => chunk.digits.length === CHUNK_DIGITS

const answeredNum = (chunk: ChunkResult): string | null =>
  chunk.state === 'miss' && chunk.user.every((digit) => digit !== '')
    ? chunk.user.join('')
    : null

/**
 * 答え合わせ。記憶と同じ並びで、塊ごとに 正解 / 間違い / 空欄 を塗る。
 * 3 桁の塊をタップすると辞書 (NumDetailPanel) を出す。間違えた塊は、
 * 書いてしまった番号の語も下に積んで、何と取り違えたかを見られるようにする。
 */
function MLNumbersResult({
  digits,
  cells,
  score,
  memoTime,
  numbers,
  onClose,
}: Props) {
  const results = useMemo(() => diffChunks(cells, digits), [cells, digits])
  const rows = useMemo(() => layoutRows(results), [results])
  const byNum = useMemo(
    () => new Map(numbers.map((entry) => [entry.num, entry])),
    [numbers]
  )
  // 末尾の 2 桁の塊は辞書の番号ではないので選べない
  const order = useMemo(
    () => results.filter(isFullChunk).map((chunk) => chunk.index),
    [results]
  )
  const { selected, toggle, clear, nav } = useSelection<number>(
    order,
    (i) => results[i].digits
  )

  const counts = {
    match: results.filter((r) => r.state === 'match').length,
    miss: results.filter((r) => r.state === 'miss').length,
  }

  const main = (
    <MLNumbersGrid
      rows={rows}
      chunkClass={(chunk) => {
        const result = results[chunk.index]
        return (
          'is-' +
          result.state +
          (isFullChunk(result) ? '' : ' is-static') +
          (selected === chunk.index ? ' is-selected' : '')
        )
      }}
      onChunkClick={(chunk) => {
        if (isFullChunk(results[chunk.index])) toggle(chunk.index)
      }}
      renderChunk={(chunk) => {
        const result = results[chunk.index]
        return (
          <span class="ml-answer">
            <span class="ml-digits">
              {[...result.digits].map((digit, j) => (
                <span key={j} class="ml-d">
                  {digit}
                </span>
              ))}
            </span>
            {result.state === 'miss' ? (
              <span class="ml-digits is-user">
                {result.user.map((digit, j) => (
                  <span
                    key={j}
                    class={
                      'ml-d' + (digit === result.digits[j] ? '' : ' is-wrong')
                    }
                  >
                    {digit || '·'}
                  </span>
                ))}
              </span>
            ) : null}
          </span>
        )
      }}
    />
  )

  const picked = selected === null ? null : results[selected]
  const pickedEntry = picked ? byNum.get(picked.digits) : undefined
  const answered = picked ? answeredNum(picked) : null
  const answeredEntry = answered ? byNum.get(answered) : undefined
  const pickedNote =
    picked === null
      ? ''
      : picked.state === 'match'
        ? '正解'
        : picked.state === 'blank'
          ? '空欄'
          : `回答 ${picked.user.map((d) => d || '·').join('')}` +
            (answeredEntry ? ' (下に回答の語)' : '')

  const panel =
    picked && pickedEntry ? (
      <DetailSheet
        stacked={Boolean(answeredEntry)}
        head={{ id: picked.digits, sub: pickedNote }}
        nav={nav}
        onClose={clear}
      >
        <NumDetailPanel d={pickedEntry} />
        {answeredEntry ? <NumDetailPanel d={answeredEntry} /> : null}
      </DetailSheet>
    ) : null

  return (
    <Screen
      isTest
      class="quiz-screen ml-screen"
      main={main}
      panel={panel}
      dock={
        <DockBar
          title={
            <>
              結果 <span class="ml-mono">{score}</span>/{digits.length}
            </>
          }
          sub={`記憶 ${memoTime}s · 正解 ${counts.match} · 誤り ${counts.miss} 塊 · 塊をタップで辞書`}
        >
          <QuitButton label="閉じる" onClick={onClose} />
        </DockBar>
      }
    />
  )
}

export default MLNumbersResult
