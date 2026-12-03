/**
 * Import The Economist EPUBs from I:/TE into the local SQLite app.
 *
 * Run with vite-node so the project's TypeScript modules resolve:
 *   npx vite-node tools/import-te-epub.mjs --issue=2026-09-05
 *   npx vite-node tools/import-te-epub.mjs --all
 *   npx vite-node tools/import-te-epub.mjs --all --dry-run
 *
 * One issue = one book (`economistYYYYMMDD`), one EPUB chapter = one saved article.
 * IDs are deterministic, so re-running updates the same articles instead of duplicating.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { JSDOM } from 'jsdom'

const TE_ROOT = process.env.TE_ROOT || 'I:/TE'
const API = process.env.APP_API || 'http://localhost:5173/api/store'

globalThis.DOMParser = new JSDOM().window.DOMParser
const { extractEpub } = await import('../src/reader/importers.ts')
const { cleanText } = await import('../src/core/cleaner.ts')
const { segment } = await import('../src/core/segmenter.ts')

const args = new Set(process.argv.slice(2))
const dry = args.has('--dry-run')
const all = args.has('--all')
const issueArg = [...args].find((a) => a.startsWith('--issue='))?.slice('--issue='.length)

if (!all && !issueArg) {
  console.error('usage: npx vite-node tools/import-te-epub.mjs --issue=2026-09-05 | --all [--dry-run]')
  process.exit(1)
}

function issues() {
  if (issueArg) return [issueArg]
  return readdirSync(TE_ROOT, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^TE-\d{4}-\d{2}-\d{2}$/.test(d.name))
    .map((d) => d.name.slice(3))
    .filter((date) => existsSync(join(TE_ROOT, `TE-${date}`, `TE-${date}.epub`)))
    .sort()
}

async function putArticle(article) {
  const res = await fetch(`${API}/articles/${encodeURIComponent(article.id)}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(article),
  })
  if (!res.ok) throw new Error(`${article.id}: HTTP ${res.status} ${await res.text()}`)
}

async function deleteArticle(id) {
  const res = await fetch(`${API}/articles/${encodeURIComponent(id)}`, { method: 'DELETE' })
  if (!res.ok) throw new Error(`delete ${id}: HTTP ${res.status} ${await res.text()}`)
}

async function importIssue(date, existing) {
  const file = join(TE_ROOT, `TE-${date}`, `TE-${date}.epub`)
  const bytes = readFileSync(file)
  const epub = { arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }
  const chapters = await extractEpub(epub)
  const book = `economist${date.replace(/-/g, '')}`
  console.log(`[te-import] ${date}: ${chapters.length} articles -> ${book}`)
  if (dry) {
    for (const [i, ch] of chapters.slice(0, 5).entries()) console.log(`  ${i + 1}. ${ch.title}`)
    if (chapters.length > 5) console.log(`  ... ${chapters.length - 5} more`)
    return chapters.length
  }
  const expected = new Set()
  let done = 0
  for (const [i, ch] of chapters.entries()) {
    const id = `saved:te:${date}:${String(i + 1).padStart(3, '0')}`
    expected.add(id)
    const cleaned = cleanText(ch.text)
    const seg = segment(cleaned)
    await putArticle({
      id,
      title: ch.title,
      book,
      sourceKey: null,
      origin: 'epub',
      text: cleaned,
      paragraphs: seg.paragraphs,
      sentences: seg.sentences,
    })
    done += 1
    if (done % 10 === 0 || done === chapters.length) console.log(`[te-import] ${date}: ${done}/${chapters.length}`)
  }
  // Remove old article IDs from a previous import if the EPUB chapter order/count changed.
  for (const a of existing.filter((x) => x.book === book)) {
    if (!expected.has(a.id)) {
      await deleteArticle(a.id)
      console.log(`[te-import] ${date}: removed stale ${a.id}`)
    }
  }
  return done
}

const before = await (await fetch(`${API}/articles`)).json()
let total = 0
for (const date of issues()) total += await importIssue(date, before.articles)
const after = await (await fetch(`${API}/articles`)).json()
const counts = {}
for (const a of after.articles) counts[a.book || '(none)'] = (counts[a.book || '(none)'] || 0) + 1
console.log(`[te-import] ${dry ? 'would import' : 'imported'} ${total} articles`)
console.log('[te-import] groups:', counts)
