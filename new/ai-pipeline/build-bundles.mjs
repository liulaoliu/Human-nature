#!/usr/bin/env node
// 预打包管线 TS 入口成单文件 ESM（node 直接跑），把 vite-node 每次 ~10s 的启动开销降到 ~0.1s。
// 用法：node new/ai-pipeline/build-bundles.mjs
import { build } from 'esbuild';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const outDir = join(HERE, 'dist');
mkdirSync(outDir, { recursive: true });

const entries = ['stage-advance.ts', 'stage-dict-batch.ts'];
for (const entry of entries) {
  const name = entry.replace(/\.ts$/, '');
  const outfile = join(outDir, `${name}.mjs`);
  await build({
    entryPoints: [join(HERE, entry)],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    outfile,
    logLevel: 'warning',
    legalComments: 'none',
  });
  console.log(`[bundle] ${entry} -> ${outfile}`);
}
