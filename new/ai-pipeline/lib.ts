// Headless pipeline helpers for the reading-material import (one-off tooling; does NOT touch src/).
// Run via: node_modules/.bin/vite-node new/ai-pipeline/<stage>.ts  (params via env vars)
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { gzipSync } from 'node:zlib'

export const ROOT = process.cwd()
export const API = process.env.APP_API || 'http://127.0.0.1:5173/api/store'
export const PIPE_DIR = path.join(ROOT, 'new', 'ai-pipeline')
export const STATE_DIR = path.join(PIPE_DIR, 'state')
export const WORK_DIR = path.join(PIPE_DIR, 'work')
export const BACKUP_DIR = path.join(PIPE_DIR, 'backup')

// ---- 1. patch fetch so the browser adapters (dictionary / tatoeba) can read public/ files ----
const realFetch = globalThis.fetch.bind(globalThis)
;(globalThis as unknown as { fetch: typeof fetch }).fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  if (url.startsWith('/')) {
    const file = path.join(ROOT, 'public', decodeURIComponent(url.split('?')[0]))
    try {
      const buf = await readFile(file)
      return new Response(buf, { status: 200 })
    } catch {
      return new Response('', { status: 404 })
    }
  }
  return realFetch(input as RequestInfo, init)
}) as typeof fetch

// ---- 2. localStorage stub (listening quizzes etc. are captured in memory) ----
export const memStore = new Map<string, string>()
;(globalThis as unknown as { localStorage: unknown }).localStorage = {
  getItem: (k: string) => (memStore.has(k) ? memStore.get(k)! : null),
  setItem: (k: string, v: string) => {
    memStore.set(k, String(v))
  },
  removeItem: (k: string) => {
    memStore.delete(k)
  },
  clear: () => {
    memStore.clear()
  },
  key: (i: number) => [...memStore.keys()][i] ?? null,
  get length() {
    return memStore.size
  },
}

export async function ensureDir(dir: string): Promise<void> {
  await mkdir(dir, { recursive: true })
}

export async function readJson<T = unknown>(file: string): Promise<T> {
  const text = await readFile(file, 'utf8')
  return JSON.parse(text.replace(/^\uFEFF/, '')) as T
}

export async function writeJson(file: string, data: unknown): Promise<void> {
  await ensureDir(path.dirname(file))
  await writeFile(file, JSON.stringify(data, null, 1), 'utf8')
}

export interface HttpResult {
  status: number
  ok: boolean
  body: any
  text: string
}
export async function http(url: string, init?: RequestInit): Promise<HttpResult> {
  const res = await realFetch(url, init)
  const text = await res.text()
  let body: any = null
  try {
    body = JSON.parse(text)
  } catch {
    body = null
  }
  return { status: res.status, ok: res.ok, body, text }
}

// ---- 3. vocab store ----
import { hydrateSentenceTexts, compactSentenceTexts } from '../../src/core/vocab/sentenceTexts'
import { diffVocabLibraries, countVocabDeltaChanges, type VocabDiffHints } from '../../src/core/vocab/delta'
import type { VocabLibrary } from '../../src/types/document'

export interface LoadedLibrary {
  /** 补回句子原文的 hydrated 词库（应用器使用） */
  lib: VocabLibrary
  /** 服务端基线原样（compact 形态；保存增量时直接当 prevCompact，省一次全库压缩） */
  compact: VocabLibrary
  base: string
}

/**
 * 进程内词库缓存：同一进程（例如批量 apply 多篇 / 多轮 advance）只在 `/vocab/meta`
 * 的 updatedAt 与缓存一致时复用，不重复 GET 45MB 整库；服务端被其它进程改过就回退全量 GET。
 * 保存成功后由 saveLibrarySmart 更新到最新更新后的词库与基线。
 */
let libraryCache: LoadedLibrary | null = null

export function clearLibraryCache(): void {
  libraryCache = null
}

export async function loadLibrary(): Promise<LoadedLibrary> {
  if (libraryCache) {
    const meta = await http(`${API}/vocab/meta`)
    if (meta.ok && String(meta.body?.updatedAt ?? '') === libraryCache.base) return libraryCache
  }
  const r = await http(`${API}/vocab`)
  if (!r.ok) throw new Error(`GET /vocab failed ${r.status} ${r.text.slice(0, 200)}`)
  const raw = r.body?.value
  if (!raw) throw new Error('GET /vocab: empty value')
  const compact = typeof raw === 'string' ? (JSON.parse(raw) as VocabLibrary) : (raw as VocabLibrary)
  const lib = hydrateSentenceTexts(compact)
  libraryCache = { lib, compact, base: String(r.body?.updatedAt ?? '') }
  return libraryCache
}

