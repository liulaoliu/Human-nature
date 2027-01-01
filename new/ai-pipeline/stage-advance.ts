// P3: one process per article — results → apply → next-round jobs → done.
// Avoids two vite-node starts (and two full dictionary loads) per round.
// Prints one JSON line per phase:
//   JOBS {...}     RESULT? RESULTS round=N written=A/B     APPLIED round=N ok=.. fail=.. save=delta|put|none
//   PENDING round=N total=.. pending=..   (raw answers missing → stop, agent writes them)
//   DONE / ADVANCE <outcome>
// Exit 0: done or waiting for raw; exit 2: apply reported failures; exit 1: crash.
// Usage: BOOK=the-outline-of-history IDX=7 LITE=1 node_modules/.bin/vite-node new/ai-pipeline/stage-advance.ts
import path from 'node:path'
import { existsSync, readFileSync } from 'node:fs'
import { ensureDir, loadState, readJson, WORK_DIR, writeJson } from './lib'
import { buildJobsRound } from './stage-jobs'
import { applyRound } from './stage-apply'

function pad3(n: number): string {
  return String(n).padStart(3, '0')
}

async function main() {
  const book = process.env.BOOK
  if (!book) throw new Error('BOOK env is required')
  const idx = Number(process.env.IDX ?? '1')
  const lite = process.env.LITE === '1'
  const baseDir = path.join(WORK_DIR, book, pad3(idx))
  let outcome = 'waiting'

  for (let iter = 0; iter < 40; iter++) {
    let state = await loadState(book, idx)
    if (state.stages?.done) {
      outcome = 'done'
      break
    }
    const rounds: any[] = Array.isArray(state.stages?.rounds) ? state.stages.rounds : []
    if (rounds.length) {
      const last = Math.max(...rounds.map((r) => Number(r.round) || 0))
      const latest = [...rounds].reverse().find((r) => Number(r.round) === last)
      if (latest && Number(latest.failCount) > 0) {
        console.error(`✗ 上一次 apply 有 ${latest.failCount} 条失败（round ${last}）:`)
        for (const l of (latest.lines ?? []).slice(0, 12)) console.error('   ' + l)
        console.error(`修好 raw 后在 round-${last} 目录重跑本命令。`)
        process.exitCode = 2
        outcome = 'failed'
        break
      }
    }
    const lastApplied = rounds.length ? Math.max(...rounds.map((r) => Number(r.round) || 0)) : 0
    let round = lastApplied + 1
    const manifestPath = path.join(baseDir, `round-${round}`, 'manifest.json')

    if (!existsSync(manifestPath)) {
      const res = await buildJobsRound(book, idx, round, { lite })
      if (res.done) {
        console.log(`JOBS round=${round} total=0 done=true`)
        outcome = 'done'
        break
      }
      console.log(
        'JOBS ' +
          JSON.stringify({ index: idx, round, total: res.total, tasks: res.tasks, dir: res.dir, done: res.done }),
      )
    }

    const manifest = await readJson<any>(manifestPath)
    const jobs: any[] = Array.isArray(manifest?.jobs) ? manifest.jobs : []
    const rawDir = path.join(baseDir, `round-${round}`, 'raw')
    const pending = jobs.filter((j) => !existsSync(path.join(rawDir, `${j.id}.txt`)))
    if (pending.length) {
      console.log(`PENDING round=${round} total=${jobs.length} pending=${pending.length} dir=${path.join(baseDir, `round-${round}`)}`)
      for (const j of pending) console.log(`  - ${j.id} [${j.task}] ${j.label ?? ''}`)
      outcome = 'waiting'
      break
    }

    const results: Array<{ id: string; task: string; raw: string }> = []
    for (const j of jobs) {
      const raw = readFileSync(path.join(rawDir, `${j.id}.txt`), 'utf8').replace(/^\uFEFF/, '').trim()
      results.push({ id: j.id, task: j.task, raw })
    }
    await ensureDir(baseDir)
    const resultsPath = path.join(baseDir, `round-${round}.results.json`)
    await writeJson(resultsPath, { version: 1, results })
    console.log(`RESULTS round=${round} written=${results.length}/${jobs.length}`)

    const log = await applyRound(book, idx, round)
    console.log(
      `APPLIED round=${round} ok=${log.okCount} fail=${log.failCount} save=${log.saveMode ?? 'none'} translated=${log.translated} lemmaFix=${(log.lemmaFix ?? []).length}`,
    )
    if (Number(log.failCount) > 0) {
      const bad = (log.lines ?? []).filter((l: string) => /失败|missing|缺失|没解析|无效| ×|✗/.test(l))
      console.error('APPLY failures: ' + (bad.length ? bad.slice(0, 8).join(' / ') : '看 ' + baseDir + `\\round-${round}.apply.json`))
      process.exitCode = 2
      outcome = 'failed'
      break
    }
    state = await loadState(book, idx)
    if (state.stages?.done) {
      outcome = 'done'
      break
    }
  }

  if (outcome === 'done') console.log('DONE')
  console.log(`ADVANCE ${outcome}`)
}

main().catch((e) => {
  console.error('STAGE-ADVANCE FAILED', e)
  process.exitCode = 1
})
