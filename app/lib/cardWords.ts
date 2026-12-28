// カードの語の編集画面の状態。行は区分ごとに並べ、代表は行の key の順で持つ
import type { CardRole, CardWord, CardWords } from './cardApi'

export type CardRow = CardWord & { key: string; role: CardRole }

export type CardDraft = { rows: CardRow[]; picks: string[] }

export const CARD_ROLES: [CardRole, string][] = [
  ['person', '人'],
  ['thing', '物'],
  ['action', '動作'],
]

export function toDraft({ words, picks }: CardWords): CardDraft {
  const rows = CARD_ROLES.flatMap(([role]) =>
    words[role].map((w, i) => ({ ...w, role, key: `${role}-${i}` }))
  )
  const keys = picks
    .map((p) => rows.find((r) => r.word === p.w && r.kana === p.k)?.key)
    .filter((key): key is string => Boolean(key))
  return { rows, picks: [...new Set(keys)] }
}

/** 本体が空の行は保存しない */
export function fromDraft(
  { rows, picks }: CardDraft,
  baseOf: (word: string) => string
): Pick<CardWords, 'words' | 'picks'> {
  const kept = rows.filter((r) => baseOf(r.word).trim() !== '')
  const list = (role: CardRole) =>
    kept
      .filter((r) => r.role === role)
      .map((w) => ({
        rating: w.rating,
        word: w.word.trim(),
        kana: w.kana.trim(),
      }))
  return {
    words: {
      person: list('person'),
      thing: list('thing'),
      action: list('action'),
    },
    picks: picks.flatMap((key) => {
      const row = kept.find((r) => r.key === key)
      return row ? [{ k: row.kana.trim(), w: row.word.trim() }] : []
    }),
  }
}

/** 順位を押す: 同じ順位ならば外し、違えばその順位に入れる */
export function pickRank(picks: string[], key: string, rank: number) {
  const rest = picks.filter((k) => k !== key)
  if (picks.indexOf(key) === rank - 1) return rest
  return [...rest.slice(0, rank - 1), key, ...rest.slice(rank - 1)]
}
