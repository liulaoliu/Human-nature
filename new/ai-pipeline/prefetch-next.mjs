#!/usr/bin/env node
// P9-F：后台预导入下一本书 + 预跑离线挑词（dict）。
// 用法：node new/ai-pipeline/prefetch-next.mjs [当前书 key]
// 产物：new/ai-pipeline/work/prefetch-next.log
// 安全：用 prefetch-next.lock（记录 pid）防止重复运行；失败只写日志，不影响主流程。
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pickNextQueueEntry } from './pure.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
process.chdir(ROOT);

const LOG = join('new/ai-pipeline/work', 'prefetch-next.log');
const LOCK = join('new/ai-pipeline/work', 'prefetch-next.lock');
const log = (s) => {
  const line = `[${new Date().toISOString()}] ${s}`;
  try { mkdirSync(dirname(LOG), { recursive: true }); appendFileSync(LOG, line + '\n'); } catch {}
  console.log(line);
};
const readJson = (p) => { try { return JSON.parse(readFileSync(p, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; } };

function pidAlive(pid) {
  try { process.kill(pid, 0); return true; } catch { return false; }
}

function releaseLock() {
  try { rmSync(LOCK, { force: true }); } catch {}
}

// Refresh the queue (book-queue.json status/key come from the reading-progress manifests)
// and return its entries. Must re-run after an import so the new book gets its key.
function refreshQueue() {
  spawnSync(process.execPath, ['new/ai-pipeline/book-queue.mjs'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  const q = readJson(join('new/reading-progress', 'book-queue.json'));
  return Array.isArray(q?.entries) ? q.entries : [];
}

function run() {
  const current = process.argv.slice(2).find((a) => !a.startsWith('--')) || '';
  let entries = refreshQueue();
  let next = pickNextQueueEntry(entries, current);
  if (!next) { log('书单没有下一本未完成的书，退出'); return 0; }
  log(`当前书=${current || '(未指定)'} → 预取 #${next.no} 《${next.title}》 status=${next.status}`);

  // 1) 待导入 → 先导入
  if (!next.key) {
    const targetNo = next.no;
    const key = next.suggestedKey || ('book-' + next.no);
    const abs = join('assets', '英语书', '一些阅读材料', ...String(next.rel).split('/'));
    log(`[import] #${next.no} 《${next.title}》 → key=${key}`);
    const r = spawnSync(process.execPath, ['node_modules/vite-node/vite-node.mjs', 'tools/import-reading-epub.mjs', '--file=' + abs, '--key=' + key], {
      cwd: ROOT, encoding: 'utf8', maxBuffer: 128 * 1024 * 1024, timeout: 60 * 60 * 1000,
    });
    if (r.status !== 0) {
      log(`[import] 失败 exit=${r.status}: ${((r.stderr || r.stdout || '').trim().split(/\r?\n/).slice(-3).join(' | '))}`);
      return 1;
    }
    entries = refreshQueue();
    next = entries.find((e) => Number(e.no) === Number(targetNo));
    if (!next || !next.key) { log(`[import] 导入后仍未在书单中找到 #${targetNo} 的 book-key，退出`); return 1; }
    log(`[import] 完成 key=${next.key}（${next.total || 0} 篇）`);
  }

  // 2) 预跑离线一键挑词（stage-dict-batch：单进程、词典只加载一次）
  const bundle = join('new/ai-pipeline/dist/stage-dict-batch.mjs');
  const args = existsSync(bundle) ? [bundle] : ['node_modules/vite-node/vite-node.mjs', 'new/ai-pipeline/stage-dict-batch.ts'];
  log(`[dict] 预跑 ${next.key} …（非正文由 stage-dict-batch 按 pure.mjs 统一规则跳过，不入生词本）`);
  const r = spawnSync(process.execPath, args, {
    cwd: ROOT, env: { ...process.env, BOOK: next.key }, encoding: 'utf8', maxBuffer: 128 * 1024 * 1024, timeout: 2 * 60 * 60 * 1000,
  });
  const tail = ((r.stdout || '') + (r.stderr || '')).trim().split(/\r?\n/).slice(-3).join(' | ');
  log(`[dict] 结束 exit=${r.status}: ${tail}`);
  if (r.status !== 0) return 1;
  log(`[done] 下一本 ${next.key} 已就绪`);
  return 0;
}

if (existsSync(LOCK)) {
  const pid = Number(String(readFileSync(LOCK, 'utf8')).trim());
  if (pid && pidAlive(pid)) { log(`已有预取进程 pid=${pid} 在运行，跳过`); process.exit(0); }
  releaseLock();
}
mkdirSync(dirname(LOCK), { recursive: true });
writeFileSync(LOCK, String(process.pid));

let code = 0;
try {
  code = run();
} catch (e) {
  log('[error] ' + (e?.message || e));
  code = 1;
} finally {
  releaseLock();
}
process.exit(code);
