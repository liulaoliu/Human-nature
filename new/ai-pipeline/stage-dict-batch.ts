// Batch version of stage-dict.ts — 离线词典 / Tatoeba / TTS 只加载一次，然后循环处理整本书所有缺 dict 的篇目。
// Usage: BOOK=the-outline-of-history node_modules/.bin/vite-node new/ai-pipeline/stage-dict-batch.ts
// Optional: IDX=1,2,3 (comma separated) to limit the list.
import path from 'node:path'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { mkdir, rm, stat } from 'node:fs/promises'
import {
  API,
  WORK_DIR,
  STATE_DIR,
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

async function acquireLock(dir: string, timeoutMs = 30 * 60 * 1000): Promise<void> {
  const t0 = Date.now()
  for (;;) {
    try {
      await mkdir(dir)
      return
    } catch (e: any) {
      if (e?.code !== 'EEXIST') throw e
      try {
        const st = await stat(dir)
        if (Date.now() - st.mtimeMs > 10 * 60 * 1000) {
          await rm(dir, { recursive: true, force: true })
          continue
        }
      } catch {}
      if (Date.now() - t0 > timeoutMs) throw new Error('lock timeout: ' + dir)
      await new Promise((r) => setTimeout(r, 1500 + Math.floor(Math.random() * 1500)))
    }
  }
}
async function releaseLock(dir: string): Promise<void> {
  await rm(dir, { recursive: true, force: true })
}

async function dictOne(book: string, idx: number, dictReady: { dict: ReturnType<typeof dictionary>; tatoebaOk: boolean }) {
  const level = 'cet6' as const
  const id = articleIdOf(book, idx)
  const state = await loadState(book, idx)
  const out = (s: string) => process.stdout.write(s + '\n')
  const t0 = Date.now()
  out(`[dict] ${id} (${new Date().toISOString()})`)

  const lock = path.join(WORK_DIR, '.apply-lock')
  let committed = 0
  await acquireLock(lock)
  try {
    const dict = dictReady.dict
    if (!dict) throw new Error('dictionary not loaded')
    const tatoebaOk = dictReady.tatoebaOk

    const loaded = await loadLibrary()
    await backupVocab(loaded.lib, book)
    const doc = await loadDoc(id)
    await backupDoc(doc)
    const prevLib = loaded.lib
    let lib: VocabLibrary = loaded.lib
    let base = loaded.base
    const sentences: Sentence[] = doc.sentences
    let changed = false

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

    const r1 = enrichWithDict(lib, dict, (w) => mwldLookupWord(w), new Date())
    if (r1.filled > 0) {
      lib = r1.library
      changed = true
    }

    let tatoebaRows = 0
    if (tatoebaOk) {
      const targets = articleEntryViews(lib, id, true)
        .map((v) => v.item)
        .filter((it) => !hasOwnExamples(it))
      const lookup = (it: (typeof targets)[number]) =>
        tatoebaExamples(it.word, it.lemma).map((e) => ({ text: e.en, translation: e.zh }))
      const rows = collectOfflineExampleRows(targets, lookup)
      tatoebaRows = rows.length
      if (rows.length) {
        lib = applyExamples(lib, rows, new Date(), 'tatoeba')
        changed = true
      }
    }

    const pairs = dictLemmaPairs(dict, lib.items)
    if (pairs.length) {
      lib = dedupeLibrary(applyLemmaMap(lib, pairs))
      changed = true
    }

    const confResults: { word: string; confusables: { word: string; meaning?: string }[] }[] = []
    for (const it of lib.items) {
      if (!isWordEntry(it) || it.confusables?.length || !it.meaning) continue
      const conf = dictConfusables(dict, it.word)
      if (conf.length >= 3) confResults.push({ word: it.word, confusables: conf })
    }
    if (confResults.length) {
      lib = applyConfusables(lib, confResults, 'dict')
      changed = true
    }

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
    if (committed > 0) changed = true

    let saveMode: 'delta' | 'put' | null = null
    if (changed) {
      const saved = await saveLibrarySmart(prevLib, lib, base)
      base = saved.updatedAt
      saveMode = saved.mode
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
    out(
      `  done ${id}: picked=${picked.length} fresh=${fresh.length} committed=${committed} filled=${r1.filled} tatoeba=${tatoebaRows} pairs=${pairs.length} conf=${confResults.length} items=${lib.items.length} save=${saveMode ?? 'none'} (${Date.now() - t0}ms)`,
    )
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

async function main() {
  const book = process.env.BOOK ?? 'the-outline-of-history'
  const only = String(process.env.IDX ?? '').trim()
  let indices: number[] = []
  if (only) {
    indices = only.split(',').map((s) => Number(s.trim())).filter((n) => n > 0)
  } else {
    // From state dir: all articles without stages.dict
    const dir = path.join(STATE_DIR, book)
    if (existsSync(dir)) {
      const all = readdirSync(dir)
        .filter((f) => /^\d+\.json$/.test(f))
        .map((f) => Number(f.slice(0, -5)))
        .sort((a, b) => a - b)
      // also include manifest entries that have no state yet
      const mp = path.join('new', 'reading-progress', book + '.json')
      let manifestIdx: number[] = []
      try {
        const bm = JSON.parse(readFileSync(mp, 'utf8').replace(/^\uFEFF/, ''))
        manifestIdx = (bm.manifest || []).map((e: any) => Number(e.index))
      } catch {}
      for (const i of manifestIdx) if (!all.includes(i)) all.push(i)
      all.sort((a, b) => a - b)
      for (const i of all) {
        const stPath = path.join(dir, String(i).padStart(3, '0') + '.json')
        if (existsSync(stPath)) {
          try {
            const st = JSON.parse(readFileSync(stPath, 'utf8'))
            if (st?.stages?.dict || st?.stages?.done) continue
          } catch {}
        }
        indices.push(i)
      }
    }
  }
  if (!indices.length) {
    console.log('[dict-batch] nothing to do')
    return
  }
  console.log(`[dict-batch] ${book}: ${indices.length} articles → loading dictionary once …`)
  await ensureDict()
  const dict = dictionary()
  const tatoebaOk = await loadTatoeba('')
  console.log(`[dict-batch] dict loaded=${!!dict} tatoeba=${tatoebaOk}`)
  let ok = 0
  let fail = 0
  for (const idx of indices) {
    try {
      await dictOne(book, idx, { dict, tatoebaOk })
      ok++
    } catch (e: any) {
      fail++
      console.error(`[dict-batch] ${book} ${idx} FAILED: ${e?.message || e}`)
    }
  }
  console.log(`[dict-batch] done ok=${ok} fail=${fail}`)
}

await main()
