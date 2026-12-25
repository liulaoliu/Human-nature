import type { VocabRepoPort, VocabSnapshot } from '../core/ports'
import type { VocabLibrary } from '../types/document'
import { createLibrary } from '../core/vocab'
import { compactSentenceTexts, hydrateSentenceTexts } from '../core/vocab/sentenceTexts'
import { guardVocabLibrary } from '../core/libraryValidate'
import { applyVocabDelta, type VocabDelta } from '../core/vocab/delta'

const DB_NAME = 'shadowing-vocab'
/**
 * v1 只建了 `library`，`snapshots` 从来不存在；v2 补建；v3 补 `meta`（未同步标记）；
 * v4 再补 `oplog`（增量镜像日志：每次评分只追加一条小记录 + 基础 Blob 重放）。
 * 升级必须在 `onupgradeneeded` 里把**所有** store 建齐，不能等到写入时再建。
 */
const DB_VERSION = 4
const STORE = 'library'
const KEY = 'library'
/** 历史快照库（同一 IndexedDB 里另开一个 store：记录单条几 MB 也能接受） */
const SNAP_STORE = 'snapshots'
/** 元数据：只放“本机有未同步改动” / 对齐的服务端版本这类小标记，不跟词库正文混在一起 */
const META_STORE = 'meta'
const DIRTY_KEY = 'vocab:dirty'
const REV_KEY = 'vocab:server-rev'
/** 增量镜像日志：基础 Blob + 逐条 delta，读时按 key 顺序重放 */
const OPLOG_STORE = 'oplog'
/** 保留最近多少版（外加「历史最大的一版」永远不淘汰） */
const SNAP_KEEP = 5
/**
 * 自动保存留快照的最小间隔：评分/自动补全会连续触发保存，
 * 每次落一版 26MB 快照会让 IndexedDB 双倍写入（见审查 R-5）。
 * 首版必留，之后每 10 分钟至多一版；整库导入/导出仍会触发 saveSerialized。
 */
export const SNAP_MIN_INTERVAL_MS = 10 * 60 * 1000
/**
 * 本机镜像格式标记。旧版本前端只认识裸词库对象 / 裸 Blob；
 * 新版写带标记的包装记录，至少能让未知格式显式报错，并给排查/迁移留出版本位。
 * 回滚旧前端前先把本机镜像导出或清理（见 docs/STORAGE.md）。
 */
export const MIRROR_FORMAT = 'vocab-blob-v1'

export type Clock = () => Date

function snapshotDue(lastKey: string | undefined, nowMs: number): boolean {
  if (!lastKey) return true
  const lastMs = Date.parse(lastKey.slice(0, 24))
  if (!Number.isFinite(lastMs)) return true
  // 时钟回拨时也允许留一版，避免“永远差不到 10 分钟”
  return nowMs < lastMs || nowMs - lastMs >= SNAP_MIN_INTERVAL_MS
}

function unwrapSnapshot(stored: unknown): unknown {
  if (stored && typeof stored === 'object' && 'value' in stored && 'count' in stored) {
    return (stored as { value?: unknown }).value
  }
  return stored
}

/** 本机镜像可能是新格式（带格式标记的包装）或旧格式（整库 JSON Blob / 对象）。 */
function isBlobValue(value: unknown): value is Blob {
  return typeof Blob !== 'undefined' && value instanceof Blob
}

function unwrapMirrorValue(value: unknown): unknown {
  if (isBlobValue(value)) return value
  if (!value || typeof value !== 'object') return value
  const rec = value as { format?: unknown; value?: unknown; payload?: unknown }
  if (rec.format !== undefined) {
    if (rec.format !== MIRROR_FORMAT) {
      throw new Error(`不支持的本机词库镜像格式：${String(rec.format)}`)
    }
    if ('value' in rec) return rec.value
    if ('payload' in rec) return rec.payload
    throw new Error('本机词库镜像缺少 value')
  }
  // 更早的包装写法：{ payload: Blob }
  if (isBlobValue(rec.payload)) return rec.payload
  return value
}

