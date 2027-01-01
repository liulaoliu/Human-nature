import type { ArticleVocabEntry, VocabItem, VocabLibrary, VocabTombstone } from '../../types/document'

/**
 * 客户端词库增量：从「服务端基线 / 上次已同步状态」到当前状态的最小变化。
 *
 * 协议对应 `PATCH /api/store/vocab/delta`（服务端 `server/vocabStorage.ts`）。
 * 顺序规则和服务端一致：已有条目原位更新/删除，新条目必须按原顺序追加到末尾；
 * 一旦顺序变化、可选区块 presence 变化、或一次改动太大，返回 null 让调用方回退整库 PUT。
 */

export interface VocabDeltaEntryKey {
  articleId: string
  lemma: string
}

export interface VocabDelta {
  upserts: VocabItem[]
  removes: string[]
  articleEntries?: ArticleVocabEntry[]
  removeArticleEntries?: VocabDeltaEntryKey[]
  sentenceTexts?: Record<string, string>
  removeSentenceTexts?: string[]
  tombstones?: VocabTombstone[]
  removeTombstones?: string[]
}

const KNOWN_TOP_KEYS = new Set([
  'schemaVersion',
  'items',
  'articleEntries',
  'sentenceTexts',
  'tombstones',
])

function own(lib: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(lib, key) && (lib as Record<string, unknown>)[key] !== undefined
}

function sameJsonSlow(a: unknown, b: unknown): boolean {
  try {
    return JSON.stringify(a) === JSON.stringify(b)
  } catch {
    return false
  }
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false
  const proto = Object.getPrototypeOf(v)
  return proto === Object.prototype || proto === null
}

function jsonKeysOf(value: Record<string, unknown>): string[] {
  return Object.keys(value).filter((key) => {
    const v = value[key]
    return v !== undefined && typeof v !== 'function' && typeof v !== 'symbol'
  })
}

/**
 * JSON 语义的深比较，避免对未变化的大对象反复 `JSON.stringify` 两次。
 * 只走普通对象 / 数组 / 正常标量；遇到 Date、undefined 元素、toJSON、非有限数等边界
 * 退回 `JSON.stringify`，保证与旧口径一致（循环引用仍按旧行为返回 false）。
 */
function jsonEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (a === null || b === null) return false
  const ta = typeof a
  const tb = typeof b
  if (ta === 'string' || ta === 'boolean') return a === b
  if (ta === 'number' && tb === 'number' && Number.isFinite(a) && Number.isFinite(b)) return a === b
  if (ta !== 'object' || tb !== 'object') return sameJsonSlow(a, b)
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) {
      if (!(i in a) || !(i in b)) return sameJsonSlow(a, b)
      const va = a[i]
      const vb = b[i]
      if (va === undefined || vb === undefined) return sameJsonSlow(a, b)
      if (!jsonEqual(va, vb)) return false
    }
    return true
  }
  if (!isPlainObject(a) || !isPlainObject(b)) return sameJsonSlow(a, b)
  if (typeof a.toJSON === 'function' || typeof b.toJSON === 'function') return sameJsonSlow(a, b)
  const ak = jsonKeysOf(a)
  const bk = jsonKeysOf(b)
  if (ak.length !== bk.length) return false
  for (const key of ak) {
    if (!Object.prototype.hasOwnProperty.call(b, key)) return false
    if (!jsonEqual(a[key], b[key])) return false
  }
  return true
}

function sameJson(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  try {
    return jsonEqual(a, b)
  } catch {
    return false
  }
}

function hasUnknownTopKeys(lib: VocabLibrary): boolean {
  for (const key of Object.keys(lib)) {
    if (!KNOWN_TOP_KEYS.has(key)) return true
  }
  return false
}

function itemIdOf(item: VocabItem): string | null {
  const id = (item as { id?: unknown } | null)?.id
  return typeof id === 'string' && id ? id : null
}

