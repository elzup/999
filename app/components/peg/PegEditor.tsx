// 合意した ER の peg の編集画面。一覧は下から積み、操作は下側に置く (親指の届く側)
import { useCallback, useEffect, useState } from 'preact/hooks'
import {
  fetchPeg,
  sendPegOp,
  type PegCategory,
  type PegItem,
  type PegOp,
  type PegRole,
  type PegView,
} from '../../lib/pegApi'
import './peg.css'

const CATEGORY_LABEL: Record<PegCategory, string> = {
  number: '番号',
  date: '日付',
  time: '時刻',
  hex: 'FF',
  card: 'トランプ',
}
const ROLE_LABEL: Record<PegRole, string> = {
  person: '人',
  action: '行動',
  object: '物',
}

/** 日付・時刻としての読み方。10 月と 10 時台は 0 始まりの peg を使う */
function readingOf(key: string, category: PegCategory) {
  if (category === 'date')
    return key.startsWith('0')
      ? `10/${Number(key.slice(1))}`
      : `${key.slice(0, -2)}/${Number(key.slice(-2))}`
  if (category === 'time')
    return key.startsWith('0')
      ? `10:${key.slice(1)}`
      : `${key.slice(0, -2)}:${key.slice(-2)}`
  return key
}

const repIds = (items: PegItem[]) =>
  items
    .filter((i) => i.repRank)
    .sort((a, b) => a.repRank! - b.repRank!)
    .map((i) => i.id)

type RowProps = {
  item: PegItem
  roles: PegRole[]
  readOnly: boolean
  onOp: (op: PegOp) => void
  onToggleRep: () => void
  pegId: string
}

function Row({ item, roles, readOnly, onOp, onToggleRep, pegId }: RowProps) {
  const [kana, setKana] = useState(item.kana)
  const [to, setTo] = useState('')
  useEffect(() => setKana(item.kana), [item.kana])
  const saveKana = () => {
    if (kana !== item.kana) onOp({ op: 'update', pegId, id: item.id, kana })
  }
  return (
    <li class="peg-row">
      {item.imageUrl ? (
        <img class="peg-thumb" src={item.imageUrl} alt="" loading="lazy" />
      ) : (
        <span class="peg-thumb" />
      )}
      <span class="peg-word">
        {item.word.text}
        {item.work && (
          <small>{item.work.short || item.work.title || item.work.code}</small>
        )}
      </span>
      <input
        class="peg-kana"
        aria-label="よみ"
        value={kana}
        disabled={readOnly}
        onInput={(e) => setKana(e.currentTarget.value)}
        onBlur={saveKana}
      />
      <span class="peg-seg">
        {roles.map((role) => (
          <button
            key={role}
            class={item.word.role === role ? 'is-on' : ''}
            disabled={readOnly}
            onClick={() =>
              onOp({ op: 'role', pegId, wordId: item.word.id, role })
            }
          >
            {ROLE_LABEL[role]}
          </button>
        ))}
      </span>
      <button
        class={item.repRank ? 'peg-btn is-on' : 'peg-btn'}
        disabled={readOnly}
        onClick={onToggleRep}
      >
        {item.repRank ? `代表${item.repRank}` : '代表'}
      </button>
      <span class="peg-move">
        <input
          aria-label="移す先の番号"
          inputMode="numeric"
          placeholder="番号"
          value={to}
          disabled={readOnly}
          onInput={(e) => setTo(e.currentTarget.value)}
        />
        <button
          class="peg-btn"
          disabled={readOnly || !/^\d{3,4}$/.test(to)}
          onClick={() =>
            onOp({ op: 'move', pegId, id: item.id, toPegId: `dec:${to}` })
          }
        >
          移す
        </button>
      </span>
      <button
        class="peg-btn is-danger"
        disabled={readOnly}
        onClick={() => onOp({ op: 'remove', pegId, id: item.id })}
      >
        外す
      </button>
    </li>
  )
}

