// Headless pipeline helpers for the reading-material import (one-off tooling; does NOT touch src/).
// Run via: node_modules/.bin/vite-node new/ai-pipeline/<stage>.ts  (params via env vars)
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'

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
import type { VocabLibrary } from '../../src/types/document'

export async function loadLibrary(): Promise<{ lib: VocabLibrary; base: string }> {
  const r = await http(`${API}/vocab`)
  if (!r.ok) throw new Error(`GET /vocab failed ${r.status} ${r.text.slice(0, 200)}`)
  const raw = r.body?.value
  if (!raw) throw new Error('GET /vocab: empty value')
  const compact = typeof raw === 'string' ? (JSON.parse(raw) as VocabLibrary) : (raw as VocabLibrary)
  const lib = hydrateSentenceTexts(compact)
  return { lib, base: String(r.body?.updatedAt ?? '') }
}

export async function saveLibrary(lib: VocabLibrary, base: string): Promise<string> {
  const body = JSON.stringify(compactSentenceTexts(lib))
  const r = await http(`${API}/vocab`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', 'X-Vocab-Base': base },
    body,
  })
  if (r.status === 409) throw new Error(`PUT /vocab 409 conflict (base=${base}); re-read and retry`)
  if (!r.ok) throw new Error(`PUT /vocab failed ${r.status} ${r.text.slice(0, 300)}`)
  return String(r.body?.updatedAt ?? '')
}

export async function backupVocab(lib: VocabLibrary, tag: string): Promise<string> {
  const file = path.join(BACKUP_DIR, `vocab-${tag}.json`)
  if (!existsSync(file)) {
    await writeJson(file, lib)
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