function entryKeyOf(entry: ArticleVocabEntry): string | null {
  const articleId = (entry as { articleId?: unknown } | null)?.articleId
  const lemma = (entry as { lemma?: unknown } | null)?.lemma
  return typeof articleId === 'string' && articleId && typeof lemma === 'string' && lemma
    ? `${articleId}\u0000${lemma}`
    : null
}

function tombKeyOf(tomb: VocabTombstone): string | null {
  const key = (tomb as { key?: unknown } | null)?.key
  return typeof key === 'string' && key ? key : null
}

/**
 * 可选变更提示（给「从旧库不可变地派生新库」的调用方用）：
 * 数组 key 不在对应集合里时跳过深比较，直接视为未变化；集合里的 key 仍会逐字段比较。
 * 不传提示 = 与旧行为完全一致，所有保留条目都做深比较。
 */
export interface VocabDiffHints {
  changedItemIds?: ReadonlySet<string>
  /** `${articleId}\u0000${lemma}` */
  changedEntryKeys?: ReadonlySet<string>
  changedTombstoneKeys?: ReadonlySet<string>
}

interface OrderedDiff<T> {
  upserts: T[]
  removes: string[]
}

/**
 * 比较两个按主键有序的数组：要求「保留项相对顺序不变 + 新增项全部追加在末尾」。
 * 不满足（重排 / 重复 key / 缺 key）返回 null。
 */
function diffOrdered<T>(
  prev: readonly T[],
  next: readonly T[],
  keyOf: (item: T) => string | null,
  changedKeys?: ReadonlySet<string>,
): OrderedDiff<T> | null {
  const prevKeys = new Map<string, T>()
  const prevOrder: string[] = []
  for (const item of prev) {
    const key = keyOf(item)
    if (!key || prevKeys.has(key)) return null
    prevKeys.set(key, item)
    prevOrder.push(key)
  }
  const nextKeys = new Set<string>()
  const nextOrder: string[] = []
  for (const item of next) {
    const key = keyOf(item)
    if (!key || nextKeys.has(key)) return null
    nextKeys.add(key)
    nextOrder.push(key)
  }
  const expected: string[] = []
  for (const key of prevOrder) if (nextKeys.has(key)) expected.push(key)
  for (const key of nextOrder) if (!prevKeys.has(key)) expected.push(key)
  if (expected.length !== nextOrder.length || expected.some((key, i) => key !== nextOrder[i])) {
    return null
  }

  const removes: string[] = []
  for (const key of prevOrder) if (!nextKeys.has(key)) removes.push(key)

  const upserts: T[] = []
  for (const item of next) {
    const key = keyOf(item) as string
    const before = prevKeys.get(key)
    if (before === undefined) upserts.push(item)
    else if (changedKeys && !changedKeys.has(key)) continue
    else if (before !== item && !sameJson(before, item)) upserts.push(item)
  }
  return { upserts, removes }
}

/**
 * 生成 delta。返回 null 表示不适合增量（调用方走整库 PUT）：
 * 顶层结构/可选字段 presence 变化、含未知顶层字段、条目缺 id、顺序重排、重复 key 等。
 */
