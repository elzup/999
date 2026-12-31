// 1 つの peg を 1 つのカテゴリで見たときの中身。spec: .metarc/er/er-agreed.md

/** 割り当てが無いとき番号の語を出すカテゴリ */
const FALLS_BACK_TO_NUMBER = new Set(['date', 'time'])

// 代表の順位 → 評価の高い順 → 登録した順。語呂の型の良さ (score) は保存しない値なので画面側で扱う
export const byOrder = (a, b) =>
  (a.rep_rank ?? Infinity) - (b.rep_rank ?? Infinity) ||
  (b.rating ?? 0) - (a.rating ?? 0) ||
  String(a.created_at).localeCompare(String(b.created_at)) ||
  a.id.localeCompare(b.id)

const assignmentsOf = (t, pegId, category) =>
  t.assignments.filter((a) => a.peg_id === pegId && a.category === category)

/**
 * @returns {{ category, source, items }} source = 実際に読んだカテゴリ (番号へ落ちたら 'number')
 */
export function pegView(t, pegId, category) {
  const own = assignmentsOf(t, pegId, category)
  const isMember = t.peg_categories.some(
    (r) => r.peg_id === pegId && r.category === 'number'
  )
  const source =
    !own.length && FALLS_BACK_TO_NUMBER.has(category) && isMember
      ? 'number'
      : category
  const rows = source === category ? own : assignmentsOf(t, pegId, source)
  const items = [...rows].sort(byOrder).map((a) => {
    const word = t.words.find((w) => w.id === a.word_id)
    const image = t.word_images.find(
      (r) => r.word_id === a.word_id && r.state === 'current'
    )
    return {
      id: a.id,
      word: wordOf(t, word),
      kana: a.kana,
      rating: a.rating,
      repRank: a.rep_rank,
      imageUrl: image
        ? t.images.find((i) => i.hash === image.image_hash).url
        : null,
      // assignment の印 (x・r) はこの peg の出方だけ。word の印 (j・u・f) は word.marks で、どの peg でも同じ
      marks: t.assignment_marks
        .filter((m) => m.assignment_id === a.id)
        .map((m) => m.mark),
    }
  })
  return { category, source, items }
}

/** word の行 → 読む形。タグ (work) と word の印を中に持つ */
function wordOf(t, word) {
  const work = t.works.find((w) => w.id === word.work_id)
  return {
    id: word.id,
    text: word.text,
    role: word.role,
    work: work
      ? { code: work.code, title: work.title ?? '', short: work.short ?? '' }
      : null,
    marks: t.word_marks.filter((m) => m.word_id === word.id).map((m) => m.mark),
  }
}
