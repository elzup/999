// 新しい表の «行を一意にする列» と、変更の当て方。保存先に依らない
export const KEYS = Object.freeze({
  categories: ['code'],
  roles: ['code'],
  category_roles: ['category', 'role'],
  marks: ['code'],
  pegs: ['id'],
  peg_categories: ['peg_id', 'category'],
  works: ['id'],
  words: ['id'],
  assignments: ['id'],
  word_marks: ['word_id', 'mark'],
  assignment_marks: ['assignment_id', 'mark'],
  images: ['hash'],
  word_images: ['word_id', 'image_hash'],
  image_searches: ['word_id'],
  hex_details: ['peg_id'],
  bookmarks: ['peg_id'],
})

export const rowKey = (table, row) => KEYS[table].map((k) => row[k]).join('__')

/**
 * 変更の並びを当てた新しい表を返す (入力は書き換えない)
 * @param changes  [{ table, put }] か [{ table, remove }] (put / remove は行)
 */
export function applyChanges(tables, changes) {
  return changes.reduce((acc, change) => {
    const { table } = change
    const row = change.put ?? change.remove
    const key = rowKey(table, row)
    const rest = (acc[table] ?? []).filter((r) => rowKey(table, r) !== key)
    return { ...acc, [table]: change.put ? [...rest, change.put] : rest }
  }, tables)
}
