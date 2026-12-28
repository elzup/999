// カードの語の一覧の編集。数字の編集画面 (NumberDetailTab) と同じ見た目と操作
import { h } from 'preact'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { CardEntry } from '../data/schema'
import {
  fetchCardWords,
  saveCardWords,
  type CardRole,
  type CardWords,
} from '../lib/cardApi'
import {
  CARD_ROLES,
  fromDraft,
  pickRank,
  toDraft,
  type CardDraft,
  type CardRow,
} from '../lib/cardWords'
import { useNumberContext } from '../lib/numberContext'
import { repMark } from '../lib/repMark'
import { collectNumberTags } from '../lib/tags'
import { useBackGuard } from '../lib/useBackGuard'
import { baseText, setBase } from '../lib/wordTags'
import { CardFace } from './CardFace'
import { TagRow } from './NumberDetailTab'
import Screen, { DockBar, QuitButton } from './Screen'

const RATINGS = [-1, 0, 1, 2, 3]

type Props = { c: CardEntry; token: string; onClose: () => void }

export default function CardEditor({ c, token, onClose }: Props) {
  const cardId = c.suit + c.rank
  const [doc, setDoc] = useState<CardWords | null>(null)
  const [draft, setDraft] = useState<CardDraft>({ rows: [], picks: [] })
  const [dirty, setDirty] = useState(false)
  const [status, setStatus] = useState('読み込み中…')
  const [saving, setSaving] = useState(false)
  const added = useRef(0)
  const ctx = useNumberContext()
  const knownTags = useMemo(
    () =>
      collectNumberTags(ctx?.numbers ?? []).map(({ tag, count }) => ({
        tag,
        count,
        name: ctx?.tagNames?.[tag],
      })),
    [ctx?.numbers, ctx?.tagNames]
  )

  const open = (next: CardWords) => {
    setDoc(next)
    setDraft(toDraft(next))
    setDirty(false)
  }

  useEffect(() => {
    fetchCardWords(cardId, token)
      .then((next) => {
        open(next)
        setStatus('')
      })
      .catch((error) => setStatus(String(error.message)))
  }, [cardId, token])

  const change = (next: Partial<CardDraft>) => {
    setDraft((prev) => ({ ...prev, ...next }))
    setDirty(true)
    setStatus('')
  }
  const edit = (key: string, patch: Partial<CardRow>) =>
    change({
      rows: draft.rows.map((r) => (r.key === key ? { ...r, ...patch } : r)),
    })
  const add = (role: CardRole) => {
    added.current += 1
    const row = {
      key: `new-${added.current}`,
      role,
      word: '',
      kana: '',
      rating: null,
    }
    change({ rows: [...draft.rows, row] })
  }

  const save = async () => {
    if (!doc || saving) return false
    setSaving(true)
    setStatus('保存中…')
    try {
      const body = { ...fromDraft(draft, baseText), updatedAt: doc.updatedAt }
      open(await saveCardWords(cardId, token, body))
      setStatus('保存しました')
      return true
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error))
      return false
    } finally {
      setSaving(false)
    }
  }

  // 閉じるときは保存してから。失敗したら画面に残して理由を出す (2 度目は捨てて閉じる)
  const failed = useRef(false)
  const close = async () => {
    if (!dirty || failed.current || (await save())) return onClose()
    failed.current = true
  }
  useBackGuard(true, onClose)

  const card = (row: CardRow) => {
    const rank = draft.picks.indexOf(row.key) + 1
    const ranks = Math.max(2, draft.picks.length + 1)
    return (
      <li key={row.key} class={'nd-card' + (rank ? ' rep' : '')}>
        <div class="nd-card-head">
          <span class="nd-slot">
            {CARD_ROLES.find(([role]) => role === row.role)?.[1]}
          </span>
          {row.imageUrl ? (
            <img class="nd-img" src={row.imageUrl} alt={row.word} />
          ) : (
            <span class="nd-img empty" />
          )}
          <div class="nd-fields">
            <input
              class="nd-input"
              value={baseText(row.word)}
              placeholder="語"
              onInput={(e) =>
                edit(row.key, {
                  word: setBase(row.word, e.currentTarget.value),
                })
              }
            />
            <input
              class="nd-input kana"
              value={row.kana}
              placeholder="よみ"
              onInput={(e) => edit(row.key, { kana: e.currentTarget.value })}
            />
          </div>
          <button
            type="button"
            class="nd-del"
            aria-label={`${row.word} を削除`}
            onClick={() =>
              change({
                rows: draft.rows.filter((r) => r.key !== row.key),
                picks: draft.picks.filter((k) => k !== row.key),
              })
            }
          >
            ×
          </button>
        </div>
        <TagRow
          word={row.word}
          knownTags={knownTags}
          onApply={(apply) => edit(row.key, { word: apply(row.word) })}
        />
        <div class="nd-card-foot">
          <div class="nd-rank-group" role="group" aria-label="代表">
            {Array.from({ length: ranks }, (_, i) => i + 1).map((n) => (
              <button
                key={n}
                class={'nd-rank' + (rank === n ? ' on' : '')}
                aria-pressed={rank === n}
                disabled={!row.word}
                onClick={() =>
                  change({ picks: pickRank(draft.picks, row.key, n) })
                }
              >
                {repMark(n)}
              </button>
            ))}
          </div>
          <div class="nd-rate">
            {RATINGS.map((v) => (
              <button
                key={v}
                class={'nd-rate-btn' + (row.rating === v ? ' on' : '')}
                onClick={() =>
                  edit(row.key, { rating: row.rating === v ? null : v })
                }
              >
                {v > 0 ? `+${v}` : v}
              </button>
            ))}
          </div>
        </div>
      </li>
    )
  }

  // 一覧は下から上へ (人の先頭が親指側)
  const main = doc ? (
    <ul class="nd-cards stack-up" style={{ '--stack-gap': '8px' }}>
      {CARD_ROLES.flatMap(([role]) =>
        draft.rows.filter((r) => r.role === role).map(card)
      )}
    </ul>
  ) : null

  const dock = (
    <div class="nd-dock">
      <DockBar>
        <span class="detail-id">
          <CardFace c={c} />
        </span>
        <span class="card-editor-status" role="status">
          {status}
        </span>
        <QuitButton label="閉じる" onClick={close} />
      </DockBar>
      {doc ? (
        <div class="nd-editrow">
          {CARD_ROLES.map(([role, label]) => (
            <button key={role} class="nd-add" onClick={() => add(role)}>
              ＋{label}
            </button>
          ))}
          <button class="nd-save" disabled={!dirty || saving} onClick={save}>
            保存
          </button>
        </div>
      ) : null}
    </div>
  )

  return <Screen main={main} dock={dock} />
}
