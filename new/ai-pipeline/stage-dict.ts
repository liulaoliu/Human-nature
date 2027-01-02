// Stage 1 — headless equivalent of「一键处理（自动挑词）→ 加入生词本」for one article.
// Usage: BOOK=elements-of-style IDX=1 node_modules/.bin/vite-node new/ai-pipeline/stage-dict.ts
import path from 'node:path'
import { readFileSync } from 'node:fs'
import {
  API,
  WORK_DIR,
  articleIdOf,
  backupDoc,
  backupVocab,
  ensureDict,
  loadDoc,
  loadLibrary,
  loadState,
  saveLibrarySmart,
  saveState,
} from './lib'
import { acquireLock, releaseLock } from './lock'
import { isDeferredArticle } from './pure.mjs'
import { dictionary, mwldLookupWord } from '../../src/adapters/dictionary'
import { loadTatoeba, tatoebaExamples } from '../../src/adapters/tatoeba'
import { enrichWithDict } from '../../src/core/dictEnrich'
import { dictConfusables, dictLemmaPairs, pickAboveLevelWords } from '../../src/core/ecdict'
import { articleEntryViews } from '../../src/core/articleVocab'
import { isWordEntry } from '../../src/core/entryKind'
import { collectOfflineExampleRows } from '../../src/core/libraryAutoFill'
import {
  applyConfusables,
  applyExamples,
  applyLemmaMap,
  dedupeLibrary,
  hasOwnExamples,
  lemmaOf,
  markWord,
} from '../../src/core/vocab'
import { wordSpans } from '../../src/core/wordSelect'
import type { Sentence, VocabLibrary, VocabVia } from '../../src/types/document'

interface BatchItem {
  word: string
  sentence: string
  sentenceId: string | null
  via: VocabVia
}

function batchItemsFromWords(sentences: Sentence[], words: string[], via: VocabVia): BatchItem[] {
  return words.map((w) => {
    const key = lemmaOf(w)
    const s = sentences.find((x) =>
      wordSpans(x.text).some((t) => t.text.toLowerCase() === w.toLowerCase() || lemmaOf(t.text) === key),
    )
    return { word: w, sentence: s?.text ?? '', sentenceId: s?.id ?? null, via }
  })
}

