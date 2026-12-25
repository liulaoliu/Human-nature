import type { DatabaseSync } from 'node:sqlite'
import { gunzipSync } from 'node:zlib'
import { nowIso } from './sqliteUtil.ts'
import { isRecord, asRecord } from './types/guards.ts'
import { applyVocabProjectionDelta } from './sqliteVocab.ts'
export { VOCAB_DELTA_FIELDS } from './vocabDeltaProtocol.ts'

/**
 * 词库规范化主存（schema v18）。
 *
 * 旧版 `vocab(id=1, payload)` 把整份词库存成一行 24MB JSON，每次评分都要
 * stringify + gzip + 解压 parse 上一版。现在拆成按 item / 篇条目 / 句子文本 /
 * 墓碑四张表 + `vocab_meta`，`GET /vocab` 仍按原形状组装完整词库。
 *
 * 所有写入都要放在调用方的事务里；本模块只管表操作，不碰快照和 gzip。
 */

export class VocabConflictError extends Error {
  code = 'VOCAB_CONFLICT'
  readonly updatedAt: string
  readonly count: number

  constructor(updatedAt: string, count: number) {
    super(`词库已被其它页面或设备改过（服务器版本 ${updatedAt}，${count} 条）`)
    this.name = 'VocabConflictError'
    this.updatedAt = updatedAt
    this.count = count
  }
}

export interface VocabStoredMeta {
  updatedAt: string
  count: number
}

interface VocabMetaRow {
  updatedAt: string
  count: number
  topPayload: string
  contentHash: string
  hasArticleEntries: boolean
  hasSentenceTexts: boolean
  hasTombstones: boolean
}

const ENTRY_SEP = '\u0000'
const entryKeyOf = (articleId: string, lemma: string): string => `${articleId}${ENTRY_SEP}${lemma}`

function assertVocabLibrary(lib: unknown): asserts lib is Record<string, unknown> & { items: unknown[] } {
  if (!lib || typeof lib !== 'object' || !Array.isArray((lib as { items?: unknown }).items)) {
    throw new Error('词库格式不对：缺少 items 数组')
  }
}

function readMetaRow(db: DatabaseSync): VocabMetaRow | null {
  const row = db
    .prepare(
      `SELECT updated_at, item_count, top_payload, content_hash,
              has_article_entries, has_sentence_texts, has_tombstones
       FROM vocab_meta WHERE id = 1`,
    )
    .get()
  if (!row) return null
  return {
    updatedAt: String(row.updated_at),
    count: Number(row.item_count),
    topPayload: String(row.top_payload ?? '{}'),
    contentHash: String(row.content_hash ?? ''),
    hasArticleEntries: Number(row.has_article_entries) === 1,
    hasSentenceTexts: Number(row.has_sentence_texts) === 1,
    hasTombstones: Number(row.has_tombstones) === 1,
  }
}

export function readVocabStoredMeta(db: DatabaseSync): VocabStoredMeta | null {
  const meta = readMetaRow(db)
  return meta ? { updatedAt: meta.updatedAt, count: meta.count } : null
}

/** 上一次整库 PUT 的原文哈希；delta 写入后清空（内容已变）。 */
export function readVocabContentHash(db: DatabaseSync): string {
  return readMetaRow(db)?.contentHash ?? ''
}

export function hasVocabStorage(db: DatabaseSync): boolean {
  return readMetaRow(db) !== null
}

/** 版本号必须严格递增：同一毫秒连续保存也不能给出相同令牌。 */
export function nextVocabUpdatedAt(db: DatabaseSync): string {
  const prev = readMetaRow(db)?.updatedAt ?? ''
  const now = nowIso()
  if (!prev) return now
  const prevMs = Date.parse(prev)
  if (!Number.isFinite(prevMs) || now > prev) return now
  return new Date(prevMs + 1).toISOString()
}