function AddForm({
  pegId,
  category,
  roles,
  onOp,
}: {
  pegId: string
  category: PegCategory
  roles: PegRole[]
  onOp: (op: PegOp) => void
}) {
  const [text, setText] = useState('')
  const [kana, setKana] = useState('')
  const [role, setRole] = useState<PegRole>('person')
  const submit = (e: Event) => {
    e.preventDefault()
    if (!text.trim()) return
    onOp({
      op: 'add',
      pegId,
      category,
      newWord: { text: text.trim(), role, work_id: null },
      kana: kana.trim(),
    })
    setText('')
    setKana('')
  }
  return (
    <form class="peg-add" onSubmit={submit}>
      <input
        aria-label="語"
        placeholder="語"
        value={text}
        onInput={(e) => setText(e.currentTarget.value)}
      />
      <input
        aria-label="よみ"
        placeholder="よみ"
        value={kana}
        onInput={(e) => setKana(e.currentTarget.value)}
      />
      <span class="peg-seg">
        {roles.map((r) => (
          <button
            type="button"
            key={r}
            class={role === r ? 'is-on' : ''}
            onClick={() => setRole(r)}
          >
            {ROLE_LABEL[r]}
          </button>
        ))}
      </span>
      <button type="submit" class="peg-btn">
        追加
      </button>
    </form>
  )
}

export default function PegEditor() {
  const [key, setKey] = useState('123')
  const [category, setCategory] = useState<PegCategory>('number')
  const [view, setView] = useState<PegView | null>(null)
  const [message, setMessage] = useState('')
  const pegId = `dec:${key}`

  const load = useCallback(
    () =>
      fetchPeg(pegId, category).then(
        (v) => {
          setView(v)
          setMessage('')
        },
        (error: Error) => {
          setView(null)
          setMessage(error.message)
        }
      ),
    [pegId, category]
  )
  useEffect(() => void load(), [load])

  const apply = (op: PegOp) =>
    sendPegOp(op).then(load, (error: Error) => setMessage(error.message))

  const step = (delta: number) =>
    setKey((k) => String((Number(k) + delta + 1000) % 1000).padStart(3, '0'))
  // 番号の語を借りて出しているときは、番号の側を書き換えないように操作を止める
  const borrowed = view !== null && view.source !== view.category
  const roles: PegRole[] = ['person', 'object']
  const toggleRep = (item: PegItem) => {
    const current = repIds(view!.items)
    const ids = item.repRank
      ? current.filter((id) => id !== item.id)
      : [...current, item.id]
    void apply({ op: 'reps', pegId, category, ids })
  }

  return (
    <main class="peg-screen">
      <ul class="peg-list">
        {[...(view?.items ?? [])].reverse().map((item) => (
          <Row
            key={item.id}
            item={item}
            roles={roles}
            pegId={pegId}
            readOnly={borrowed}
            onOp={apply}
            onToggleRep={() => toggleRep(item)}
          />
        ))}
      </ul>
      <div class="peg-dock">
        {borrowed && (
          <p class="peg-note">
            この{CATEGORY_LABEL[category]}
            には割り当てがないので、番号の語を出しています。下で追加すると、ここだけの語になります。
          </p>
        )}
        {message && <p class="peg-error">{message}</p>}
        <AddForm pegId={pegId} category={category} roles={roles} onOp={apply} />
        <div class="peg-nav">
          <button class="peg-btn" onClick={() => step(-1)} aria-label="前">
            ‹
          </button>
          <input
            class="peg-key"
            aria-label="番号"
            inputMode="numeric"
            value={key}
            onChange={(e) =>
              /^\d{3,4}$/.test(e.currentTarget.value) &&
              setKey(e.currentTarget.value)
            }
          />
          <button class="peg-btn" onClick={() => step(1)} aria-label="次">
            ›
          </button>
          <button
            class={view?.bookmarked ? 'peg-btn is-on' : 'peg-btn'}
            onClick={() =>
              apply({ op: 'bookmark', pegId, on: !view?.bookmarked })
            }
          >
            ブクマ
          </button>
        </div>
        <span class="peg-seg peg-tabs">
          {(view?.categories ?? ['number'])
            .filter((c) => c in CATEGORY_LABEL)
            .map((c) => (
              <button
                key={c}
                class={category === c ? 'is-on' : ''}
                onClick={() => setCategory(c)}
              >
                {CATEGORY_LABEL[c]} {readingOf(key, c)}
              </button>
            ))}
        </span>
      </div>
    </main>
  )
}
