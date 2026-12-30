/**
 * Import a general (EPUB2 NCX / EPUB3 nav) book into the local SQLite app, one EPUB
 * table-of-contents entry = one saved article, grouped under one `book`.
 *
 * Unlike `tools/import-te-epub.mjs` (The Economist), most reading-material EPUBs pack
 * many chapters into ONE spine XHTML file and mark chapter starts with heading ids that
 * the NCX points to. This tool therefore splits each spine file at those anchors.
 *
 * Usage (vite-node so the project's TS modules resolve):
 *   npx vite-node tools/import-reading-epub.mjs --file=<path.epub> --key=<bookkey> [--dry-run]
 *   npx vite-node tools/import-reading-epub.mjs --file=<path.epub> --key=<bookkey> --overwrite
 *
 * Deterministic ids: `saved:book:<key>:<NNN>` -> re-running updates/skips the same rows.
 * Default: existing ids are SKIPPED (so AI progress is never overwritten); --overwrite re-PUTs.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { posix } from 'node:path'
import { JSDOM } from 'jsdom'
import JSZip from 'jszip'

const API = process.env.APP_API || 'http://127.0.0.1:5173/api/store'

globalThis.DOMParser = new JSDOM().window.DOMParser
const { cleanText } = await import('../src/core/cleaner.ts')
const { segment } = await import('../src/core/segmenter.ts')

const argv = process.argv.slice(2)
const arg = (name, dflt) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`))
  return hit ? hit.slice(name.length + 3) : dflt
}
const flag = (name) => argv.includes(`--${name}`)
const file = arg('file')
const key = arg('key')
const dry = flag('dry-run')
const overwrite = flag('overwrite')
const limit = Number(arg('limit', '0'))

if (!file || !key) {
  console.error('usage: npx vite-node tools/import-reading-epub.mjs --file=<book.epub> --key=<bookkey> [--dry-run] [--overwrite] [--limit=N]')
  process.exit(1)
}
if (!/^[a-z0-9][a-z0-9-]*$/.test(key)) {
  console.error('--key must be lowercase letters/digits/hyphen, e.g. elements-of-style')
  process.exit(1)
}

const clean = (s) => (s || '').replace(/\s+/g, ' ').trim()
const norm = (s) => clean(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const SKIP_TITLE = /^(cover|contents|table of contents|the full project gutenberg.*license|project gutenberg license|licen[cs]e)$/i

function stripFragment(href) {
  const i = href.indexOf('#')
  return i < 0 ? { path: href, frag: '' } : { path: href.slice(0, i), frag: decodeURIComponent(href.slice(i + 1)) }
}

async function readBook(filePath) {
  const zip = await JSZip.loadAsync(readFileSync(filePath))
  const container = await zip.file('META-INF/container.xml')?.async('string')
  const opfPath = container?.match(/full-path="([^"]+)"/)?.[1] ?? ''
  if (!opfPath) throw new Error('no OPF in container.xml')
  const opf = await zip.file(opfPath)?.async('string')
  const opfDir = posix.dirname(opfPath)
  const manifest = new Map()
  for (const m of opf.matchAll(/<item\b[^>]*>/g)) {
    const tag = m[0]
    const id = tag.match(/\bid="([^"]+)"/)?.[1]
    const href = tag.match(/\bhref="([^"]+)"/)?.[1]
    const props = tag.match(/\bproperties="([^"]+)"/)?.[1] ?? ''
    if (id && href) manifest.set(id, { href: posix.normalize(posix.join(opfDir, decodeURIComponent(href))), props })
  }
  const spine = []
  for (const m of opf.matchAll(/<itemref\b[^>]*>/g)) {
    const idref = m[0].match(/\bidref="([^"]+)"/)?.[1]
    const item = idref ? manifest.get(idref) : null
    if (item) spine.push(item.href)
  }
  // ---- TOC (EPUB2 NCX first, then EPUB3 nav) ----
  let toc = []
  const ncx = [...manifest.values()].find((v) => /\.ncx$/i.test(v.href))
  if (ncx) {
    const raw = await zip.file(ncx.href)?.async('string')
    const nd = new DOMParser().parseFromString(raw || '', 'application/xml')
    const base = posix.dirname(ncx.href)
    for (const np of [...nd.getElementsByTagName('navPoint')]) {
      const label = clean(np.getElementsByTagName('navLabel')[0]?.textContent || '')
      const content = [...np.children].find((c) => c.tagName.toLowerCase() === 'content')
      const src = content?.getAttribute('src') || ''
      if (!src) continue
      const { path: p, frag } = stripFragment(src)
      toc.push({ title: label, path: posix.normalize(posix.join(base, p)), frag })
    }
  }
  if (!toc.length) {
    const nav = [...manifest.values()].find((v) => /\bnav\b/.test(v.props))
    if (nav) {
      const raw = await zip.file(nav.href)?.async('string')
      const nd = new DOMParser().parseFromString(raw || '', 'text/html')
      const base = posix.dirname(nav.href)
      for (const a of [...nd.querySelectorAll('nav a[href]')]) {
        const src = a.getAttribute('href')
        if (!src) continue
        const { path: p, frag } = stripFragment(src)
        toc.push({ title: clean(a.textContent), path: posix.normalize(posix.join(base, p)), frag })
      }
    }
  }
  return { zip, spine, toc, opfPath, title: clean(opf.match(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i)?.[1] ?? '') }
}

function anchorsFor(doc, frag) {
  // 1) exact id, 2) name=, 3) quote-safe attribute selector
  let el = doc.getElementById(frag)
  const esc = String(frag).replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  if (!el) el = doc.querySelector(`[name="${esc}"]`)
  if (!el) el = doc.querySelector(`[id="${esc}"]`)
  return el
}

/** Collect the chapter slices of one spine document given its TOC targets. */
function sliceDocument(doc, targets) {
  const headingish = (el) => /^H[1-6]$/.test(el.tagName)
  const blockSel = 'p,h1,h2,h3,h4,h5,h6,li,blockquote,dd,dt,pre,div.line'
  const blocksAll = [...doc.querySelectorAll(blockSel)]
  const regionBlocks = (fromEl, toEl) => {
    return blocksAll.filter((el) => {
      if (el.closest('nav') || el.closest('table')) return false
      // must be at/after the chapter anchor (when the anchor is a real element)
      if (fromEl !== doc.body && !(el === fromEl || (fromEl.compareDocumentPosition(el) & 4))) return false
      // must be strictly before the next chapter anchor
      if (toEl && (el === toEl || toEl.contains(el) || (toEl.compareDocumentPosition(el) & 4))) return false
      return true
    })
  }
  // Sort anchors by document order; drop unresolved/duplicate.
  const resolved = []
  for (const t of targets) {
    const el = t.frag ? anchorsFor(doc, t.frag) : doc.body
    if (!el) {
      console.warn('  ! anchor not found:', t.title, t.frag)
      continue
    }
    resolved.push({ ...t, el })
  }
  resolved.sort((a, b) => {
    if (a.el === b.el) return 0
    return a.el.compareDocumentPosition(b.el) & 4 ? -1 : 1
  })
  // dedupe same anchor (keep first title)
  const uniq = []
  for (const r of resolved) if (!uniq.length || uniq[uniq.length - 1].el !== r.el) uniq.push(r)
  const out = []
  for (let i = 0; i < uniq.length; i++) {
    const cur = uniq[i]
    const next = uniq[i + 1]?.el ?? null
    const els = regionBlocks(cur.el, next)
    const pieces = []
    for (const el of els) {
      const txt = clean(el.textContent)
      if (!txt) continue
      // drop the heading that duplicates the TOC title (the anchor's own heading)
      if (el === cur.el && headingish(el)) continue
      if (headingish(el) && norm(txt) === norm(cur.title)) continue
      if (headingish(el) && cur.el !== doc.body && headingish(cur.el) && el === cur.el) continue
      // skip tiny TOC-like link lists
      if (el.tagName === 'LI' && el.querySelectorAll('a').length && txt.length < 60) continue
      pieces.push(txt)
    }
    let text = pieces.join('\n\n')
    if (!text && cur.el === doc.body) text = clean(doc.body?.textContent || '')
    out.push({ title: cur.title || headingFallback(doc), text })
  }
  return out
}