function storedSnapshotCount(value: unknown): number {
  if (!value || typeof value !== 'object') return 0
  const o = value as { count?: unknown; items?: unknown }
  if (typeof o.count === 'number') return o.count
  return Array.isArray(o.items) ? o.items.length : 0
}

async function parseStoredLibrary(value: unknown): Promise<{ library: VocabLibrary; warnings: string[] }> {
  const inner = unwrapMirrorValue(value)
  let parsed: unknown = inner
  if (isBlobValue(inner)) parsed = JSON.parse(await inner.text())
  const guarded = guardVocabLibrary(parsed)
  return { library: hydrateSentenceTexts(guarded.library), warnings: guarded.warnings }
}

/**
 * 词库持久化（IndexedDB）。
 *
 * 整库当一个记录存：词条是百级、单条几 KB，读写一次就够，
 * 不需要按条建索引。用独立数据库，避免和录音库（`shadowing`）争版本号——
 * IndexedDB 同一个库只能用同一个版本打开，混用会直接 VersionError。
 */
export class IdbVocabRepo implements VocabRepoPort {
  private db: Promise<IDBDatabase> | null = null
  private pendingNotice: { message: string } | null = null

  constructor(
    private readonly dbName: string = DB_NAME,
    private readonly clock: Clock = () => new Date(),
  ) {}

  private now(): Date {
    return this.clock()
  }

  takeNotice(): { message: string; needsSave?: boolean } | null {
    const n = this.pendingNotice
    this.pendingNotice = null
    return n
  }

