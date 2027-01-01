#!/usr/bin/env node
// 每日句子配额 · 自动推进器（默认 300 句/天）
// 用法：
//   node new/ai-pipeline/daily.mjs                   # 不带书名：按书单队列自动取书（待导入会自动导入），默认 lite 模式
//   node new/ai-pipeline/daily.mjs <book> [--quota=N] # 指定某一本（默认 lite：生词+翻译+语言点），推进到下一个“待作答”轮次或今日配额用满
//   node new/ai-pipeline/daily.mjs [<book>] --full   # 完整模式（含 golden/listening 等）
//   node new/ai-pipeline/daily.mjs [<book>] --status # 只看进度，不动任何东西
// 它做：缺 dict 的文章补 dict（单进程批量）→ 按“正文优先、短篇先做、非正文后置”的顺序逐篇：
//   调 stage-advance.ts（一个进程里完成 results→apply→下一轮 jobs→done）
//   遇到 raw 未写齐的轮次就停下并打印待作答清单（这一步需要 AI agent 按 prompt 写答案）。
// P1 增量保存 / P2 每书一份 gzip 备份 / P3 单进程推进 / P4 12 句合并 / P5 句数配额，均在 new/ai-pipeline 内，不改 src/server。
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_BATCH, parseAdvanceBlocks, saveModeOfLine } from './pure.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
process.chdir(ROOT);

const argv = process.argv.slice(2);
let QUOTA = 300;
// P9-A: prefetch several articles per run so one agent turn can author several articles.
let BATCH = DEFAULT_BATCH;
const rest = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--quota') { QUOTA = Number(argv[++i]) || QUOTA; continue; }
  if (a.startsWith('--quota=')) { QUOTA = Number(a.split('=')[1]) || QUOTA; continue; }
  if (a === '--batch') { BATCH = Math.max(1, Number(argv[++i]) || BATCH); continue; }
  if (a.startsWith('--batch=')) { BATCH = Math.max(1, Number(a.split('=')[1]) || BATCH); continue; }
  rest.push(a);
}
let book = rest.find((a) => !a.startsWith('--'));
const FULL = rest.includes('--full');
const STATUS_ONLY = rest.includes('--status');
const LITE = FULL ? '' : '1';

// P5（观测）：累计本轮 save=delta|put|none；saveMode=put 表示词库回退整库 PUT，需要告警。
const saveStats = { delta: 0, put: 0, none: 0 };
const putFallbacks = [];
function trackSaveMode(mode, label) {
  if (mode !== 'delta' && mode !== 'put' && mode !== 'none') return;
  saveStats[mode]++;
  if (mode === 'put') {
    putFallbacks.push(label);
    console.error(`[vocab] ⚠️ ${label} 保存回退整库 PUT（saveMode=put）；查 [vocab] delta null / delta rejected`);
  }
}
function trackSaveLines(lines, label) {
  for (const line of lines || []) trackSaveMode(saveModeOfLine(line), label);
}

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
  if (rest.includes('--pick')) {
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
      return arr.map((a, i) => ({ index: Number(a.index ?? a.idx ?? i + 1), title: a.title || a.name || '', sentences: Number(a.sentences || 0) }));
    }
    if (Number.isFinite(Number(bm.total)) && Number(bm.total) > 0) {
      return Array.from({ length: Number(bm.total) }, (_, i) => ({ index: i + 1, title: '', sentences: 0 }));
    }
  }
  // 2) 从 state / work 目录推断
  const set = new Set();
  for (const dir of [join('new/ai-pipeline/state', book), join('new/ai-pipeline/work', book)]) {
    if (existsSync(dir)) for (const f of readdirSync(dir)) {
      const m = f.match(/^(\d+)\.json$/); if (m) set.add(Number(m[1]));
    }
  }
  return [...set].sort((a, b) => a - b).map((index) => ({ index, title: '', sentences: 0 }));
}

