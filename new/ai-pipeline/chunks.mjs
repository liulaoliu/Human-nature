// 打印某轮任务里各 translate chunk 覆盖的句子（按首句号排序），便于写 raw。
// 用法: node new/ai-pipeline/chunks.mjs <book> <idx> <round> [起始chunk序号(1起)] [结束chunk序号]
// 输出到 stdout；可重定向到文件后用 read 工具查看。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const [book, idxRaw, roundRaw, fromRaw, toRaw] = process.argv.slice(2);
if (!book || !idxRaw || !roundRaw) { console.error('用法: node new/ai-pipeline/chunks.mjs <book> <idx> <round> [from] [to]'); process.exit(1); }
const idx = String(idxRaw).padStart(3, '0');
const rdir = path.join(ROOT, 'new/ai-pipeline/work', book, idx, `round-${roundRaw}`);
const mf = JSON.parse(fs.readFileSync(path.join(rdir, 'manifest.json'), 'utf8'));
const jobs = mf.jobs || [];
const chunks = [];
const others = [];
for (const j of jobs) {
  if (j.task === 'translate') {
    const lines = fs.readFileSync(path.join(rdir, `${j.id}.md`), 'utf8').split(/\r?\n/).filter((l) => /^s\d{3}(?:\+\d+)? \| /.test(l));
    const ids = lines.map((l) => l.split(' | ')[0]);
    chunks.push({ id: j.id.slice('translate-'.length), first: ids[0], last: ids[ids.length - 1], lines });
  } else if (j.task !== 'language') {
    others.push(j);
  }
}
chunks.sort((a, b) => Number(/^s(\d+)/.exec(a.first)[1]) - Number(/^s(\d+)/.exec(b.first)[1]));
const from = Number(fromRaw || 1);
const to = Number(toRaw || chunks.length);
console.log(`# ${mf.title} | ${book} ${idx} round ${roundRaw} | ${chunks.length} chunks`);
for (let i = from - 1; i < Math.min(to, chunks.length); i++) {
  const c = chunks[i];
  console.log(`\n## chunk ${i + 1}/${chunks.length} ${c.id} ${c.first}–${c.last}`);
  for (const l of c.lines) console.log(l);
}
console.log(`\n# 其它任务: ${others.map((j) => `${j.id}(${j.task}${j.askedWords ? ':' + j.askedWords.length : ''})`).join(' ')}`);
