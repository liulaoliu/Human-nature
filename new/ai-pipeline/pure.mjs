// Pure helpers shared by the headless pipeline scripts and their unit tests.
// No I/O here: everything is deterministic unless an env/arg object is passed in.

export const MERGED_CHUNK = 48
export const DEFAULT_ROUND_SENTENCE_LIMIT = 120
export const MAX_AUTO_WORDS = 30
export const DEFAULT_BATCH = 4
export const AUTO_PICK_NORMAL = '20-30'
export const AUTO_PICK_HEADING = '8-12'
export const HEADING_AUTO_CAP = 12

// 非正文（脚注/索引/年表/表格/附录等）统一分类：daily 跳过 AI 翻译、dict 阶段不挑词入生词本。
// 一处定义，daily.mjs / stage-dict-batch.ts / stage-dict.ts 共用，避免规则漂移后再次污染词库。
export const DEFERRED_TITLE_RE = /(footnotes?|chronological table|time charts?|^index\b|\bindex of\b|appendix|bibliograph\w*|glossary|transcriber'?s? note|脚注|索引|附录|年表|图表|版权|致谢)/i
export function isDeferredArticle(a) {
  return DEFERRED_TITLE_RE.test(String(a?.title ?? ''))
}
export function splitDeferredArticles(articles = []) {
  const body = []
  const deferred = []
  for (const a of articles) (isDeferredArticle(a) ? deferred : body).push(a)
  return { body, deferred }
}

export function roundSentenceLimit(env = {}) {
  const n = Number(env.ROUND_SENTENCE_LIMIT ?? DEFAULT_ROUND_SENTENCE_LIMIT)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : DEFAULT_ROUND_SENTENCE_LIMIT
}

// Heading / table-of-contents style articles (e.g. "§ 1. The Beginnings of the Latins.")
// carry little prose: cap the auto-vocab pick to a smaller range to save output.
export function isHeadingOnly(sentences = []) {
  const texts = sentences
    .map((s) => String(s?.text ?? '').trim())
    .filter(Boolean)
  if (!texts.length) return false
  const secMarks = texts.filter((t) => /^§\s*\d+[A-Za-z]?\.?$/.test(t)).length
  if (secMarks / texts.length >= 0.2) return true
  if (texts.length <= 12) {
    const words = texts.reduce((n, t) => n + t.split(/\s+/).filter(Boolean).length, 0) / texts.length
    if (words <= 5) return true
  }
  return false
}

export function autoPickRange(headingOnly) {
  return headingOnly ? AUTO_PICK_HEADING : AUTO_PICK_NORMAL
}

export function buildAutoVocabPrompt({ headingOnly = false, fullText = '' } = {}) {
  const range = autoPickRange(headingOnly)
  return [
    `Read the article below and pick ${range} English words that a CET-6 level learner would likely find unfamiliar and worth learning (content words; skip proper names unless culturally important).`,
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

// P9-F: pick the next queue entry to prefetch after the current book.
// Entries come from book-queue.json (sorted by `no`). Skip completed / missing files
// and the current book itself; prefer the next unfinished book after the current
// position, wrapping around to the first unfinished book at the end of the list.
export function pickNextQueueEntry(entries = [], currentKey = '') {
  const list = entries
    .filter((e) => e && e.status !== '已完成' && e.status !== '文件缺失')
    .filter((e) => !currentKey || e.key !== currentKey)
    .slice()
    .sort((a, b) => Number(a.no) - Number(b.no))
  if (!list.length) return null
  if (!currentKey) return list.find((e) => e.status === '处理中') || list[0]
  const cur = entries.find((e) => e.key === currentKey)
  const curNo = cur ? Number(cur.no) : 0
  return list.find((e) => Number(e.no) > curNo) || list[0]
}

// Parse the combined auto_vocab raw (lookup table format). Returns the normalised
// table (column 1 mapped through normWord), the bare word list for the app's
// auto_vocab handler, and how many table lines were kept.
// Parse multi-article stage-advance output (IDX=a,b,c). Single-article output has no markers
// and yields []. Incomplete trailing blocks (process crash mid-article) have complete=false.
export function parseAdvanceBlocks(stdout = '') {
  const blocks = []
  let cur = null
  for (const line of String(stdout ?? '').split(/\r?\n/)) {
    const begin = line.match(/^@@ADVANCE_BEGIN (\d+)\s*$/)
    if (begin) {
      cur = { idx: Number(begin[1]), lines: [], outcome: null, complete: false }
      blocks.push(cur)
      continue
    }
    const end = line.match(/^@@ADVANCE_END (\d+) (\S+)\s*$/)
    if (end && cur && cur.idx === Number(end[1])) {
      cur.outcome = end[2]
      cur.complete = true
      cur = null
      continue
    }
    if (cur) cur.lines.push(line)
  }
  return blocks
}

// Extract `save=delta|put|none` from a stage log line (APPLIED / dict done / daily [dict]).
export function saveModeOfLine(line = '') {
  const m = String(line ?? '').match(/(?:^|\s)save=(delta|put|none)(?![A-Za-z0-9_-])/)
  return m ? m[1] : null
}

// Count save modes across lines; used by daily to alert when vocab fell back to full PUT.
export function tallySaveModes(lines = [], initial = { delta: 0, put: 0, none: 0 }) {
  const out = {
    delta: Number(initial.delta ?? 0) || 0,
    put: Number(initial.put ?? 0) || 0,
    none: Number(initial.none ?? 0) || 0,
  }
  for (const line of lines) {
    const mode = saveModeOfLine(line)
    if (mode) out[mode]++
  }
  return out
}

export function extractAutoVocabTable(raw, { maxWords = MAX_AUTO_WORDS, normWord = (w) => w } = {}) {
  const tableLines = String(raw ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.includes('|'))
    .slice(0, maxWords)
  const table = tableLines
    .map((line) => {
      const parts = line.split('|')
      const w0 = parts[0].trim().replace(/^[\s\-*•\d.]+/, '')
      const okWord = /^[A-Za-z][A-Za-z'\- ]*$/.test(w0)
      return [okWord ? normWord(w0) : parts[0].trim(), ...parts.slice(1)].join(' | ')
    })
    .join('\n')
  const words = table
    .split(/\r?\n/)
    .map((line) => line.split('|')[0].trim().replace(/^[\s\-*•\d.]+/, ''))
    .filter((w) => /^[A-Za-z][A-Za-z'\- ]*$/.test(w))
    .join('\n')
  return { table, words, lines: tableLines.length }
}

// 清理「非正文被跳过（done.skipped + reason='non-body'）但 dict 已把词加入生词本」的历史污染。
// 纯函数：输入整份词库与目标篇目 [{ key: 'saved:book:<book>:<NNN>', title }]，返回新词库与统计。
// 口径：只由目标篇目引入的词条整条删除（含只剩 Tatoeba 例句的残留）；正文篇也收录/引用的共享词条
// 保留，只剔除目标篇目的 articleEntries / source / contexts / examples；写墓碑防旧备份复活。
// 归属键与 src/core/articleReset.ts:30 的 refBelongs 一致（articleId 或 fileName 命中别名）。
export function cleanupNonBodyVocab(library, targets = [], opts = {}) {
  const now = opts.now ?? new Date().toISOString()
  const exactIds = new Set(targets.map((t) => t.key))
  const excludeTitles = new Set(opts.excludeTitles ?? [])
  const keys = new Set([
    ...exactIds,
    ...targets.map((t) => t.title).filter((t) => t && !excludeTitles.has(t)),
  ])
  const refBelongs = (ref) =>
    !!ref && ((!!ref.articleId && keys.has(ref.articleId)) || (!!ref.fileName && keys.has(ref.fileName)))

  const entries = library.articleEntries ?? []
  const removedEntries = entries.filter((e) => exactIds.has(e.articleId))
  const targetLemmas = new Set(removedEntries.map((e) => e.lemma))
  const bodyEntryLemmas = new Set(
    entries.filter((e) => !exactIds.has(e.articleId) && targetLemmas.has(e.lemma)).map((e) => e.lemma),
  )

  const items = []
  const removedItems = []
  let tatoebaOnlyRemoved = 0
  for (const item of library.items) {
    const contexts = item.contexts ?? []
    const examples = item.examples ?? []
    const sourceHit = refBelongs(item.source)
    const contextsHit = contexts.some(refBelongs)
    const examplesHit = examples.some(refBelongs)
    const linked = targetLemmas.has(item.lemma) || sourceHit || contextsHit || examplesHit
    if (!linked) {
      items.push(item)
      continue
    }
    const nextContexts = contextsHit ? contexts.filter((c) => !refBelongs(c)) : contexts
    const nextExamples = examplesHit ? examples.filter((e) => !refBelongs(e)) : examples
    let nextSource = item.source
    if (sourceHit) {
      const fallback = nextContexts[0]
      nextSource = fallback
        ? {
            articleId: fallback.articleId,
            fileName: fallback.fileName ?? null,
            sentenceId: fallback.sentenceId ?? null,
            sentenceText: fallback.sentenceText ?? '',
          }
        : null
    }
    const hasBodyRef = [nextSource, ...nextContexts, ...nextExamples].some(
      (r) => r && (r.articleId || r.fileName),
    )
    const userTouched =
      !!item.note ||
      Object.values(item.fieldSources ?? {}).includes('manual') ||
      (item.reviewState?.repetitions ?? 0) > 0 ||
      !!item.reviewState?.due
    if (targetLemmas.has(item.lemma) && !hasBodyRef && !bodyEntryLemmas.has(item.lemma) && !userTouched) {
      removedItems.push(item)
      if ((item.examples ?? []).some((e) => !e.articleId && !e.fileName)) tatoebaOnlyRemoved++
      continue
    }
    if (sourceHit || contextsHit || examplesHit) {
      items.push({ ...item, source: nextSource, contexts: nextContexts, examples: nextExamples, updatedAt: now })
    } else {
      items.push(item)
    }
  }

  const nextEntries = entries.filter((e) => !exactIds.has(e.articleId))
  let sentenceTexts = library.sentenceTexts
  let removedSentenceTextCount = 0
  if (sentenceTexts) {
    const kept = {}
    for (const [k, v] of Object.entries(sentenceTexts)) {
      if (keys.has(k.split('\u0000')[0] ?? '')) {
        removedSentenceTextCount++
        continue
      }
      kept[k] = v
    }
    if (removedSentenceTextCount) sentenceTexts = kept
  }

  let next = {
    ...library,
    items,
    ...(library.articleEntries !== undefined ? { articleEntries: nextEntries } : {}),
  }
  if (removedSentenceTextCount) {
    if (sentenceTexts && Object.keys(sentenceTexts).length > 0) next.sentenceTexts = sentenceTexts
    else delete next.sentenceTexts
  }
  // 墓碑键格式与 src/core/vocab/tombstones.ts:16,20 保持一致。
  const addTomb = (tombstone) => {
    const list = next.tombstones ?? []
    const idx = list.findIndex((t) => t.key === tombstone.key)
    if (idx >= 0) {
      if (Date.parse(list[idx].at) >= Date.parse(tombstone.at)) return
      const tombstones = list.slice()
      tombstones[idx] = tombstone
      next = { ...next, tombstones }
    } else {
      next = { ...next, tombstones: [...list, tombstone] }
    }
  }
  for (const e of removedEntries) {
    addTomb({ kind: 'article', key: `article:${e.articleId}\u0000${e.lemma}`, at: now, lemma: e.lemma })
  }
  for (const it of removedItems) {
    addTomb({ kind: 'item', key: `item:${it.id}`, at: now, lemma: it.lemma })
  }

  return {
    library: next,
    removedEntries: removedEntries.length,
    removedItems: removedItems.length,
    removedItemIds: removedItems.map((it) => it.id),
    tatoebaOnlyRemoved,
    removedSentenceTextCount,
    tombstonesAdded: removedEntries.length + removedItems.length,
    changed: removedEntries.length > 0 || removedItems.length > 0 || removedSentenceTextCount > 0,
  }
}
