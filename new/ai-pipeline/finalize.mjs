#!/usr/bin/env node
// P9-G：一键收尾刷新（进度表 / QA / EPUB 导入进度 / 导出包 / 今日摘要 / 剩余句数 / 书单队列）。
// 用法：node new/ai-pipeline/finalize.mjs <book-key>
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
process.chdir(ROOT);
const book = process.argv.slice(2).find((a) => !a.startsWith('--'));
if (!book) { console.error('用法: node new/ai-pipeline/finalize.mjs <book-key>'); process.exit(2); }

const steps = [
  ['progress.mjs'],
  ['qa.mjs', book],
  ['epub-progress.mjs'],
  ['export-pack.mjs', book],
  ['today-summary.mjs'],
  ['rem-sentences.mjs'],
  ['book-queue.mjs'],
];
let failed = 0;
for (const [script, ...args] of steps) {
  const r = spawnSync(process.execPath, [join('new/ai-pipeline', script), ...args], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const out = ((r.stdout || '') + (r.stderr || '')).trim().split(/\r?\n/);
  const tail = out.slice(-6).join('\n');
  console.log(`\n$ ${script} ${args.join(' ')} (exit=${r.status})\n${tail}`);
  if (r.status !== 0) failed++;
}
process.exit(failed ? 1 : 0);
