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
        get: async () => ({
          id,
          exists: colOf(name).has(id),
          data: () => colOf(name).get(id),
        }),
      }),
      where: (field, _op, values) =>
        query(name, (row) => values.includes(row[field])),
    }),
    batch: writer,
    async runTransaction(fn) {
      const tx = writer()
      const result = await fn({ ...tx, get: (q) => q.get() })
      await tx.commit()
      return result
    },
  }
}