async function putVocabCompact(compact: VocabLibrary, base: string): Promise<string> {
  const body = JSON.stringify(compact)
  const r = await http(`${API}/vocab`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', 'X-Vocab-Base': base },
    body,
  })
  if (r.status === 409) throw new Error(`PUT /vocab 409 conflict (base=${base}); re-read and retry`)
  if (!r.ok) throw new Error(`PUT /vocab failed ${r.status} ${r.text.slice(0, 300)}`)
  return String(r.body?.updatedAt ?? '')
}

export async function saveLibrary(lib: VocabLibrary, base: string): Promise<string> {
  return putVocabCompact(compactSentenceTexts(lib), base)
}

/** 词库保存遇到 409（baseUpdatedAt 过期）的可重试异常。 */
export function isConflictError(e: unknown): boolean {
  return e instanceof Error && /409 conflict/.test(e.message)
}

export interface SmartSaveResult {
  updatedAt: string
  mode: 'delta' | 'put'
  deltaChanges?: number
  /** 保存后的 compact 形态（与服务端新基线等价，供同进程下次复用） */
  compact: VocabLibrary
}

/**
 * 增量优先保存：用服务端基线（compact 形态，即 GET 回来的形状）与当前库的 compact 形态做 diff，
 * 只要 diff 非空就走 PATCH /vocab/delta（服务端本来就接受任意大小的合法 delta；不再套用
 * `shouldSendVocabDelta` 的客户端阈值——实测标词表一轮 30–60 词条常超阈值而回退 full PUT，耗时 ~15s），
 * 仅 diff 为空（结构不兼容）或 PATCH 非 2xx 时回退整库 PUT。prev 必须是本次修改前的 hydrated 库（与 base 版本对应）。
 */
/**
 * 把 next 的数组顺序规整成「prev 里已有的条目保持 prev 顺序 + 新条目按 next 顺序追加到末尾」，
 * 让 diffVocabLibraries 能产出合法 delta。应用器偶尔会把旧条目原位改 id/lemma（如语言点词条
 * 被 lookup 升级成单词）或出现重复 key，diff 会因顺序不满足而返回 null → 退回整库 PUT。
 * 这里只重排数组，不增删字段；重复 key 保留首次出现。
 */
function canonicalizeForDelta(prev: any, next: any): any {
  const keyOfItem = (x: any): string | null => (typeof x?.id === 'string' && x.id ? x.id : null)
  const keyOfEntry = (x: any): string | null =>
    typeof x?.articleId === 'string' && x.articleId && typeof x?.lemma === 'string' && x.lemma
      ? x.articleId + '\u0000' + x.lemma
      : null
  const keyOfTomb = (x: any): string | null => (typeof x?.key === 'string' && x.key ? x.key : null)
  const reorder = (pa: any, nb: any, keyOf: (x: any) => string | null): any => {
    if (!Array.isArray(nb)) return nb
    const prevPos = new Map<string, number>()
    if (Array.isArray(pa)) {
      pa.forEach((x: any, i: number) => {
        const k = keyOf(x)
        if (k && !prevPos.has(k)) prevPos.set(k, i)
      })
    }
    const seen = new Set<string>()
    const kept: any[] = []
    const fresh: any[] = []
    for (const x of nb) {
      const k = keyOf(x)
      if (k) {
        if (seen.has(k)) continue
        seen.add(k)
      }
      if (k && prevPos.has(k)) kept.push(x)
      else fresh.push(x)
    }
    kept.sort((a, b) => (prevPos.get(keyOf(a) as string) as number) - (prevPos.get(keyOf(b) as string) as number))
    return [...kept, ...fresh]
  }
  const out: any = { ...next, items: reorder(prev?.items, next.items, keyOfItem) }
  if ('articleEntries' in next) out.articleEntries = reorder(prev?.articleEntries, next.articleEntries, keyOfEntry)
  if ('tombstones' in next) out.tombstones = reorder(prev?.tombstones, next.tombstones, keyOfTomb)
  return out
}

/**
 * 从「修改前的 hydrated 库」和「修改后的 hydrated 库」比较对象引用，得到变化 key 提示：
 * pipeline 里 core 应用器都是不可变的（未改动条目保持同一引用），所以未在集合里的 key
 * 内容一定未变，diff 可以跳过逐字段深比较。即使调用方传的是 compact 库，引用都不同，
 * 结果是「所有键都进集合」，只是退回全量深比较，语义不变。
 */
