// 新しい形 (symbols / words) から番号の文書 (旧 DB の形) を組み立てて読む (DB 計画 P6)。
// db.js が使う (symbols / words は表の上の見せかけ)。読む側 (アプリの配信・シート同期) は今まで通り番号の文書を受け取る。
//
// 語は表記を直すと中身が変わる (ID は同じ) ので、呼び出しをまたいで写しを使い回さない。
// 正本はまだ旧 DB なので、保存の transaction の読み (競合検出) は db.js が numbers を読む (P7 で移す)
import { withDerived } from '../firestore/derived.js'
import { symbolIdOf } from './ids.js'
import { decodeWords, TAGS } from './tag-codec.js'
import { toNumberDoc } from './to-legacy.js'
import { SYMBOLS, WORDS } from './write-layer.js'

// getAll に渡せる参照数には上限がある (bisync-store と同じ)
const READ_BATCH = 300
const NUM_PREFIX = 'num:'
const DATE_PREFIX = 'date:'

const chunks = (list, size) =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) =>
    list.slice(i * size, i * size + size)
  )

export function createDb4Reader(store) {
  const symbols = store.collection(SYMBOLS)
  const words = store.collection(WORDS)

  // 出典タグ (143 件ほど)。コードはめったに変わらないので、1 分は読み直さない
  const TAG_TTL_MS = 60 * 1000
  let tagCache = null
  // 写しに無いタグを指す語があれば読み直す (足したばかりのタグを «無い» と扱わない)
  async function loadTags(needed = []) {
    const isFresh = tagCache && Date.now() - tagCache.at < TAG_TTL_MS
    const known = new Set(tagCache?.tags.map((t) => t.id))
    if (isFresh && needed.every((id) => known.has(id))) return tagCache.tags
    const snap = await store.collection(TAGS).get()
    const tags = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
    tagCache = { tags, at: Date.now() }
    return tags
  }

  async function loadWords(ids) {
    const unique = [...new Set(ids)]
    const found = new Map()
    for (const part of chunks(unique, READ_BATCH)) {
      const snaps = await store.getAll(...part.map((id) => words.doc(id)))
      for (const snap of snaps) {
        if (snap.exists) found.set(snap.id, { id: snap.id, ...snap.data() })
      }
    }
    const absent = unique.filter((id) => !found.has(id))
    // 指す語が無いまま組み立てると語が黙って消える。読み手には壊れた文書を渡さない
    if (absent.length)
      throw new Error(`words にない語を指している: ${absent.join(',')}`)
    const tags = await loadTags(
      [...found.values()].map((w) => w.sourceId).filter(Boolean)
    )
    return Object.fromEntries(
      decodeWords([...found.values()], tags).map((w) => [w.id, w])
    )
  }

  // 全件・差分の読みは番号だけ (日付は指定して読むときだけ混ぜる)
  async function docsOf(snaps, prefixes = [NUM_PREFIX]) {
    const live = snaps
      .filter(
        (snap) => snap.exists && prefixes.some((p) => snap.id.startsWith(p))
      )
      .map((snap) => ({ id: snap.id, ...snap.data() }))
    const wordsById = await loadWords(live.flatMap((s) => s.wordIds ?? []))
    return Object.fromEntries(
      live.map((symbol) => {
        const doc = toNumberDoc(symbol, wordsById)
        return [doc.num, withDerived(doc)]
      })
    )
  }

  return {
    /** 保存の transaction の中で 1 件 (競合検出のため記号も語も tx で読む) */
    async readInTransaction(tx, num) {
      const snap = await tx.get(symbols.doc(symbolIdOf.entry(num)))
      if (!snap.exists) return undefined
      const symbol = { id: snap.id, ...snap.data() }
      const ids = [...new Set(symbol.wordIds ?? [])]
      const wordSnaps = ids.length
        ? await tx.getAll(...ids.map((id) => words.doc(id)))
        : []
      const tags = (await tx.get(store.collection(TAGS))).docs.map((d) => ({
        id: d.id,
        ...d.data(),
      }))
      const wordsById = Object.fromEntries(
        decodeWords(
          wordSnaps
            .filter((w) => w.exists)
            .map((w) => ({ id: w.id, ...w.data() })),
          tags
        ).map((w) => [w.id, w])
      )
      if (Object.keys(wordsById).length !== ids.length)
        throw new Error(`words にない語を指している: num:${num}`)
      return withDerived(toNumberDoc(symbol, wordsById))
    },

    async readNumbers(nums) {
      const out = {}
      for (const part of chunks(nums, READ_BATCH)) {
        const snaps = await store.getAll(
          ...part.map((num) => symbols.doc(symbolIdOf.entry(num)))
        )
        Object.assign(out, await docsOf(snaps, [NUM_PREFIX, DATE_PREFIX]))
      }
      return out
    },

    /** iso が null なら全件。updatedAt は ISO 文字列なので文字列比較で順序が合う */
    async readChangedSince(iso) {
      const query = iso
        ? symbols.where('updatedAt', '>', iso)
        : symbols.where('kind', '==', 'num')
      return docsOf((await query.get()).docs)
    },
  }
}
