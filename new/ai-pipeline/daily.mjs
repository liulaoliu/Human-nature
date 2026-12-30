#!/usr/bin/env node
// 每日一本书 · 自动推进器
// 用法：
//   node new/ai-pipeline/daily.mjs                   # 不带书名：按书单队列自动取下一本（待导入会自动导入），默认 lite 模式
//   node new/ai-pipeline/daily.mjs <book>            # 指定某一本（默认 lite 模式：翻译+语言点），自动推进到下一个“待作答”轮次或整本完成
//   node new/ai-pipeline/daily.mjs [<book>] --full   # 完整模式（含 golden/listening 等）
//   node new/ai-pipeline/daily.mjs [<book>] --status # 只看进度，不动任何东西
// 它会做：缺 dict 的文章补 dict → 逐篇：有 manifest 且 raw 齐全就 results+apply → 再生成下一轮 jobs；
// 遇到 raw 未写齐的轮次就停下并打印待作答清单（这一步需要 AI agent 按 prompt 写答案）。
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync, renameSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
process.chdir(ROOT);

const argv = process.argv.slice(2);
let book = argv.find((a) => !a.startsWith('--'));
const FULL = argv.includes('--full');
const STATUS_ONLY = argv.includes('--status');
const LITE = FULL ? '' : '1';

