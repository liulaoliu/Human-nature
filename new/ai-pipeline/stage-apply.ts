// Stage 3 — apply work/<book>/<NNN>/round-N.results.json through the app's own createApplyTaskResult.
// No src/ changes: this file feeds the same params the React hook would pass, against the live API.
// Exports `applyRound` (used by stage-advance.ts to do results→apply→next-jobs in ONE process).
// Usage: BOOK=elements-of-style IDX=1 ROUND=1 node_modules/.bin/vite-node new/ai-pipeline/stage-apply.ts
import path from 'node:path'
import {
  WORK_DIR,
  articleIdOf,
  ensureDict,
  loadDoc,
  loadLibrary,
  loadState,
  memStore,
  readJson,
  saveDoc,
  saveLibrarySmart,
  saveState,
  writeJson,
} from './lib'
import { acquireLock, releaseLock } from './lock'
import { createApplyTaskResult } from '../../src/reader/apply/createApplyTaskResult'
import type { ApplyTaskFn, ApplyTaskParams } from '../../src/reader/apply/types'
import { applyAiResults } from '../../src/core/aiApplyResult'
import { markWord } from '../../src/core/vocab/analysis'
import { dedupeLibrary } from '../../src/core/vocab'
import { lemmaOf, normalizeWord } from '../../src/core/vocab/word'
import { wordSpans } from '../../src/core/wordSelect'
import { articleKey as articleKeyOf } from '../../src/core/docSignature'
import { dictionary } from '../../src/adapters/dictionary'
import { resolveWord } from '../../src/core/ecdict'

function itemsFromWords(sentences: any[], words: string[], via: string): any[] {
  return words.map((w) => {
    const key = lemmaOf(w)
    const hit = sentences.find((x) =>
      wordSpans(x.text).some((t) => t.text.toLowerCase() === w.toLowerCase() || lemmaOf(t.text) === key),
    )
    return { word: w, sentence: hit ? hit.text : '', sentenceId: hit ? hit.id : null, via }
  })
}

