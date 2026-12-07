// gallery (build-static.js) と web 版コンソールの焼き込み (scripts/bake-console-state.js) が使う state。
// 手元の src/data/ のファイルだけから組み立てる

import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseCardsTsv } from '../src/cards-tsv.js'
import {
  loadCandidates,
  loadKeep,
  loadManifest,
  loadRedo,
} from '../src/images/store.js'
import {
  buildTargets,
  CANONICAL_SLOT,
  IMAGE_KINDS,
} from '../src/images/targets.js'

const dataDir = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'src',
  'data'
)

// 無い手元 (sync 前) でも空として組み立てる
function readDataFile(name) {
  const path = join(dataDir, name)
  return existsSync(path) ? readFileSync(path, 'utf-8') : ''
}

function parseTsv(text) {
  const lines = text.split('\n').filter((l) => l.trim() !== '')
  if (lines.length === 0) return []
  const header = lines[0].split('\t')
  return lines.slice(1).map((line) => {
    const cols = line.split('\t')
    return Object.fromEntries(header.map((k, i) => [k, cols[i]?.trim() || '']))
  })
}

function loadTargets() {
  const cardsTsv = readDataFile('cards.tsv')
  return buildTargets({
    words: parseTsv(readDataFile('words.tsv')),
    dates: parseTsv(readDataFile('dates.tsv')),
    cards: cardsTsv ? parseCardsTsv(cardsTsv) : [],
  })
}

const readJsonData = (name) => {
  const text = readDataFile(name)
  return text ? JSON.parse(text) : {}
}

/** gallery 用の state を組み立てる */
export function buildState() {
  const manifest = loadManifest()
  const candidates = loadCandidates()
  const redo = loadRedo()
  const keep = loadKeep()
  return {
    kinds: IMAGE_KINDS,
    slotNames: CANONICAL_SLOT,
    targets: loadTargets(),
    images: manifest.images || {},
    candidates: candidates.items || {},
    redo: redo.redo || {},
    keep: keep.keep || {},
    // タグの正式名と略称 (sync:tags の出力)
    tagNames: readJsonData('tags.json'),
    tagShorts: readJsonData('tags-short.json'),
  }
}
