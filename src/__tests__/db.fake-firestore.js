/** batch / transaction / where('in') だけを持つ偽物 */
export function fakeDb() {
  const data = new Map()
  const colOf = (name) => data.get(name) ?? data.set(name, new Map()).get(name)
  const snapshot = (rows) => ({
    docs: rows.map((row) => ({ data: () => row })),
  })
  const query = (name, filter = () => true) => ({
    get: async () => snapshot([...colOf(name).values()].filter(filter)),
  })
  const writer = () => {
    const ops = []
    return {
      set: (ref, row) => ops.push(() => colOf(ref.name).set(ref.id, row)),
      delete: (ref) => ops.push(() => colOf(ref.name).delete(ref.id)),
      commit: async () => ops.forEach((op) => op()),
    }
  }
  return {
    data,
    collection: (name) => ({
      ...query(name),
      doc: (id) => ({
        name,
        id,
        set: async (row) => {
          colOf(name).set(id, row)
        },
        get: async () => ({
          id,
          exists: colOf(name).has(id),
          data: () => colOf(name).get(id),
        }),
      }),
      where: (field, op, value) =>
        query(name, (row) =>
          op === '>' ? row[field] > value : value.includes(row[field])
        ),
    }),
    batch: writer,
    async runTransaction(fn) {
      const tx = writer()
      // 本番の Firestore と同じく、書いた後の読みは失敗させる
      let hasWritten = false
      const write =
        (op) =>
        (...args) => {
          hasWritten = true
          op(...args)
        }
      const read = async (q) => {
        if (hasWritten) throw new Error('read after write in transaction')
        return q.get()
      }
      const result = await fn({
        set: write(tx.set),
        delete: write(tx.delete),
        get: read,
        getAll: (...refs) => Promise.all(refs.map(read)),
      })
      await tx.commit()
      return result
    },
  }
}