function diffHintsFromHydrated(prev: VocabLibrary, next: VocabLibrary): VocabDiffHints {
  const changedItemIds = new Set<string>()
  const prevItems = new Map<string, unknown>()
  for (const it of prev.items ?? []) {
    if (typeof it?.id === 'string' && it.id) prevItems.set(it.id, it)
  }
  for (const it of next.items ?? []) {
    if (typeof it?.id === 'string' && it.id && prevItems.get(it.id) !== it) changedItemIds.add(it.id)
  }

  const changedEntryKeys = new Set<string>()
  const prevEntries = new Map<string, unknown>()
  for (const e of prev.articleEntries ?? []) {
    if (typeof e?.articleId === 'string' && e.articleId && typeof e?.lemma === 'string' && e.lemma) {
      prevEntries.set(e.articleId + '\u0000' + e.lemma, e)
    }
  }
  for (const e of next.articleEntries ?? []) {
    if (typeof e?.articleId === 'string' && e.articleId && typeof e?.lemma === 'string' && e.lemma) {
      const key = e.articleId + '\u0000' + e.lemma
      if (prevEntries.get(key) !== e) changedEntryKeys.add(key)
    }
  }

  const changedTombstoneKeys = new Set<string>()
  const prevTombs = new Map<string, unknown>()
  for (const t of prev.tombstones ?? []) {
    if (typeof t?.key === 'string' && t.key) prevTombs.set(t.key, t)
  }
  for (const t of next.tombstones ?? []) {
    if (typeof t?.key === 'string' && t.key && prevTombs.get(t.key) !== t) changedTombstoneKeys.add(t.key)
  }

  return { changedItemIds, changedEntryKeys, changedTombstoneKeys }
}

export interface SmartSaveOptions {
  /** 调用方已有 base 对应的 compact 基线时传入（loadLibrary 返回的 compact），免去压缩 prev */
  prevCompact?: VocabLibrary
}

export async function saveLibrarySmart(
  prev: VocabLibrary,
  next: VocabLibrary,
  base: string,
  opts: SmartSaveOptions = {},
): Promise<SmartSaveResult> {
  const t0 = Date.now()
  const prevCompact = opts.prevCompact ?? compactSentenceTexts(prev)
  const nextCompact = canonicalizeForDelta(prevCompact, compactSentenceTexts(next))
  const delta = diffVocabLibraries(prevCompact, nextCompact, diffHintsFromHydrated(prev, next))
  if (!delta) {
    // 诊断：diff 为空时说明哪些检查没通过（仅 stderr，便于排查退回整库 PUT 的原因）
    const p: any = prevCompact
    const n: any = nextCompact
    const KNOWN = new Set(['schemaVersion', 'items', 'articleEntries', 'sentenceTexts', 'tombstones'])
    const unkP = Object.keys(p).filter((k) => !KNOWN.has(k))
    const unkN = Object.keys(n).filter((k) => !KNOWN.has(k))
    const presDiff = ['articleEntries', 'sentenceTexts', 'tombstones'].filter((k) => (k in p) !== (k in n))
    const nullIdsP = (p.items ?? []).filter((it: any) => !it?.id).length
    const nullIdsN = (n.items ?? []).filter((it: any) => !it?.id).length
    const orderIssue = (a: any[], b: any[], keyOf: (x: any) => string): string => {
      const ka = a.map(keyOf)
      const kb = b.map(keyOf)
      const prevSet = new Set(ka)
      const nextSet = new Set(kb)
      const expected = [...ka.filter((k) => nextSet.has(k)), ...kb.filter((k) => !prevSet.has(k))]
      const dupA = ka.length - new Set(ka).size
      const dupB = kb.length - new Set(kb).size
      let first = -1
      for (let i = 0; i < Math.max(expected.length, kb.length); i++) {
        if (expected[i] !== kb[i]) {
          first = i
          break
        }
      }
      if (first < 0) return `ok(len=${kb.length},dupA=${dupA},dupB=${dupB})`
      return `mismatch@${first} expected=${expected[first]} actual=${kb[first]} dupA=${dupA} dupB=${dupB}`
    }
    console.error(
      '[vocab] delta null: ' +
        JSON.stringify({
          unkP,
          unkN,
          schemaP: p.schemaVersion,
          schemaN: n.schemaVersion,
          presDiff,
          nullIdsP,
          nullIdsN,
          itemsP: p.items?.length,
          itemsN: n.items?.length,
          entriesP: p.articleEntries?.length,
          entriesN: n.articleEntries?.length,
          itemsOrder: orderIssue(p.items ?? [], n.items ?? [], (x: any) => String(x?.id)),
          entriesOrder: orderIssue(
            p.articleEntries ?? [],
            n.articleEntries ?? [],
            (x: any) => String(x?.articleId) + '\u0000' + String(x?.lemma),
          ),
          tombsOrder: orderIssue(p.tombstones ?? [], n.tombstones ?? [], (x: any) => String(x?.key)),
        }),
    )
  }
  if (delta) {
    const r = await http(`${API}/vocab/delta`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', 'X-Vocab-Base': base },
      body: JSON.stringify({ ...delta, baseUpdatedAt: base }),
    })
    if (r.status === 409) {
      libraryCache = null
      throw new Error(`PATCH /vocab/delta 409 conflict (base=${base}); re-read and retry`)
    }
    if (r.ok) {
      const updatedAt = String(r.body?.updatedAt ?? base)
      libraryCache = { lib: next, compact: nextCompact, base: updatedAt }
      console.error(
        `[vocab] delta saved changes=${countVocabDeltaChanges(delta)} items+${delta.upserts.length}/-${delta.removes.length} ${Date.now() - t0}ms`,
      )
      return { updatedAt, mode: 'delta', deltaChanges: countVocabDeltaChanges(delta), compact: nextCompact }
    }
    console.error(`[vocab] delta rejected status=${r.status}; fallback to full PUT`)
  }
  // 回退整库 PUT 时不能复用 canonicalize 重排后的 nextCompact：服务端存的是 next 自己的顺序。
  const fallbackCompact = compactSentenceTexts(next)
  let updatedAt: string
  try {
    updatedAt = await putVocabCompact(fallbackCompact, base)
  } catch (e) {
    libraryCache = null
    throw e
  }
  libraryCache = { lib: next, compact: fallbackCompact, base: updatedAt }
  console.error(
    `[vocab] WARN saveMode=put 整库 PUT 回退 ${Date.now() - t0}ms（查上面的 [vocab] delta null / delta rejected）`,
  )
  return { updatedAt, mode: 'put', compact: fallbackCompact }
}

