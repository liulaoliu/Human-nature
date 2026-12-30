// Stage 2 — build the「D指导指导指导」jobs for one article & one round, using the app's own buildAiJobs.
// Writes work/<book>/<NNN>/round-N/{manifest.json,<jobId>.md} and work/<book>/<NNN>/round-N.jobs.json
// Usage: BOOK=elements-of-style IDX=1 ROUND=1 node_modules/.bin/vite-node new/ai-pipeline/stage-jobs.ts
import path from 'node:path'
import { writeFile } from 'node:fs/promises'
import {
  WORK_DIR,
  articleIdOf,
  ensureDir,
  loadDoc,
  loadLibrary,
  loadState,
  saveState,
  writeJson,
} from './lib'
import { buildAiJobs } from '../../src/core/aiPackage'
import { articleEntryViews } from '../../src/core/articleVocab'
import { articleKey as articleKeyOf } from '../../src/core/docSignature'
import type { AiJobsInput } from '../../src/core/aiPackage'

async function main() {
  const book = process.env.BOOK ?? 'elements-of-style'
  const idx = Number(process.env.IDX ?? '1')
  const round = Number(process.env.ROUND ?? '1')
  const id = articleIdOf(book, idx)
  const nn = String(idx).padStart(3, '0')

  const state = await loadState(book, idx)
  const { lib } = await loadLibrary()
  const doc = await loadDoc(id)
  const articleWords = articleEntryViews(lib, id, true).map((v) => v.item)

  const hasGolden = !!doc.golden && doc.golden.source !== 'local'
  const input: AiJobsInput = {
    batch: [],
    items: lib.items,
    articleWords,
    scope: 'article',
    confusableBatchSize: 60,
    articleId: id,
    autoVocabDone: !!state.stages.autoVocabDone,
    hasGolden,
    sentences: doc.sentences,
    vocabLevel: 'cet6',
    hasListenQuiz: !!state.stages.listenQuiz,
    listenCount: 8,
  }
  const allJobs = buildAiJobs(input)
  // Lite mode (user option 2): keep only the core reading tasks — AI pick words,
  // dictionary lookup for new words, translation and language points. Golden lesson,
  // listening quiz and the extra drill metadata can be generated later on demand.
  const LITE = process.env.LITE === '1'
  const LITE_TASKS = new Set(['auto_vocab', 'lookup', 'translate', 'language'])
  const jobs = LITE ? allJobs.filter((j) => LITE_TASKS.has(j.task)) : allJobs
  if (LITE) state.stages.lite = true
  const articleKey = articleKeyOf(id, doc.sentences)
  if (jobs.length === 0) {
    // Nothing left to ask: mark the article finished in the ledger.
    state.stages.done = { at: new Date().toISOString(), round }
    await saveState(state)
  }

  const roundDir = path.join(WORK_DIR, book, nn, `round-${round}`)
  await ensureDir(roundDir)

  const manifest = {
    book,
    index: idx,
    articleId: id,
    title: doc.title,
    articleKey,
    round,
    exportedAt: new Date().toISOString(),
    jobs: jobs.map((j) => ({
      id: j.id,
      task: j.task,
      label: j.label,
      askedWords: j.askedWords,
      askedIds: j.askedIds,
      promptChars: j.prompt.length,
      promptFile: `${j.id}.md`,
    })),
  }
  for (const j of jobs) {
    await writeFile(path.join(roundDir, `${j.id}.md`), j.prompt, 'utf8')
  }
  await writeJson(path.join(roundDir, 'manifest.json'), manifest)
  await writeJson(path.join(WORK_DIR, book, nn, `round-${round}.jobs.json`), {
    version: 1,
    exportedAt: manifest.exportedAt,
    articleId: id,
    articleKey,
    jobs,
  })

  // instructions for whoever produces results
  await writeFile(
    path.join(roundDir, 'README.txt'),
    [
      `# ${book} ${id} round ${round} (${doc.title})`,
      `Jobs: ${jobs.length}`,
      '',
      'Produce ONE JSON file next to this file: ' + `round-${round}.results.json` + ' (in the parent folder of round-N/)',
      'Shape:',
      '{"version":1,"results":[{"id":"<job id exactly>","task":"<job task>","raw":"<answer text>"}]}',
      '',
      'Read each <jobId>.md (plain prompt text), answer it following the output format INSIDE that prompt,',
      'and put the answer text into raw (JSON string). Include every job id exactly once.',
      '',
      'Jobs:',
      ...jobs.map((j) => `- ${j.id}  task=${j.task}  label=${j.label}  asked=${j.askedWords.length}w/${j.askedIds.length}s  chars=${j.prompt.length}`),
      '',
    ].join('\n'),
    'utf8',
  )

  process.stdout.write(
    'JOBS ' +
      JSON.stringify({
        articleId: id,
        title: doc.title,
        round,
        total: jobs.length,
        tasks: jobs.reduce((acc: Record<string, number>, j: any) => {
          acc[j.task] = (acc[j.task] ?? 0) + 1
          return acc
        }, {}),
        dir: roundDir,
      }) +
      '\n',
  )
}

await main()