async function main() {
  const book = process.env.BOOK ?? 'elements-of-style'
  const idx = Number(process.env.IDX ?? '1')
  const level = 'cet6' as const
  const id = articleIdOf(book, idx)
  const state = await loadState(book, idx)
  const log: string[] = []
  const out = (s: string) => {
    log.push(s)
    process.stdout.write(s + '\n')
  }
  // 与 daily.mjs / stage-dict-batch.ts 共用非正文判定：脚注/索引/年表不做 AI 翻译，
  // 也不该由离线 dict 挑词入生词本（历史污染根因）。
  if (process.env.ALLOW_NONBODY !== '1') {
    let title = state.title ?? ''
    try {
      const bm = JSON.parse(readFileSync(path.join('new', 'reading-progress', book + '.json'), 'utf8').replace(/^\uFEFF/, ''))
      const hit = (bm.manifest || []).find((e: any) => Number(e.index) === idx)
      if (hit?.title) title = String(hit.title)
    } catch {}
    if (isDeferredArticle({ title })) {
      out(`[dict] skip non-body ${id}: ${title} (set ALLOW_NONBODY=1 to override)`)
      return
    }
  }
  out(`[dict] ${id} (${new Date().toISOString()})`)

  // The vocab library is one shared document: serialize load→modify→save across articles.
  const lock = path.join(WORK_DIR, '.apply-lock')
  let committed = 0
  await acquireLock(lock)
  try {
  await ensureDict()
  const dict = dictionary()
  if (!dict) throw new Error('dictionary not loaded')
  const tatoebaOk = await loadTatoeba('')
  out(`tatoeba loaded=${tatoebaOk}`)

  const loaded = await loadLibrary()
  await backupVocab(loaded.lib, book)
  const doc = await loadDoc(id)
  await backupDoc(doc)
  const prevLib = loaded.lib
  const prevCompact = loaded.compact
  let lib: VocabLibrary = loaded.lib
  let base = loaded.base
  const sentences: Sentence[] = doc.sentences
  let changed = false

  // 1) pickFromDict → 待选（按 lemma 去重；只保留不在词库里的 fresh 项用于入库）
  const words = pickAboveLevelWords(dict, sentences.map((s) => s.text).join(' '), level, Number.POSITIVE_INFINITY)
  const picked = batchItemsFromWords(sentences, words, 'dict')
  const libLemmas = new Set(lib.items.map((it) => it.lemma))
  const fresh: BatchItem[] = []
  const seen = new Set<string>()
  for (const b of picked) {
    const key = lemmaOf(b.word)
    if (libLemmas.has(key) || seen.has(key)) continue
    seen.add(key)
    fresh.push(b)
  }
  out(`pickFromDict: picked=${picked.length} fresh=${fresh.length}`)

  // 2) enrichFromDict（库内已有条目，只补空字段）
  const r1 = enrichWithDict(lib, dict, (w) => mwldLookupWord(w), new Date())
  out(`enrichFromDict: filled=${r1.filled}`)
  if (r1.filled > 0) {
    lib = r1.library
    changed = true
  }

  // 3) 离线例句（Tatoeba）— 本篇尚无自己例句的词
  let tatoebaRows = 0
  if (tatoebaOk) {
    const targets = articleEntryViews(lib, id, true)
      .map((v) => v.item)
      .filter((it) => !hasOwnExamples(it))
    const lookup = (it: (typeof targets)[number]) =>
      tatoebaExamples(it.word, it.lemma).map((e) => ({ text: e.en, translation: e.zh }))
    const rows = collectOfflineExampleRows(targets, lookup)
    tatoebaRows = rows.length
    out(`enrichExamples: targets=${targets.length} rows=${rows.length}`)
    if (rows.length) {
      lib = applyExamples(lib, rows, new Date(), 'tatoeba')
      changed = true
    }
  } else {
    out('enrichExamples: skipped (tatoeba not loaded)')
  }

  // 4) fixLemmasFromDict
  const pairs = dictLemmaPairs(dict, lib.items)
  out(`fixLemmasFromDict: pairs=${pairs.length}`)
  if (pairs.length) {
    lib = dedupeLibrary(applyLemmaMap(lib, pairs))
    changed = true
  }

  // 5) confuseFromDict
  const confResults: { word: string; confusables: { word: string; meaning?: string }[] }[] = []
  for (const it of lib.items) {
    if (!isWordEntry(it) || it.confusables?.length || !it.meaning) continue
    const conf = dictConfusables(dict, it.word)
    if (conf.length >= 3) confResults.push({ word: it.word, confusables: conf })
  }
  out(`confuseFromDict: words=${confResults.length}`)
  if (confResults.length) {
    lib = applyConfusables(lib, confResults, 'dict')
    changed = true
  }

  // 6) 加入生词本 = commitBatch(visibleBatch)
  committed = 0
  for (const b of fresh) {
    const r = markWord(lib, {
      word: b.word,
      articleId: doc.title || id || '手动粘贴',
      fileName: id,
      sentenceId: b.sentenceId,
      sentenceText: b.sentence,
      origin: 'auto',
      via: 'dict',
    })
    lib = r.library
    committed++
  }
  out(`提交进生词本: committed=${committed}`)
  if (committed > 0) changed = true

  let saveMode: 'delta' | 'put' | null = null
  if (changed) {
    const saved = await saveLibrarySmart(prevLib, lib, base, { prevCompact })
    out(`saved library (${saved.mode}): base=${base} -> ${saved.updatedAt} items=${lib.items.length}`)
    base = saved.updatedAt
    saveMode = saved.mode
  } else {
    out('library unchanged; skip save')
  }

  state.title = doc.title
  state.stages.dict = {
    at: new Date().toISOString(),
    level,
    picked: picked.length,
    fresh: fresh.length,
    committed,
    enriched: r1.filled,
    tatoebaRows,
    lemmaPairs: pairs.length,
    confusables: confResults.length,
    saved: changed,
    saveMode,
    vocabItems: lib.items.length,
  }
  await saveState(state)

  // machine-readable one-line summary for the orchestrator (ASCII only)
  process.stdout.write(
    'RESULT ' +
      JSON.stringify({
        id,
        committed,
        enriched: r1.filled,
        tatoebaRows,
        lemmaPairs: pairs.length,
        confusables: confResults.length,
        vocabItems: lib.items.length,
        api: API,
      }) +
      '\n',
  )
  } finally {
    await releaseLock(lock)
  }
}

await main()