// P5：非正文（脚注/索引/年表/表格/附录等）后置到最后；正文按句数从短到长（小篇先做）。
// 目录标题里没有关键词的纯数字/§ 小节不受影响。
const DEFERRED_RE = /(footnotes?|chronological table|time charts?|^index\b|\bindex of\b|appendix|bibliograph\w*|glossary|transcriber'?s? note|脚注|索引|附录|年表|图表|版权|致谢)/i;
function isDeferred(a) { return DEFERRED_RE.test(String(a.title || '')); }
function orderArticles(articles) {
  const key = (x) => (Number(x.sentences) > 0 ? Number(x.sentences) : Number.MAX_SAFE_INTEGER);
  const cmp = (x, y) => key(x) - key(y) || x.index - y.index;
  const body = articles.filter((a) => !isDeferred(a)).sort(cmp);
  const deferred = articles.filter(isDeferred).sort(cmp);
  return [...body, ...deferred];
}

function runVite(script, env, logPath) {
  const r = spawnSync(process.execPath, ['node_modules/vite-node/vite-node.mjs', script], {
    cwd: ROOT, env: { ...process.env, ...env }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 30 * 60 * 1000,
  });
  const out = (r.stdout || '') + (r.stderr || '');
  try { writeFileSync(logPath, out); } catch {}
  return { status: r.status, out, tail: out.split(/\r?\n/).slice(-25).join('\n') };
}

function runNode(script, env, logPath) {
  const r = spawnSync(process.execPath, [script], {
    cwd: ROOT, env: { ...process.env, ...env }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 30 * 60 * 1000,
  });
  const out = (r.stdout || '') + (r.stderr || '');
  try { writeFileSync(logPath, out); } catch {}
  return { status: r.status, out, tail: out.split(/\r?\n/).slice(-25).join('\n') };
}

// P6：预打包入口（esbuild → 单文件 ESM）用 node 直跑，省掉每次 vite-node ~10s 的启动/转译开销。
// 源文件比 bundle 新时自动重建（需要 node_modules/esbuild）。
const BUNDLE_ADVANCE = join('new/ai-pipeline/dist/stage-advance.mjs');
const BUNDLE_DICT = join('new/ai-pipeline/dist/stage-dict-batch.mjs');
function ensureBundles() {
  let need = !existsSync(BUNDLE_ADVANCE) || !existsSync(BUNDLE_DICT);
  if (!need) {
    try {
      const bt = statSync(BUNDLE_ADVANCE).mtimeMs;
      for (const s of ['lib.ts', 'lock.ts', 'pure.mjs', 'stage-advance.ts', 'stage-apply.ts', 'stage-jobs.ts', 'stage-dict.ts', 'stage-dict-batch.ts']) {
        if (statSync(join('new/ai-pipeline', s)).mtimeMs > bt) { need = true; break; }
      }
    } catch { need = true; }
  }
  if (!need) return;
  const r = spawnSync(process.execPath, ['new/ai-pipeline/build-bundles.mjs'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  if (r.status !== 0) console.error('[bundle] 重建失败，将回退 vite-node：\n' + ((r.stderr || r.stdout || '').split(/\r?\n/).slice(-4).join('\n')));
}
ensureBundles();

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

const ANSI_RE = /\x1b\[[0-9;]*m/g;
function keepLine(l) {
  const t = l.replace(ANSI_RE, '').trimEnd();
  return /^(JOBS|RESULTS|APPLIED|PENDING|DONE$|ADVANCE |✗|  - |修好)/.test(t.trim()) ? t.trim() : null;
}

// P3：单进程做完整条链（results→apply→下轮 jobs→done），直到需要 AI 作答 / 完成 / 失败。
function runAdvance(idx) {
  const wd = wdir(idx);
  const useBundle = existsSync(BUNDLE_ADVANCE);
  for (let attempt = 1; attempt <= 5; attempt++) {
    const r = useBundle
      ? runNode(BUNDLE_ADVANCE, { BOOK: book, IDX: String(idx), LITE }, join(wd, 'advance.log.txt'))
      : runVite('new/ai-pipeline/stage-advance.ts', { BOOK: book, IDX: String(idx), LITE }, join(wd, 'advance.log.txt'));
    const lines = r.out.split(/\r?\n/).map(keepLine).filter(Boolean);
    const conflict = /409|conflict/i.test(r.out);
    const st = readState(idx);
    if (st?.stages?.done) return { outcome: 'done', lines };
    if (lines.some((l) => /^PENDING/.test(l))) return { outcome: 'waiting', lines };
    if (lines.some((l) => /^ADVANCE failed/.test(l)) || r.status === 2) return { outcome: 'failed', lines, tail: r.tail };
    console.error(`[advance ${pad(idx)}] 第 ${attempt} 次失败${conflict ? '（409 冲突）' : ''}，5 秒后重试…`);
    if (r.tail) console.error(r.tail.split(/\r?\n/).slice(-4).join('\n'));
    sleep(5000);
  }
  throw new Error(`[advance ${pad(idx)}] 失败，看 ${wdir(idx)}/advance.log.txt`);
}

// P3 批量：多篇合并到一个 stage-advance 进程，进程内词库缓存（/vocab/meta 校验）跨篇复用，
// 避免每篇都 GET /vocab 全量。单篇仍走原 runAdvance（无标记输出 / 原重试逻辑不变）。
function runAdvanceGroup(indices) {
  if (indices.length === 1) {
    const idx = indices[0];
    return [{ idx, ...runAdvance(idx) }];
  }
  const useBundle = existsSync(BUNDLE_ADVANCE);
  const logPath = join('new/ai-pipeline/work', book, 'advance-batch.log.txt');
  mkdirSync(dirname(logPath), { recursive: true });
  const env = { BOOK: book, IDX: indices.join(','), LITE };
  const r = useBundle
    ? runNode(BUNDLE_ADVANCE, env, logPath)
    : runVite('new/ai-pipeline/stage-advance.ts', env, logPath);
  const byIdx = new Map(parseAdvanceBlocks(r.out).map((b) => [b.idx, b]));
  const results = [];
  for (let i = 0; i < indices.length; i++) {
    const idx = indices[i];
    const block = byIdx.get(idx);
    if (!block || !block.complete) {
      // 进程中断/抛错：已完成块照常处理，当前及剩余篇回退单篇 runAdvance（保留 409/崩溃重试）。
      for (let j = i; j < indices.length; j++) {
        const restIdx = indices[j];
        results.push({ idx: restIdx, ...runAdvance(restIdx) });
      }
      break;
    }
    const wd = wdir(idx);
    mkdirSync(wd, { recursive: true });
    try { writeFileSync(join(wd, 'advance.log.txt'), block.lines.join('\n')); } catch {}
    const lines = block.lines.map(keepLine).filter(Boolean);
    const st = readState(idx);
    const conflict = /409|conflict/i.test(block.lines.join('\n'));
    let outcome = block.outcome === 'done' ? 'done' : block.outcome === 'failed' ? 'failed' : 'waiting';
    if (st?.stages?.done) outcome = 'done';
    else if (lines.some((l) => /^ADVANCE failed/.test(l))) outcome = 'failed';
    else if (lines.some((l) => /^PENDING/.test(l))) outcome = 'waiting';
    results.push({ idx, outcome, lines, tail: block.lines.slice(-4).join('\n'), conflict });
    if (outcome === 'failed') break;
  }
  return results;
}

// ---- 每日句子配额（P5 部分进度口径）----
// 优先用 state.stages.progress（每轮 apply 记录：day / base / translated）：
//   今日增量 = max(0, translated - base)，day 变化时 stage-apply 会以昨日 translated 作为新 base。
// 兼容旧数据：今天完成但没有 progress 的 -> 按 done.at 当天 + manifest 句数。
function todayProgress() {
  const today = new Date().toLocaleDateString('sv-SE');
  const out = { today, sentences: 0, articles: [] };
  const stateRoot = join('new/ai-pipeline/state');
  if (!existsSync(stateRoot)) return out;
  for (const b of readdirSync(stateRoot)) {
    const bm = readJson(join('new/reading-progress', b + '.json'));
    const sentMap = new Map((bm?.manifest || []).map((e) => [Number(e.index), Number(e.sentences || 0)]));
    let files = [];
    try { files = readdirSync(join(stateRoot, b)); } catch { continue; }
    for (const f of files) {
      if (!f.endsWith('.json')) continue;
      const st = readJson(join(stateRoot, b, f));
      const idx = Number(f.slice(0, -5));
      let n = 0; let how = '';
      const pr = st?.stages?.progress;
      if (st?.stages?.done?.skipped) { continue; }
      if (pr && pr.day === today && Number.isFinite(Number(pr.translated))) {
        n = Math.max(0, Number(pr.translated) - Number(pr.base ?? 0)); how = 'progress';
      } else if (st?.stages?.done?.at && new Date(st.stages.done.at).toLocaleDateString('sv-SE') === today) {
        n = sentMap.get(idx) || 0; how = 'legacy-done';
      }
      if (n > 0) { out.sentences += n; out.articles.push(`${b}:${pad(idx)}=${n}(${how})`); }
    }
  }
  return out;
}

// ---------------- main ----------------
const articles = listArticles();
if (!articles.length) { console.error(`找不到 ${book} 的文章清单；先导入该书的 EPUB`); process.exit(1); }

if (STATUS_ONLY) {
  for (const a of articles) {
    const st = readState(a.index);
    const rounds = (st?.stages?.rounds || []).map((r) => `${r.round}:${r.okCount}/${r.failCount}`).join(' ');
    const doneFlag = st?.stages?.done?.skipped ? '⏭跳过' : (st?.stages?.done ? '✔完成' : (st?.stages?.dict ? (st?.stages?.rounds?.length ? '…进行中' : '☆仅dict') : '□未开始'));
    console.log(`${pad(a.index)} ${doneFlag} [${rounds}] dict:${st?.stages?.dict ? 'Y' : '-'} ${a.title || st?.title || ''}`);
  }
  process.exit(0);
}

// P8-F：非正文（脚注/索引/年表/图表/附录/参考书目/术语表/校勘记）不再用 AI 翻译，直接标记 done+skipped。
function markSkippedNonBody(articles) {
  let n = 0;
  for (const a of articles) {
    if (!isDeferred(a)) continue;
    const st = readState(a.index);
    if (st?.stages?.done) continue;
    const statePath = sfile(a.index);
    const dir = dirname(statePath);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    const stObj = st || { book, index: a.index, title: a.title, stages: {} };
    if (!stObj.stages) stObj.stages = {};
    stObj.title = stObj.title || a.title;
    stObj.stages.done = { at: new Date().toISOString(), round: 0, skipped: true, reason: 'non-body' };
    stObj.updatedAt = new Date().toISOString();
    writeFileSync(statePath, JSON.stringify(stObj, null, 1));
    console.log(`[skip] ${pad(a.index)} 《${a.title}》 非正文，跳过 AI 翻译（已标记 done+skipped）`);
    n++;
  }
  return n;
}
markSkippedNonBody(articles);

const q0 = todayProgress();
console.log(`[quota] 今日（${q0.today}）配额 ${QUOTA} 句，已完成 ${q0.sentences} 句`);
if (q0.sentences >= QUOTA) {
  console.log(`[quota] 今日配额已满（${q0.sentences}/${QUOTA} 句），今天到此为止，明天继续。`);
  process.exit(0);
}

// 1) 给所有缺 dict 的文章补齐离线一键处理（单进程批量，词典/Tatoeba 只加载一次）
{
  const missing = articles.filter((a) => {
    const st = readState(a.index);
    return !st?.stages?.done && !st?.stages?.dict;
  });
  if (missing.length) {
    console.log(`[dict] 批量离线一键处理 ${missing.length} 篇（单进程，词典只加载一次）…`);
    const logPath = join('new/ai-pipeline/work', book, 'dict-batch.log.txt');
    mkdirSync(dirname(logPath), { recursive: true });
    const useBundle = existsSync(BUNDLE_DICT);
    const r = spawnSync(process.execPath, useBundle ? [BUNDLE_DICT] : ['node_modules/vite-node/vite-node.mjs', 'new/ai-pipeline/stage-dict-batch.ts'], {
      cwd: ROOT,
      env: { ...process.env, BOOK: book },
      encoding: 'utf8',
      maxBuffer: 128 * 1024 * 1024,
      timeout: 60 * 60 * 1000,
    });
    try { writeFileSync(logPath, (r.stdout || '') + (r.stderr || '')); } catch {}
    for (const a of missing) {
      const st = readState(a.index);
      if (st?.stages?.dict) {
        const d = st.stages.dict;
        console.log(`[dict] ${pad(a.index)} picked=${d.picked ?? '?'} fresh=${d.fresh ?? '?'} committed=${d.committed ?? '?'} save=${d.saveMode ?? '?'}`);
        trackSaveMode(d.saveMode, `dict ${pad(a.index)}`);
      } else {
        console.log(`[dict] ${pad(a.index)} 批量中未完成，改单篇重试 …`);
        const d = runDict(a.index);
        console.log(`[dict] ${pad(a.index)} picked=${d.picked ?? '?'} fresh=${d.fresh ?? '?'} committed=${d.committed ?? '?'} save=${d.saveMode ?? '?'}`);
        trackSaveMode(d.saveMode, `dict ${pad(a.index)}`);
      }
    }
  }
}

// 2) 逐篇推进（正文优先、短篇先做，非正文后置；今日句数到配额就停，大篇可跨日续跑）
// P8-C/P9-A：--batch=N（默认 4）时，在遇到待作答后继续为接下来的 N-1 篇（配额范围内）预生成 round-1 jobs，
// 这样 AI agent 一个回合可写完多篇 raw，下次运行一次性连续 apply。
const ordered = orderArticles(articles);
let stop = false;
let waitingCount = 0;
let plannedSentences = 0;
const consumed = new Set();
for (let pos = 0; pos < ordered.length; pos++) {
  if (stop) break;
  const a = ordered[pos];
  if (consumed.has(a.index)) continue;
  const q = todayProgress();
  if (q.sentences + plannedSentences >= QUOTA) {
    console.log(`\n[quota] 今日配额已满：已完成 ${q.sentences}/${QUOTA} 句（${q.today}），今天到此为止，明天继续。`);
    stop = true;
    break;
  }
  const st0 = readState(a.index);
  if (st0?.stages?.done) continue;

  // 组批：当前篇必选（同原逻辑，单篇可超配额收尾）；后续篇需不超今日剩余配额，
  // 且组大小不超过剩余待作答批次（全 waiting 时不超过 --batch，不改变原有批次语义）。
  const group = [a];
  consumed.add(a.index);
  const remainingQuota = Math.max(0, QUOTA - (q.sentences + plannedSentences));
  const maxGroup = Math.max(1, BATCH - waitingCount);
  let groupSum = Number(a.sentences || 0);
  for (let j = pos + 1; j < ordered.length && group.length < maxGroup; j++) {
    const b = ordered[j];
    if (consumed.has(b.index)) continue;
    const stb = readState(b.index);
    if (stb?.stages?.done) continue;
    const bs = Number(b.sentences || 0);
    if (groupSum + bs > remainingQuota) break;
    group.push(b);
    consumed.add(b.index);
    groupSum += bs;
  }

  for (const ga of group) {
    const stg = readState(ga.index);
    console.log(`[advance] ${pad(ga.index)} 《${ga.title || stg?.title || ''}》${isDeferred(ga) ? '（非正文·后置）' : ''} sentences=${ga.sentences || '?'}`);
  }
  const results = runAdvanceGroup(group.map((x) => x.index));
  const byIdx = new Map(results.map((r) => [r.idx, r]));
  for (const ga of group) {
    const res = byIdx.get(ga.index);
    if (!res) break;
    for (const l of res.lines) console.log('  ' + l);
    trackSaveLines(res.lines, `advance ${pad(ga.index)}`);
    if (res.outcome === 'waiting') {
      console.log(`\n>>> 请按上面 PENDING 清单写 raw 到 ${wdir(ga.index)}/round-*/raw/<jobId>.txt；写完后重跑本命令即可自动 results + apply + 下一轮。`);
      waitingCount++;
      plannedSentences += Number(ga.sentences || 0);
      if (waitingCount >= BATCH) { stop = true; break; }
      const qNow = todayProgress();
      if (qNow.sentences + plannedSentences >= QUOTA) { stop = true; break; }
      continue;
    }
    if (res.outcome === 'failed') {
      console.error(`✗ ${pad(ga.index)} 推进失败（见 ${wdir(ga.index)}/advance.log.txt）；先修 raw/看日志，不要直接继续下一轮。`);
      stop = true;
      break;
    }
    if (res.outcome === 'done') console.log(`✔ ${pad(ga.index)} ${ga.title || ''} 完成`);
  }
}

// 3) 全部完成后刷新进度、QA 与书间共享包（不比体检更慢：只在整本完成时跑一次）
const allDone = articles.length > 0 && articles.every((a) => readState(a.index)?.stages?.done);
const qEnd = todayProgress();
console.log(`\n[quota] 今日（${qEnd.today}）已完成 ${qEnd.sentences}/${QUOTA} 句`);
const saveTotal = saveStats.delta + saveStats.put + saveStats.none;
if (saveTotal > 0) {
  console.log(`[vocab] 保存统计：delta=${saveStats.delta} put=${saveStats.put} none=${saveStats.none}`);
  if (saveStats.put > 0) {
    console.error(
      `[vocab] ⚠️ 整库 PUT 回退告警：本轮 ${saveStats.put} 次 saveMode=put（${[...new Set(putFallbacks)].join(', ')}）；` +
        `请查对应 advance.log.txt / dict-batch.log.txt 里的 [vocab] delta null / delta rejected 与 WARN saveMode=put`,
    );
  }
}
if (allDone) {
  for (const ms of [['new/ai-pipeline/book-queue.mjs'], ['new/ai-pipeline/progress.mjs'], ['new/ai-pipeline/qa.mjs', book], ['new/ai-pipeline/epub-progress.mjs'], ['new/ai-pipeline/export-pack.mjs', book]]) {
    const show = ms[0].endsWith('book-queue.mjs');
    spawnSync(process.execPath, ms, { cwd: ROOT, stdio: show ? 'inherit' : 'ignore' });
  }
  console.log(`\n🎉 BOOK DONE：${book} 全 ${articles.length} 篇完成；进度表与 QA 已刷新：new/reading-progress/pipeline-progress.md`);
} else if (!stop) {
  console.log('\n已推进到当前可自动处理的上限。');
}

// P9-F：当前书快做完时，后台预导入下一本书并预跑离线挑词（不阻塞当前回合）。
try {
  const remaining = articles.filter((a) => !readState(a.index)?.stages?.done).length;
  if (!allDone && remaining <= 30) {
    const logDir = join('new/ai-pipeline/work');
    mkdirSync(logDir, { recursive: true });
    const { spawn } = await import('node:child_process');
    const child = spawn(process.execPath, ['new/ai-pipeline/prefetch-next.mjs', book], {
      cwd: ROOT, detached: true, stdio: 'ignore',
    });
    child.unref();
    console.log(`[prefetch] 已后台启动下一本预导入/预挑词（日志 new/ai-pipeline/work/prefetch-next.log），剩余本册 ${remaining} 篇`);
  }
} catch (e) {
  console.error('[prefetch] 启动失败：' + (e?.message || e));
}
