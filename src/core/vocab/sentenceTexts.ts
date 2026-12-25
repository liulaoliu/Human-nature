import type { ArticleVocabEntry, VocabContext, VocabLibrary, VocabSource } from '../../types/document'

/**
 * 句子原文的共享存储。
 *
 * 为什么：同一个词条会同时被 `source`、`contexts`、`articleEntries` 引用同一句；
 * 每个引用各存一份原文，整库会多出几 MB（2026-10-24 盘点约 6MB）。
 * 落盘时收进 `library.sentenceTexts`（一句一份），读出来再补回各字段。
 *
 * 键 = `articleId || fileName` + NUL + `sentenceId`；没有 `sentenceId` 的引用不参与。
 */

type SentenceRef = Pick<VocabSource, 'articleId' | 'fileName' | 'sentenceId' | 'sentenceText'>
type MaybeRef = Partial<SentenceRef> | null | undefined

export function sentenceTextKey(ref: MaybeRef): string {
  if (!ref) return ''
  const sentenceId = String(ref.sentenceId ?? '').trim()
  if (!sentenceId) return ''
  const article = String(ref.articleId || ref.fileName || '').trim()
  return `${article}\u0000${sentenceId}`
}

function textOf(ref: MaybeRef): string {
  return typeof ref?.sentenceText === 'string' ? ref.sentenceText : ''
}

function isEmptyText(text: string): boolean {
  return !text.trim()
}

function addText(texts: Map<string, string>, conflicts: Set<string>, key: string, text: string): void {
  if (!key || isEmptyText(text)) return
  const prev = texts.get(key)
  if (prev !== undefined && prev !== text) {
    conflicts.add(key)
    return
  }
  texts.set(key, text)
}

function addRef(texts: Map<string, string>, conflicts: Set<string>, ref: MaybeRef): void {
  addText(texts, conflicts, sentenceTextKey(ref), textOf(ref))
}

/** 按「一条词库引用」的固定顺序产出每一条句子引用（同步 / 异步压缩共用）。 */
function* librarySentenceRefs(library: VocabLibrary): Generator<MaybeRef> {
  for (const item of library.items) {
    yield item.source
    for (const ctx of item.contexts ?? []) yield ctx
  }
  for (const entry of library.articleEntries ?? []) yield entry
}

function* referencedKeyList(library: VocabLibrary): Generator<string> {
  for (const ref of librarySentenceRefs(library)) {
    const key = sentenceTextKey(ref)
    if (key) yield key
  }
}

interface SharedTable {
  texts: Map<string, string>
  conflicts: Set<string>
}

function createTable(): SharedTable {
  return { texts: new Map(), conflicts: new Set() }
}

/** 把共享表里已有的一条放进收集表；坏键 / 非字符串跳过（同步 / 异步入参共用）。 */
function addSharedEntry(table: SharedTable, key: string, text: unknown): void {
  if (!key || typeof text !== 'string') return
  addText(table.texts, table.conflicts, key, text)
}

function addRefToTable(table: SharedTable, ref: MaybeRef): void {
  addRef(table.texts, table.conflicts, ref)
}

function dropConflicts(table: SharedTable): void {
  for (const key of table.conflicts) table.texts.delete(key)
}

function pruneUnreferenced(table: SharedTable, referenced: Set<string>): void {
  for (const key of [...table.texts.keys()]) {
    if (!referenced.has(key)) table.texts.delete(key)
  }
}

function compactItem(item: VocabLibrary['items'][number], table: SharedTable): VocabLibrary['items'][number] {
  const source = stripRef(item.source, table.texts, table.conflicts)
  const contexts = item.contexts?.map((ctx) => stripRef(ctx, table.texts, table.conflicts) as VocabContext)
  if (source === item.source && contexts === item.contexts) return item
  return { ...item, source, contexts }
}

function compactEntry(entry: ArticleVocabEntry, table: SharedTable): ArticleVocabEntry {
  return stripRef(
    entry as unknown as SentenceRef,
    table.texts,
    table.conflicts,
  ) as unknown as ArticleVocabEntry
}

function assembleCompact(
  library: VocabLibrary,
  items: VocabLibrary['items'],
  articleEntries: VocabLibrary['articleEntries'],
  texts: Map<string, string>,
): VocabLibrary {
  return {
    ...library,
    items,
    ...(articleEntries ? { articleEntries } : {}),
    sentenceTexts: Object.fromEntries(texts),
  }
}

/** 收集全库所有句子原文；同一键文本不一致时记为冲突，冲突键保留各自原文、不进共享表。 */
function collect(library: VocabLibrary): SharedTable {
  const table = createTable()
  for (const [key, text] of Object.entries(library.sentenceTexts ?? {})) {
    addSharedEntry(table, key, text)
  }
  for (const ref of librarySentenceRefs(library)) addRefToTable(table, ref)
  dropConflicts(table)
  return table
}

function referencedKeys(library: VocabLibrary): Set<string> {
  const keys = new Set<string>()
  for (const key of referencedKeyList(library)) keys.add(key)
  return keys
}

