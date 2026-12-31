// カードの語の一覧の編集。数字の編集画面 (NumberDetailTab) と同じ見た目と操作
import { h } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import type { CardEntry } from '../data/schema'
import { cardPegId, fetchPeg, saveCard } from '../lib/cardApi'
import {
  CARD_ROLES,
  numberOfCard,
  pickRank,
  toDraft,
  type CardDraft,
  type CardRole,
  type CardRow,
  type PegItem,
} from '../lib/cardWords'
import { repMark } from '../lib/repMark'
import { useBackGuard } from '../lib/useBackGuard'
import { CardFace } from './CardFace'
import Screen, { DockBar, QuitButton } from './Screen'

const RATINGS = [-1, 0, 1, 2, 3]

type Props = { c: CardEntry; token: string; onClose: () => void }

export default function CardEditor({ c, token, onClose }: Props) {
  const number = numberOfCard(c)
  const [items, setItems] = useState<PegItem[] | null>(null)
  const [shared, setShared] = useState<PegItem[]>([])
  const [draft, setDraft] = useState<CardDraft>({ rows: [], picks: [] })
  const [dirty, setDirty] = useState(false)
  const [status, setStatus] = useState('読み込み中…')
  const [saving, setSaving] = useState(false)
  const added = useRef(0)

  const open = (next: PegItem[]) => {
    setItems(next)
    setDraft(toDraft(next))
    setDirty(false)
  }

  useEffect(() => {
    const fail = (error: Error) => setStatus(error.message)
    fetchPeg(cardPegId(c), 'card', token)
      .then((next) => {
        open(next)
        setStatus('')
      })
      .catch(fail)
    if (number)
      fetchPeg(`dec:${number}`, 'number', token).then(setShared).catch(fail)
  }, [cardPegId(c), token])

  const change = (next: Partial<CardDraft>) => {
    setDraft((prev) => ({ ...prev, ...next }))
    setDirty(true)
    setStatus('')
  }
  const edit = (key: string, patch: Partial<CardRow>) =>
    change({
      rows: draft.rows.map((r) => (r.key === key ? { ...r, ...patch } : r)),
    })
  const add = (role: CardRole, from?: PegItem) => {
    added.current += 1
    const row: CardRow = {
      key: `new-${added.current}`,
      role,
      wordId: from?.word.id,
      text: from?.word.text ?? '',
      kana: from?.kana ?? '',
      rating: null,
    }
    change({ rows: [...draft.rows, row] })
  }

  const save = async () => {
    if (!items || saving) return false
    setSaving(true)
    setStatus('保存中…')
    try {
      open(await saveCard(c, token, items, draft))
      setStatus('保存しました')
      return true
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error))
      // 途中まで保存されていることがあるので読み直す
      fetchPeg(cardPegId(c), 'card', token)
        .then(open)
        .catch(() => {})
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
          <span class="nd-img-wrap">
            {row.imageUrl ? (
              <img class="nd-img" src={row.imageUrl} alt={row.text} />
            ) : (
              <span class="nd-img empty" />
            )}
            {rank ? (
              <span class="nd-img-rank" aria-hidden="true">
                {rank}
              </span>
            ) : null}
          </span>
          <div class="nd-fields">
            <input
              class="nd-input"
              value={row.text}
              placeholder="語"
              onInput={(e) => edit(row.key, { text: e.currentTarget.value })}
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
            aria-label={`${row.text} を削除`}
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
        <div class="nd-card-foot">
          <div class="nd-rank-group" role="group" aria-label="代表">
            {Array.from({ length: ranks }, (_, i) => i + 1).map((n) => (
              <button
                key={n}
                class={'nd-rank' + (rank === n ? ' on' : '')}
                aria-pressed={rank === n}
                disabled={!row.text}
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
  const main = items ? (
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
      {items && shared.length ? (
        <div class="card-shared">
          <span>{number} の語</span>
          {shared
            .filter((s) => !draft.rows.some((r) => r.wordId === s.word.id))
            .map((s) => (
              <button
                key={s.id}
                class="nd-add"
                onClick={() => add(s.word.role, s)}
              >
                ＋{s.word.text}
              </button>
            ))}
        </div>
      ) : null}
      {items ? (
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