export function diffVocabLibraries(
  prev: VocabLibrary,
  next: VocabLibrary,
  hints?: VocabDiffHints,
): VocabDelta | null {
  if (hasUnknownTopKeys(prev) || hasUnknownTopKeys(next)) return null
  if (!sameJson(prev.schemaVersion, next.schemaVersion)) return null

  const optionalKeys = ['articleEntries', 'sentenceTexts', 'tombstones'] as const
  for (const key of optionalKeys) {
    if (own(prev, key) !== own(next, key)) return null
  }

  const itemDiff = diffOrdered(prev.items, next.items, itemIdOf, hints?.changedItemIds)
  if (!itemDiff) return null
  // 空 id 的旧数据无法按主键对位；直接回退整库。
  if (prev.items.some((it) => itemIdOf(it) === null) || next.items.some((it) => itemIdOf(it) === null)) {
    return null
  }

  const delta: VocabDelta = {
    upserts: itemDiff.upserts,
    removes: itemDiff.removes,
  }

  if (own(next, 'articleEntries')) {
    if (!Array.isArray(prev.articleEntries) || !Array.isArray(next.articleEntries)) return null
    const entryDiff = diffOrdered(
      prev.articleEntries,
      next.articleEntries,
      entryKeyOf,
      hints?.changedEntryKeys,
    )
    if (!entryDiff) return null
    const entryByKey = new Map<string, ArticleVocabEntry>()
    for (const entry of prev.articleEntries) {
      const key = entryKeyOf(entry)
      if (key) entryByKey.set(key, entry)
    }
    if (entryDiff.upserts.length) delta.articleEntries = entryDiff.upserts
    if (entryDiff.removes.length) {
      delta.removeArticleEntries = entryDiff.removes.map((key) => {
        const entry = entryByKey.get(key)
        return { articleId: entry?.articleId ?? '', lemma: entry?.lemma ?? '' }
      })
    }
  }

  if (own(next, 'sentenceTexts')) {
    const p = prev.sentenceTexts
    const n = next.sentenceTexts
    if (!p || !n || typeof p !== 'object' || Array.isArray(p) || typeof n !== 'object' || Array.isArray(n)) {
      return null
    }
    const upserts: Record<string, string> = {}
    const removes: string[] = []
    for (const [key, value] of Object.entries(p)) {
      if (typeof value !== 'string') return null
      if (!Object.prototype.hasOwnProperty.call(n, key)) removes.push(key)
    }
    for (const [key, value] of Object.entries(n)) {
      if (typeof value !== 'string') return null
      if (!Object.prototype.hasOwnProperty.call(p, key) || p[key] !== value) upserts[key] = value
    }
    if (Object.keys(upserts).length) delta.sentenceTexts = upserts
    if (removes.length) delta.removeSentenceTexts = removes
  }

  if (own(next, 'tombstones')) {
    if (!Array.isArray(prev.tombstones) || !Array.isArray(next.tombstones)) return null
    const tombDiff = diffOrdered(
      prev.tombstones,
      next.tombstones,
      tombKeyOf,
      hints?.changedTombstoneKeys,
    )
    if (!tombDiff) return null
    if (tombDiff.upserts.length) delta.tombstones = tombDiff.upserts
    if (tombDiff.removes.length) delta.removeTombstones = tombDiff.removes
  }

  return delta
}

/** delta 里的操作数（用于估算请求体大小 / 决定是否回退整库）。 */
export function countVocabDeltaChanges(delta: VocabDelta): number {
  return (
    delta.upserts.length +
    delta.removes.length +
    (delta.articleEntries?.length ?? 0) +
    (delta.removeArticleEntries?.length ?? 0) +
    Object.keys(delta.sentenceTexts ?? {}).length +
    (delta.removeSentenceTexts?.length ?? 0) +
    (delta.tombstones?.length ?? 0) +
    (delta.removeTombstones?.length ?? 0)
  )
}

/** 单次增量阈值：改动太大（导入 / 批量重写）直接走整库 PUT，避免一次发几 MB 的 delta。 */
export const VOCAB_DELTA_MAX_ITEMS = 200
export const VOCAB_DELTA_MAX_CHANGES = 500

export function shouldSendVocabDelta(delta: VocabDelta, prevItemCount: number): boolean {
  const itemChanges = delta.upserts.length + delta.removes.length
  if (itemChanges > VOCAB_DELTA_MAX_ITEMS) return false
  if (countVocabDeltaChanges(delta) > VOCAB_DELTA_MAX_CHANGES) return false
  // 大词库整体替换（例如本机旧镜像冲突合并）也回退，别让「增量」变成半库 upsert。
  if (prevItemCount > 100 && itemChanges > Math.ceil(prevItemCount * 0.5)) return false
  return true
}

