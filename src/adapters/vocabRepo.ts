import type { VocabRepoPort, VocabSnapshot } from '../core/ports'
import type { VocabLibrary } from '../types/document'
import { createLibrary } from '../core/vocab'
import { hydrateSentenceTexts } from '../core/vocab/sentenceTexts'
import { mergeLibrariesForSync, sameLibrary } from '../core/vocab/tombstones'
import { diffVocabLibraries, shouldSendVocabDelta, type VocabDelta } from '../core/vocab/delta'
import { StoreConflictError, StoreUnavailableError, storeHealth, storeRequest } from './storeApi'
import { HybridMode } from './hybridMode'
import { serializeVocabPayload, type VocabPayload } from './vocabPayload'
import { IdbVocabRepo, MemoryVocabRepo } from './vocabRepoIdb'

export { IdbVocabRepo, MemoryVocabRepo, MIRROR_FORMAT, SNAP_MIN_INTERVAL_MS } from './vocabRepoIdb'
export type { Clock } from './vocabRepoIdb'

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
  /** 上次成功读取/写入服务端的 hydrated 词库，用于计算增量（delta）。 */
  private baseLibrary: VocabLibrary | null = null
  /**
   * 本机镜像是否与 baseLibrary 对应（基础 Blob + op log 重放 == baseLibrary）。
   * 为 false 时（首次升级后台镜像、离线合并后、镜像失败）本次保存回退整库 PUT/镜像。
   */
  private deltaLocalBaseOk = false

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

  private async mirrorSuccessful(task: () => Promise<void>): Promise<boolean> {
    try {
      await this.queueMirror(task, 'clear')
      return true
    } catch (e) {
      console.warn('[词库] 镜像到 IndexedDB 失败', e)
      return false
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

  /**
   * 在线且本机干净时，在后台把本机镜像基础 Blob 对齐到当前服务端版本：
   *   - 之后评分的 delta 追加排在 mirrorQueue 后面，保证基础先落地；
   *   - 同一服务端版本已有镜像（`serverRevision` 相同）则不重复写 26MB；
   *   - 旧 v3 镜像没有 revision 标记时首次会补一份，同时清掉旧 op log。
   */
  private queueBackgroundLocalBase(library: VocabLibrary, revision: string | null): void {
    if (!this.local.saveSerialized || typeof this.local.appendLocalDelta !== 'function') return
    if (!revision) return
    const lib = library
    const rev = revision
    this.deltaLocalBaseOk = true
    void this.queueMirror(async () => {
      const dirty = (await this.local.isDirty?.()) ?? false
      if (dirty) {
        this.deltaLocalBaseOk = false
        return
      }
      const currentRev = await this.local.getServerRevision?.()
      if (currentRev === rev) return
      const payload = await serializeVocabPayload(lib)
      await this.local.saveSerialized!(payload.blob, { count: payload.count, serverRevision: rev })
    }, 'none').catch((e) => {
      this.deltaLocalBaseOk = false
      console.warn('[词库] 后台对齐本机镜像失败', e)
    })
  }

  async load(): Promise<VocabLibrary> {
    // 重新读一次 = 拿到服务端的版本，之前的冲突封锁解除
    this.conflict = null
    this.baseLibrary = null
    this.deltaLocalBaseOk = false
    if (await this.useSqlite()) {
      try {
        // R-8：本机干净且标记的服务端版本与 /vocab/meta 一致 → 直接用本机镜像（基础 Blob + op log），
        // 不下载/解析 24MB 的整库 GET /vocab。版本不同或读失败继续走完整 GET。
        if (typeof this.local.getServerRevision === 'function') {
          try {
            const localRev = await this.local.getServerRevision()
            const dirty = typeof this.local.isDirty === 'function' ? await this.local.isDirty() : false
            if (localRev && !dirty) {
              const meta = await storeRequest<{ updatedAt?: string | null; count?: number }>(
                '/vocab/meta',
                {},
                undefined,
                READ_TIMEOUT_MS,
              )
              if (meta.updatedAt && meta.updatedAt === localRev) {
                const localLib = await this.local.load()
                this.revision = localRev
                this.revisionKnown = true
                this.baseLibrary = localLib
                this.deltaLocalBaseOk = true
                this.absorbLocalNotice()
                return localLib
              }
            }
          } catch {
            // 预检 / 本机读取失败：继续完整 GET，或由下面的 catch 走离线兜底
          }
        }

        const r = await this.loadServerRevision()
        if (r.value) {
          const serverLib = hydrateSentenceTexts(r.value)
          this.baseLibrary = serverLib
          // 只有「本机确实有未同步改动」才允许本地优先。
          // 不能只看本机镜像写入时间：每次服务端保存成功也会写镜像，时间经常比服务端晚，
          // 会把另一台设备刚写入的词库当成旧版。老实现没有 isDirty 时退回时间比较。
          try {
            if (typeof this.local.isDirty === 'function') {
              // 先问「脏没脏」再读本机镜像：本地镜像是 26MB JSON Blob，解析一次 ~300ms，
              // 正常在线且本机干净的绝大多数加载不需要读它（PERF-NOTES §27）。
              if (await this.local.isDirty()) {
                const local = await this.local.load()
                const merged = mergeLibrariesForSync(local, serverLib)
                if (sameLibrary(merged, serverLib)) {
                  // 本机改动已经被服务端覆盖（例如别处更新更晚），清脏即可。
                  try {
                    await this.local.clearDirty?.()
                  } catch {
                    // 清标记失败不影响使用
                  }
                  this.absorbLocalNotice()
                  this.queueBackgroundLocalBase(serverLib, this.revision)
                  return serverLib
                }
                this.notice = sameLibrary(merged, local)
                  ? { message: '本机有未同步的词库改动，正在尝试同步到服务端', needsSave: true }
                  : { message: '已合并本机与服务端的词库改动，正在写回服务端', needsSave: true }
                this.absorbLocalNotice()
                // 本机镜像状态与服务端基线不同，合并后的首次保存回退整库 PUT。
                this.deltaLocalBaseOk = false
                return merged
              }
            } else {
              const local = await this.local.load()
              const localAt = await this.localSavedAt(local)
              const serverAt = r.updatedAt ? Date.parse(r.updatedAt) : 0
              if (localAt > serverAt) {
                this.notice = { message: '本机镜像比服务端新，已优先使用本机；如另一台设备也改过，请先导出备份' }
                this.absorbLocalNotice()
                this.deltaLocalBaseOk = false
                return local
              }
              this.absorbLocalNotice()
            }
          } catch {
            // 本地镜像读失败：退回服务端版本，并让用户知道为什么本机改动没生效
            if (!this.notice) this.notice = { message: '本机词库镜像读取失败，已改用服务端版本' }
          }
          this.absorbLocalNotice()
          this.queueBackgroundLocalBase(serverLib, this.revision)
          return serverLib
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
          const restored = hydrateSentenceTexts(migrated.value ?? local)
          this.baseLibrary = restored
          this.queueBackgroundLocalBase(restored, this.revision)
          return restored
        }
        return createLibrary()
      } catch {
        this.revisionKnown = false
        this.baseLibrary = null
        this.deltaLocalBaseOk = false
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
  private writeLocalMirror(payload: VocabPayload, serverRevision?: string | null): Promise<void> {
    if (this.local.saveSerialized) {
      return this.local.saveSerialized(payload.blob, {
        count: payload.count,
        ...(serverRevision !== undefined ? { serverRevision } : {}),
      })
    }
    return this.local.save(payload.compact)
  }

  /** 当前是否具备走增量的条件：先读到过服务端版本，且本机镜像基础与它对齐。 */
  private canSaveDelta(): boolean {
    return (
      this.revisionKnown &&
      !!this.revision &&
      !!this.baseLibrary &&
      this.deltaLocalBaseOk &&
      typeof this.local.appendLocalDelta === 'function'
    )
  }

  /**
   * 增量保存成功：本机镜像只追加一条 op（不整库序列化/落盘）。
   * 镜像失败不影响已成功的服务端保存，但下次保存回退整库以修复本机镜像。
   */
  private async mirrorSuccessfulDelta(delta: VocabDelta, library: VocabLibrary): Promise<void> {
    try {
      await this.queueMirror(async () => {
        await this.local.appendLocalDelta!(delta, {
          count: library.items.length,
          serverRevision: this.revision,
        })
      }, 'clear')
      this.deltaLocalBaseOk = true
    } catch (e) {
      this.deltaLocalBaseOk = false
      console.warn('[词库] 增量镜像到 IndexedDB 失败', e)
    }
  }

  /** 服务端增量没写成（离线 / 冲突只读）：把这一条 delta 追加进本机日志并置脏。 */
  private async preserveLocalDelta(delta: VocabDelta, library: VocabLibrary): Promise<void> {
    this.deltaLocalBaseOk = false
    try {
      await this.queueMirror(async () => {
        await this.local.appendLocalDelta!(delta, {
          count: library.items.length,
          serverRevision: null,
        })
      }, 'mark')
    } catch (e) {
      // 基础镜像缺失 / 追加失败：退回整库写一份，保证改动不丢
      console.warn('[词库] 增量本地兜底失败，回退整库镜像', e)
      const payload = await serializeVocabPayload(library)
      await this.preserveLocal(payload)
    }
  }

  /**
   * PATCH /vocab/delta：只发变化条目与单条乐观锁基线。
   * 返回 true = 已处理完（成功或已走离线兜底）；false = 服务端可达但不支持/拒绝增量，
   * 调用方应回退整库 PUT（新旧前端滚动发布兼容）；冲突合并失败仍直接抛出。
   */
  private async saveDelta(delta: VocabDelta, library: VocabLibrary): Promise<boolean> {
    const base = this.revision
    if (!base) throw new Error('词库增量保存缺少服务端版本')
    try {
      const r = await storeRequest<{ updatedAt?: string; count?: number }>(
        '/vocab/delta',
        {
          method: 'PATCH',
          body: JSON.stringify({ ...delta, baseUpdatedAt: base }),
        },
        undefined,
        SAVE_TIMEOUT_MS,
      )
      if (r?.updatedAt) this.revision = r.updatedAt
      this.revisionKnown = true
      this.baseLibrary = library
      await this.mirrorSuccessfulDelta(delta, library)
      return true
    } catch (e) {
      if (e instanceof StoreConflictError) {
        // 409：先尝试整库合并重试一次；仍失败则本页转只读并保留本机改动
        if (await this.mergeAfterConflict(library)) return true
        this.revision = e.updatedAt
        this.revisionKnown = true
        this.conflict = e
        await this.preserveLocalDelta(delta, library)
        throw e
      }
      if (e instanceof StoreUnavailableError && e.status !== undefined) {
        // 旧服务端没有 PATCH /vocab/delta（404/405）或拒绝了增量：回退整库 PUT。
        // 前端先发布 / 服务端尚未重启时仍能正常保存，不要误判成离线。
        console.warn('[词库] 服务端未接受增量保存，回退整库 PUT：', e.message)
        return false
      }
      this.revisionKnown = false
      this.hybrid.fail()
      await this.preserveLocalDelta(delta, library)
      return true
    }
  }

  async save(library: VocabLibrary): Promise<void> {
    // 撞过冲突就只读到底：见 conflict 字段的说明。
    if (this.conflict) throw this.conflict
    const sqlite = await this.useSqlite()

    // 增量优先：常规评分只改一两个词条，不序列化 26MB、不发整库 PUT。
    // 顺序变化 / 可选区块 presence 变化 / 改动过大时 diff 返回 null 或阈值超限，回退整库 PUT。
    if (sqlite && this.canSaveDelta()) {
      const base = this.baseLibrary as VocabLibrary
      const delta = diffVocabLibraries(base, library)
      if (delta && shouldSendVocabDelta(delta, base.items.length)) {
        if (await this.saveDelta(delta, library)) return
      }
    }

    // 落盘前把重复的句子原文收进共享表（UI/业务仍然拿 hydrated 的 library）。
    // 大词库压缩 + 序列化分片让出主线程，避免落盘时堵住拼写输入（PERF-NOTES §27）。
    const payload = await serializeVocabPayload(library)
    if (sqlite) {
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
        this.baseLibrary = library
        // 镜像到 IndexedDB：SQLite 文件损坏/服务起不来时还有本机一份。
        // 串行化并等写完：这次服务端写成功了，清掉之前失败留下的“未同步”标记。
        const mirrored = await this.mirrorSuccessful(() =>
          this.writeLocalMirror(payload, this.revision),
        )
        this.deltaLocalBaseOk = mirrored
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
      this.baseLibrary = serverLib
      const merged = hydrateSentenceTexts(mergeLibrariesForSync(next, serverLib))
      if (sameLibrary(merged, serverLib)) {
        // 本页没有服务端缺少的内容（或都已被墓碑删掉）：直接用服务端版本。
        const serverPayload = await serializeVocabPayload(serverLib)
        const mirrored = await this.mirrorSuccessful(() =>
          this.writeLocalMirror(serverPayload, this.revision),
        )
        this.baseLibrary = serverLib
        this.deltaLocalBaseOk = mirrored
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
      this.baseLibrary = merged
      const mirrored = await this.mirrorSuccessful(() =>
        this.writeLocalMirror(mergedPayload, this.revision),
      )
      this.deltaLocalBaseOk = mirrored
      console.warn('[词库] 与服务器版本冲突，已自动合并并保存')
      return true
    } catch (e) {
      console.warn('[词库] 冲突自动合并失败，本页转为只读', e)
      return false
    }
  }

  /** 服务端写不成时把这一版留在本地并置脏：刷新后还能合并回来。 */
  private async preserveLocal(payload: VocabPayload): Promise<void> {
    this.deltaLocalBaseOk = false
    await this.queueMirror(() => this.writeLocalMirror(payload, null), 'mark')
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
    this.baseLibrary = null
    this.deltaLocalBaseOk = false
    await this.local.clear()
  }
}
