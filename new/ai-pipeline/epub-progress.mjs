// Scan all EPUBs under assets/英语书/一些阅读材料 and report import/pipeline status.
// Usage: node new/ai-pipeline/epub-progress.mjs
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const materials = path.join(root, 'assets', '英语书', '一些阅读材料')
const progressDir = path.join(root, 'new', 'reading-progress')
const stateDir = path.join(root, 'new', 'ai-pipeline', 'state')

async function walk(dir) {
  const out = []
  for (const ent of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name)
    if (ent.isDirectory()) out.push(...(await walk(p)))
    else if (ent.name.toLowerCase().endsWith('.epub')) out.push(p)
  }
  return out
}

const manifests = new Map() // normalized abs path -> {book,total}
for (const f of (await readdir(progressDir)).filter((x) => x.endsWith('.json'))) {
  try {
    const m = JSON.parse((await readFile(path.join(progressDir, f), 'utf8')).replace(/^\uFEFF/, ''))
    if (m.file) manifests.set(path.resolve(m.file).toLowerCase(), { book: path.basename(f, '.json'), total: m.total })
  } catch {}
}

const files = (await walk(materials)).sort()
const rows = []
let imported = 0
let doneArticles = 0
let totalArticles = 0
for (const f of files) {
  const rel = path.relative(materials, f)
  const top = rel.split(path.sep)[0]
  const man = manifests.get(path.resolve(f).toLowerCase())
  let status = '待导入'
  let detail = ''
  if (man) {
    imported++
    totalArticles += man.total
    let done = 0
    for (let i = 1; i <= man.total; i++) {
      const sp = path.join(stateDir, man.book, `${String(i).padStart(3, '0')}.json`)
      if (existsSync(sp)) {
        try {
          const st = JSON.parse((await readFile(sp, 'utf8')).replace(/^\uFEFF/, ''))
          if (st?.stages?.done) done++
        } catch {}
      }
    }
    doneArticles += done
    status = done >= man.total ? '已完成' : done > 0 ? '处理中' : '已导入待处理'
    detail = `${done}/${man.total}`
  }
  rows.push({ rel, top, status, detail })
}

const byTop = new Map()
for (const r of rows) {
  const g = byTop.get(r.top) ?? { total: 0, imported: 0, done: 0 }
  g.total++
  if (r.status !== '待导入') g.imported++
  if (r.status === '已完成') g.done++
  byTop.set(r.top, g)
}

const lines = []
lines.push('# 阅读材料 EPUB 导入与处理总进度')
lines.push('')
lines.push(`更新时间：${new Date().toISOString()}`)
lines.push('')
lines.push(`- EPUB 总数：${files.length}`)
lines.push(`- 已导入：${imported} 本（${totalArticles} 篇）`)
lines.push(`- 已完整处理：${doneArticles}/${totalArticles} 篇`)
lines.push('')
lines.push('| 一级分类 | EPUB 数 | 已导入 | 已完整处理（本） |')
lines.push('| --- | --- | --- | --- |')
for (const [k, g] of byTop) lines.push(`| ${k} | ${g.total} | ${g.imported} | ${g.done} |`)
lines.push('')
lines.push('## 逐本清单')
lines.push('')
lines.push('| # | 分类 | EPUB | 状态 | 篇进度 |')
lines.push('| --- | --- | --- | --- | --- |')
rows.forEach((r, i) => {
  lines.push(`| ${i + 1} | ${r.top} | ${r.rel.split(path.sep).slice(1).join('/').replace(/\|/g, '\\|')} | ${r.status} | ${r.detail || '-'} |`)
})
await writeFile(path.join(progressDir, 'epub-import-progress.md'), lines.join('\n') + '\n', 'utf8')
console.log(lines.slice(0, 24).join('\n'))
console.log(`\nfull list -> ${path.join(progressDir, 'epub-import-progress.md')} (${rows.length} rows)`)
