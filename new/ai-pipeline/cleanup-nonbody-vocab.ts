// 修复「非正文被跳过但 dict 已把词加入生词本」的历史污染（只动 new/ 管线与词库 API，不改项目功能代码）。
// 用法：
//   node_modules/.bin/vite-node new/ai-pipeline/cleanup-nonbody-vocab.ts the-outline-of-history          # dry-run
//   node_modules/.bin/vite-node new/ai-pipeline/cleanup-nonbody-vocab.ts the-outline-of-history --apply # 备份后应用
import path from 'node:path'
import { readdir, copyFile } from 'node:fs/promises'
import { cleanupNonBodyVocab, isDeferredArticle } from './pure.mjs'
import { loadLibrary, saveLibrarySmart, backupVocab, readJson, writeJson, articleIdOf, ROOT, STATE_DIR } from './lib.ts'

const book = process.argv[2] || 'the-outline-of-history'
const apply = process.argv.includes('--apply')
const now = new Date().toISOString()

const progress = await readJson<any>(path.join(ROOT, 'new', 'reading-progress', `${book}.json`))
const manifest: any[] = progress?.manifest ?? []
const stateDir = path.join(STATE_DIR, book)
const files = (await readdir(stateDir)).filter((f) => /^\d+\.json$/.test(f)).sort((a, b) => Number(a) - Number(b))
const targets: { key: string; title: string; idx: number }[] = []
for (const f of files) {
  const idx = Number(f.replace('.json', ''))
  const state = await readJson<any>(path.join(stateDir, f))
  const done = state?.stages?.done
  if (done?.skipped && done?.reason === 'non-body' && state?.stages?.dict) {
    const entry = manifest.find((m) => m.index === idx)
    const title = entry?.title ?? done?.title ?? ''
    if (!title) throw new Error(`missing title for ${book} ${idx}`)
    targets.push({ key: articleIdOf(book, idx), title, idx })
  }
}
const targetIds = new Set(targets.map((t) => t.key))
const excludeTitles = new Set(
  manifest.filter((m) => isDeferredArticle(m) && !targetIds.has(m.id)).map((m) => m.title),
)
console.log(`[cleanup] book=${book} 目标篇目=${targets.length} 索引=${targets.map((t) => t.idx).join(',')}`)
console.log(`[cleanup] 标题去重排除=${[...excludeTitles].join(' | ') || '(无)'}`)

const loaded = await loadLibrary()
const before = loaded.lib
const result = cleanupNonBodyVocab(before, targets, { excludeTitles, now })
console.log(
  `[cleanup] ${apply ? 'APPLY' : 'DRY-RUN'} before: items=${before.items.length} entries=${(before.articleEntries ?? []).length} ` +
    `tombstones=${(before.tombstones ?? []).length} sentenceTexts=${Object.keys(before.sentenceTexts ?? {}).length}`,
)
console.log(
  `[cleanup] diff: removedEntries=${result.removedEntries} removedItems=${result.removedItems} ` +
    `(其中仅 Tatoeba 例句残留=${result.tatoebaOnlyRemoved}) ` +
    `sentenceTexts=${result.removedSentenceTextCount} tombstones=${result.tombstonesAdded} changed=${result.changed}`,
)
console.log(
  `[cleanup] after : items=${result.library.items.length} entries=${(result.library.articleEntries ?? []).length} ` +
    `tombstones=${(result.library.tombstones ?? []).length} sentenceTexts=${Object.keys(result.library.sentenceTexts ?? {}).length}`,
)

if (!apply) {
  console.log('[cleanup] dry-run 结束；确认无误后加 --apply 执行备份与应用。')
  process.exit(0)
}
if (!result.changed) {
  console.log('[cleanup] 无变化，跳过写库。')
  process.exit(0)
}

// 1) 数据库整库备份（wal 为 0 字节时直接复制即一致性快照；不中断服务）
const dbFile = path.join(ROOT, 'data', 'xueba.db')
const backupFile = path.join(ROOT, 'data', 'backups', `xueba-before-nonbody-cleanup-${now.slice(0, 10)}.db`)
await copyFile(dbFile, backupFile)
console.log(`[cleanup] 已备份 SQLite → ${backupFile}`)

// 2) 词库 JSON 备份（压缩）
const vocabBackup = await backupVocab(before, `before-nonbody-cleanup-${now.slice(0, 10)}`)
console.log(`[cleanup] 已备份词库 → ${vocabBackup}`)

// 3) 增量保存清理后的词库
const saved = await saveLibrarySmart(before, result.library, loaded.base, { prevCompact: loaded.compact })
console.log(`[cleanup] 保存完成 mode=${saved.mode} deltaChanges=${saved.deltaChanges ?? '-'} updatedAt=${saved.updatedAt}`)

// 4) 在已跳过的 state 文件里记录清理痕迹（不清 stages.dict，保持历史可追溯，daily 不会重跑已 done 的篇目）
for (const t of targets) {
  const file = path.join(stateDir, `${String(t.idx).padStart(3, '0')}.json`)
  const state = await readJson<any>(file)
  state.stages.nonBodyCleanup = {
    at: now,
    removedEntries: result.removedEntries,
    removedItems: result.removedItems,
  }
  await writeJson(file, state)
}
console.log(`[cleanup] 已在 ${targets.length} 个 state 文件记录 stages.nonBodyCleanup`)
