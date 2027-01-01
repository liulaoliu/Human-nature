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
import { buildTranslateAllPrompt } from '../../src/core/analyzerPrompt'
import { buildLanguagePrompt } from '../../src/core/language'
import { articleEntryViews } from '../../src/core/articleVocab'
import { articleKey as articleKeyOf } from '../../src/core/docSignature'
import type { AiJob, AiJobsInput } from '../../src/core/aiPackage'

// P4-②/P8: the app builds translate / language jobs in 6-sentence chunks. For the
// headless pipeline, merge consecutive same-task chunks into 24-sentence jobs to
// reduce the number of prompt files; each round is further capped at
// ROUND_SENTENCE_LIMIT sentences per task (default 240) so a huge article (e.g.
// 1884-sentence FOOTNOTES) can be authored/applied across several rounds and days.
const MERGED_CHUNK = 24
const ROUND_SENTENCE_LIMIT = (() => {
  const n = Number(process.env.ROUND_SENTENCE_LIMIT ?? '240')
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 240
})()

function mergeSentenceJobs(jobs: AiJob[], sentences: any[], sentenceLimit = 0): AiJob[] {
  const posOf = new Map<string, number>()
  const byId = new Map<string, any>()
  sentences.forEach((s: any, i: number) => {
    posOf.set(s.id, i + 1)
    byId.set(s.id, s)
  })
  const out: AiJob[] = []
  let i = 0
  while (i < jobs.length) {
    const j = jobs[i]
    if ((j.task === 'translate' || j.task === 'language') && j.askedIds?.length) {
      const run: AiJob[] = []
      while (i < jobs.length && jobs[i].task === j.task && jobs[i].askedIds?.length) {
        run.push(jobs[i])
        i++
      }
      const allIds = run.flatMap((x) => x.askedIds)
      const ids = sentenceLimit > 0 ? allIds.slice(0, sentenceLimit) : allIds
      const baseId = run[0].id
      const multi = ids.length > MERGED_CHUNK
      let k = 0
      for (let p = 0; p < ids.length; p += MERGED_CHUNK) {
        k++
        const partIds = ids.slice(p, p + MERGED_CHUNK)
        const part = partIds.map((sid) => byId.get(sid)).filter(Boolean)
        if (!part.length) continue
        const from = posOf.get(partIds[0]) ?? 1
        const to = posOf.get(partIds[partIds.length - 1]) ?? from
        const prompt =
          j.task === 'translate'
            ? buildTranslateAllPrompt(part.map((s: any) => ({ id: s.id, text: s.text })))
            : buildLanguagePrompt(part.map((s: any) => ({ id: s.id, text: s.text })))
        out.push({
          ...run[0],
          id: multi ? `${baseId}-p${k}` : baseId,
          label: `${j.task === 'translate' ? '翻译' : '语言点'}（第 ${from}-${to} 句）`,
          prompt,
          askedWords: [],
          askedIds: partIds,
        } as AiJob)
      }
      continue
    }
    out.push(j)
    i++
  }
  return out
}

export interface BuildJobsOptions {
  lite?: boolean
}

export interface BuildJobsResult {
  total: number
  done: boolean
  title: string
  articleId: string
  dir: string
  tasks: Record<string, number>
  manifest: any | null
}

export async function buildJobsRound(
  book: string,
  idx: number,
  round: number,
  opts: BuildJobsOptions = {},
): Promise<BuildJobsResult> {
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
  const LITE = opts.lite ?? process.env.LITE === '1'
  const LITE_TASKS = new Set(['auto_vocab', 'lookup', 'translate', 'language'])
  // In lite mode the separate lookup round is folded into the auto_vocab job:
  // the AI picks the words AND gives IPA / pos / Chinese meaning / context example /
  // English example + translation / English definition in one pipe-separated line per word.
  // stage-apply then feeds column 1 to the app's auto_vocab handler and the full table to
  // its lookup handler. No lookup jobs are emitted, so each article finishes in one round.
  const litePool = allJobs.filter((j) => LITE_TASKS.has(j.task) && j.task !== 'lookup')
  const jobs = mergeSentenceJobs(LITE ? litePool : allJobs, doc.sentences as any[], ROUND_SENTENCE_LIMIT)
  if (LITE) {
    state.stages.lite = true
    const fullText = doc.sentences.map((s: any) => s.text).join(' ')
    for (const j of jobs) {
      if (j.task !== 'auto_vocab') continue
      j.label = '自动标词+释义（cet6）'
      j.prompt = [
        'Read the article below and pick 20-30 English words that a CET-6 level learner would likely find unfamiliar and worth learning (content words; skip proper names unless culturally important).',
        'Output ONE word per line, NO header, NO numbering, NO extra commentary, in EXACTLY this pipe-separated format (7 columns):',
        'word | /IPA/ | pos | Chinese meaning | a short phrase or clause from the article containing the word — 中文 | an example sentence in English — 中文翻译 | a short English definition',
        'Example:',
        'mitigate | /ˈmɪtɪɡeɪt/ | v. | 减轻；缓和 | to mitigate the damage — 减轻损害 | The new law mitigated the crisis. — 新法律缓和了危机。 | to make something less harmful',
        'Rules: column 1 is the bare word as it appears in the article; column 5 quotes the context from the article with a Chinese gloss; column 6 is an English example with Chinese translation; column 7 is a brief English definition.',
        '',
        'ARTICLE:',
        fullText,
      ].join('\n')
    }
  }
  const articleKey = articleKeyOf(id, doc.sentences)
  if (jobs.length === 0) {
    // Nothing left to ask: mark the article finished in the ledger.
    state.stages.done = { at: new Date().toISOString(), round }
    await saveState(state)
    return { total: 0, done: true, title: doc.title, articleId: id, dir: path.join(WORK_DIR, book, nn, `round-${round}`), tasks: {}, manifest: null }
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

  const tasks = jobs.reduce((acc: Record<string, number>, j: any) => {
    acc[j.task] = (acc[j.task] ?? 0) + 1
    return acc
  }, {})
  return { total: jobs.length, done: false, title: doc.title, articleId: id, dir: roundDir, tasks, manifest }
}

async function main() {
  const book = process.env.BOOK ?? 'elements-of-style'
  const idx = Number(process.env.IDX ?? '1')
  const round = Number(process.env.ROUND ?? '1')
  const res = await buildJobsRound(book, idx, round)
  process.stdout.write(
    'JOBS ' +
      JSON.stringify({
        articleId: res.articleId,
        title: res.title,
        round,
        total: res.total,
        done: res.done,
        tasks: res.tasks,
        dir: res.dir,
      }) +
      '\n',
  )
}

const __selfPath = new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
if (path.basename(__selfPath) === 'stage-jobs.ts' && process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__selfPath)) {
  main().catch((e) => {
    console.error('STAGE-JOBS FAILED', e)
    process.exitCode = 1
  })
}
