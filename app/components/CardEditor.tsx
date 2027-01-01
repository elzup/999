// カードの語の一覧の編集。欄は番号の編集画面 (NumberDetailTab) と同じ部品 (WordEditCard・WordCardMenu・TagRow) で描く。
// 保存は «保存» でまとめて送る (番号は操作ごとに送る)。人・物・動作の切り替えとタグ・印はその場で送る
import { h } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { cardLabel } from '../../src/card-rules.js'
import type { CardEntry } from '../data/schema'
import { cardPegId, fetchPeg, saveCard, sendCardOps } from '../lib/cardApi'
import {
  CARD_ROLES,
  cardGradeOf,
  cardRankeyOf,
  isChangedRow,
  NO_TAGS,
  numberOfCard,
  pickRank,
  tagOps,
  tagsOf,
  toDraft,
  type CardDraft,
  type CardRole,
  type CardRow,
  type PegItem,
} from '../lib/cardWords'
import { useKnownTags } from '../lib/knownTags'
import type { DbOp } from '../lib/pegOps'
import type { WordTags } from '../lib/wordTags'
import { nextRatingValue } from '../lib/numberDetail'
import { useBackGuard } from '../lib/useBackGuard'
import { wordImage } from '../lib/wordImage'
import { CardFace } from './CardFace'
import { CardGradeBadge } from './GradeBadge'
import Rankey from './Rankey'
import Screen, { DockBar, QuitButton } from './Screen'
import TagRow from './TagRow'
import WordCardMenu from './WordCardMenu'
import WordEditCard, {
  ImageRank,
  RatingGroup,
  RepRankGroup,
  repRanksFor,
} from './WordEditCard'

const CARD_SIDES = CARD_ROLES.map(([id, label]) => ({ id, label }))
const roleLabel = (role: CardRole) =>
  CARD_ROLES.find(([id]) => id === role)?.[1] ?? role

type Props = { c: CardEntry; token: string; onClose: () => void }

