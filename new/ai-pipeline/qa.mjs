// QA sweep over finished articles: checks doc completeness + vocab linkage.
// Usage: node new/ai-pipeline/qa.mjs [book]
import { readdir, readFile, writeFile, stat } from 'node:fs/promises'
import path from 'node:path'

const API = process.env.APP_API || 'http://127.0.0.1:5173/api/store'
const bookFilter = process.argv[2] || 'elements-of-style'
const root = process.cwd()
const stateDir = path.join(root, 'new', 'ai-pipeline', 'state', bookFilter)
const outPath = path.join(root, 'new', 'reading-progress', `${bookFilter}.qa.md`)

const vocabResp = await fetch(`${API}/vocab`).then((r) => r.json())
const vocab = typeof vocabResp.value === 'string' ? JSON.parse(vocabResp.value) : vocabResp.value
const vocabEntries = vocab.articleEntries || []
const vocabLemmas = new Set((vocab.items || []).map((it) => it.lemma))

const files = (await readdir(stateDir)).filter((f) => f.endsWith('.json')).sort()
const rows = []
let issues = 0
for (const f of files) {
  const idx = Number(f.replace(/\.json$/, ''))
  const st = JSON.parse((await readFile(path.join(stateDir, f), 'utf8')).replace(/^\uFEFF/, ''))
  const id = `saved:book:${bookFilter}:${String(idx).padStart(3, '0')}`
  let doc = null
  try {
    const r = await fetch(`${API}/articles/${encodeURIComponent(id)}`)
    if (r.ok) {
      const j = await r.json()
      doc = j.value ?? j.article ?? j.doc ?? null
    }
  } catch {}
  const row = { idx, title: (st.title || '').slice(0, 40), status: st.stages?.done ? (st.stages.done.skipped ? 'skipped' : 'done') : st.stages?.autoVocabDone ? 'ai-running' : st.stages?.dict ? 'dict-only' : 'pending' }
  if (doc) {
    const ss = doc.sentences || []
    row.sentences = ss.length
    row.translated = ss.filter((s) => s.translation && String(s.translation).trim()).length
    row.languages = ss.filter((s) => Array.isArray(s.languages) && s.languages.length > 0).length
    row.golden = doc.golden && (doc.golden.sentences || []).length > 0 ? `${(doc.golden.sentences || []).length}句` : ''
    row.quiz = (st.stages?.listenQuiz?.questions || []).length
    row.words = vocabEntries.filter((e) => e.articleId === id).length
    if (row.status === 'done') {
      const bad = []
      if (row.translated !== ss.length) bad.push(`翻译${row.translated}/${ss.length}`)
      if (row.languages !== ss.length) bad.push(`语言点${row.languages}/${ss.length}`)
      // 精简模式（选项 2）：金句课与听力题按需另做，不记为缺项。
      if (!st.stages?.lite) {
        if (!row.golden) bad.push('无金句课')
        if (!row.quiz) bad.push('无听力题')
      }
      if (bad.length) issues++
      row.flag = bad.join(';')
    }
  }
  rows.push(row)
}

const lines = []
lines.push(`# ${bookFilter} QA 体检`)
lines.push('')
lines.push(`更新时间：${new Date().toISOString()}`)
lines.push('')
lines.push(`- 有 state 的文章：${rows.length}`)
lines.push(`- 完成：${rows.filter((r) => r.status === 'done').length}，非正文跳过：${rows.filter((r) => r.status === 'skipped').length}，进行中：${rows.filter((r) => r.status === 'ai-running').length}，仅挑词：${rows.filter((r) => r.status === 'dict-only').length}，待处理：${rows.filter((r) => r.status === 'pending').length}`)
lines.push(`- 词库 items：${vocab.items?.length ?? '?'}，vocabUpdatedAt：${vocabResp.updatedAt ?? '?'}`)
lines.push(`- 完成但有缺项的文章数：${issues}`)
lines.push('')
lines.push('| # | 篇名 | 状态 | 句数 | 翻译 | 语言点 | 金句课 | 听力题 | 本文词条 | 备注 |')
lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |')
for (const r of rows) {
  lines.push(`| ${r.idx} | ${r.title} | ${r.status} | ${r.sentences ?? '-'} | ${r.translated ?? '-'} | ${r.languages ?? '-'} | ${r.golden ?? '-'} | ${r.quiz ?? '-'} | ${r.words ?? '-'} | ${r.flag ?? ''} |`)
}
await writeFile(outPath, lines.join('\n') + '\n', 'utf8')
console.log(lines.join('\n'))
