// Batch version of stage-dict.ts — 离线词典 / Tatoeba / TTS 只加载一次，然后循环处理整本书所有缺 dict 的篇目。
// Usage: BOOK=the-outline-of-history node_modules/.bin/vite-node new/ai-pipeline/stage-dict-batch.ts
// Optional: IDX=1,2,3 (comma separated) to limit the list.
import path from 'node:path'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import {
  API,
  WORK_DIR,
  STATE_DIR,
  articleIdOf,
  backupDoc,
  backupVocab,
  ensureDict,
  isConflictError,
  loadDoc,
  loadLibrary,
  loadState,
  saveLibrarySmart,
  saveState,
  type LoadedLibrary,
} from './lib'
import { acquireLock, releaseLock } from './lock'
import { isDeferredArticle } from './pure.mjs'
import { dictionary, mwldLookupWord } from '../../src/adapters/dictionary'
import { loadTatoeba, tatoebaExamples } from '../../src/adapters/tatoeba'
import { enrichWithDict, needsDictEnrich } from '../../src/core/dictEnrich'
import { dictConfusables, dictLemmaPairs, isDictWord, pickAboveLevelWords } from '../../src/core/ecdict'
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
import type { Sentence, VocabItem, VocabLibrary, VocabVia } from '../../src/types/document'

interface BatchItem {
  word: string
  sentence: string
  sentenceId: string | null
  via: VocabVia
}