  private open(): Promise<IDBDatabase> {
    if (!this.db) {
      this.db = new Promise((resolve, reject) => {
        const req = indexedDB.open(this.dbName, DB_VERSION)
        req.onupgradeneeded = () => {
          const db = req.result
          if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE)
          if (!db.objectStoreNames.contains(SNAP_STORE)) db.createObjectStore(SNAP_STORE)
          if (!db.objectStoreNames.contains(META_STORE)) db.createObjectStore(META_STORE)
          if (!db.objectStoreNames.contains(OPLOG_STORE)) {
            db.createObjectStore(OPLOG_STORE, { autoIncrement: true })
          }
        }
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => {
          this.db = null
          reject(req.error)
        }
        // 另一个标签页还开着旧版本会卡在 blocked；不能让它永远 pending
        req.onblocked = () => {
          this.db = null
          reject(new Error('IndexedDB 升级被其它标签页占用，请关掉旧页面再试'))
        }
      })
    }
    return this.db
  }

  /**
   * 在指定 store 上跑一次请求。
   *
   * 写事务要等 `oncomplete` 才算落盘（request 的 success 早于事务提交）；
   * 只等 request 会在页面立刻关闭时丢掉最后一批快照。
   */
  private async run<T>(
    storeName: string,
    mode: IDBTransactionMode,
    fn: (store: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> {
    const db = await this.open()
    return new Promise<T>((resolve, reject) => {
      let t: IDBTransaction
      try {
        t = db.transaction(storeName, mode)
      } catch (e) {
        reject(e)
        return
      }
      let result: T
      const req = fn(t.objectStore(storeName))
      req.onsuccess = () => {
        result = req.result
        if (mode === 'readonly') resolve(result)
      }
      req.onerror = () => reject(req.error)
      t.onabort = () => reject(t.error ?? new Error('IndexedDB 事务中止'))
      if (mode !== 'readonly') {
        t.oncomplete = () => resolve(result)
      }
    })
  }

  private noteWarning(warnings: string[]): void {
    if (!warnings.length) return
    const sample = warnings.slice(0, 2).join('；')
    this.pendingNotice = {
      message: `本机词库镜像有 ${warnings.length} 处损坏已忽略（${sample}）`,
    }
  }

  async load(): Promise<VocabLibrary> {
    const value = await this.run<unknown>(STORE, 'readonly', (s) => s.get(KEY))
    if (value === undefined) {
      // 极端情况下只有 op log 没有基础镜像：不能把增量当整库，直接按空库走。
      try {
        const ops = await this.run<unknown[]>(OPLOG_STORE, 'readonly', (s) => s.getAll())
        if (ops.length > 0) this.noteWarning(['本机词库基础镜像缺失，增量日志未应用'])
      } catch {
        // 老库没有 oplog store 时忽略
      }
      return hydrateSentenceTexts(createLibrary())
    }
    const parsed = await parseStoredLibrary(value)
    const warnings = [...parsed.warnings]
    let library = parsed.library
    try {
      const ops = await this.run<unknown[]>(OPLOG_STORE, 'readonly', (s) => s.getAll())
      if (ops.length) {
        for (const op of ops) {
          try {
            const delta =
              op && typeof op === 'object' && 'delta' in op
                ? (op as { delta?: unknown }).delta
                : op
            library = applyVocabDelta(library, delta as VocabDelta)
          } catch {
            warnings.push('本机增量日志有一条损坏已忽略')
          }
        }
        library = hydrateSentenceTexts(library)
      }
    } catch {
      // 升级未完成 / 老库没有 oplog：只用基础 Blob
    }
    this.noteWarning(warnings)
    return library
  }

  async getServerRevision(): Promise<string | null> {
    try {
      const rev = await this.run<unknown>(META_STORE, 'readonly', (s) => s.get(REV_KEY))
      return typeof rev === 'string' && rev ? rev : null
    } catch {
      return null
    }
  }

  async setServerRevision(revision: string | null): Promise<void> {
    await this.run<unknown>(META_STORE, 'readwrite', (s) => {
      const req = revision ? s.put(revision, REV_KEY) : s.delete(REV_KEY)
      return req as IDBRequest<unknown>
    })
  }

  /** 写基础镜像并清空增量日志（整库保存 / 迁移完成时）。 */
  private async writeBase(
    value: unknown,
    meta: { count: number; serverRevision?: string | null; at: string },
  ): Promise<void> {
    const db = await this.open()
    await new Promise<void>((resolve, reject) => {
      let t: IDBTransaction
      try {
        t = db.transaction([STORE, OPLOG_STORE, META_STORE], 'readwrite')
      } catch (e) {
        reject(e)
        return
      }
      t.oncomplete = () => resolve()
      t.onerror = () => reject(t.error ?? new Error('IndexedDB 事务失败'))
      t.onabort = () => reject(t.error ?? new Error('IndexedDB 事务中止'))
      t.objectStore(STORE).put(
        { format: MIRROR_FORMAT, value, count: meta.count, at: meta.at },
        KEY,
      )
      t.objectStore(OPLOG_STORE).clear()
      if ('serverRevision' in meta) {
        const metaStore = t.objectStore(META_STORE)
        if (meta.serverRevision) metaStore.put(meta.serverRevision, REV_KEY)
        else metaStore.delete(REV_KEY)
      }
    })
  }

  /**
   * 追加一条增量镜像日志：服务端评分成功 / 离线保存都只写一条小记录，
   * 不再整库序列化 26MB。重放需要基础镜像存在（由整库保存或启动后台镜像保证）。
   */
  async appendLocalDelta(
    delta: VocabDelta,
    meta: { count: number; serverRevision?: string | null },
  ): Promise<void> {
    const base = await this.run<unknown>(STORE, 'readonly', (s) => s.get(KEY))
    if (base === undefined) throw new Error('本机词库基础镜像不存在，无法追加增量')
    const db = await this.open()
    await new Promise<void>((resolve, reject) => {
      let t: IDBTransaction
      try {
        t = db.transaction([OPLOG_STORE, META_STORE], 'readwrite')
      } catch (e) {
        reject(e)
        return
      }
      t.oncomplete = () => resolve()
      t.onerror = () => reject(t.error ?? new Error('IndexedDB 事务失败'))
      t.onabort = () => reject(t.error ?? new Error('IndexedDB 事务中止'))
      t.objectStore(OPLOG_STORE).add({ delta, count: meta.count })
      if ('serverRevision' in meta) {
        const metaStore = t.objectStore(META_STORE)
        if (meta.serverRevision) metaStore.put(meta.serverRevision, REV_KEY)
        else metaStore.delete(REV_KEY)
      }
    })
  }

  async markDirty(): Promise<void> {
    await this.run(META_STORE, 'readwrite', (s) => s.put(this.now().toISOString(), DIRTY_KEY))
  }

  async isDirty(): Promise<boolean> {
    try {
      return !!(await this.run<string | undefined>(META_STORE, 'readonly', (s) => s.get(DIRTY_KEY)))
    } catch {
      // 老库升级失败 / 隐私模式：宁可当没脏，也别因此拒绝读服务端
      return false
    }
  }

  async clearDirty(): Promise<void> {
    try {
      await this.run(META_STORE, 'readwrite', (s) => s.delete(DIRTY_KEY))
    } catch {
      // 清标记失败不影响主流程；下次保存成功会再清一次
    }
  }

  /** 往快照库追加一版，并按策略瘦身（留最近 N 版 + 历史最大的一版）。 */
  private async snapshotStored(value: unknown, at: string, count: number): Promise<void> {
    const db = await this.open()
    // 先看最近一版的时间：连续评分的每次保存不再双写整库快照（R-5）。
    let keys: string[] = []
    try {
      keys = await this.run<string[]>(SNAP_STORE, 'readonly', (s) => s.getAllKeys() as IDBRequest<string[]>)
    } catch {
      keys = []
    }
    const sortedBefore = [...keys].sort()
    const nowMs = Number.isFinite(Date.parse(at)) ? Date.parse(at) : this.now().getTime()
    if (!snapshotDue(sortedBefore.at(-1), nowMs)) return

    await this.run(SNAP_STORE, 'readwrite', (s) =>
      s.put({ format: MIRROR_FORMAT, value, count }, at),
    )
    const sorted = [...new Set([...sortedBefore, at])].sort()
    if (sorted.length <= SNAP_KEEP + 1) return
    // 找出「历史最大的一版」所在的 key，永不淘汰
    let largestKey: string | null = null
    let largest = -1
    for (const k of sorted) {
      const stored = await new Promise<unknown>((resolve) => {
        const t = db.transaction(SNAP_STORE, 'readonly')
        const req = t.objectStore(SNAP_STORE).get(k)
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => resolve(undefined)
      })
      const n = storedSnapshotCount(stored)
      if (n > largest) {
        largest = n
        largestKey = k
      }
    }
    const keep = new Set(sorted.slice(-SNAP_KEEP))
    if (largestKey) keep.add(largestKey)
    for (const k of sorted) {
      if (keep.has(k)) continue
      await new Promise<void>((resolve) => {
        const t = db.transaction(SNAP_STORE, 'readwrite')
        t.objectStore(SNAP_STORE).delete(k)
        t.oncomplete = () => resolve()
        t.onerror = () => resolve()
      })
    }
  }

  async listSnapshots(): Promise<VocabSnapshot[]> {
    const db = await this.open()
    const rows = await new Promise<{ at: string; count: number }[]>((resolve) => {
      let t: IDBTransaction
      try {
        t = db.transaction(SNAP_STORE, 'readonly')
      } catch {
        resolve([])
        return
      }
      const req = t.objectStore(SNAP_STORE).openCursor()
      const out: { at: string; count: number }[] = []
      req.onsuccess = () => {
        const c = req.result
        if (!c) return resolve(out)
        const stored = c.value as { count?: unknown; items?: unknown[]; value?: unknown }
        // 新格式 { value: 对象或 Blob, count }；旧格式直接是词库对象。
        const count = typeof stored?.count === 'number' ? stored.count : storedSnapshotCount(unwrapSnapshot(stored))
        out.push({ at: String(c.key), count })
        c.continue()
      }
      req.onerror = () => resolve(out)
      t.onabort = () => resolve(out)
    })
    return rows.sort((a, b) => b.at.localeCompare(a.at))
  }

  async loadSnapshot(at: string): Promise<VocabLibrary | null> {
    try {
      const stored = (await this.run<unknown>(SNAP_STORE, 'readonly', (s) => s.get(at))) ?? null
      if (!stored) return null
      return (await parseStoredLibrary(unwrapSnapshot(stored))).library
    } catch {
      return null
    }
  }

  async save(library: VocabLibrary): Promise<void> {
    const next = compactSentenceTexts(library)
    const at = this.now().toISOString()
    await this.writeBase(next, { count: next.items.length, at })
    // 再落一版历史快照（节流；失败不影响主流程）
    try {
      await this.snapshotStored(next, at, next.items.length)
    } catch {
      // 快照失败不挡主流程
    }
  }

  async saveSerialized(
    payload: Blob,
    meta: { count: number; serverRevision?: string | null },
  ): Promise<void> {
    const at = this.now().toISOString()
    await this.writeBase(payload, { ...meta, at })
    try {
      await this.snapshotStored(payload, at, meta.count)
    } catch {
      // 快照失败不挡主流程
    }
  }

  async clear(): Promise<void> {
    const db = await this.open()
    await new Promise<void>((resolve, reject) => {
      let t: IDBTransaction
      try {
        t = db.transaction([STORE, OPLOG_STORE, META_STORE], 'readwrite')
      } catch (e) {
        reject(e)
        return
      }
      t.oncomplete = () => resolve()
      t.onerror = () => reject(t.error ?? new Error('IndexedDB 事务失败'))
      t.onabort = () => reject(t.error ?? new Error('IndexedDB 事务中止'))
      t.objectStore(STORE).delete(KEY)
      t.objectStore(OPLOG_STORE).clear()
      const meta = t.objectStore(META_STORE)
      meta.delete(DIRTY_KEY)
      meta.delete(REV_KEY)
    })
  }
}

/** 隐私模式 / 老浏览器兜底：内存里，刷新就没。 */
export class MemoryVocabRepo implements VocabRepoPort {
  private library: VocabLibrary = createLibrary()
  private snaps = new Map<string, VocabLibrary>()
  private dirty = false
  constructor(private readonly clock: Clock = () => new Date()) {}
  private now(): Date {
    return this.clock()
  }
  async load(): Promise<VocabLibrary> {
    return hydrateSentenceTexts(this.library)
  }
  async markDirty(): Promise<void> {
    this.dirty = true
  }
  async isDirty(): Promise<boolean> {
    return this.dirty
  }
  async clearDirty(): Promise<void> {
    this.dirty = false
  }
  async save(library: VocabLibrary): Promise<void> {
    const next = compactSentenceTexts(library)
    this.library = next
    const now = this.now()
    const keys = [...this.snaps.keys()].sort()
    if (snapshotDue(keys.at(-1), now.getTime())) {
      this.snaps.set(`${now.toISOString()}:${this.snaps.size}`, next)
    }
  }
  async listSnapshots(): Promise<VocabSnapshot[]> {
    return [...this.snaps.entries()]
      .map(([at, lib]) => ({ at, count: lib.items.length }))
      .sort((a, b) => b.at.localeCompare(a.at))
  }
  async loadSnapshot(at: string): Promise<VocabLibrary | null> {
    const value = this.snaps.get(at) ?? null
    return value ? hydrateSentenceTexts(value) : null
  }
  async clear(): Promise<void> {
    this.library = createLibrary()
    this.dirty = false
  }
}
