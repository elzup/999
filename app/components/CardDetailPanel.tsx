// カードの詳細。作りは番号の詳細 (NumDetailPanel) と同じ部品で、語の行が 人・物・動作 の 3 つ
import { h } from 'preact'
import { useState } from 'preact/hooks'
import { createPortal } from 'preact/compat'
import type { CardEntry } from '../data/schema'
import { useNumberContext } from '../lib/numberContext'
import { wordImage } from '../lib/wordImage'
import CardEditor from './CardEditor'
import { CardFace } from './CardFace'
import { IconEdit } from './Icons'
import { BookmarkButton } from './Screen'
import TaggedWord from './TaggedWord'
import { WordLine, type Kind } from './WordLine'

type Props = {
  c: CardEntry
  bookmarks: Set<string>
  onToggleBm: (key: string) => void
}

function CardDetailPanel({ c, bookmarks, onToggleBm }: Props) {
  const bmKey = 'c:' + c.suit + c.rank
  const isBm = bookmarks.has(bmKey)
  const [editing, setEditing] = useState(false)
  const token = useNumberContext()?.token

  const rows: [Kind, string, string | undefined][] = [
    ['kind-h', c.person, c.personImg],
    ['kind-m', c.object, c.objectImg],
    ['kind-a', c.action, c.actionImg],
  ]

  return (
    <div class="detail-panel">
      <div class="detail-row1">
        <div class="detail-idcol">
          <span class="detail-id">
            <CardFace c={c} />
          </span>
        </div>
        <div class="word-list">
          {rows.map(([kind, word, img]) => (
            <WordLine
              key={kind}
              kind={kind}
              image={
                img ? (
                  <img
                    class="wl-img"
                    loading="lazy"
                    {...wordImage(img, 34, word)}
                    alt={word}
                  />
                ) : (
                  <span class="wl-img empty" />
                )
              }
              word={<TaggedWord word={word} showNames />}
            />
          ))}
        </div>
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
      <div class="detail-foot">
        <div class="detail-foot-actions">
          <BookmarkButton on={isBm} onToggle={() => onToggleBm(bmKey)} />
          {token ? (
            <button
              class="detail-act act-edit"
              onClick={() => setEditing(true)}
            >
              <IconEdit />
              <span>編集</span>
            </button>
          ) : null}
        </div>
      </div>
    </div>
  )
}

export default CardDetailPanel
