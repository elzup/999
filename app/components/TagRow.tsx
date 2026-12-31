// 語のタグと印 (属性・ラベル) の行。番号とカードの編集画面の欄で同じものを使う
import { useState } from 'preact/hooks'
import { tagNameOf, useLongTagNames, useTagNames } from '../lib/tagNames'
import {
  addLabel,
  addTag,
  isAttrTag,
  LABELS,
  MARK_TOGGLES,
  type MarkToggle,
  parseWord,
  removeLabel,
  removeTag,
  suggestTags,
  type TagSuggestion,
} from '../lib/wordTags'

/**
 * 語の文字列 («本体#タグ -ラベル») を分けて見せる行。テキスト欄で直接書いても、
 * ここで付け外ししても同じ語の文字列を書き換える (保存は他の編集と同じ «保存»)。
 * 行は常に出す。タグの有無で出し入れするとカードの高さが変わって画面が揺れる
 */
export default function TagRow({
  word,
  lockedTag,
  knownTags,
  onApply,
  readOnlyWhy,
}: {
  /** 見せる語。タグ違いのカードでは «本体#そのタグ» */
  word: string
  /** タグ違いのカードの出典タグ。外すとカードそのものが消えるので × を出さない */
  lockedTag?: string
  knownTags: TagSuggestion[]
  /** 書き換えを枠の語に当てる (分けたカードでも枠の語全体に効く) */
  onApply: (change: (word: string) => string) => void
  /** 書き換えられない理由。あれば付いているタグと印を見せるだけにする */
  readOnlyWhy?: string
}) {
  const isReadOnly = Boolean(readOnlyWhy)
  const names = useTagNames()
  const longNames = useLongTagNames()
  const [adding, setAdding] = useState(false)
  const [query, setQuery] = useState('')
  const parsed = parseWord(word)
  const suggestions = adding ? suggestTags(knownTags, query, parsed.tags) : []
  const meaning = (id: string) =>
    LABELS.find((label) => label.id === id)?.meaning ?? ''

  const commit = (tag: string) => {
    onApply((current) => addTag(current, tag))
    setQuery('')
  }

  return (
    <div class="nd-tags">
      <div class="nd-tag-row">
        {word && !parsed.base ? (
          <span
            class="nd-tag warn"
            title="本体の無い語。シートの «語#a,#b» の 2 つ目以降"
          >
            本体なし
          </span>
        ) : null}
        {parsed.tags
          .filter((tag) => !isAttrTag(tag))
          .map((tag) => (
            <span key={'t' + tag} class="nd-tag" title={`#${tag}`}>
              {tagNameOf(tag, names)}
              {tag === lockedTag || isReadOnly ? null : (
                <button
                  class="nd-tag-x"
                  aria-label={`タグ ${tag} を外す`}
                  onClick={() => onApply((current) => removeTag(current, tag))}
                >
                  ×
                </button>
              )}
            </span>
          ))}
        {isReadOnly ? (
          <small class="nd-tag-why">{readOnlyWhy}</small>
        ) : (
          <button
            class={'nd-tag-add' + (adding ? ' on' : '')}
            aria-expanded={adding}
            onClick={() => setAdding((prev) => !prev)}
          >
            {adding ? '閉じる' : '＋ タグ'}
          </button>
        )}
      </div>
      {adding ? (
        <div class="nd-tag-picker">
          <input
            class="nd-tag-input"
            placeholder="タグか作品名で検索 (Enter で追加)"
            value={query}
            onInput={(event) => setQuery(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.isComposing) {
                event.preventDefault()
                commit(query)
              }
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
            {query.trim() &&
            !suggestions.some((item) => item.tag === query.trim()) ? (
              <button class="nd-tag-cand new" onClick={() => commit(query)}>
                ＋ #{query.trim().replace(/^#+/, '')}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      <MarkToggles
        parsed={parsed}
        meaning={meaning}
        onApply={onApply}
        isReadOnly={isReadOnly}
      />
    </div>
  )
}

/**
 * 属性・ラベルの on/off (D-0183)。開かなくても押せるよう常に 1 行で出す。
 * 表に無い印 (引退した -n / -x など) は付いている語でだけ出す (外す用)
 */
function MarkToggles({
  parsed,
  meaning,
  onApply,
  isReadOnly,
}: {
  parsed: ReturnType<typeof parseWord>
  meaning: (id: string) => string
  onApply: (change: (word: string) => string) => void
  /** 見せるだけ: 付いている印だけを押せない札で出す */
  isReadOnly: boolean
}) {
  const known = new Set(MARK_TOGGLES.map((mark) => mark.id))
  const leftovers: MarkToggle[] = parsed.labels
    .filter((id) => !known.has(id))
    .map((id) => ({ id, meaning: meaning(id) || id, isAttr: false }))
  return (
    <div class="nd-mark-row">
      {[...MARK_TOGGLES, ...leftovers].map((mark) => {
        const isOn = mark.isAttr
          ? parsed.tags.includes(mark.id)
          : parsed.labels.includes(mark.id)
        const change = (current: string) => {
          if (mark.isAttr)
            return isOn ? removeTag(current, mark.id) : addTag(current, mark.id)
          return isOn
            ? removeLabel(current, mark.id)
            : addLabel(current, mark.id)
        }
        if (isReadOnly)
          return isOn ? (
            <span key={mark.id} class="nd-mark on">
              {mark.meaning}
            </span>
          ) : null
        return (
          <button
            key={mark.id}
            class={'nd-mark' + (isOn ? ' on' : '')}
            aria-pressed={isOn}
            title={mark.isAttr ? `#${mark.id}` : `-${mark.id}`}
            onClick={() => onApply(change)}
          >
            {mark.meaning}
          </button>
        )
      })}
    </div>
  )
}