/**
 * 把 delta 应用到一个 hydrated 词库（本机 op log 回放 / 测试用）。
 * 形状由调用方保证；遇到无法对位的坏数据抛错，由 Idb vocaRepo 回放处按条忽略。
 */
export function applyVocabDelta(library: VocabLibrary, delta: VocabDelta): VocabLibrary {
  const removeIds = new Set(Array.isArray(delta.removes) ? delta.removes : [])
  const items = (Array.isArray(library.items) ? library.items : []).filter((it) => {
    const id = itemIdOf(it)
    return id !== null && !removeIds.has(id)
  })
  if (Array.isArray(delta.upserts) && delta.upserts.length) {
    const index = new Map<string, number>()
    items.forEach((it, i) => {
      const id = itemIdOf(it)
      if (id) index.set(id, i)
    })
    for (const upsert of delta.upserts) {
      const id = itemIdOf(upsert)
      if (!id) throw new Error('词库增量 upsert 缺少 id')
      const at = index.get(id)
      if (at === undefined) {
        index.set(id, items.length)
        items.push(upsert)
      } else {
        items[at] = upsert
      }
    }
  }
  const next: VocabLibrary = { ...library, items }

  if (
    (Array.isArray(delta.articleEntries) && delta.articleEntries.length) ||
    (Array.isArray(delta.removeArticleEntries) && delta.removeArticleEntries.length)
  ) {
    const removeKeys = new Set(
      (delta.removeArticleEntries ?? []).map((k) => `${k.articleId}\u0000${k.lemma}`),
    )
    const entries = (library.articleEntries ?? []).filter((entry) => {
      const key = entryKeyOf(entry)
      return key !== null && !removeKeys.has(key)
    })
    if (Array.isArray(delta.articleEntries)) {
      const index = new Map<string, number>()
      entries.forEach((entry, i) => {
        const key = entryKeyOf(entry)
        if (key) index.set(key, i)
      })
      for (const entry of delta.articleEntries) {
        const key = entryKeyOf(entry)
        if (!key) throw new Error('词库增量篇条目缺少 articleId/lemma')
        const at = index.get(key)
        if (at === undefined) {
          index.set(key, entries.length)
          entries.push(entry)
        } else {
          entries[at] = entry
        }
      }
    }
    next.articleEntries = entries
  }

  const hasSentenceChanges =
    (delta.sentenceTexts && Object.keys(delta.sentenceTexts).length > 0) ||
    (Array.isArray(delta.removeSentenceTexts) && delta.removeSentenceTexts.length > 0)
  if (hasSentenceChanges) {
    const texts: Record<string, string> = { ...(library.sentenceTexts ?? {}) }
    for (const key of delta.removeSentenceTexts ?? []) delete texts[key]
    for (const [key, value] of Object.entries(delta.sentenceTexts ?? {})) {
      if (typeof value !== 'string') throw new Error('词库增量 sentenceTexts 值不是字符串')
      texts[key] = value
    }
    next.sentenceTexts = texts
  }

  if (
    (Array.isArray(delta.tombstones) && delta.tombstones.length) ||
    (Array.isArray(delta.removeTombstones) && delta.removeTombstones.length)
  ) {
    const removeKeys = new Set(delta.removeTombstones ?? [])
    const tombstones = (library.tombstones ?? []).filter((tomb) => {
      const key = tombKeyOf(tomb)
      return key !== null && !removeKeys.has(key)
    })
    if (Array.isArray(delta.tombstones)) {
      const index = new Map<string, number>()
      tombstones.forEach((tomb, i) => {
        const key = tombKeyOf(tomb)
        if (key) index.set(key, i)
      })
      for (const tomb of delta.tombstones) {
        const key = tombKeyOf(tomb)
        if (!key) throw new Error('词库增量墓碑缺少 key')
        const at = index.get(key)
        if (at === undefined) {
          index.set(key, tombstones.length)
          tombstones.push(tomb)
        } else {
          tombstones[at] = tomb
        }
      }
    }
    next.tombstones = tombstones
  }

  return next
}
