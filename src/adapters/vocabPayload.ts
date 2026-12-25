import type { VocabLibrary } from '../types/document'
import { compactSentenceTextsAsync } from '../core/vocab/sentenceTexts'

/**
 * 词库整库落盘的异步序列化：分片压缩 + 分片 JSON + 异步 Blob。
 *
 * 为什么不能直接 `JSON.stringify(compactSentenceTexts(lib))`：
 * 16k 词条 / 21k 按篇条目压缩后仍有 ~26MB，压缩 ~240ms + 序列化 ~400ms +
 * fetch 字符串体 ~140ms 全在浏览器主线程同步跑（PERF-NOTES §27），
 * 刚好在背单词拼写输入时把键盘事件堵住几百毫秒。
 *
 * 这里只改变「什么时候做」和「怎么交给 fetch」：
 * - 压缩、序列化、UTF-8 编码都按 4ms 预算让出主线程；
 * - 交给 fetch 的是 Blob，fetch 自身同步开销 ~1ms（字符串 / `new Blob([str])`
 *   都会在主线程同步编码 26MB，分别 ~140ms / ~120ms）；
 * - JSON 结果与 `JSON.stringify(compactSentenceTexts(lib))` 完全一致（有单测钉住）。
 */

export interface VocabPayload {
  blob: Blob
  /** 压缩后的词库对象（给没实现 saveSerialized 的仓储兜底用） */
  compact: VocabLibrary
  count: number
}

export interface SerializeVocabOptions {
  budgetMs?: number
  now?: () => number
  yieldNow?: () => Promise<void>
}

const defaultNow = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())

/**
 * 让出主线程一次：优先 scheduler.yield / scheduler.postTask('background')，
 * 既不饿死输入事件，也让定时器 / 渲染有机会跑（MessageChannel 连续 post 会饿死它们）。
 */
export function yieldToMain(): Promise<void> {
  const scheduler = (
    globalThis as {
      scheduler?: {
        yield?: () => Promise<void>
        postTask?: (cb: () => void, opts?: { priority?: string }) => Promise<unknown>
      }
    }
  ).scheduler
  if (typeof scheduler?.yield === 'function') return scheduler.yield()
  if (typeof scheduler?.postTask === 'function') {
    return new Promise<void>((resolve) => {
      scheduler.postTask!(resolve, { priority: 'background' })
    })
  }
  return new Promise((resolve) => setTimeout(resolve, 0))
}

function jsonOf(value: unknown): string {
  const s = JSON.stringify(value)
  return s === undefined ? 'null' : s
}

function isSkippable(value: unknown): boolean {
  return value === undefined || typeof value === 'function' || typeof value === 'symbol'
}

export async function serializeVocabPayload(
  library: VocabLibrary,
  options: SerializeVocabOptions = {},
): Promise<VocabPayload> {
  const budgetMs = options.budgetMs ?? 4
  const now = options.now ?? defaultNow
  const yieldNow = options.yieldNow ?? yieldToMain
  const compact = await compactSentenceTextsAsync(library, { budgetMs, now, yieldNow })

  const CHUNK_CHARS = 64 * 1024
  // 分片 UTF-8 编码：每块 64KB（~0.3ms）随序列化一起让出主线程。
  // 不在最后一次性 `new Blob([整串])`（同步编码 26MB ~120ms），也不用
  // `new Response(stream).blob()`（ReadableStream 的 pull 在微任务里连续跑，会饿死输入事件）。
  const encoder = typeof TextEncoder === 'function' ? new TextEncoder() : null
  const parts: Uint8Array[] = []
  const stringChunks: string[] = []
  let buffer = ''
  let last = now()
  const flush = () => {
    if (!buffer) return
    if (encoder) parts.push(encoder.encode(buffer))
    else stringChunks.push(buffer)
    buffer = ''
  }
  const put = (text: string) => {
    buffer += text
    if (buffer.length >= CHUNK_CHARS) flush()
  }
  const maybeYield = async () => {
    if (budgetMs <= 0 || now() - last >= budgetMs) {
      flush()
      await yieldNow()
      last = now()
    }
  }

  const writeArray = async (arr: unknown[]) => {
    put('[')
    for (let i = 0; i < arr.length; i++) {
      if (i) put(',')
      const el = arr[i]
      put(isSkippable(el) ? 'null' : jsonOf(el))
      await maybeYield()
    }
    put(']')
  }

  const writeRecord = async (record: Record<string, unknown>) => {
    put('{')
    let first = true
    for (const key of Object.keys(record)) {
      const val = record[key]
      if (isSkippable(val)) continue
      if (!first) put(',')
      first = false
      put(JSON.stringify(key) + ':')
      put(jsonOf(val))
      await maybeYield()
    }
    put('}')
  }

  const root = compact as unknown as Record<string, unknown>
  put('{')
  let first = true
  for (const key of Object.keys(root)) {
    const val = root[key]
    if (isSkippable(val)) continue
    if (!first) put(',')
    first = false
    put(JSON.stringify(key) + ':')
    if (Array.isArray(val)) await writeArray(val)
    else if (val !== null && typeof val === 'object') await writeRecord(val as Record<string, unknown>)
    else put(jsonOf(val))
    await maybeYield()
  }
  put('}')
  flush()

  const blob = encoder
    ? new Blob(parts as BlobPart[], { type: 'application/json' })
    : new Blob(stringChunks, { type: 'application/json' })
  return { blob, compact, count: compact.items.length }
}
