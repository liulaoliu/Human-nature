// 查看一本书的处理进度：已完成/进行中文章、各轮 ok/fail、当前轮待写 raw 文件。
// 用法: node new/ai-pipeline/status.mjs <book> [只打印未完成 idx 列表: brief]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const book = process.argv[2];
if (!book) { console.error('用法: node new/ai-pipeline/status.mjs <book> [brief]'); process.exit(1); }
const brief = process.argv[3] === 'brief';
const stateDir = path.join(ROOT, 'new/ai-pipeline/state', book);
const workDir = path.join(ROOT, 'new/ai-pipeline/work', book);
const states = fs.readdirSync(stateDir).filter((f) => f.endsWith('.json')).sort();
let doneCount = 0;
const pending = [];
for (const f of states) {
  const st = JSON.parse(fs.readFileSync(path.join(stateDir, f), 'utf8'));
  const idx = String(st.index ?? f.replace('.json', '')).padStart(3, '0');
  const s = st.stages || {};
  const done = Boolean(s.done);
  if (done) doneCount++;
  const rounds = (s.rounds || []).map((r) => `${r.round}:${r.okCount ?? '?'}/${r.failCount ?? '?'}`).join(' ');
  if (brief) {
    if (!done) pending.push(idx);
    continue;
  }
  const wdir = path.join(workDir, idx);
  let pendingRaw = '';
  if (fs.existsSync(wdir)) {
    const rdirs = fs.readdirSync(wdir).filter((d) => /^round-\d+$/.test(d)).sort((a, b) => Number(a.split('-')[1]) - Number(b.split('-')[1]));
    const last = rdirs[rdirs.length - 1];
    if (last) {
      const mf = path.join(wdir, last, 'manifest.json');
      if (fs.existsSync(mf)) {
        const m = JSON.parse(fs.readFileSync(mf, 'utf8'));
        const rawDir = path.join(wdir, last, 'raw');
        const have = fs.existsSync(rawDir) ? new Set(fs.readdirSync(rawDir)) : new Set();
        const missing = (m.jobs || []).map((j) => j.id).filter((id) => !have.has(`${id}.txt`));
        pendingRaw = `${last}: ${m.jobs.length - missing.length}/${m.jobs.length} raw` + (missing.length ? ` 待写[${missing.slice(0, 8).join(', ')}${missing.length > 8 ? ',…' : ''}]` : ' 可 apply');
        if (missing.length && !fs.existsSync(path.join(wdir, `${last}.results.json`))) pending.push(`${idx}/${last}`);
      }
    }
  }
  const d = s.dict || {};
  console.log(`${idx} ${done ? '✔完成' : '…进行'} | rounds[${rounds}] | autoVocab:${s.autoVocabDone ? 'Y' : 'n'} lite:${s.lite ? 'Y' : 'n'} | dict picked:${d.picked ?? '-'} saved:${d.saved ? 'Y' : 'n'} | ${pendingRaw} | ${String(st.title || '').slice(0, 48)}`);
}
console.log(`\n已完成 ${doneCount}/${states.length}；未完成: ${pending.join(' ')}`);