export default function CardEditor({ c, token, onClose }: Props) {
  const number = numberOfCard(c)
  const cardKey = c.suit + c.rank
  const [items, setItems] = useState<PegItem[] | null>(null)
  const [shared, setShared] = useState<PegItem[]>([])
  const [draft, setDraft] = useState<CardDraft>({ rows: [], picks: [] })
  const [dirty, setDirty] = useState(false)
  const [status, setStatus] = useState('読み込み中…')
  const [saving, setSaving] = useState(false)
  const [switching, setSwitching] = useState(false)
  const added = useRef(0)
  const knownTags = useKnownTags()

  const open = (next: PegItem[]) => {
    setItems(next)
    setDraft(toDraft(next))
    setDirty(false)
  }

  useEffect(() => {
    const fail = (error: Error) => setStatus(error.message)
    fetchPeg(cardPegId(c), 'card')
      .then((next) => {
        open(next)
        setStatus('')
      })
      .catch(fail)
    if (number) fetchPeg(`dec:${number}`, 'number').then(setShared).catch(fail)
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
      // 流用する word のタグは word に付いている。この peg の印 (marks) はまだ無い
      tags: from ? { ...tagsOf(from), marks: [] } : NO_TAGS,
    }
    change({ rows: [...draft.rows, row] })
  }
  const remove = (row: CardRow) =>
    change({
      rows: draft.rows.filter((r) => r.key !== row.key),
      picks: draft.picks.filter((k) => k !== row.key),
    })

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
      fetchPeg(cardPegId(c), 'card')
        .then(open)
        .catch(() => {})
      return false
    } finally {
      setSaving(false)
    }
  }

  // 側・タグ・印は word と assignment に付く (word は番号と共有) ので、下書きに入れずその場で送る。
  // 送った行は読み直した値に合わせ、ほかの行の書きかけは残す
  const sendNow = async (
    row: CardRow,
    ops: DbOp[],
    patch: Partial<CardRow>,
    message: string
  ) => {
    if (!ops.length || switching) return
    setSwitching(true)
    setStatus('送信中…')
    try {
      const next = await sendCardOps(c, token, ops)
      setItems(next)
      // 送った行は読み直した中身 (サーバーが書いた値) に合わせる。読めなければ送った値
      const saved = next.find((i) => i.id === row.id)
      const fresh = saved
        ? { role: saved.word.role, tags: tagsOf(saved) }
        : patch
      setDraft((prev) => ({
        ...prev,
        rows: prev.rows.map((r) =>
          r.key === row.key ? { ...r, ...fresh } : r
        ),
      }))
      setStatus(message)
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error))
    } finally {
      setSwitching(false)
    }
  }
  const switchRole = (row: CardRow, role: CardRole) =>
    row.wordId
      ? sendNow(
          row,
          [{ op: 'word', wordId: row.wordId, role }],
          { role },
          `${row.text} を${roleLabel(role)}にしました`
        )
      : undefined
  const retag = (row: CardRow, next: WordTags) =>
    sendNow(
      row,
      tagOps(cardPegId(c), row, row.tags, next),
      { tags: next },
      `${row.text} のタグ・印を保存しました`
    )

  // 閉じるときは保存してから。失敗したら画面に残して理由を出す (2 度目は捨てて閉じる)
  const failed = useRef(false)
  const close = async () => {
    if (!dirty || failed.current || (await save())) return onClose()
    failed.current = true
  }
  useBackGuard(true, onClose)

  const card = (row: CardRow) => {
    const rank = draft.picks.indexOf(row.key) + 1
    const isChanged = items ? isChangedRow(row, items) : false
    const grade = cardGradeOf(row.kana)
    const isOwn = grade?.key === cardKey
    // よみが別の札に読める・札に読めないときの目印 (番号の ⚠ と同じ)。よみが空なら出さない
    const warn =
      row.kana.trim() && !isOwn ? (grade ? cardLabel(grade.key) : '?') : null
    return (
      <WordEditCard
        key={row.key}
        isRep={rank > 0}
        isDraft={isChanged}
        slot={
          <>
            {roleLabel(row.role)}
            {isChanged ? (
              <span class="nd-draft-tag">{row.id ? '未保存' : '新規'}</span>
            ) : null}
            {warn ? (
              <span
                class="nd-read-warn"
                title={
                  grade
                    ? `カードの規則では ${cardLabel(grade.key)}`
                    : 'カードの規則で読めないよみ'
                }
              >
                ⚠{warn}
              </span>
            ) : null}
          </>
        }
        image={
          <button
            type="button"
            class="nd-img-btn"
            disabled
            aria-label={`${row.text} の画像`}
            title="カードの語の画像は、まだここで選び直せません"
          >
            {row.imageUrl ? (
              <img
                class="nd-img"
                loading="lazy"
                {...wordImage(row.imageUrl, 40, row.tags.work === 'g')}
                alt={row.text}
              />
            ) : (
              <span class="nd-img empty" />
            )}
            <ImageRank rank={rank} />
          </button>
        }
        word={{ value: row.text, onInput: (text) => edit(row.key, { text }) }}
        kana={{ value: row.kana, onInput: (kana) => edit(row.key, { kana }) }}
        menu={
          <WordCardMenu
            sides={CARD_SIDES}
            side={row.role}
            sideWhy={
              !row.wordId || isChanged
                ? '保存してから変えられます'
                : switching
                  ? '切り替え中…'
                  : null
            }
            onSwitchSide={(next) => switchRole(row, next as CardRole)}
            items={[
              {
                label: '削除',
                why: null,
                danger: true,
                onSelect: () => remove(row),
              },
            ]}
          />
        }
        // 書きかけの行は保存すると別の word になりうるので、保存してから付ける
        below={
          <TagRow
            value={row.tags}
            knownTags={knownTags}
            onChange={(next) => retag(row, next)}
            readOnlyWhy={
              !row.id || !row.wordId
                ? '保存するとタグを付けられます'
                : isChanged
                  ? '書きかけを保存するとタグを変えられます'
                  : switching
                    ? '送信中…'
                    : undefined
            }
          />
        }
        foot={
          <>
            {/* 番号の欄と同じく rankey と格のバッジを並べる。rankey は 999 の記号だけで、濁・抜促 は格で見る (D-0365) */}
            {grade && isOwn ? (
              <>
                <Rankey value={cardRankeyOf(row.kana) ?? ''} />
                <CardGradeBadge grade={grade} />
              </>
            ) : null}
            <RepRankGroup
              ranks={repRanksFor(draft.picks.length)}
              value={rank || null}
              disabled={!row.text}
              onPick={(n) =>
                change({ picks: pickRank(draft.picks, row.key, n) })
              }
            />
            <RatingGroup
              value={row.rating}
              disabled={!row.text}
              onRate={(value) =>
                edit(row.key, { rating: nextRatingValue(row.rating, value) })
              }
            />
          </>
        }
      />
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