/**
 * 每本书只留一份「管线前基线」备份（gzip 压缩）。词库是全局共享的一份，
 * 按篇各存一份整库快照会无限膨胀（2026-12-31 已到 18 GB / 367 份）。
 * 每篇文章的 doc 备份仍由 backupDoc 单独保存（体积很小）。
 */
export async function backupVocab(lib: VocabLibrary, book: string): Promise<string> {
  const file = path.join(BACKUP_DIR, `vocab-baseline-${book}.json.gz`)
  if (!existsSync(file)) {
    await ensureDir(BACKUP_DIR)
    const packed = gzipSync(Buffer.from(JSON.stringify(lib), 'utf8'), { level: 6 })
    await writeFile(file, packed)
  }
  return file
}

// ---- 4. articles ----
export async function loadDoc(id: string): Promise<any> {
  const r = await http(`${API}/articles/${encodeURIComponent(id)}`)
  if (!r.ok || !r.body?.value) throw new Error(`GET /articles/${id} failed ${r.status} ${r.text.slice(0, 200)}`)
  return r.body.value
}

export async function saveDoc(doc: any): Promise<string> {
  const updatedAt = new Date().toISOString()
  const next = { ...doc, updatedAt }
  const r = await http(`${API}/articles/${encodeURIComponent(doc.id)}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(next),
  })
  if (!r.ok) throw new Error(`PUT /articles/${doc.id} failed ${r.status} ${r.text.slice(0, 300)}`)
  return updatedAt
}

export async function backupDoc(doc: any): Promise<string> {
  const safe = String(doc.id).replace(/[^a-zA-Z0-9_-]/g, '_')
  const file = path.join(BACKUP_DIR, `doc-${safe}.before-pipeline.json`)
  if (!existsSync(file)) await writeJson(file, doc)
  return file
}

// ---- 5. offline dictionary / tatoeba ----
export async function ensureDict(): Promise<void> {
  const { loadDictionary, dictionary } = await import('../../src/adapters/dictionary')
  const ok = await loadDictionary('')
  if (!ok || !dictionary()) throw new Error('offline dictionary failed to load (public/ecdict.tsv)')
}

export function articleIdOf(book: string, index: number): string {
  return `saved:book:${book}:${String(index).padStart(3, '0')}`
}

export function indexOfArticle(id: string): string {
  const m = /(?:^|:)0*(\d+)$/.exec(id)
  return m ? m[1] : id
}

/** Ledger of one article's pipeline state, kept under new/ai-pipeline/state/<book>/<NNN>.json */
export interface ArticleState {
  book: string
  index: number
  id: string
  title?: string
  stages: Record<string, any>
  updatedAt: string
}

export function statePath(book: string, idx: number): string {
  return path.join(STATE_DIR, book, `${String(idx).padStart(3, '0')}.json`)
}

export async function loadState(book: string, idx: number): Promise<ArticleState> {
  const p = statePath(book, idx)
  if (existsSync(p)) return readJson<ArticleState>(p)
  return { book, index: idx, id: articleIdOf(book, idx), stages: {}, updatedAt: new Date().toISOString() }
}

export async function saveState(state: ArticleState): Promise<void> {
  state.updatedAt = new Date().toISOString()
  await writeJson(statePath(state.book, state.index), state)
}

export async function fileExists(p: string): Promise<boolean> {
  try {
    await stat(p)
    return true
  } catch {
    return false
  }
}
