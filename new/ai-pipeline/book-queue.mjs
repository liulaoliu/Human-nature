#!/usr/bin/env node
// 阅读书单队列（每天一本书）
// 用法：
//   node new/ai-pipeline/book-queue.mjs           只刷新队列内已有书的状态，不扫描新文件
//   node new/ai-pipeline/book-queue.mjs --scan    扫描 materials 目录，把尚未入列的 EPUB 追加到队尾（已有编号/进度不变）
//   node new/ai-pipeline/book-queue.mjs --next    刷新后输出下一本待做书（末行 NEXT {json}）
//
// 产物：
//   new/reading-progress/book-queue.json   机器可读队列（编号、路径、book-key、状态、篇进度、完成日期）
//   new/reading-progress/book-queue.md     人可读书单（每天完成后自动更新）
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname, basename, relative, resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
process.chdir(ROOT);

const MATERIALS = join(ROOT, 'assets', '英语书', '一些阅读材料');
const PROGRESS = join(ROOT, 'new', 'reading-progress');
const STATE = join(ROOT, 'new', 'ai-pipeline', 'state');
const QUEUE_JSON = join(PROGRESS, 'book-queue.json');
const QUEUE_MD = join(PROGRESS, 'book-queue.md');

const argv = process.argv.slice(2);
const SCAN = argv.includes('--scan');
const NEXT = argv.includes('--next');

const pad3 = (n) => String(n).padStart(3, '0');
const readJson = (p) => {
  try { return JSON.parse(readFileSync(p, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; }
};
const posix = (s) => s.split(sep).join('/');
const esc = (s) => String(s).replace(/\|/g, '\\|');

function walkEpubs(dir) {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkEpubs(p));
    else if (ent.name.toLowerCase().endsWith('.epub')) out.push(p);
  }
  return out;
}

// ---- 已导入清单：EPUB 绝对路径 -> { book, total } ----
const manifests = new Map();
if (existsSync(PROGRESS)) {
  for (const f of readdirSync(PROGRESS)) {
    if (!f.endsWith('.json') || f === 'book-queue.json') continue;
    const m = readJson(join(PROGRESS, f));
    if (!m || typeof m.file !== 'string' || !m.file) continue;
    const book = typeof m.book === 'string' && m.book ? m.book : basename(f, '.json');
    const total = Number(m.total) || (Array.isArray(m.manifest) ? m.manifest.length : 0);
    manifests.set(resolve(ROOT, m.file).toLowerCase(), { book, total });
  }
}

// ---- 读队列（首次运行自动建立：按路径排序全量入列） ----
let queue = readJson(QUEUE_JSON);
if (!queue || !Array.isArray(queue.entries)) {
  queue = { version: 1, createdAt: new Date().toISOString(), entries: [] };
}

function slugFor(title, taken) {
  let base = String(title || '')
    .replace(/\.[^.]+$/, '')
    .split(/\s+[-–—]\s+/)[0]
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 60).replace(/-+$/g, '');
  if (!base) base = 'book';
  let s = base, n = 2;
  while (taken.has(s)) { s = `${base}-${n++}`; }
  taken.add(s);
  return s;
}

const knownRel = new Set(queue.entries.map((e) => String(e.rel || '').toLowerCase()));
const taken = new Set();
for (const e of queue.entries) {
  if (e.key) taken.add(e.key);
  if (e.suggestedKey) taken.add(e.suggestedKey);
}
for (const m of manifests.values()) taken.add(m.book);

if (SCAN || queue.entries.length === 0) {
  const files = walkEpubs(MATERIALS)
    .map((abs) => ({ abs, rel: posix(relative(MATERIALS, abs)) }))
    .sort((a, b) => a.rel.localeCompare(b.rel, 'en'));
  let added = 0;
  for (const f of files) {
    const low = f.rel.toLowerCase();
    if (knownRel.has(low)) continue;
    const title = basename(f.abs, extname(f.abs));
    const no = queue.entries.length + 1;
    queue.entries.push({
      no,
      rel: f.rel,
      title,
      suggestedKey: slugFor(title, taken),
      key: null,
      status: '待导入',
      done: 0,
      total: 0,
      addedAt: new Date().toISOString(),
    });
    knownRel.add(low);
    added++;
  }
  queue.lastScanAt = new Date().toISOString();
  if (added) console.log(`[queue] 新入列 ${added} 本（追加到末尾；已有条目的编号、状态、进度不变）`);
  else if (SCAN) console.log('[queue] 扫描完成：没有未入列的新 EPUB');
}