function headingFallback(doc) {
  return clean(doc.querySelector('h1,h2,h3,title')?.textContent || '') || 'Untitled'
}

// ---------------- main ----------------
console.log('[reading-import] file:', file)
console.log('[reading-import] key :', key)
const { zip, spine, toc, title: docTitle } = await readBook(file)
console.log('[reading-import] spine docs:', spine.length, '| TOC entries:', toc.length)

// Group TOC targets per spine doc (in TOC order); keep TOC order as article order.
const docs = new Map()
const docOrder = []
for (const href of spine) {
  if (!docs.has(href)) {
    const raw = await zip.file(href)?.async('string')
    if (raw == null) { console.warn('  ! missing spine doc', href); continue }
    docs.set(href, new DOMParser().parseFromString(raw, 'text/html'))
    docOrder.push(href)
  }
}
const targetsByDoc = new Map()
for (const t of toc) {
  if (!docs.has(t.path)) { console.warn('  ! TOC target not in spine:', t.title, t.path); continue }
  if (!targetsByDoc.has(t.path)) targetsByDoc.set(t.path, [])
  targetsByDoc.get(t.path).push(t)
}
const articles = []
const seenDoc = new Set()
for (const href of docOrder) {
  const doc = docs.get(href)
  const targets = targetsByDoc.get(href)
  let slices
  if (targets && targets.length) {
    slices = sliceDocument(doc, targets)
    seenDoc.add(href)
  } else {
    // no TOC entry for this document: take it as a whole chapter
    const title = headingFallback(doc)
    const els = [...doc.querySelectorAll('p,h1,h2,h3,h4,li,blockquote')]
    let text = els.map((e) => clean(e.textContent)).filter(Boolean).join('\n\n')
    if (!text) text = clean(doc.body?.textContent || '')
    slices = [{ title, text }]
  }
  for (const s of slices) {
    const title = clean(s.title) || 'Untitled'
    if (docTitle && norm(title) === norm(docTitle)) {
      if (process.env.DEBUG_SLICES) console.log('  - skip(book title page):', title)
      continue
    }
    if (SKIP_TITLE.test(title)) {
      if (process.env.DEBUG_SLICES) console.log('  - skip(title):', title)
      continue
    }
    const text = s.text.replace(/[ \t]+\n/g, '\n').trim()
    if (text.length < 120) {
      if (process.env.DEBUG_SLICES) console.log(`  - skip(short ${text.length}):`, title)
      continue
    }
    articles.push({ title, rawText: text })
  }
}
console.log('[reading-import] chapters kept:', articles.length)
for (const [i, a] of articles.entries()) {
  console.log(`  ${String(i + 1).padStart(3)} | ${String(a.rawText.length).padStart(7)} chars | ${a.title.slice(0, 90)}`)
}