// 不带书名：从 new/reading-progress/book-queue.json 取下一本（处理中 → 已导入待处理 → 待导入并自动导入）
function pickNextBook() {
  const r = spawnSync(process.execPath, ['new/ai-pipeline/book-queue.mjs', '--next'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  const out = (r.stdout || '') + (r.stderr || '');
  for (const l of out.split(/\r?\n/)) if (l.startsWith('[queue]')) console.log(l);
  const line = out.split(/\r?\n/).find((l) => l.startsWith('NEXT '));
  if (!line) { console.error('取下一本失败：\n' + out.trim()); process.exit(1); }
  return JSON.parse(line.slice(5));
}

if (!book) {
  if (STATUS_ONLY) {
    spawnSync(process.execPath, ['new/ai-pipeline/book-queue.mjs'], { cwd: ROOT, stdio: 'inherit' });
    process.exit(0);
  }
  if (argv.includes('--pick')) {
    const n = pickNextBook();
    console.log(n ? `[pick] 下一本：#${n.no} 《${n.title}》 ${n.status} key=${n.key || '(待导入，将用 ' + n.suggestedKey + ')'}` : '[pick] 书单已全部完成');
    process.exit(0);
  }
  let next = pickNextBook();
  if (!next) { console.log('书单已全部完成，没有待处理的书。'); process.exit(0); }
  if (!next.key) {
    if (next.status !== '待导入') { console.error('书单条目异常：' + JSON.stringify(next)); process.exit(1); }
    const key = next.suggestedKey || ('book-' + next.no);
    console.log(`[import] #${next.no} 《${next.title}》 → book-key=${key}`);
    const abs = join('assets', '英语书', '一些阅读材料', ...String(next.rel).split('/'));
    const r = spawnSync(process.execPath, ['node_modules/vite-node/vite-node.mjs', 'tools/import-reading-epub.mjs', '--file=' + abs, '--key=' + key], {
      cwd: ROOT, encoding: 'utf8', maxBuffer: 128 * 1024 * 1024, timeout: 30 * 60 * 1000,
    });
    const tail = ((r.stdout || '') + (r.stderr || '')).trim().split(/\r?\n/).slice(-8).join('\n');
    if (tail) console.log(tail);
    if (r.status !== 0) {
      console.error(`导入失败（exit ${r.status}）。可手工检查/导入：npx vite-node tools/import-reading-epub.mjs --file="${abs}" --key=${key}`);
      process.exit(1);
    }
    next = pickNextBook();
    if (!next || !next.key) { console.error('导入后仍未在书单中找到该书的 book-key'); process.exit(1); }
  }
  book = next.key;
  console.log(`\n📖 今天的书：#${next.no} 《${next.title}》 (${book})\n`);
}

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const pad = (n) => String(n).padStart(3, '0');
const wdir = (idx) => join('new/ai-pipeline/work', book, pad(idx));
const sfile = (idx) => join('new/ai-pipeline/state', book, pad(idx) + '.json');

function readJson(p) { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return null; } }
function readState(idx) { return readJson(sfile(idx)); }

function listArticles() {
  // 1) 导入清单 new/reading-progress/<book>.json
  const bm = readJson(join('new/reading-progress', book + '.json'));
  if (bm) {
    const arr = Array.isArray(bm) ? bm : (bm.manifest || bm.articles || bm.list || []);
    if (Array.isArray(arr) && arr.length) {
      return arr.map((a, i) => ({ index: Number(a.index ?? a.idx ?? i + 1), title: a.title || a.name || '' }));
    }
    if (Number.isFinite(Number(bm.total)) && Number(bm.total) > 0) {
      return Array.from({ length: Number(bm.total) }, (_, i) => ({ index: i + 1, title: '' }));
    }
  }
  // 2) 从 state / work 目录推断
  const set = new Set();
  for (const dir of [join('new/ai-pipeline/state', book), join('new/ai-pipeline/work', book)]) {
    if (existsSync(dir)) for (const f of readdirSync(dir)) {
      const m = f.match(/^(\d+)\.json$/); if (m) set.add(Number(m[1]));
    }
  }
  return [...set].sort((a, b) => a - b).map((index) => ({ index, title: '' }));
}

function runVite(script, env, logPath) {
  const r = spawnSync(process.execPath, ['node_modules/vite-node/vite-node.mjs', script], {
    cwd: ROOT, env: { ...process.env, ...env }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 15 * 60 * 1000,
  });
  const out = (r.stdout || '') + (r.stderr || '');
  try { writeFileSync(logPath, out); } catch {}
  return { status: r.status, out, tail: out.split(/\r?\n/).slice(-25).join('\n') };
}

function runDict(idx) {
  const wd = wdir(idx); mkdirSync(wd, { recursive: true });
  for (let attempt = 1; attempt <= 5; attempt++) {
    runVite('new/ai-pipeline/stage-dict.ts', { BOOK: book, IDX: String(idx) }, join(wd, 'dict.log.txt'));
    const st = readState(idx);
    if (st && st.stages && st.stages.dict) return st.stages.dict;
    console.error(`[dict ${pad(idx)}] 第 ${attempt} 次失败，5 秒后重试…`);
    sleep(5000);
  }
  throw new Error(`[dict ${pad(idx)}] 失败，看 ${wdir(idx)}/dict.log.txt`);
}

function runJobs(idx, round) {
  const wd = wdir(idx);
  for (let attempt = 1; attempt <= 5; attempt++) {
    const r = runVite('new/ai-pipeline/stage-jobs.ts', { BOOK: book, IDX: String(idx), ROUND: String(round), LITE }, join(wd, `jobs-${round}.log.txt`));
    const st = readState(idx);
    if (st?.stages?.done) return { total: 0, done: true };
    const man = readJson(join(wd, `round-${round}`, 'manifest.json'));
    if (man) return { total: (man.jobs || []).length, done: false, man, title: man.title, articleId: man.articleId };
    const conflict = /409|conflict/i.test(r.out);
    console.error(`[jobs ${pad(idx)} r${round}] 第 ${attempt} 次失败${conflict ? '（409 冲突）' : ''}，5 秒后重试…`);
    sleep(5000);
  }
  throw new Error(`[jobs ${pad(idx)} r${round}] 失败，看 ${wdir(idx)}/jobs-${round}.log.txt`);
}

function runResults(idx, round) {
  const r = spawnSync(process.execPath, ['new/ai-pipeline/make-results.mjs', join(wdir(idx), `round-${round}`)], { cwd: ROOT, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`make-results 失败: ${(r.stderr || r.stdout || '').slice(-500)}`);
}

function runApply(idx, round) {
  const wd = wdir(idx);
  const apPath = join(wd, `round-${round}.apply.json`);
  for (let attempt = 1; attempt <= 5; attempt++) {
    if (existsSync(apPath)) { try { renameSync(apPath, apPath + '.prev'); } catch {} }
    const r = runVite('new/ai-pipeline/stage-apply.ts', { BOOK: book, IDX: String(idx), ROUND: String(round) }, join(wd, `apply-${round}.log.txt`));
    const ap = readJson(apPath);
    if (ap && typeof ap.okCount === 'number') return ap;
    const conflict = /409|conflict/i.test(r.out);
    console.error(`[apply ${pad(idx)} r${round}] 第 ${attempt} 次失败${conflict ? '（409 冲突）' : ''}，5 秒后重试…`);
    sleep(5000);
  }
  throw new Error(`[apply ${pad(idx)} r${round}] 失败，看 ${wdir(idx)}/apply-${round}.log.txt`);
}

function pendingRaw(idx, round, man) {
  const rawDir = join(wdir(idx), `round-${round}`, 'raw');
  return (man.jobs || []).filter((j) => !existsSync(join(rawDir, j.id + '.txt')));
}

function printPending(idx, round, man, pending) {
  console.log(`\n>>> 需要 AI 作答：${book} 第 ${pad(idx)} 篇《${man.title || ''}》 round-${round}`);
  console.log(`    目录: ${wdir(idx)}/round-${round}`);
  console.log(`    raw 已完成 ${(man.jobs || []).length - pending.length}/${(man.jobs || []).length}，待写 ${pending.length} 个：`);
  for (const j of pending) console.log(`      - ${j.id}  [${j.task}] ${j.label || ''}`);
  console.log(`    提示词查看: node new/ai-pipeline/peekraw.mjs ${book} ${idx} ${round}`);
  console.log(`    写完后重跑本命令即可自动 results + apply + 下一轮。`);
}

// ---------------- main ----------------
const articles = listArticles();
if (!articles.length) { console.error(`找不到 ${book} 的文章清单；先导入该书的 EPUB`); process.exit(1); }

if (STATUS_ONLY) {
  for (const a of articles) {
    const st = readState(a.index);
    const rounds = (st?.stages?.rounds || []).map((r) => `${r.round}:${r.okCount}/${r.failCount}`).join(' ');
    console.log(`${pad(a.index)} ${st?.stages?.done ? '✔完成' : (st?.stages?.dict ? (st?.stages?.rounds?.length ? '…进行中' : '☆仅dict') : '□未开始')} [${rounds}] dict:${st?.stages?.dict ? 'Y' : '-'} ${a.title || st?.title || ''}`);
  }
  process.exit(0);
}

// 1) 给所有缺 dict 的文章补齐离线一键处理
for (const a of articles) {
  const st = readState(a.index);
  if (st?.stages?.done) continue;
  if (!st?.stages?.dict) {
    process.stdout.write(`[dict] ${pad(a.index)} ${a.title || ''} … `);
    const d = runDict(a.index);
    console.log(`picked=${d.picked ?? '?'} fresh=${d.fresh ?? '?'} committed=${d.committed ?? '?'}`);
  }
}

// 2) 逐篇推进
let stop = false;
for (const a of articles) {
  if (stop) break;
  let idx = a.index;
  for (let iter = 0; iter < 12; iter++) {
    const st = readState(idx);
    if (!st) { console.error(`state 丢失: ${idx}`); stop = true; break; }
    if (st.stages?.done) break;
    const applied = new Set((st.stages.rounds || []).map((r) => Number(r.round)));
    const last = applied.size ? Math.max(...applied) : 0;
    if (last > 0) {
      const entries = (st.stages.rounds || []).filter((r) => Number(r.round) === last);
      const latest = entries[entries.length - 1];
      if (latest && Number(latest.failCount) > 0) {
        console.error(`✗ ${pad(idx)} round-${last} 上一次 apply 有 ${latest.failCount} 条失败（ok=${latest.okCount}）；先修 raw 并重跑 stage-apply（见 RUNBOOK），不要直接继续下一轮。`);
        stop = true; break;
      }
    }
    const round = last + 1;
    const manPath = join(wdir(idx), `round-${round}`, 'manifest.json');
    if (!existsSync(manPath)) {
      const j = runJobs(idx, round);
      if (j.done) { console.log(`✔ ${pad(idx)} ${a.title || ''} 完成（下一轮无任务）`); break; }
      if (j.total === 0) { continue; }
      const man = j.man;
      printPending(idx, round, man, man.jobs || []);
      stop = true; break;
    }
    const man = readJson(manPath);
    const pending = pendingRaw(idx, round, man);
    if (pending.length) { printPending(idx, round, man, pending); stop = true; break; }
    // raw 齐全 → results + apply
    runResults(idx, round);
    const ap = runApply(idx, round);
    if (ap.failCount > 0) {
      console.error(`✗ ${pad(idx)} round-${round} apply 有 ${ap.failCount} 条失败（ok=${ap.okCount}）：${(ap.lines || []).filter((l) => /失败|缺失/.test(l)).slice(0, 5).join(' / ')}`);
      stop = true; break;
    }
    console.log(`  ${pad(idx)} round-${round} applied ok=${ap.okCount} fail=0${ap.lemmaFix ? ' lemmaFix=' + ap.lemmaFix.join(',') : ''}`);
  }
}

// 3) 全部完成后刷新进度与体检
const allDone = articles.length > 0 && articles.every((a) => readState(a.index)?.stages?.done);
if (allDone) {
  for (const ms of [['new/ai-pipeline/book-queue.mjs'], ['new/ai-pipeline/progress.mjs'], ['new/ai-pipeline/qa.mjs', book], ['new/ai-pipeline/epub-progress.mjs']]) {
    const show = ms[0].endsWith('book-queue.mjs');
    spawnSync(process.execPath, ms, { cwd: ROOT, stdio: show ? 'inherit' : 'ignore' });
  }
  console.log(`\n🎉 BOOK DONE：${book} 全 ${articles.length} 篇完成；进度表与 QA 已刷新：new/reading-progress/pipeline-progress.md`);
} else if (!stop) {
  console.log('\n已推进到当前可自动处理的上限。');
}