// ---- 刷新每一条的状态 ----
const nowIso = new Date().toISOString();
for (const e of queue.entries) {
  const abs = resolve(MATERIALS, ...String(e.rel || '').split('/'));
  const exists = existsSync(abs);
  if (!exists) {
    e.status = '文件缺失';
    e.done = 0; e.total = 0; e.key = null;
    delete e.completedAt;
    continue;
  }
  const man = manifests.get(abs.toLowerCase());
  if (!man) {
    e.status = '待导入';
    e.done = 0; e.total = 0; e.key = null;
    delete e.completedAt;
    if (!e.suggestedKey) e.suggestedKey = slugFor(e.title, taken);
    continue;
  }
  e.key = man.book;
  const total = man.total || 0;
  let done = 0, started = 0, lastUpdate = '';
  const sdir = join(STATE, man.book);
  for (let i = 1; i <= total; i++) {
    const st = readJson(join(sdir, pad3(i) + '.json'));
    if (!st) continue;
    started++;
    if (st.stages?.done) {
      done++;
      if (st.updatedAt && String(st.updatedAt) > lastUpdate) lastUpdate = String(st.updatedAt);
    }
  }
  e.done = done; e.total = total;
  if (total > 0 && done >= total) {
    e.status = '已完成';
    if (!e.completedAt) e.completedAt = (lastUpdate ? lastUpdate.slice(0, 10) : nowIso.slice(0, 10));
  } else if (done > 0 || started > 0) {
    e.status = '处理中';
    delete e.completedAt;
  } else {
    e.status = '已导入待处理';
    delete e.completedAt;
  }
}

queue.updatedAt = nowIso;
writeFileSync(QUEUE_JSON, JSON.stringify(queue, null, 2) + '\n', 'utf8');

// ---- 下一本 ----
const entries = queue.entries.slice().sort((a, b) => a.no - b.no);
const pending = entries.filter((e) => ['处理中', '已导入待处理', '待导入'].includes(e.status));
const next =
  pending.find((e) => e.status === '处理中') ||
  pending.find((e) => e.status === '已导入待处理') ||
  pending.find((e) => e.status === '待导入') ||
  null;

// ---- 统计 + Markdown ----
const count = (s) => entries.filter((e) => e.status === s).length;
const total = entries.length;
const cDone = count('已完成');
const cDoing = count('处理中');
const cImportedPending = count('已导入待处理');
const cTodo = count('待导入');
const cMissing = count('文件缺失');
const ICON = {
  '已完成': '✅ 已完成',
  '处理中': '◐ 处理中',
  '已导入待处理': '📥 已导入待处理',
  '待导入': '⬜ 待导入',
  '文件缺失': '⚠ 文件缺失',
};

const lines = [];
lines.push('# 阅读书单队列（每天一本书）');
lines.push('');
lines.push(`更新时间：${nowIso}`);
lines.push('');
lines.push(`- 书单总数：**${total}** 本`);
lines.push(`- ✅ 已完成：**${cDone}** 本`);
lines.push(`- ◐ 处理中：${cDoing} 本`);
lines.push(`- 📥 已导入待处理：${cImportedPending} 本`);
lines.push(`- ⬜ 待导入：${cTodo} 本`);
if (cMissing) lines.push(`- ⚠ 文件缺失：${cMissing} 本`);
lines.push(`- 👉 下一本：${next ? `**#${next.no} 《${next.title}》**（${next.status}）` : '无（书单已全部完成）'}`);
const doneList = entries.filter((e) => e.status === '已完成');
if (doneList.length) {
  lines.push(`- ✅ 已完成书目：${doneList.map((e) => `#${e.no} 《${e.title}》（${e.total} 篇，${e.completedAt || '—'}）`).join('；')}`);
}
lines.push('');
lines.push('> 每天对 AI 说：**按 `new/ai-pipeline/DAILY.md` 做今天的书**——自动从本表取下一本，完成后本表自动更新。');
lines.push('> 有新 EPUB 放进阅读材料文件夹后，对 AI 说：**有新书导入**——AI 运行 `node new/ai-pipeline/book-queue.mjs --scan`，新书只追加到列表末尾，已完成条目与编号不变。不说则只做表内既定任务。');
lines.push('');
lines.push('## 书单');
lines.push('');
lines.push('| 序号 | 书名 | 状态 | 篇进度 | 完成日期 | book-key | 分类 |');
lines.push('| --- | --- | --- | --- | --- | --- | --- |');
for (const e of entries) {
  const progress = e.total > 0 ? `${e.done}/${e.total} 篇` : '—';
  const category = String(e.rel || '').includes('/') ? String(e.rel).split('/')[0] : '—';
  lines.push(
    `| ${e.no} | ${esc(e.title)} | ${ICON[e.status] || e.status} | ${progress} | ${e.completedAt || '—'} | ${e.key ? '`' + esc(e.key) + '`' : '—'} | ${esc(category)} |`,
  );
}
writeFileSync(QUEUE_MD, lines.join('\n') + '\n', 'utf8');

console.log(`[queue] 共 ${total} 本：✅ 已完成 ${cDone} · ◐ 处理中 ${cDoing} · 📥 已导入待处理 ${cImportedPending} · ⬜ 待导入 ${cTodo}${cMissing ? ` · ⚠ 缺失 ${cMissing}` : ''}`);
if (next) console.log(`[queue] 下一本：#${next.no} 《${next.title}》 ${next.status}${next.key ? ' key=' + next.key : (next.suggestedKey ? ' suggestedKey=' + next.suggestedKey : '')}`);
else console.log('[queue] 下一本：无（书单已全部完成）');
console.log(`[queue] 书单：new/reading-progress/book-queue.md`);
if (NEXT) {
  console.log('NEXT ' + JSON.stringify(next ? { no: next.no, title: next.title, status: next.status, key: next.key || null, suggestedKey: next.suggestedKey || null, rel: next.rel } : null));
}
