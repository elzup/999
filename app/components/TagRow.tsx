// word のタグと印の行。番号とカードの編集画面の欄で同じものを使う
import { useState } from 'preact/hooks'
import { tagNameOf, useLongTagNames, useTagNames } from '../lib/tagNames'
import {
  isAttrTag,
  LABELS,
  MARK_TOGGLES,
  type MarkTarget,
  type MarkToggle,
  normalizeTag,
  suggestTags,
  type TagSuggestion,
  type WordTags,
} from '../lib/wordTags'

/**
 * タグ (1 つまで) と印を見せて付け外しする行。値は DB の行と同じ分け方 (WordTags) で受け、
 * 変えた後の値を onChange で返す (送るのは使う側)。
 * 行は常に出す。タグの有無で出し入れするとカードの高さが変わって画面が揺れる
 */
export default function TagRow({
  value,
  lockedWork,
  canCreateTag = false,
  knownTags,
  onChange,
  readOnlyWhy,
}: {
  value: WordTags
  /** 外せない・替えられないタグ (番号のタグ違いで分けた語。外すとカードそのものが消える) */
  lockedWork?: string
  /** 候補に無いタグを新しく作れるか (番号の旧 API だけ。/db は works に無いタグを断る) */
  canCreateTag?: boolean
  knownTags: TagSuggestion[]
  onChange: (next: WordTags) => void
  /** 書き換えられない理由。あれば付いているタグと印を見せるだけにする */
  readOnlyWhy?: string
}) {
  const isReadOnly = Boolean(readOnlyWhy)
  const names = useTagNames()
  const longNames = useLongTagNames()
  const [adding, setAdding] = useState(false)
  const [query, setQuery] = useState('')
  const work = value.work && !isAttrTag(value.work) ? value.work : null
  const suggestions = adding
    ? suggestTags(knownTags, query, value.work ? [value.work] : [])
    : []
  const typed = normalizeTag(query)

  // タグは 1 つの word に 1 つまで (words.work_id)。選ぶと今のタグと入れ替わる
  const commit = (tag: string) => {
    const next = normalizeTag(tag)
    if (!next) return
    onChange({ ...value, work: next })
    setQuery('')
    setAdding(false)
  }

  return (
    <div class="nd-tags">
      <div class="nd-tag-row">
        {work ? (
          <span class="nd-tag" title={`#${work}`}>
            {tagNameOf(work, names)}
            {work === lockedWork || isReadOnly ? null : (
              <button
                class="nd-tag-x"
                aria-label={`タグ ${work} を外す`}
                onClick={() => onChange({ ...value, work: null })}
              >
                ×
              </button>
            )}
          </span>
        ) : null}
        {isReadOnly ? (
          <small class="nd-tag-why">{readOnlyWhy}</small>
        ) : lockedWork ? null : (
          <button
            class={'nd-tag-add' + (adding ? ' on' : '')}
            aria-expanded={adding}
            onClick={() => setAdding((prev) => !prev)}
          >
            {adding ? '閉じる' : work ? 'タグを替える' : '＋ タグ'}
          </button>
        )}
      </div>
      {adding ? (
        <div class="nd-tag-picker">
          <input
            class="nd-tag-input"
            placeholder="タグか作品名で検索 (Enter で決める)"
            value={query}
            onInput={(event) => setQuery(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.isComposing) return
              event.preventDefault()
              const known = suggestions.find((item) => item.tag === typed)
              if (known || canCreateTag) commit(typed)
              else if (suggestions[0]) commit(suggestions[0].tag)
            }}
          />
          <div class="nd-tag-row">
            {suggestions.map((item) => (
              <button
                key={item.tag}
                class="nd-tag-cand"
                onClick={() => commit(item.tag)}
              >
                {/* id (#ml) は出さず名前だけ。検索は id でも当たる */}
                {tagNameOf(item.tag, longNames)}
                <small>{item.count}</small>
              </button>
            ))}
            {canCreateTag &&
            typed &&
            !suggestions.some((item) => item.tag === typed) ? (
              <button class="nd-tag-cand new" onClick={() => commit(typed)}>
                ＋ #{typed}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      <MarkToggles
        value={value}
        lockedWork={lockedWork}
        onChange={onChange}
        isReadOnly={isReadOnly}
      />
    </div>
  )
}

const meaningOf = (id: string) =>
  LABELS.find((label) => label.id === id)?.meaning ?? id

/** 置き場所ごとの on/off。work は 1 つなので、属性を付けると今のタグと入れ替わる */
function toggled(value: WordTags, mark: MarkToggle, isOn: boolean): WordTags {
  if (mark.target === 'work') return { ...value, work: isOn ? null : mark.id }
  const key = mark.target === 'word' ? 'wordMarks' : 'marks'
  const list = value[key]
  return {
    ...value,
    [key]: isOn ? list.filter((id) => id !== mark.id) : [...list, mark.id],
  }
}

function isMarkOn(value: WordTags, mark: MarkToggle) {
  if (mark.target === 'work') return value.work === mark.id
  return (mark.target === 'word' ? value.wordMarks : value.marks).includes(
    mark.id
  )
}

/**
 * 属性・印の on/off (D-0183)。開かなくても押せるよう常に 1 行で出す。
 * 表に無い印 (引退した -n / -x など) は付いている語でだけ出す (外す用)
 */
function MarkToggles({
  value,
  lockedWork,
  onChange,
  isReadOnly,
}: {
  value: WordTags
  lockedWork?: string
  onChange: (next: WordTags) => void
  /** 見せるだけ: 付いている印だけを押せない札で出す */
  isReadOnly: boolean
}) {
  const known = new Set(MARK_TOGGLES.map((mark) => mark.id))
  const leftover = (target: MarkTarget, ids: string[]): MarkToggle[] =>
    ids
      .filter((id) => !known.has(id))
      .map((id) => ({ id, meaning: meaningOf(id), isAttr: false, target }))
  const marks = [
    ...MARK_TOGGLES,
    ...leftover('word', value.wordMarks),
    ...leftover('assignment', value.marks),
  ]
  // 属性を付けると入れ替わるタグ (出典)。押す前に分かるよう札の説明に出す
  const replaced = value.work && !isAttrTag(value.work) ? value.work : null
  return (
    <div class="nd-mark-row">
      {marks.map((mark) => {
        const isOn = isMarkOn(value, mark)
        if (isReadOnly)
          return isOn ? (
            <span key={mark.id} class="nd-mark on">
              {mark.meaning}
            </span>
          ) : null
        const isLocked = mark.target === 'work' && Boolean(lockedWork)
        return (
          <button
            key={mark.id}
            class={'nd-mark' + (isOn ? ' on' : '')}
            aria-pressed={isOn}
            disabled={isLocked}
            title={
              mark.target === 'work' && !isOn && replaced
                ? `付けるとタグ #${replaced} が外れる (タグは 1 つ)`
                : mark.target === 'work'
                  ? `#${mark.id}`
                  : `-${mark.id}`
            }
            onClick={() => onChange(toggled(value, mark, isOn))}
          >
            {mark.meaning}
          </button>
        )
      })}
    </div>
  )
}