function writeMeta(
  db: DatabaseSync,
  data: {
    updatedAt: string
    count: number
    topPayload: string
    contentHash?: string
    hasArticleEntries: boolean
    hasSentenceTexts: boolean
    hasTombstones: boolean
  },
): void {
  db.prepare(
    `INSERT OR REPLACE INTO vocab_meta
      (id, updated_at, item_count, top_payload, content_hash,
       has_article_entries, has_sentence_texts, has_tombstones)
     VALUES (1, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    data.updatedAt,
    data.count,
    data.topPayload,
    data.contentHash ?? '',
    data.hasArticleEntries ? 1 : 0,
    data.hasSentenceTexts ? 1 : 0,
    data.hasTombstones ? 1 : 0,
  )
}

export function clearVocabStorage(db: DatabaseSync): void {
  db.prepare('DELETE FROM vocab_meta WHERE id = 1').run()
  db.prepare('DELETE FROM vocab_items').run()
  db.prepare('DELETE FROM vocab_article_entries').run()
  db.prepare('DELETE FROM vocab_sentence_texts').run()
  db.prepare('DELETE FROM vocab_tombstones').run()
}

/**
 * 整库写入（PUT /vocab、迁移、恢复兜底）。
 * 调用方负责放在事务里；`updatedAt` 不传则生成新的严格递增令牌。
 */
export function writeVocabLibraryNormalized(
  db: DatabaseSync,
  lib: unknown,
  opts: { updatedAt?: string; count?: number; contentHash?: string } = {},
): VocabStoredMeta {
  assertVocabLibrary(lib)
  const items = lib.items
  const hasArticleEntries = Array.isArray(lib.articleEntries)
  const hasSentenceTexts = isRecord(lib.sentenceTexts) && !Array.isArray(lib.sentenceTexts)
  const hasTombstones = Array.isArray(lib.tombstones)
  const top: Record<string, unknown> = { ...lib }
  delete top.items
  delete top.articleEntries
  delete top.sentenceTexts
  delete top.tombstones
  const at = opts.updatedAt ?? nextVocabUpdatedAt(db)
  const count = opts.count ?? items.length

  clearVocabStorage(db)
  const insertItem = db.prepare('INSERT INTO vocab_items (id, ordinal, payload) VALUES (?, ?, ?)')
  items.forEach((it, ordinal) => {
    const rec = isRecord(it) ? it : null
    const rawId = rec && typeof rec.id === 'string' && rec.id ? rec.id : null
    const id = rawId ?? `__missing_id__:${ordinal}`
    insertItem.run(id, ordinal, JSON.stringify(it ?? null))
  })
  if (hasArticleEntries) {
    const insertEntry = db.prepare(
      'INSERT OR REPLACE INTO vocab_article_entries (entry_key, article_id, lemma, ordinal, payload) VALUES (?, ?, ?, ?, ?)',
    )
    ;(lib.articleEntries as unknown[]).forEach((entry, ordinal) => {
      const rec = isRecord(entry) ? entry : null
      const articleId = typeof rec?.articleId === 'string' ? rec.articleId : ''
      const lemma = typeof rec?.lemma === 'string' ? rec.lemma : ''
      const key = articleId && lemma ? entryKeyOf(articleId, lemma) : `__missing_entry__:${ordinal}`
      insertEntry.run(key, articleId, lemma, ordinal, JSON.stringify(entry ?? null))
    })
  }
  if (hasSentenceTexts) {
    const insertText = db.prepare('INSERT OR REPLACE INTO vocab_sentence_texts (key, text) VALUES (?, ?)')
    for (const [key, value] of Object.entries(lib.sentenceTexts as Record<string, unknown>)) {
      if (typeof value === 'string') insertText.run(key, value)
    }
  }
  if (hasTombstones) {
    const insertTomb = db.prepare(
      'INSERT OR REPLACE INTO vocab_tombstones (key, ordinal, payload) VALUES (?, ?, ?)',
    )
    ;(lib.tombstones as unknown[]).forEach((tomb, ordinal) => {
      const rec = isRecord(tomb) ? tomb : null
      const key = typeof rec?.key === 'string' && rec.key ? rec.key : `__missing_tomb__:${ordinal}`
      insertTomb.run(key, ordinal, JSON.stringify(tomb ?? null))
    })
  }
  writeMeta(db, {
    updatedAt: at,
    count,
    topPayload: JSON.stringify(top),
    contentHash: opts.contentHash,
    hasArticleEntries,
    hasSentenceTexts,
    hasTombstones,
  })
  return { updatedAt: at, count }
}

/** 从规范化表组装完整词库；没有词库时返回 null。 */
export function readVocabLibrary(db: DatabaseSync): unknown {
  const meta = readMetaRow(db)
  if (!meta) return null
  let top: Record<string, unknown> = {}
  try {
    const parsed = JSON.parse(meta.topPayload)
    if (isRecord(parsed)) top = parsed
  } catch {
    top = {}
  }
  const lib: Record<string, unknown> = { ...top }
  lib.items = db
    .prepare('SELECT payload FROM vocab_items ORDER BY ordinal ASC')
    .all()
    .map((r) => JSON.parse(String(r.payload)))
  if (meta.hasArticleEntries) {
    lib.articleEntries = db
      .prepare('SELECT payload FROM vocab_article_entries ORDER BY ordinal ASC')
      .all()
      .map((r) => JSON.parse(String(r.payload)))
  }
  if (meta.hasSentenceTexts) {
    const texts: Record<string, string> = {}
    for (const r of db.prepare('SELECT key, text FROM vocab_sentence_texts').all()) {
      texts[String(r.key)] = String(r.text)
    }
    lib.sentenceTexts = texts
  }
  if (meta.hasTombstones) {
    lib.tombstones = db
      .prepare('SELECT payload FROM vocab_tombstones ORDER BY ordinal ASC')
      .all()
      .map((r) => JSON.parse(String(r.payload)))
  }
  return lib
}

/**
 * v17 及以前的 `vocab.payload` 在旧代码里可能是明文 TEXT，也可能是 gzip BLOB
 * （`sqliteStore` 曾统一改成压缩存储）。迁移时两者都要能读。
 */
function unpackLegacyVocabPayload(value: unknown): string {
  if (typeof value === 'string') return value
  if (value instanceof Uint8Array) return gunzipSync(Buffer.from(value)).toString('utf8')
  return String(value)
}

/** v17 旧 `vocab` 行 → v18 规范化表（迁移时调用；保留旧 updated_at 令牌）。 */
export function migrateLegacyVocabToNormalized(db: DatabaseSync): number {
  const row = db.prepare('SELECT payload, item_count, updated_at FROM vocab WHERE id = 1').get()
  if (!row) return 0
  let raw: string
  try {
    raw = unpackLegacyVocabPayload(row.payload)
  } catch (e) {
    throw new Error(`迁移词库失败：旧 payload 解压失败（${e instanceof Error ? e.message : String(e)}）`)
  }
  let lib: unknown
  try {
    lib = JSON.parse(raw)
  } catch (e) {
    throw new Error(`迁移词库失败：旧 payload 不是合法 JSON（${e instanceof Error ? e.message : String(e)}）`)
  }
  writeVocabLibraryNormalized(db, lib, {
    updatedAt: String(row.updated_at),
    count: Number(row.item_count),
  })
  return 1
}

// ---------------------------------------------------------------------------
// delta 校验与应用
// ---------------------------------------------------------------------------

export interface ParsedVocabDelta {
  upserts: Record<string, unknown>[]
  removes: string[]
  articleEntries: Record<string, unknown>[]
  removeArticleEntries: Array<{ articleId: string; lemma: string }>
  sentenceTexts: Record<string, string>
  removeSentenceTexts: string[]
  tombstones: Record<string, unknown>[]
  removeTombstones: string[]
}

function requireRecordArray(value: unknown, field: string): Record<string, unknown>[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw new Error(`词库增量格式不对：${field} 必须是数组`)
  return value.map((item, i) => {
    if (!isRecord(item)) throw new Error(`词库增量格式不对：${field}[${i}] 必须是对象`)
    return item
  })
}

function requireStringArray(value: unknown, field: string): string[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw new Error(`词库增量格式不对：${field} 必须是数组`)
  return value.map((item, i) => {
    if (typeof item !== 'string' || !item) throw new Error(`词库增量格式不对：${field}[${i}] 必须是非空字符串`)
    return item
  })
}

function requireEntryKeyArray(value: unknown, field: string): Array<{ articleId: string; lemma: string }> {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw new Error(`词库增量格式不对：${field} 必须是数组`)
  return value.map((item, i) => {
    const rec = asRecord(item)
    const articleId = rec?.articleId
    const lemma = rec?.lemma
    if (typeof articleId !== 'string' || !articleId || typeof lemma !== 'string' || !lemma) {
      throw new Error(`词库增量格式不对：${field}[${i}] 需要 articleId/lemma`)
    }
    return { articleId, lemma }
  })
}

/** 外部请求体（PATCH /vocab/delta）的运行时守卫。 */
export function parseVocabDelta(input: unknown): ParsedVocabDelta {
  const rec = asRecord(input)
  if (!rec) throw new Error('词库增量格式不对：请求体必须是对象')

  const upserts = requireRecordArray(rec.upserts, 'upserts')
  for (const [i, it] of upserts.entries()) {
    if (typeof it.id !== 'string' || !it.id) {
      throw new Error(`词库增量格式不对：upserts[${i}].id 必须是非空字符串`)
    }
  }
  const removes = requireStringArray(rec.removes, 'removes')
  const articleEntries = requireRecordArray(rec.articleEntries, 'articleEntries')
  for (const [i, entry] of articleEntries.entries()) {
    if (typeof entry.articleId !== 'string' || !entry.articleId || typeof entry.lemma !== 'string' || !entry.lemma) {
      throw new Error(`词库增量格式不对：articleEntries[${i}] 需要 articleId/lemma`)
    }
  }
  const removeArticleEntries = requireEntryKeyArray(rec.removeArticleEntries, 'removeArticleEntries')
  const sentenceTexts: Record<string, string> = {}
  if (rec.sentenceTexts !== undefined) {
    const st = asRecord(rec.sentenceTexts)
    if (!st || Array.isArray(rec.sentenceTexts)) {
      throw new Error('词库增量格式不对：sentenceTexts 必须是键值对象')
    }
    for (const [key, value] of Object.entries(st)) {
      if (typeof value !== 'string') {
        throw new Error(`词库增量格式不对：sentenceTexts.${key} 必须是字符串`)
      }
      sentenceTexts[key] = value
    }
  }
  const removeSentenceTexts = requireStringArray(rec.removeSentenceTexts, 'removeSentenceTexts')
  const tombstones = requireRecordArray(rec.tombstones, 'tombstones')
  for (const [i, tomb] of tombstones.entries()) {
    if (typeof tomb.key !== 'string' || !tomb.key) {
      throw new Error(`词库增量格式不对：tombstones[${i}].key 必须是非空字符串`)
    }
  }
  const removeTombstones = requireStringArray(rec.removeTombstones, 'removeTombstones')

  return {
    upserts,
    removes,
    articleEntries,
    removeArticleEntries,
    sentenceTexts,
    removeSentenceTexts,
    tombstones,
    removeTombstones,
  }
}

export function isEmptyDelta(delta: ParsedVocabDelta): boolean {
  return (
    !delta.upserts.length &&
    !delta.removes.length &&
    !delta.articleEntries.length &&
    !delta.removeArticleEntries.length &&
    !Object.keys(delta.sentenceTexts).length &&
    !delta.removeSentenceTexts.length &&
    !delta.tombstones.length &&
    !delta.removeTombstones.length
  )
}

/**
 * 把 delta 应用到规范化表 + 只更新变化词条的投影。
 * 必须在事务里调用；调用前必须已校验 baseUpdatedAt 且存在 vocab_meta。
 */
export function applyVocabDelta(
  db: DatabaseSync,
  delta: ParsedVocabDelta,
  updatedAt: string,
): VocabStoredMeta {
  // items：先删除，再 upsert（同 id 同时出现时 upsert 胜出）
  const delItem = db.prepare('DELETE FROM vocab_items WHERE id = ?')
  for (const id of delta.removes) delItem.run(id)
  let nextItemOrdinal = Number(
    db.prepare('SELECT COALESCE(MAX(ordinal), -1) + 1 AS next FROM vocab_items').get()?.next ?? 0,
  )
  const getItemOrdinal = db.prepare('SELECT ordinal FROM vocab_items WHERE id = ?')
  const updItem = db.prepare('UPDATE vocab_items SET payload = ? WHERE id = ?')
  const insItem = db.prepare('INSERT INTO vocab_items (id, ordinal, payload) VALUES (?, ?, ?)')
  for (const item of delta.upserts) {
    const id = String(item.id)
    const payload = JSON.stringify(item)
    const existing = getItemOrdinal.get(id)
    if (existing) updItem.run(payload, id)
    else {
      insItem.run(id, nextItemOrdinal, payload)
      nextItemOrdinal++
    }
  }

  // articleEntries：按 (articleId, lemma) 唯一
  const delEntry = db.prepare('DELETE FROM vocab_article_entries WHERE entry_key = ?')
  for (const e of delta.removeArticleEntries) delEntry.run(entryKeyOf(e.articleId, e.lemma))
  let nextEntryOrdinal = Number(
    db.prepare('SELECT COALESCE(MAX(ordinal), -1) + 1 AS next FROM vocab_article_entries').get()?.next ?? 0,
  )
  const getEntryOrdinal = db.prepare('SELECT ordinal FROM vocab_article_entries WHERE entry_key = ?')
  const updEntry = db.prepare(
    'UPDATE vocab_article_entries SET payload = ? WHERE entry_key = ?',
  )
  const insEntry = db.prepare(
    'INSERT INTO vocab_article_entries (entry_key, article_id, lemma, ordinal, payload) VALUES (?, ?, ?, ?, ?)',
  )
  for (const entry of delta.articleEntries) {
    const articleId = String(entry.articleId)
    const lemma = String(entry.lemma)
    const key = entryKeyOf(articleId, lemma)
    const payload = JSON.stringify(entry)
    const existing = getEntryOrdinal.get(key)
    if (existing) updEntry.run(payload, key)
    else {
      insEntry.run(key, articleId, lemma, nextEntryOrdinal, payload)
      nextEntryOrdinal++
    }
  }

  // 共享句子文本
  const delText = db.prepare('DELETE FROM vocab_sentence_texts WHERE key = ?')
  for (const key of delta.removeSentenceTexts) delText.run(key)
  const putText = db.prepare('INSERT OR REPLACE INTO vocab_sentence_texts (key, text) VALUES (?, ?)')
  for (const [key, value] of Object.entries(delta.sentenceTexts)) putText.run(key, value)

  // 墓碑
  const delTomb = db.prepare('DELETE FROM vocab_tombstones WHERE key = ?')
  for (const key of delta.removeTombstones) delTomb.run(key)
  let nextTombOrdinal = Number(
    db.prepare('SELECT COALESCE(MAX(ordinal), -1) + 1 AS next FROM vocab_tombstones').get()?.next ?? 0,
  )
  const getTombOrdinal = db.prepare('SELECT ordinal FROM vocab_tombstones WHERE key = ?')
  const updTomb = db.prepare('UPDATE vocab_tombstones SET payload = ? WHERE key = ?')
  const insTomb = db.prepare('INSERT INTO vocab_tombstones (key, ordinal, payload) VALUES (?, ?, ?)')
  for (const tomb of delta.tombstones) {
    const key = String(tomb.key)
    const payload = JSON.stringify(tomb)
    const existing = getTombOrdinal.get(key)
    if (existing) updTomb.run(payload, key)
    else {
      insTomb.run(key, nextTombOrdinal, payload)
      nextTombOrdinal++
    }
  }

  const meta = readMetaRow(db)
  if (!meta) throw new Error('词库增量写入失败：缺少 vocab_meta')
  const count = Number(db.prepare('SELECT COUNT(*) AS n FROM vocab_items').get()?.n ?? 0)
  writeMeta(db, {
    updatedAt,
    count,
    topPayload: meta.topPayload,
    contentHash: '',
    hasArticleEntries:
      meta.hasArticleEntries ||
      delta.articleEntries.length > 0 ||
      delta.removeArticleEntries.length > 0,
    hasSentenceTexts:
      meta.hasSentenceTexts ||
      Object.keys(delta.sentenceTexts).length > 0 ||
      delta.removeSentenceTexts.length > 0,
    hasTombstones:
      meta.hasTombstones || delta.tombstones.length > 0 || delta.removeTombstones.length > 0,
  })

  // 派生投影只动变化的词条（删除不存在的 id 无害）
  applyVocabProjectionDelta(db, delta.upserts, delta.removes)
  return { updatedAt, count }
}
