import JSZip from 'jszip'

/**
 * 浏览器内文档导入：PDF（pdf.js）与 EPUB（jszip）。
 *
 * 只负责"把文本弄出来"，清洗/切句交给 core/cleaner + core/segmenter。
 * 注意：整期 Economist 的分篇仍要靠离线 tools/extract-articles.py（字体+版面几何），
 * 这里适合单篇 PDF、书、格式规整的文档。
 */

interface PdfTextItem {
  str: string
  transform?: number[]
  height?: number
  hasEOL?: boolean
}

/** `14-16,20` → [14,15,16,20]；空则全文。 */
export function parsePageRange(range: string | undefined, total: number): number[] {
  if (!range || !range.trim()) return Array.from({ length: total }, (_, i) => i + 1)
  const out = new Set<number>()
  for (const part of range.split(',')) {
    const m = part.trim().match(/^(\d+)\s*-\s*(\d+)$/)
    if (m) {
      const a = Number(m[1])
      const b = Number(m[2])
      for (let i = Math.max(1, a); i <= Math.min(total, b); i++) out.add(i)
    } else if (/^\d+$/.test(part.trim())) {
      const n = Number(part.trim())
      if (n >= 1 && n <= total) out.add(n)
    }
  }
  return [...out].sort((a, b) => a - b)
}

/** 一页的文本项 → 文本；靠纵向间距断行、大的间距当段落。 */
export function itemsToText(items: unknown[]): string {
  const lines: string[] = []
  let cur = ''
  let lastY: number | null = null
  let lastH = 10
  for (const raw of items) {
    const it = raw as PdfTextItem
    if (typeof it.str !== 'string') continue
    const y: number = it.transform?.[5] ?? lastY ?? 0
    const h = it.height ?? lastH
    if (lastY !== null && Math.abs(y - lastY) > h * 0.8) {
      if (cur.trim()) lines.push(cur.trim())
      cur = ''
      if (Math.abs(y - lastY) > h * 1.8) lines.push('')
    }
    cur += it.str
    if (it.hasEOL) {
      if (cur.trim()) lines.push(cur.trim())
      cur = ''
    }
    lastY = y
    lastH = h
  }
  if (cur.trim()) lines.push(cur.trim())
  return lines.join('\n')
}

/** 抽 PDF 文本（可指定页码范围）。 */
export async function extractPdfText(file: File, pageRange?: string): Promise<string> {
  const pdfjs = await import('pdfjs-dist')
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise
  const pages = parsePageRange(pageRange, doc.numPages)
  const out: string[] = []
  try {
    for (const pno of pages) {
      const page = await doc.getPage(pno)
      const content = await page.getTextContent()
      out.push(itemsToText(content.items))
    }
  } finally {
    await (doc as unknown as { destroy?: () => Promise<void> }).destroy?.()
  }
  return out.join('\n\n')
}

/** HTML/XHTML → {标题, 正文}（按块元素分段）。 */
export function htmlToText(html: string): { title: string; text: string } {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  doc.querySelectorAll('script,style,head').forEach((el) => el.remove())
  const title = (doc.querySelector('h1,h2,h3,title')?.textContent ?? '').replace(/\s+/g, ' ').trim()
  const blocks = [...doc.querySelectorAll('p,h1,h2,h3,h4,li,blockquote')]
    .map((el) => (el.textContent ?? '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
  const text = blocks.length ? blocks.join('\n\n') : (doc.body?.textContent ?? '').replace(/[ \t]+/g, ' ').trim()
  return { title, text }
}

/** 只取正文块（TE 的 EPUB 把文章拆成 _split_000/_split_001，标题在 h1，别重复塞进正文）。 */
function articleBlocks(doc: Document): string[] {
  return [...doc.querySelectorAll('p,h2,h3,li,blockquote')]
    .filter((el) => {
      const cls = el.classList
      if (
        cls.contains('te_article_rubric') ||
        cls.contains('te_article_datepublished') ||
        cls.contains('te_article_datePublished') ||
        cls.contains('te_section_title') ||
        cls.contains('link_navbar')
      ) {
        return false
      }
      // 栏目名有时包在 <p><span class="te_section_title">…</span></p> 里。
      if (el.querySelector('.te_section_title')) return false
      return true
    })
    .map((el) => (el.textContent ?? '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
}

/** 去掉 Calibre 的 `_split_001` 后缀，同一篇文章的分块归到一组。 */
function splitKey(href: string): string {
  return href.replace(/_split_\d+(?=\.[^./]+$)/, '')
}

/** TE / Calibre EPUB：按 split 分组，取带 te_article_title 的那一块做标题。 */
function teChapters(parts: { href: string; doc: Document }[]): { title: string; text: string }[] {
  const groups = new Map<string, { href: string; doc: Document }[]>()
  for (const part of parts) {
    const key = splitKey(part.href)
    const group = groups.get(key)
    if (group) group.push(part)
    else groups.set(key, [part])
  }
  const out: { title: string; text: string }[] = []
  for (const group of groups.values()) {
    const start = group.findIndex((p) => p.doc.querySelector('.te_article_title'))
    if (start < 0) continue
    const title = (group[start].doc.querySelector('.te_article_title')?.textContent ?? '').replace(/\s+/g, ' ').trim()
    if (!title) continue
    const blocks = group.slice(start).flatMap((p) => articleBlocks(p.doc))
    const text = blocks.join('\n\n').trim()
    if (!text) continue
    out.push({ title, text })
  }
  return out
}

/** 解析 OPF 的 spine + manifest，得到按阅读顺序的章节文件。 */
export function parseOpf(opf: string, opfPath: string): string[] {
  const doc = new DOMParser().parseFromString(opf, 'application/xml')
  const base = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : ''
  const manifest = new Map<string, string>()
  doc.querySelectorAll('manifest > item').forEach((el) => {
    const id = el.getAttribute('id')
    const href = el.getAttribute('href')
    if (id && href) manifest.set(id, base + href)
  })
  const out: string[] = []
  doc.querySelectorAll('spine > itemref').forEach((el) => {
    const idref = el.getAttribute('idref')
    const href = idref ? manifest.get(idref) : undefined
    if (href) out.push(href)
  })
  return out
}

/** 抽 EPUB：按 spine 顺序返回 [{title, text}]，一章一条。 */
export async function extractEpub(file: File): Promise<{ title: string; text: string }[]> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer())
  const container = await zip.file('META-INF/container.xml')?.async('string')
  const opfPath = container?.match(/full-path="([^"]+)"/)?.[1] ?? ''
  let hrefs: string[] = []
  if (opfPath) {
    const opf = await zip.file(opfPath)?.async('string')
    if (opf) hrefs = parseOpf(opf, opfPath)
  }
  if (!hrefs.length) {
    hrefs = Object.keys(zip.files)
      .filter((n) => /\.(x?html?|xhtml)$/i.test(n))
      .sort()
  }
  const parts: { href: string; doc: Document }[] = []
  for (const href of hrefs) {
    const raw = await zip.file(href)?.async('string')
    if (!raw) continue
    parts.push({ href, doc: new DOMParser().parseFromString(raw, 'text/html') })
  }
  // TE 的 Calibre EPUB：文章被拆成 `*_split_000`（只有栏目名）和 `*_split_001`（标题+正文）。
  // 如果按 spine 直接一章一条，会生成一堆只有“The world this week”的垃圾篇。
  if (parts.some((p) => p.doc.querySelector('.te_article_title'))) return teChapters(parts)
  return parts
    .map(({ doc }) => htmlToText(doc.documentElement.outerHTML))
    .filter((ch) => ch.text.trim())
}