function stripRef<T extends SentenceRef>(
  ref: T | null,
  texts: Map<string, string>,
  conflicts: Set<string>,
): T | null {
  const key = sentenceTextKey(ref)
  if (!ref || !key || conflicts.has(key) || !texts.has(key)) return ref
  if (isEmptyText(textOf(ref))) return ref
  return { ...ref, sentenceText: '' }
}

function withoutUnusedTexts(library: VocabLibrary): VocabLibrary | null {
  if (!library.sentenceTexts || Object.keys(library.sentenceTexts).length === 0) return library
  const next: VocabLibrary = { ...library }
  delete next.sentenceTexts
  return next
}

/**
 * 落盘前调用：把能共享的原文收进 `sentenceTexts`，并把各引用里的原文清空。
 *
 * 冲突（同键不同句）不共享，避免读回时把 A 句塞给 B 引用。
 * 没有任何可共享内容时返回原对象（保住引用，别让加载路径误判“有脏数据”）。
 */
export function compactSentenceTexts(library: VocabLibrary): VocabLibrary {
  const table = collect(library)
  pruneUnreferenced(table, referencedKeys(library))
  if (!table.texts.size) return withoutUnusedTexts(library) ?? library

  const items = library.items.map((item) => compactItem(item, table))
  const articleEntries = library.articleEntries?.map((entry) => compactEntry(entry, table))
  return assembleCompact(library, items, articleEntries, table.texts)
}

export interface CompactSentenceTextsAsyncOptions {
  /** 每处理这么久主动让出一次主线程；默认 4ms。 */
  budgetMs?: number
  now?: () => number
  yieldNow?: () => Promise<void>
}

const defaultNow = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())
const defaultYieldNow = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

/**
 * `compactSentenceTexts` 的异步分片版：结果完全一致，但每处理几毫秒就让出主线程，
 * 避免 16k 词条的整库压缩落盘时堵住键盘输入（见 PERF-NOTES §27）。
 */
export async function compactSentenceTextsAsync(
  library: VocabLibrary,
  options: CompactSentenceTextsAsyncOptions = {},
): Promise<VocabLibrary> {
  const budgetMs = options.budgetMs ?? 4
  const now = options.now ?? defaultNow
  const yieldNow = options.yieldNow ?? defaultYieldNow
  let last = now()
  const shouldYield = () => budgetMs <= 0 || now() - last >= budgetMs
  const pause = async () => {
    await yieldNow()
    last = now()
  }

  const table = createTable()
  const shared = library.sentenceTexts ?? {}
  for (const [key, text] of Object.entries(shared)) {
    addSharedEntry(table, key, text)
    if (shouldYield()) await pause()
  }
  for (const ref of librarySentenceRefs(library)) {
    addRefToTable(table, ref)
    if (shouldYield()) await pause()
  }
  dropConflicts(table)

  const referenced = new Set<string>()
  for (const key of referencedKeyList(library)) {
    referenced.add(key)
    if (shouldYield()) await pause()
  }
  pruneUnreferenced(table, referenced)
  if (!table.texts.size) {
    const cleaned = withoutUnusedTexts(library)
    return cleaned ?? library
  }

  const items: VocabLibrary['items'] = []
  for (const item of library.items) {
    items.push(compactItem(item, table))
    if (shouldYield()) await pause()
  }

  let articleEntries: VocabLibrary['articleEntries']
  if (library.articleEntries) {
    articleEntries = []
    for (const entry of library.articleEntries) {
      articleEntries.push(compactEntry(entry, table))
      if (shouldYield()) await pause()
    }
  }

  return assembleCompact(library, items, articleEntries, table.texts)
}

/**
 * 读出后调用：把共享表里的原文补回 `source` / `contexts` / `articleEntries`。
 * 已经有原文的引用不动；没有共享表时原样返回。
 */
export function hydrateSentenceTexts(library: VocabLibrary): VocabLibrary {
  const map = library.sentenceTexts
  if (!map || !Object.keys(map).length) return library
  let changed = false
  const fill = <T extends SentenceRef>(ref: T | null): T | null => {
    if (!ref) return ref
    if (!isEmptyText(textOf(ref))) return ref
    const text = map[sentenceTextKey(ref)]
    if (!text) return ref
    changed = true
    return { ...ref, sentenceText: text }
  }

  const items = library.items.map((item) => {
    const source = fill(item.source)
    const contexts = item.contexts?.map((ctx) => fill(ctx) as VocabContext)
    if (source === item.source && contexts === item.contexts) return item
    return { ...item, source, contexts }
  })
  const articleEntries = library.articleEntries?.map(
    (entry) => fill(entry as unknown as SentenceRef) as unknown as ArticleVocabEntry,
  )
  if (articleEntries && articleEntries.some((e, i) => e !== library.articleEntries?.[i])) changed = true
  if (!changed) return library
  return { ...library, items, ...(articleEntries ? { articleEntries } : {}) }
}