if (dry) {
  console.log('[reading-import] dry run — nothing written')
  process.exit(0)
}

async function putArticle(article) {
  const res = await fetch(`${API}/articles/${encodeURIComponent(article.id)}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(article),
  })
  if (!res.ok) throw new Error(`${article.id}: HTTP ${res.status} ${await res.text()}`)
}

const existing = new Set()
{
  let cursor = null
  for (;;) {
    const url = `${API}/articles/meta?book=${encodeURIComponent(key)}&limit=500${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`
    const page = await (await fetch(url)).json()
    for (const a of page.articles || []) existing.add(a.id)
    if (!page.hasMore) break
    cursor = page.nextCursor
  }
}
const max = limit > 0 ? Math.min(limit, articles.length) : articles.length
let done = 0, skipped = 0
const manifest = []
for (let i = 0; i < max; i++) {
  const a = articles[i]
  const id = `saved:book:${key}:${String(i + 1).padStart(3, '0')}`
  const cleaned = cleanText(a.rawText)
  const seg = segment(cleaned)
  const rec = { index: i + 1, id, title: a.title, chars: cleaned.length, sentences: seg.sentences.length, paragraphs: seg.paragraphs.length }
  manifest.push(rec)
  if (existing.has(id) && !overwrite) { skipped++; continue }
  await putArticle({
    id,
    title: a.title,
    book: key,
    sourceKey: null,
    origin: 'epub',
    text: cleaned,
    paragraphs: seg.paragraphs,
    sentences: seg.sentences,
  })
  done++
  if (done % 5 === 0 || done === max) console.log(`[reading-import] ${done + skipped}/${max}`)
}
// write manifest for the progress table
const dir = 'new/reading-progress'
if (!existsSync(dir)) mkdirSync(dir)
const mf = `${dir}/${key}.json`
writeFileSync(mf, JSON.stringify({ book: key, file, importedAt: new Date().toISOString(), total: articles.length, manifest }, null, 2))
console.log(`[reading-import] written ${done}, skipped(existing) ${skipped}, total chapters ${articles.length}; manifest -> ${mf}`)