export async function applyRound(book: string, idx: number, round: number): Promise<any> {
  const id = articleIdOf(book, idx)
  const nn = String(idx).padStart(3, '0')
  const baseDir = path.join(WORK_DIR, book, nn)
  const jobsFile = await readJson<{ jobs: any[] }>(path.join(baseDir, `round-${round}.jobs.json`))
  const resultsFile = await readJson<{ results: Array<{ id: string; task?: string; raw: string }> }>(
    path.join(baseDir, `round-${round}.results.json`),
  )
  // Serialize the apply phase across articles: the vocab library is one shared document.
  const lock = path.join(WORK_DIR, '.apply-lock')
  await acquireLock(lock)
  try {
    await ensureDict()
    const state = await loadState(book, idx)
    const loaded = await loadLibrary()
    let base = loaded.base
    // 快照：部分应用器（auto_vocab / lookup 等）会原地改 holder.lib，直接引用 loaded.lib
    // 会让 prev 与 next 指向同一对象，diff 恒为空而退回整库 PUT（实测 10s+）。
    const prevLib = structuredClone(loaded.lib)
    const doc = await loadDoc(id)
    const listeningKey = articleKeyOf(id, doc.sentences)

    const holder = {
      lib: loaded.lib,
      doc,
      quiz: null as unknown,
      libDirty: false,
      docDirty: false,
      pendingBatch: [] as any[],
      activity: {} as Record<string, number>,
    }
    const libraryRef = { current: holder.lib }

    const persist = (lib: any) => {
      holder.lib = lib
      libraryRef.current = lib
      holder.libDirty = true
    }
    const commitBatchItems = (items: any[]) => {
      let lib = holder.lib
      for (const it of items) {
        lib = markWord(lib, {
          word: it.word,
          articleId: 'D指导指导指导',
          fileName: id,
          sentenceId: it.sentenceId,
          sentenceText: it.sentence,
          origin: 'auto',
          via: it.via ?? 'ai',
        }).library
      }
      persist(lib)
    }
    const buildParams = (): ApplyTaskParams =>
      ({
        library: holder.lib,
        libraryRef,
        sentence: null,
        persist,
        mergeBatch: (items: any[]) => {
          holder.pendingBatch.push(...items)
        },
        batchItemsFromWords: (words: string[], via?: string) => itemsFromWords(holder.doc.sentences, words, via ?? 'ai'),
        autoVocabDirect: true,
        commitBatchItems,
        articleTitle: doc.title,
        articleKey: null,
        articleIdentity: id,
        doc: holder.doc,
        listeningKey,
        writingModel: '',
        writingText: '',
        writingTask: null,
        recordActivity: (cat: string, n = 1) => {
          holder.activity[cat] = (holder.activity[cat] ?? 0) + n
        },
        ecdictLevel: 'cet6',
        articleText: holder.doc.sentences.map((s: any) => s.text).join(' '),
        sentenceForWord: (w: string) => {
          const it = itemsFromWords(holder.doc.sentences, [w], 'ai')[0]
          return { sentence: it.sentence, sentenceId: it.sentenceId }
        },
        setDoc: (fn: any) => {
          holder.doc = typeof fn === 'function' ? fn(holder.doc) : fn
          holder.docDirty = true
        },
        setPendingSave: () => {},
        setListenQuiz: (q: unknown) => {
          holder.quiz = q
        },
        setWritingTask: () => {},
        setWritingFeedback: () => {},
        setWritingHistory: () => {},
      }) as unknown as ApplyTaskParams

    const applyFn: ApplyTaskFn = (task, raw, askedWords, askedIds, meta) =>
      createApplyTaskResult(buildParams())(task, raw, askedWords, askedIds, meta)

    // Combined lite mode: the auto_vocab raw is a lookup table (word | IPA | pos | 中文 | ...).
    // Feed only column 1 to the app's auto_vocab handler (it expects a word list), then feed
    // the full table through the app's lookup handler to fill IPA / meaning / example.
    // P8-E: cap at 30 words per article even if the AI returned more lines.
    const combinedAuto: string[] = []
    const MAX_AUTO_WORDS = 30
    // Lookup 应用器会把词归一成词典 lemma（resolveWord）；若 auto_vocab 先用原词形建档，
    // 随后的 lookup 会把已有词条的 id 从 vocab:<词形> 原地改成 vocab:<lemma>，
    // 破坏 diff 的「保留项顺序不变」规则 → diff 为 null → 每轮退回 10s+ 整库 PUT。
    // 这里先把表格第 1 列统一成词典 lemma，让 markWord 与 lookup 得到同一个 id。
    const dictNow = dictionary()
    const normWord = (w: string): string => {
      const hit = dictNow ? resolveWord(dictNow, w) : null
      return hit?.lemma ?? w
    }
    const resultsForApply = resultsFile.results.map((r: any) => {
      if (r.task === 'auto_vocab' && typeof r.raw === 'string' && r.raw.includes('|')) {
        const lines = r.raw
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((line) => line.includes('|'))
          .slice(0, MAX_AUTO_WORDS)
        const table = lines
          .map((line) => {
            const parts = line.split('|')
            const w0 = parts[0].trim().replace(/^[\s\-*•\d.]+/, '')
            const okWord = /^[A-Za-z][A-Za-z'\- ]*$/.test(w0)
            return [okWord ? normWord(w0) : parts[0].trim(), ...parts.slice(1)].join(' | ')
          })
          .join('\n')
        combinedAuto.push(table)
        const words = table
          .split(/\r?\n/)
          .map((line) => line.split('|')[0].trim().replace(/^[\s\-*•\d.]+/, ''))
          .filter((w) => /^[A-Za-z][A-Za-z'\- ]*$/.test(w))
          .join('\n')
        return { ...r, raw: words }
      }
      return r
    })
    const summary = applyAiResults(resultsForApply as any, jobsFile.jobs as any, applyFn as any)
    for (const raw of combinedAuto) {
      const out = applyFn('lookup', raw, [], [])
      for (const line of out.report) summary.lines.push('[auto_vocab→lookup] ' + line)
    }

    // Pipeline-side fix for the heuristic lemma loop: adjectives like "unstudied"/"unconvinced"
    // have lemmaOf() = "unstudi"/"unconvinc" while normalizeWord(word) is the word itself.
    const lemmaFix: string[] = []
    if (summary.okCount > 0) {
      const selfLemmas = new Set<string>()
      for (const r of resultsFile.results) {
        if ((r as any).task !== 'lemma') continue
        for (const line of String(r.raw ?? '').split(/\r?\n/)) {
          const [from, to] = line.split('|').map((x) => (x ?? '').trim())
          if (!from || !to) continue
          if (normalizeWord(to) === normalizeWord(from)) selfLemmas.add(normalizeWord(from))
        }
      }
      if (selfLemmas.size) {
        const before = holder.lib
        const rename = new Map<string, string>()
        const items = before.items.map((it: any) => {
          if (selfLemmas.has(normalizeWord(it.word)) && it.lemma !== normalizeWord(it.word)) {
            lemmaFix.push(it.word + '->' + normalizeWord(it.word))
            if (it.lemma) rename.set(it.lemma, normalizeWord(it.word))
            return { ...it, lemma: normalizeWord(it.word), id: 'vocab:' + normalizeWord(it.word) }
          }
          return it
        })
        if (lemmaFix.length) {
          const articleEntries = (before.articleEntries ?? []).map((e: any) =>
            e && rename.has(e.lemma) ? { ...e, lemma: rename.get(e.lemma) } : e,
          )
          holder.lib = dedupeLibrary({ ...before, items, articleEntries })
          libraryRef.current = holder.lib
          holder.libDirty = true
        }
      }
    }

    let quiz = holder.quiz
    const memKey = 'reader:listening:' + listeningKey
    if (!quiz && memStore.has(memKey)) {
      try {
        quiz = JSON.parse(memStore.get(memKey)!)
      } catch {
        quiz = null
      }
    }

    let docUpdatedAt: string | null = null
    if (holder.docDirty) docUpdatedAt = await saveDoc(holder.doc)
    let vocabUpdatedAt: string | null = null
    let saveMode: 'delta' | 'put' | null = null
    if (holder.libDirty) {
      const saved = await saveLibrarySmart(prevLib, holder.lib, base)
      vocabUpdatedAt = saved.updatedAt
      base = vocabUpdatedAt
      saveMode = saved.mode
    }

    if (summary.autoVocab) state.stages.autoVocabDone = true
    if (quiz) state.stages.listenQuiz = quiz
    state.stages.activity = {
      ...(state.stages.activity ?? {}),
      ...Object.fromEntries(Object.entries(holder.activity).map(([k, v]) => [k, (state.stages.activity?.[k] ?? 0) + v])),
    }
    // 句子配额用：记录“今天新增了多少句译文”。day 变化时以昨天的累计译文数为今日起点。
    const today = new Date().toLocaleDateString('sv-SE')
    const prevProgress = state.stages.progress
    const translated = (holder.doc.sentences ?? []).filter((s: any) => s.translation).length
    const dayBase = prevProgress
      ? prevProgress.day === today
        ? Number(prevProgress.base ?? 0)
        : Number(prevProgress.translated ?? 0)
      : 0
    state.stages.progress = {
      day: today,
      base: Math.min(dayBase, translated),
      translated,
      at: new Date().toISOString(),
    }
    const rounds: any[] = Array.isArray(state.stages.rounds) ? state.stages.rounds : []
    rounds.push({
      round,
      at: new Date().toISOString(),
      jobs: jobsFile.jobs.length,
      results: resultsFile.results.length,
      okCount: summary.okCount,
      failCount: summary.failCount,
      appliedIds: summary.appliedIds,
      lines: summary.lines,
      saveMode,
      translated,
    })
    state.stages.rounds = rounds
    if (vocabUpdatedAt) state.stages.vocabUpdatedAt = vocabUpdatedAt
    await saveState(state)

    const log = {
      book,
      index: idx,
      round,
      at: new Date().toISOString(),
      okCount: summary.okCount,
      failCount: summary.failCount,
      appliedIds: summary.appliedIds,
      lines: summary.lines,
      docDirty: holder.docDirty,
      docUpdatedAt,
      libDirty: holder.libDirty,
      vocabUpdatedAt,
      saveMode,
      translated,
      todaySentences: translated - Math.min(dayBase, translated),
      autoVocab: summary.autoVocab,
      listeningKey,
      listeningQuiz: !!quiz,
      pendingBatch: holder.pendingBatch.length,
      activity: holder.activity,
      lemmaFix,
      stateStages: Object.keys(state.stages),
    }
    await writeJson(path.join(baseDir, `round-${round}.apply.json`), log)
    return log
  } finally {
    await releaseLock(lock)
  }
}

async function main() {
  const book = process.env.BOOK ?? 'elements-of-style'
  const idx = Number(process.env.IDX ?? '1')
  const round = Number(process.env.ROUND ?? '1')
  const log = await applyRound(book, idx, round)
  console.log('APPLY', JSON.stringify(log, null, 1))
}

const __selfPath = new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
if (path.basename(__selfPath) === 'stage-apply.ts' && process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__selfPath)) {
  main().catch((e) => {
    console.error('STAGE-APPLY FAILED', e)
    process.exitCode = 1
  })
}
