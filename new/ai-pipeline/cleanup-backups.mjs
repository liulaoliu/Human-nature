#!/usr/bin/env node
// P2 备份治理：把旧的“每篇一份整库快照” vocab-<book>-<NNN>.json 收敛为
// 每书一份 gzip 基线 backup/vocab-baseline-<book>.json.gz（取最早一份），并删除重复快照。
// doc-<id>.before-pipeline.json（每篇一篇的原文备份）保留不动。
// 用法：node new/ai-pipeline/cleanup-backups.mjs [--dry]
import { readdirSync, statSync, readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
process.chdir(ROOT);
const dir = join('new', 'ai-pipeline', 'backup');
const dry = process.argv.includes('--dry');

const files = readdirSync(dir).filter((f) => /^vocab-.*-\d+\.json$/.test(f)).sort();
const groups = new Map();
for (const f of files) {
  const m = f.match(/^vocab-(.*)-(\d+)\.json$/);
  const book = m[1];
  if (!groups.has(book)) groups.set(book, []);
  groups.get(book).push(f);
}

let freed = 0;
let removed = 0;
let kept = 0;
for (const [book, list] of groups) {
  const first = list[0];
  const baselinePath = join(dir, `vocab-baseline-${book}.json.gz`);
  if (!existsSync(baselinePath)) {
    const firstPath = join(dir, first);
    const raw = readFileSync(firstPath, 'utf8');
    const lib = JSON.parse(raw);
    if (!lib || !Array.isArray(lib.items)) throw new Error('unexpected snapshot shape: ' + first);
    const gz = gzipSync(Buffer.from(JSON.stringify(lib)), { level: 6 });
    if (!dry) writeFileSync(baselinePath, gz);
    kept++;
    console.log(
      `[baseline] ${book} ← ${first}  ${(statSync(firstPath).size / 1048576).toFixed(1)} MB → gz ${(gz.length / 1048576).toFixed(1)} MB  items=${lib.items.length}`,
    );
  } else {
    console.log(`[baseline] ${book} 已存在 vocab-baseline-${book}.json.gz（保留）`);
  }
  const hasBaselineNow = existsSync(baselinePath) || dry;
  for (const f of list) {
    // 刚转成基线的那份原始快照在 dry 时保留；实跑时若基线已写出，原始大文件也删掉（基线内容就是它）
    if (dry && !existsSync(baselinePath) && f === first) continue;
    const p = join(dir, f);
    const size = statSync(p).size;
    if (!dry) unlinkSync(p);
    freed += size;
    removed++;
  }
  void hasBaselineNow;
}
console.log(`[done] ${dry ? '(dry-run) ' : ''}books=${groups.size} baselineFiles=${kept} removed=${removed} freed=${(freed / 1073741824).toFixed(2)} GB`);