interface BatchDictState {
  /** 整批共用一份内存词库与基线；只有 409 冲突才置空重载。 */
  loaded: LoadedLibrary | null
  /** 已检查过的词条引用（core 应用器不可变，未改动的词条保持同一引用）。 */
  enrichScanned: WeakSet<VocabItem>
  lemmaScanned: WeakSet<VocabItem>
  confScanned: WeakSet<VocabItem>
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

async function dictOne(
  book: string,
  idx: number,
  dictReady: { dict: ReturnType<typeof dictionary>; tatoebaOk: boolean },
  cache: BatchDictState,
) {
  const level = 'cet6' as const
  const id = articleIdOf(book, idx)
  const state = await loadState(book, idx)
  const out = (s: string) => process.stdout.write(s + '\n')

  const lock = path.join(WORK_DIR, '.apply-lock')
  await acquireLock(lock)
  try {
    const dict = dictReady.dict
    if (!dict) throw new Error('dictionary not loaded')
    const tatoebaOk = dictReady.tatoebaOk
    const doc = await loadDoc(id)
    // 双保险：即使绕过 main() 直接调 dictOne，也不给非正文挑词入生词本。
    if (process.env.ALLOW_NONBODY !== '1' && isDeferredArticle({ title: doc.title })) {
      out(`[dict-batch] skip non-body ${id}: ${doc.title}`)
      return
    }
    const sentences: Sentence[] = doc.sentences
    const words = pickAboveLevelWords(dict, sentences.map((s) => s.text).join(' '), level, Number.POSITIVE_INFINITY)
    const picked = batchItemsFromWords(sentences, words, 'dict')

    for (let attempt = 1; attempt <= 2; attempt++) {
      const t0 = Date.now()
      out(`[dict] ${id} (${new Date().toISOString()})`)

      const loaded = cache.loaded ?? (cache.loaded = await loadLibrary())
      await backupVocab(loaded.lib, book)
      await backupDoc(doc)
      const prevLib = loaded.lib
      const prevCompact = loaded.compact
      let lib: VocabLibrary = loaded.lib
      let base = loaded.base
      let changed = false
      let committed = 0

      const libLemmas = new Set(lib.items.map((it) => it.lemma))
      const fresh: BatchItem[] = []
      const seen = new Set<string>()
      for (const b of picked) {
        const key = lemmaOf(b.word)
        if (libLemmas.has(key) || seen.has(key)) continue
        seen.add(key)
        fresh.push(b)
      }

      // 只把「本批还没查过、并且还缺字段」的词条交给 enrichWithDict。
      let enriched = 0
      const enrichCandidates: { item: VocabItem; index: number }[] = []
      for (let i = 0; i < lib.items.length; i++) {
        const it = lib.items[i]
        if (!it || cache.enrichScanned.has(it)) continue
        cache.enrichScanned.add(it)
        if (needsDictEnrich(it)) enrichCandidates.push({ item: it, index: i })
      }
      if (enrichCandidates.length) {
        const r1 = enrichWithDict(
          { ...lib, items: enrichCandidates.map((c) => c.item) },
          dict,
          (w) => mwldLookupWord(w),
          new Date(),
        )
        enriched = r1.filled
        if (r1.filled > 0) {
          const nextItems = lib.items.slice()
          for (let j = 0; j < enrichCandidates.length; j++) {
            const c = enrichCandidates[j]
            const updated = r1.library.items[j]
            if (c && updated && updated !== c.item) nextItems[c.index] = updated
          }
          lib = { ...lib, items: nextItems }
          changed = true
        }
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

      // 只对本批新出现的单词词条算词形归并。
      const lemmaCandidates: VocabItem[] = []
      for (const it of lib.items) {
        if (cache.lemmaScanned.has(it)) continue
        cache.lemmaScanned.add(it)
        if (isDictWord(it)) lemmaCandidates.push(it)
      }
      const pairs = lemmaCandidates.length ? dictLemmaPairs(dict, lemmaCandidates) : []
      if (pairs.length) {
        lib = dedupeLibrary(applyLemmaMap(lib, pairs))
        changed = true
      }

      const confResults: { word: string; confusables: { word: string; meaning?: string }[] }[] = []
      const confCandidates: VocabItem[] = []
      for (const it of lib.items) {
        if (cache.confScanned.has(it)) continue
        cache.confScanned.add(it)
        if (!isWordEntry(it) || it.confusables?.length || !it.meaning) continue
        confCandidates.push(it)
      }
      for (const it of confCandidates) {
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
      let savedCompact = prevCompact
      let savedBase = base
      if (changed) {
        try {
          const saved = await saveLibrarySmart(prevLib, lib, base, { prevCompact })
          savedBase = saved.updatedAt
          savedCompact = saved.compact
          saveMode = saved.mode
        } catch (e) {
          if (isConflictError(e) && attempt < 2) {
            cache.loaded = null
            out(`  [dict] ${id} vocab conflict; reloading library and retrying (${attempt + 1}/2)`)
            continue
          }
          throw e
        }
      }
      // 保存成功后缓存更新到新基线；下一篇文章直接复用，不再 GET /vocab。
      cache.loaded = { lib, compact: savedCompact, base: savedBase }

      state.title = doc.title
      state.stages.dict = {
        at: new Date().toISOString(),
        level,
        picked: picked.length,
        fresh: fresh.length,
        committed,
        enriched,
        tatoebaRows,
        lemmaPairs: pairs.length,
        confusables: confResults.length,
        saved: changed,
        saveMode,
        vocabItems: lib.items.length,
      }
      await saveState(state)
      out(
        `  done ${id}: picked=${picked.length} fresh=${fresh.length} committed=${committed} filled=${enriched} tatoeba=${tatoebaRows} pairs=${pairs.length} conf=${confResults.length} items=${lib.items.length} save=${saveMode ?? 'none'} (${Date.now() - t0}ms)`,
      )
      process.stdout.write(
        'RESULT ' +
          JSON.stringify({
            id,
            committed,
            enriched,
            tatoebaRows,
            lemmaPairs: pairs.length,
            confusables: confResults.length,
            vocabItems: lib.items.length,
            api: API,
          }) +
          '\n',
      )
      return
    }
  } finally {
    await releaseLock(lock)
  }
}

async function main() {
  const book = process.env.BOOK ?? 'the-outline-of-history'
  const only = String(process.env.IDX ?? '').trim()
  const allowNonBody = process.env.ALLOW_NONBODY === '1'
  const mp = path.join('new', 'reading-progress', book + '.json')
  const titleById = new Map<number, string>()
  try {
    const bm = JSON.parse(readFileSync(mp, 'utf8').replace(/^\uFEFF/, ''))
    for (const e of bm.manifest || []) {
      const i = Number(e.index)
      if (i > 0 && e.title) titleById.set(i, String(e.title))
    }
  } catch {}
  let indices: number[] = []
  if (only) {
    indices = only.split(',').map((s) => Number(s.trim())).filter((n) => n > 0)
  } else {
    // From state dir + manifest: all articles without stages.dict.
    // A freshly imported book has no state dir yet, so the manifest is the source of truth.
    const dir = path.join(STATE_DIR, book)
    const all: number[] = []
    if (existsSync(dir)) {
      for (const f of readdirSync(dir)) {
        if (/^\d+\.json$/.test(f)) all.push(Number(f.slice(0, -5)))
      }
    }
    try {
      const bm = JSON.parse(readFileSync(mp, 'utf8').replace(/^\uFEFF/, ''))
      for (const e of bm.manifest || []) {
        const i = Number(e.index)
        if (i > 0 && !all.includes(i)) all.push(i)
      }
    } catch {}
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
  if (!allowNonBody) {
    const kept: number[] = []
    for (const i of indices) {
      const title = titleById.get(i) ?? ''
      if (title && isDeferredArticle({ title })) {
        console.log(`[dict-batch] skip non-body ${i}: ${title}`)
        continue
      }
      kept.push(i)
    }
    indices = kept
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
  const cache: BatchDictState = {
    loaded: null,
    enrichScanned: new WeakSet(),
    lemmaScanned: new WeakSet(),
    confScanned: new WeakSet(),
  }
  let ok = 0
  let fail = 0
  for (const idx of indices) {
    try {
      await dictOne(book, idx, { dict, tatoebaOk }, cache)
      ok++
    } catch (e: any) {
      fail++
      console.error(`[dict-batch] ${book} ${idx} FAILED: ${e?.message || e}`)
    }
  }
  console.log(`[dict-batch] done ok=${ok} fail=${fail}`)
}

await main()
