// Collect per-job raw answers (round-N/raw/<jobId>.txt) into round-N.results.json next to the round dir.
// Usage: node new/ai-pipeline/make-results.mjs <path/to/round-N>
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync } from 'node:fs'
import path from 'node:path'

const dir = process.argv[2]
if (!dir) {
  console.error('usage: make-results <roundDir>')
  process.exit(1)
}
const manifest = JSON.parse(readFileSync(path.join(dir, 'manifest.json'), 'utf8'))
const results = []
const missing = []
for (const j of manifest.jobs) {
  const f = path.join(dir, 'raw', `${j.id}.txt`)
  if (!existsSync(f)) {
    missing.push(j.id)
    continue
  }
  const raw = readFileSync(f, 'utf8').replace(/^\uFEFF/, '').trim()
  results.push({ id: j.id, task: j.task, raw })
}
const out = path.join(path.dirname(dir), `round-${manifest.round}.results.json`)
writeFileSync(out, JSON.stringify({ version: 1, results }, null, 1), 'utf8')
console.log(JSON.stringify({ out, written: results.length, expected: manifest.jobs.length, missing }))
