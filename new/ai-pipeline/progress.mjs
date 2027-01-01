// Regenerate new/reading-progress/pipeline-progress.md from the imported manifests + per-article state.
// Usage: node new/ai-pipeline/progress.mjs [book]
import { readFile, writeFile, readdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const progressDir = path.join(root, 'new', 'reading-progress')
const stateDir = path.join(root, 'new', 'ai-pipeline', 'state')
const manifests = (await readdir(progressDir)).filter((f) => f.endsWith('.json') && f !== 'book-queue.json')
const lines = []
lines.push('# 阅读材料流水线进度表')
lines.push('')
lines.push(`更新时间：${new Date().toISOString()}`)
lines.push('')
lines.push('状态口径（每篇独立推进，词库只追加/合并，不改写已有字段，不跑项目原 API）：')
lines.push('')
lines.push('- `待处理`：已导入 SQLite，尚未开始')
lines.push('- `挑词完成`：离线一键挑词（选词→词典补齐→例句→原形校正→混淆项）已落库')
lines.push('- `AI轮次中`：已生成 D指导指导指导 工作包并应用了部分轮次')
lines.push('- `完成`：自动标词、查词补齐、翻译、语言点全部应用，且待办任务为 0（lite 模式）')
lines.push('- `跳过（非正文）`：脚注/索引/年表/图表/附录/参考书目等非正文，不做 AI 翻译（state.done.skipped=true）')
lines.push('')
lines.push('## 各书总览')
lines.push('')
lines.push('| 书 | 已导入篇数 | 已完成 | AI轮次中 | 待处理 | 导入时间 |')
lines.push('| --- | --- | --- | --- | --- | --- |')

const books = manifests.map((f) => path.basename(f, '.json')).sort()
const bookRows = []
for (const book of books) {
  const manifest = JSON.parse((await readFile(path.join(progressDir, `${book}.json`), 'utf8')).replace(/^\uFEFF/, ''))
  let done = 0
  let mid = 0
  let todo = 0
  const rows = []
  for (const m of manifest.manifest) {
    const sp = path.join(stateDir, book, `${String(m.index).padStart(3, '0')}.json`)
    let state = null
    if (existsSync(sp)) state = JSON.parse((await readFile(sp, 'utf8')).replace(/^\uFEFF/, ''))
    const st = state?.stages ?? {}
    let status = '待处理'
    if (state) {
      if (st.done?.skipped) {
        status = '跳过（非正文）'
        done++
      } else if (st.autoVocabDone) {
        const last = Array.isArray(st.rounds) ? st.rounds[st.rounds.length - 1] : null
        status = '完成'
        // stage-jobs writes stages.done when it built 0 jobs for the current round
        if (!st.done) {
          status = 'AI轮次中'
          mid++
        } else done++
      } else {
        status = '挑词完成'
        mid++
      }
    } else todo++
    rows.push({ m, state, status })
  }
  bookRows.push(`| ${book} | ${manifest.total} | ${done} | ${mid} | ${todo} | ${manifest.importedAt} |`)
  lines.push('')
  lines.push(`## ${book}`)
  lines.push('')
  lines.push(`- 源文件：${manifest.file ?? ''}`)
  lines.push(`- 进度：${done}/${manifest.total} 完成，${mid} 进行中，${todo} 待处理`)
  lines.push('')
  lines.push('| # | 篇名 | 句数 | 字数 | 挑词 | AI轮次 (ok/fail) | 状态 |')
  lines.push('| --- | --- | --- | --- | --- | --- | --- |')
  for (const { m, state, status } of rows) {
    const st = state?.stages ?? {}
    const dict = st.dict ? `picked ${st.dict.picked}/fresh ${st.dict.fresh}/committed ${st.dict.committed}/enrich ${st.dict.enriched}/conf ${st.dict.confusables}` : '-'
    const rounds = Array.isArray(st.rounds) ? st.rounds.map((r) => `${r.round}:${r.okCount}/${r.failCount}`).join(' ') : '-'
    const title = String(m.title).replace(/\|/g, '\\|').slice(0, 70)
    lines.push(`| ${m.index} | ${title} | ${m.sentences} | ${m.chars} | ${dict} | ${rounds} | ${status} |`)
  }
}
lines.splice(lines.indexOf('| 书 | 已导入篇数 | 已完成 | AI轮次中 | 待处理 | 导入时间 |') + 2, 0, ...bookRows)
lines.push('')
lines.push('## 备份与留痕')
lines.push('')
lines.push('- 原始库备份：`data/backups/xueba-before-2026-12-30-reading-materials.db`、`vocab-before-2026-12-30-reading-materials.json`、`books-before-2026-12-30-reading-materials.json`')
lines.push('- 每本书处理前的词库基线（gzip）：`new/ai-pipeline/backup/vocab-baseline-<book>.json.gz`；每篇处理前的文档备份：`new/ai-pipeline/backup/doc-*.before-pipeline.json`')
lines.push('- 每篇每轮：`new/ai-pipeline/work/<book>/<NNN>/round-N/` 存 prompts + raw 答案，另有 `round-N.jobs.json`、`round-N.results.json`、`round-N.apply.json`、`round-N.apply.log.txt`')
lines.push('- 每篇状态：`new/ai-pipeline/state/<book>/<NNN>.json`')

const out = lines.join('\n') + '\n'
await writeFile(path.join(progressDir, 'pipeline-progress.md'), out, 'utf8')
console.log(out)
