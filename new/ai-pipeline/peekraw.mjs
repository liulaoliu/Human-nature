// 打印某文章某轮各 raw 结果文件清单与 pending 提示：node peekraw.mjs <book> <idx> <round> [full]
// 只列 md 里以 "- " 开头的单词行（截断上下文，长上下文单独用 full 查看）
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const [book, idx, round, mode] = process.argv.slice(2);
const dir = join('new/ai-pipeline/work', book, String(idx).padStart(3, '0'), `round-${round}`);
const rawDir = join(dir, 'raw');
const files = readdirSync(dir).filter((f) => /^(lookup|auto_vocab|lemma|pos|confusable|phrase|grammar_mark|example)/.test(f));
for (const f of files) {
  const id = f.replace(/\.md$/, '');
  const md = readFileSync(join(dir, f), 'utf8');
  const done = existsSync(join(rawDir, `${id}.txt`));
  console.log(`\n=== ${id} ${done ? 'DONE' : 'PENDING'}`);
  if (done) continue;
  if (mode === 'full') { console.log(md.slice(md.indexOf('示例') >= 0 ? md.indexOf('示例') : 0)); continue; }
  const lines = md.split('\n').filter((l) => /^(- |\d+\.\s)/.test(l));
  for (const l of lines.slice(0, 60)) {
    const m = l.match(/^- ([^ ]+)(.*)$/);
    if (m) console.log(`${m[1]}  ${m[2].replace(/（上下文：.*/, '').slice(0, 60)}`);
    else console.log(l.slice(0, 80));
  }
}
