import type { VocabRepoPort, VocabSnapshot } from '../core/ports'
import type { VocabLibrary } from '../types/document'
import { createLibrary } from '../core/vocab'
import { compactSentenceTexts, hydrateSentenceTexts } from '../core/vocab/sentenceTexts'
import { guardVocabLibrary } from '../core/libraryValidate'
import { mergeLibrariesForSync, sameLibrary } from '../core/vocab/tombstones'
import { StoreConflictError, storeHealth, storeRequest } from './storeApi'
import { HybridMode } from './hybridMode'
import { serializeVocabPayload, type VocabPayload } from './vocabPayload'

const DB_NAME = 'shadowing-vocab'
/**
 * v1 只建了 `library`，`snapshots` 从来不存在；v2 补建；v3 再补 `meta`（记未同步标记）。
 * 升级必须在 `onupgradeneeded` 里把**所有** store 建齐，不能等到写入时再建。
 */
const DB_VERSION = 3
const STORE = 'library'
const KEY = 'library'
/** 历史快照库（同一 IndexedDB 里另开一个 store：记录单条几 MB 也能接受） */
const SNAP_STORE = 'snapshots'
/** 元数据：只放“本机有未同步改动”这类小标记，不跟词库正文混在一起 */
const META_STORE = 'meta'
const DIRTY_KEY = 'vocab:dirty'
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

  async load(): Promise<VocabLibrary> {
    const value = await this.run<unknown>(STORE, 'readonly', (s) => s.get(KEY))
    if (value === undefined) return hydrateSentenceTexts(createLibrary())
    const parsed = await parseStoredLibrary(value)
    if (parsed.warnings.length) {
      const sample = parsed.warnings.slice(0, 2).join('；')
      this.pendingNotice = {
        message: `本机词库镜像有 ${parsed.warnings.length} 处损坏已忽略（${sample}）`,
      }
    }
    return parsed.library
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
    await this.run(STORE, 'readwrite', (s) =>
      s.put({ format: MIRROR_FORMAT, value: next, count: next.items.length, at }, KEY),
    )
    // 再落一版历史快照（节流；失败不影响主流程）
    try {
      await this.snapshotStored(next, at, next.items.length)
    } catch {
      // 快照失败不挡主流程
    }
  }

  async saveSerialized(payload: Blob, meta: { count: number }): Promise<void> {
    const at = this.now().toISOString()
    await this.run(STORE, 'readwrite', (s) =>
      s.put({ format: MIRROR_FORMAT, value: payload, count: meta.count, at }, KEY),
    )
    try {
      await this.snapshotStored(payload, at, meta.count)
    } catch {
      // 快照失败不挡主流程
    }
  }

  async clear(): Promise<void> {
    await this.run(STORE, 'readwrite', (s) => s.delete(KEY))
    await this.clearDirty()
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

export function createVocabRepo(): VocabRepoPort {
  return new HybridVocabRepo()
}

function createLocalVocabRepo(): VocabRepoPort {
  try {
    if (typeof indexedDB === 'undefined') return new MemoryVocabRepo()
    return new IdbVocabRepo()
  } catch {
    return new MemoryVocabRepo()
  }
}

/**
 * 词库主存储：本地服务在 → SQLite（`data/xueba.db`）；服务不在 → IndexedDB 兜底。
 *
 * 首次连上 SQLite 且服务端还是空库时，把浏览器里旧的 IndexedDB 词库自动迁上去
 * （`/vocab/if-empty` 在服务端事务里做「空才写」，多标签页同时迁移也不会互相覆盖）。
 * 之后每次写 SQLite 成功，都顺手往 IndexedDB 镜像一份，作为服务挂掉时的本地备份。
 *
 * 模式选择与重试见 `HybridMode`：服务恢复后会自动切回 SQLite，不会整个会话锁死在本地。
 */
/** 词库 PUT 可能传 16MB，给足时间，但绝不能无限挂住合并写队列。 */
const SAVE_TIMEOUT_MS = 12_000
/** 读词库 / 恢复版本：同样要有上限，否则启动或恢复会一直转圈。 */
const READ_TIMEOUT_MS = 8_000

export class HybridVocabRepo implements VocabRepoPort {
  private readonly hybrid = new HybridMode(() => storeHealth())
  /**
   * 服务端那一版的 `updatedAt`：本页读到/写成功时记下，写回时作乐观锁的 base 送过去。
   * 旧标签页的 ref 停在它自己读到的那一版，所以它的保存会被 409 挡掉，而不是把别处的改动抹平。
   */
  private revision: string | null = null
  /**
   * `revision` 是否可信。
   *
   * 读失败时不能继续用 `revision = null` 去 PUT —— 服务端会把它当成「没有 base，强制覆盖」，
   * 于是本地旧镜像把别的页面/别的设备刚写的词库抹掉。未知时先补一次 GET：
   * 服务端空库才允许写，已有数据就按冲突处理，让用户刷新。
   */
  private revisionKnown = false
  /**
   * 本页撞过版本冲突后就不再写。
   *
   * 冲突说明服务器上已经有别处写的新版本；如果只是把 `revision` 换成新版本继续写，
   * **下一次自动保存**（自动补全每改一次都会存）就会拿新版本号把本页那份旧词库覆盖上去——
   * 用户的改动就白做了（2026-10-29 真实踩过：合并好的词库被旧标签页整库盖回）。
   * 冲突后本页只读：等刷新拿到服务端版本再继续。
   */
  private conflict: StoreConflictError | null = null
  /** 加载时需要提示用户的一次性消息（例如“本机有未同步改动”）。 */
  private notice: { message: string; needsSave?: boolean } | null = null
  /** 本机镜像写入串行化代号：后发起的写/置脏没完成前，旧的成功回调不能清掉脏标记（R-6）。 */
  private mirrorVersion = 0
  private mirrorQueue: Promise<void> = Promise.resolve()

  constructor(private readonly local: VocabRepoPort = createLocalVocabRepo()) {}

  private queueMirror(task: () => Promise<void>, dirty: 'clear' | 'mark' | 'none'): Promise<void> {
    const token = ++this.mirrorVersion
    const run = this.mirrorQueue.then(async () => {
      await task()
      if (dirty === 'clear' && token === this.mirrorVersion) {
        try {
          await this.local.clearDirty?.()
        } catch {
          // 清标记失败不影响已成功的服务端保存
        }
      }
      if (dirty === 'mark') {
        try {
          await this.local.markDirty?.()
        } catch {
          // 标记失败不影响本地保存；只是下次可能退回服务端版本
        }
      }
    })
    this.mirrorQueue = run.catch(() => {})
    return run
  }

  private async mirrorSuccessful(task: () => Promise<void>): Promise<void> {
    try {
      await this.queueMirror(task, 'clear')
    } catch (e) {
      console.warn('[词库] 镜像到 IndexedDB 失败', e)
    }
  }

  takeNotice(): { message: string; needsSave?: boolean } | null {
    const n = this.notice
    this.notice = null
    return n
  }

  private absorbLocalNotice(): void {
    const n = this.local.takeNotice?.()
    if (!n) return
    if (!this.notice) this.notice = n
    else {
      this.notice = {
        ...this.notice,
        message: `${this.notice.message}；${n.message}`,
        needsSave: Boolean(this.notice.needsSave || n.needsSave),
      }
    }
  }

  private useSqlite(): Promise<boolean> {
    return this.hybrid.useSqlite()
  }

  private async loadServerRevision(): Promise<{ value: VocabLibrary | null; updatedAt: string | null }> {
    const r = await storeRequest<{ value: VocabLibrary | null; updatedAt?: string | null }>(
      '/vocab',
      {},
      undefined,
      READ_TIMEOUT_MS,
    )
    this.revision = r.updatedAt ?? null
    this.revisionKnown = true
    return { value: r.value, updatedAt: this.revision }
  }

  /**
   * 本机镜像最后一次写入的时间。
   *
   * 优先看历史快照的 key（每次 save 都会写一条，含删除后的空库）；
   * 老库没有快照时退回「词条/按篇记录里最新的时间」。
   * 用来判断离线期间的本地改动是不是比服务端更新 —— 不能只看服务端有值就直接用它。
   */
  private async localSavedAt(local: VocabLibrary): Promise<number> {
    let newest = 0
    try {
      const snaps = await this.local.listSnapshots?.()
      const at = snaps?.[0]?.at
      // Memory 实现的 key 是 `<ISO>:<n>`，取前 24 位；Idb 实现就是纯 ISO。
      if (at) newest = Date.parse(at.slice(0, 24)) || 0
    } catch {
      // 快照读不到就退回词条时间
    }
    if (newest) return newest
    for (const it of local.items) {
      const t = Date.parse(it.updatedAt)
      if (t > newest) newest = t
    }
    for (const e of local.articleEntries ?? []) {
      const t = Date.parse(e.addedAt)
      if (t > newest) newest = t
    }
    return newest
  }

  async load(): Promise<VocabLibrary> {
    // 重新读一次 = 拿到服务端的版本，之前的冲突封锁解除
    this.conflict = null
    if (await this.useSqlite()) {
      try {
        const r = await this.loadServerRevision()
        if (r.value) {
          // 只有「本机确实有未同步改动」才允许本地优先。
          // 不能只看本机镜像写入时间：每次服务端保存成功也会写镜像，时间经常比服务端晚，
          // 会把另一台设备刚写入的词库当成旧版。老实现没有 isDirty 时退回时间比较。
          try {
            if (typeof this.local.isDirty === 'function') {
              // 先问「脏没脏」再读本机镜像：本地镜像是 26MB JSON Blob，解析一次 ~300ms，
              // 正常在线且本机干净的绝大多数加载不需要读它（PERF-NOTES §27）。
              if (await this.local.isDirty()) {
                const local = await this.local.load()
                const server = hydrateSentenceTexts(r.value)
                const merged = mergeLibrariesForSync(local, server)
                if (sameLibrary(merged, server)) {
                  // 本机改动已经被服务端覆盖（例如别处更新更晚），清脏即可。
                  try {
                    await this.local.clearDirty?.()
                  } catch {
                    // 清标记失败不影响使用
                  }
                  this.absorbLocalNotice()
                  return server
                }
                this.notice = sameLibrary(merged, local)
                  ? { message: '本机有未同步的词库改动，正在尝试同步到服务端', needsSave: true }
                  : { message: '已合并本机与服务端的词库改动，正在写回服务端', needsSave: true }
                this.absorbLocalNotice()
                return merged
              }
            } else {
              const local = await this.local.load()
              const localAt = await this.localSavedAt(local)
              const serverAt = r.updatedAt ? Date.parse(r.updatedAt) : 0
              if (localAt > serverAt) {
                this.notice = { message: '本机镜像比服务端新，已优先使用本机；如另一台设备也改过，请先导出备份' }
                this.absorbLocalNotice()
                return local
              }
              this.absorbLocalNotice()
            }
          } catch {
            // 本地镜像读失败：退回服务端版本，并让用户知道为什么本机改动没生效
            if (!this.notice) this.notice = { message: '本机词库镜像读取失败，已改用服务端版本' }
          }
          return hydrateSentenceTexts(r.value)
        }
        // 服务端还是空库：把浏览器里的旧词库迁上去（首次升级走这里）。
        const local = await this.local.load()
        this.absorbLocalNotice()
        if (local.items.length > 0) {
          const migrated = await storeRequest<{
            migrated: boolean
            value: VocabLibrary | null
            updatedAt?: string | null
          }>('/vocab/if-empty', { method: 'PUT', body: JSON.stringify(local) }, undefined, SAVE_TIMEOUT_MS)
          this.revision = migrated.updatedAt ?? null
          this.revisionKnown = true
          try {
            await this.local.clearDirty?.()
          } catch {
            // 清标记失败不影响迁移结果
          }
          return hydrateSentenceTexts(migrated.value ?? local)
        }
        return createLibrary()
      } catch {
        this.revisionKnown = false
        this.hybrid.fail()
      }
    }
    const local = await this.local.load()
    this.absorbLocalNotice()
    return local
  }

  /**
   * 读失败后第一次写之前补版本号。
   *
   * 服务端已有数据时**不能**拿本地旧镜像直接覆盖（那正是 P1-3 的事故）；
   * 抛冲突让上层提示刷新。只有服务端确实为空才允许写。
   */
  private async ensureRevisionKnown(): Promise<void> {
    const { value } = await this.loadServerRevision()
    if (value && value.items.length > 0) {
      throw new StoreConflictError('词库读取失败后服务端已有数据，请刷新后再改', {
        updatedAt: this.revision,
        count: value.items.length,
      })
    }
  }

  /** 写本机镜像：新仓储吃序列化好的 Blob（不在主线程 structured-clone 26MB 对象），旧/假仓储退回对象。 */
  private writeLocalMirror(payload: VocabPayload): Promise<void> {
    if (this.local.saveSerialized) {
      return this.local.saveSerialized(payload.blob, { count: payload.count })
    }
    return this.local.save(payload.compact)
  }

  async save(library: VocabLibrary): Promise<void> {
    // 撞过冲突就只读到底：见 conflict 字段的说明。
    if (this.conflict) throw this.conflict
    // 落盘前把重复的句子原文收进共享表（UI/业务仍然拿 hydrated 的 library）。
    // 大词库压缩 + 序列化分片让出主线程，避免落盘时堵住拼写输入（PERF-NOTES §27）。
    const payload = await serializeVocabPayload(library)
    if (await this.useSqlite()) {
      // 读失败后版本号不可信：先补 GET。这里服务端已有数据就直接拒绝，
      // **不做自动合并**——本地可能只是过期镜像，不能拿来复活旧数据。
      if (!this.revisionKnown) {
        try {
          await this.ensureRevisionKnown()
        } catch (e) {
          if (e instanceof StoreConflictError) throw e
          // 服务端版本都读不到（断网/服务挂了）：按离线处理，本地存一份并置脏。
          this.hybrid.fail()
          await this.preserveLocal(payload)
          return
        }
      }
      try {
        const r = await storeRequest<{ updatedAt?: string }>(
          '/vocab',
          {
            method: 'PUT',
            body: payload.blob,
            ...(this.revision ? { headers: { 'X-Vocab-Base': this.revision } } : {}),
          },
          undefined,
          SAVE_TIMEOUT_MS,
        )
        if (r?.updatedAt) this.revision = r.updatedAt
        this.revisionKnown = true
        // 镜像到 IndexedDB：SQLite 文件损坏/服务起不来时还有本机一份。
        // 串行化并等写完：这次服务端写成功了，清掉之前失败留下的“未同步”标记。
        await this.mirrorSuccessful(() => this.writeLocalMirror(payload))
        return
      } catch (e) {
        if (e instanceof StoreConflictError) {
          // 别的地方先写了一版。先尝试**合并后重试一次**：
          // 本页这次的改动不能只留在内存里（2026-11-17 丢过一次生词）。
          // 合并不等于覆盖：按 lemma/按篇取并集 + 墓碑，再拿新版本号写。
          if (await this.mergeAfterConflict(payload.compact)) return

          // 合并后仍冲突 / 合并失败：本页进入只读（conflict），
          // 但必须把这份改动落到本地并标脏，刷新后 load 还能合并回来。
          this.revision = e.updatedAt
          this.revisionKnown = true
          this.conflict = e
          await this.preserveLocal(payload)
          throw e
        }
        this.revisionKnown = false
        this.hybrid.fail()
      }
    }
    // 服务端没写成（或服务没起）：本地这份是**未同步**的，必须置脏；
    // 下次启动只有这种标记才允许本机优先。
    await this.preserveLocal(payload)
  }

  /**
   * 撞 409 后自动合并一次：GET 服务端最新版 → 与本页改动按 lemma/按篇取并集
   * → 用新版本号重写。成功返回 true；失败返回 false（调用方进入只读）。
   *
   * 不递归调用 `save`，避免 409 循环；这里只重试一次。
   */
  private async mergeAfterConflict(next: VocabLibrary): Promise<boolean> {
    try {
      const server = await this.loadServerRevision()
      if (!server.value) return false
      const serverLib = hydrateSentenceTexts(server.value)
      const merged = mergeLibrariesForSync(next, serverLib)
      if (sameLibrary(merged, serverLib)) {
        // 本页没有服务端缺少的内容（或都已被墓碑删掉）：直接用服务端版本。
        const serverPayload = await serializeVocabPayload(serverLib)
        await this.mirrorSuccessful(() => this.writeLocalMirror(serverPayload))
        return true
      }
      const mergedPayload = await serializeVocabPayload(merged)
      const r = await storeRequest<{ updatedAt?: string }>(
        '/vocab',
        {
          method: 'PUT',
          body: mergedPayload.blob,
          ...(this.revision ? { headers: { 'X-Vocab-Base': this.revision } } : {}),
        },
        undefined,
        SAVE_TIMEOUT_MS,
      )
      if (r?.updatedAt) this.revision = r.updatedAt
      this.revisionKnown = true
      await this.mirrorSuccessful(() => this.writeLocalMirror(mergedPayload))
      console.warn('[词库] 与服务器版本冲突，已自动合并并保存')
      return true
    } catch (e) {
      console.warn('[词库] 冲突自动合并失败，本页转为只读', e)
      return false
    }
  }

  /** 服务端写不成时把这一版留在本地并置脏：刷新后还能合并回来。 */
  private async preserveLocal(payload: VocabPayload): Promise<void> {
    await this.queueMirror(() => this.writeLocalMirror(payload), 'mark')
  }

  async listSnapshots(): Promise<VocabSnapshot[]> {
    if (await this.useSqlite()) {
      try {
        return (
          await storeRequest<{ snapshots: VocabSnapshot[] }>('/vocab/snapshots', {}, undefined, READ_TIMEOUT_MS)
        ).snapshots
      } catch {
        this.hybrid.fail()
      }
    }
    return (await this.local.listSnapshots?.()) ?? []
  }

  async loadSnapshot(at: string): Promise<VocabLibrary | null> {
    if (await this.useSqlite()) {
      try {
        const value = (
          await storeRequest<{ value: VocabLibrary | null }>(
            `/vocab/snapshots/${encodeURIComponent(at)}`,
            {},
            undefined,
            READ_TIMEOUT_MS,
          )
        ).value
        return value ? hydrateSentenceTexts(value) : null
      } catch {
        this.hybrid.fail()
      }
    }
    return (await this.local.loadSnapshot?.(at)) ?? null
  }

  async clear(): Promise<void> {
    if (await this.useSqlite()) {
      try {
        await storeRequest('/vocab', { method: 'DELETE' }, undefined, SAVE_TIMEOUT_MS)
        // 服务器上已经没有词库了，下次写入不该再拿旧版本号去对
        this.revision = null
        this.revisionKnown = true
      } catch {
        this.revisionKnown = false
        this.hybrid.fail()
      }
    }
    await this.local.clear()
  }
}
