import type { CardEntry } from '../data/schema'
import { cardValues } from '../data/cards'
import { CardFace } from './CardFace'
import { useState } from 'preact/hooks'
import { createPortal } from 'preact/compat'
import { useNumberContext } from '../lib/numberContext'
import { BookmarkButton } from './Screen'
import CardEditor from './CardEditor'

type Props = {
  c: CardEntry
  bookmarks: Set<string>
  onToggleBm: (key: string) => void
}

type CardValueItem = [
  label: string,
  val: string,
  score: number,
  img: string | undefined,
]

const ROLE_ORDER = ['人', '物', '動作']

function CardDetailPanel({ c, bookmarks, onToggleBm }: Props) {
  const bmKey = 'c:' + c.suit + c.rank
  const isBm = bookmarks.has(bmKey)
  const [editing, setEditing] = useState(false)
  const token = useNumberContext()?.token

  // 編集画面と同じ 人 → 物 → 動作 の順
  const items: CardValueItem[] = cardValues(c).sort(
    (a, b) => ROLE_ORDER.indexOf(a[0]) - ROLE_ORDER.indexOf(b[0])
  )
  const maxScore = items.length > 0 ? Math.max(...items.map(([, , s]) => s)) : 0

  return (
    <div class="detail-panel">
      <div class="detail-header">
        <span class="detail-id">
          <CardFace c={c} />
        </span>
      </div>
      {editing && token
        ? createPortal(
            <div class="edit-overlay">
              <CardEditor
                c={c}
                token={token}
                onClose={() => setEditing(false)}
              />
            </div>,
            document.body
          )
        : null}
      <div class="card-detail-body">
        {items.map(([label, val, score, img]) => {
          const isBest = score === maxScore
          const scoreWidth = `${(Math.max(0, Math.min(3, score)) / 3) * 100}%`
          return (
            <div
              class="card-detail-item"
              key={label}
              style={{ opacity: isBest ? 1 : 0.55 }}
            >
              <div class="cd-label">{label}</div>
              <div
                class="cd-val"
                style={{ fontWeight: isBest ? 'bold' : 'normal' }}
              >
                {val}
              </div>
              <div class="cd-scorebar">
                <div class="cd-scorefill" style={{ width: scoreWidth }} />
              </div>
              <div style={{ fontSize: '10px', color: 'var(--text2)' }}>
                {score}/3
              </div>
              {img ? (
                <img class="cd-img" loading="lazy" src={img} alt={val} />
              ) : null}
            </div>
          )
        })}
      </div>
      {/* カードの操作は ★ だけ (NumDetailPanel と同じ)。閉じる・前後は DetailSheet */}
      <div class="detail-foot-actions">
        {token ? (
          <button class="card-edit-open" onClick={() => setEditing(true)}>
            編集
          </button>
        ) : null}
        <BookmarkButton on={isBm} onToggle={() => onToggleBm(bmKey)} />
      </div>
    </div>
  )
}

export default CardDetailPanel
