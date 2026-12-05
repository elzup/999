import type { ComponentChildren } from 'preact'
import type { Chunk } from '../lib/mlNumbers'

type Props = {
  /** layoutRows の結果 (行 → 組 → 塊) */
  rows: Chunk[][][]
  /** 塊 1 つ分の中身 (桁のセル)。塊の枠と組の枠はここが描く */
  renderChunk: (chunk: Chunk) => ComponentChildren
  chunkClass?: (chunk: Chunk) => string
  onChunkClick?: (chunk: Chunk) => void
}

/**
 * 記憶・回答・答え合わせで同じ並びのグリッド。3 桁の塊を 6 桁の組の枠で囲む。
 * 3 つの画面で桁の位置が動かないので、記憶したときの «どの辺にあったか» が回答でも使える。
 * 読む順 (1 行目が上) のまま。下から積むと読み順が行番号と逆になる (BinaryTest と同じ)
 */
function MLNumbersGrid({ rows, renderChunk, chunkClass, onChunkClick }: Props) {
  return (
    <div class="ml-grid">
      {rows.map((pairs, ri) => (
        <div key={ri} class="ml-row">
          {pairs.map((chunks) => (
            <div key={chunks[0].pair} class="ml-pair">
              {chunks.map((chunk) => (
                <div
                  key={chunk.index}
                  class={'ml-chunk ' + (chunkClass?.(chunk) ?? '')}
                  onClick={onChunkClick ? () => onChunkClick(chunk) : undefined}
                >
                  {renderChunk(chunk)}
                </div>
              ))}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

export default MLNumbersGrid
