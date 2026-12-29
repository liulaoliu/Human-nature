import { chmodSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { gunzipSync, gzip, gzipSync } from 'node:zlib'
import { promisify } from 'node:util'
import type { DatabaseSync } from 'node:sqlite'
import { SCHEMA_VERSION } from './sqliteSchema.ts'
import {
  encodeCursor,
  likePattern,
  META_BOOK_KEY,
  META_ORDER_KEY,
  type ArticleMetaPage,
  type ArticleMetaRow,
  type BookSummary,
  type MetaCursor,
} from './articlePaging.ts'
import type { ArticleDigestPage } from './articleDigest.ts'
import { listArticleDigestPage as listDigestPage } from './sqliteArticleDigest.ts'
import { backupBeforeMigration } from './sqliteBackup.ts'
import { ensureSchema } from './sqliteMigrations.ts'
import {
  ANSWER_EVENT_CLIENT_CAP,
  hasLearningRows,
  LEARNING_SECTIONS,
  listLearningSnapshots,
  loadLearning,
  rebuildLearningDerived,
  restoreLearningSnapshot,
  snapshotLearning,
  SNAPSHOT_MIN_INTERVAL_MS,
  writeLearning,
  type LearningOut,
  type LearningSnapshotMeta,
} from './sqliteLearning.ts'
import { purgeArticleLearning } from './sqliteLearningPurge.ts'
import { list, nowIso, text, tx } from './sqliteUtil.ts'
import { rebuildVocabProjection } from './sqliteVocab.ts'
import {
  VocabConflictError,
  applyVocabDelta,
  clearVocabStorage,
  isEmptyDelta,
  nextVocabUpdatedAt,
  parseVocabDelta,
  readVocabContentHash,
  readVocabLibrary,
  readVocabStoredMeta,
  writeVocabLibraryNormalized,
} from './vocabStorage.ts'
import {
  deleteArticleProjection,
  rebuildArticleProjection,
} from './sqliteProjection.ts'
import { isRecord } from './types/guards.ts'

/**
 * 服务端 SQLite 存储（Node 22.5+ 自带的 `node:sqlite`，不引原生 npm 包）。
 *
 * 为什么放服务端：
 *  - 浏览器 IndexedDB 按「来源」隔离、会被浏览器回收，数据在用户 Profile 深处，
 *    备份/查看/换机器都费劲；本地服务旁边的 `data/xueba.db` 是一个普通文件，能直接拷、能 SQL 查。
 *  - 仍然保留 IndexedDB 作为「没有服务 / 静态部署 / 服务挂了」时的兜底，见前端 HybridRepo。
 *
 * 数据分两层：
 *  1. `vocab` / `articles` 的 JSON payload 是**事实来源**（整库快照、回滚、导出都用它）；
 *  2. `words` / `article_sentences` / `lang_points` 等是**同一次事务里重建的派生表**，
 *     方便 SQL 查询、统计、以后做 FTS；不直接写，避免两份事实打架。
 *
 * 学习记录（v3 建表，v4 修旧 id）不同：`practice_records` / `reading_progress` / `study_word_days` 等
 * 是规范化的事实表，直接读写；偏好/会话状态不在这里，仍留在 localStorage。
 *
 * 版本迭代：用 `PRAGMA user_version` 做 schema 迁移；迁移只增不删，旧库能直接打开。
 * 安全：数据库默认 0600、目录 0700；服务只监听 127.0.0.1；写接口校验同源 Origin。
 */

const require = createRequire(import.meta.url)
// node:sqlite 是可选依赖（Node 20 没有）：用 require 动态引入，拿不到就是 null，
// openStore 返回 null、前端自动回退 IndexedDB。局部变量名避开 import type 的
// DatabaseSync（实例类型），这里存的是构造器。
let DatabaseSyncCtor: typeof import('node:sqlite').DatabaseSync | null = null
try {
  // Node 20 没有这个模块：不崩，返回 null，前端会自动回退 IndexedDB。
  ;({ DatabaseSync: DatabaseSyncCtor } = require('node:sqlite'))
} catch {
  // ignore
}

export { SCHEMA_VERSION } from './sqliteSchema.ts'
export { ensureSchema } from './sqliteMigrations.ts'
/**
 * 留最近 5 版 + 历史最大的一版。
 *
 * 从 8 降到 5 是为了磁盘：整库 payload 16MB，8 版就是 128MB，占满整个 `.db` 的一多半。
 * 5 版已经够「误操作后回退」用（再往前的一天一份整库备份还留着）。
 */
const SNAP_KEEP = 5

/**
 * 词库保存：v18 起主存是 `vocab_items` 等规范化表（见 vocabStorage.ts），
 * 旧 `vocab` 单行大 JSON 只用于 v17 及以前的迁移来源。
 */

/**
 * 历史表 / 主表统一压成 gzip BLOB 再存：同样的 JSON，16MB → 约 1.5MB。
 *
 * 主表 `vocab` 以前存明文（为了 `sqlite3` 手动排错能直接看），代价是**每次保存**
 * 都要同步写 16MB —— 实测光这一条 INSERT 就要 ~478ms，WAL 和备份也跟着胖。
 * 读路径本来就同时兼容「明文 TEXT / gzip BLOB」（`unpackPayload`），所以统一压缩不影响
 * 任何调用方；手工排查用 `unpackPayload` 或 `gunzip` 解一下即可。
 */
function packPayload(json: string): Buffer {
  return gzipSync(Buffer.from(json, 'utf8'), { level: 6 })
}

/** 异步版：4.8MB 的 JSON 压一次约 277ms，同步压会把事件循环整个堵住（TTS/静态资源全排队）。 */
const gzipAsync = promisify(gzip)

/** 历史表里既可能是老版本的明文 TEXT，也可能是新写入的 gzip BLOB。 */
function unpackPayload(value: unknown): string {
  if (typeof value === 'string') return value
  if (value instanceof Uint8Array) return gunzipSync(Buffer.from(value)).toString('utf8')
  return String(value)
}

/** 默认放在项目 data/（已在 .gitignore 里），可用 XUEBA_DB 覆盖。 */
export function resolveDbPath(root: string): string {
  const env = process.env.XUEBA_DB?.trim()
  return env || join(root, 'data', 'xueba.db')
}

/** 同一毫秒内连续保存时，快照主键也要唯一（否则会覆盖上一版）。 */
function nextSnapshotAt(db: DatabaseSync): string {
  let at = nowIso()
  for (let i = 0; i < 100; i++) {
    const hit = db.prepare('SELECT 1 FROM vocab_snapshots WHERE at = ?').get(at)
    if (!hit) return at
    at = new Date(Date.parse(at) + 1).toISOString()
  }
  return `${at}:${Math.random().toString(36).slice(2, 8)}`
}

/** 版本号必须严格递增：乐观锁拿 `updated_at` 当令牌，同一毫秒连存两次会撞令牌。 */
export { VocabConflictError }

function parsePayload(payload: unknown): unknown {
  return JSON.parse(String(payload))
}

/**
 * 读文章时把 `created_at` 列补回 payload。
 *
 * payload 是事实来源，但老版本保存的文章没写 `createdAt`；列里有迁移时回填的时间。
 * 不补的话前端只能拿 `updatedAt` 兜底，用户每改一次「建立日期」都会跟着变。
 */
function articleWithCreatedAt(article: unknown, createdAt: unknown): unknown {
  if (!isRecord(article)) return article
  if (text(article.createdAt)) return article
  return { ...article, createdAt: text(createdAt) || text(article.updatedAt) || undefined }
}

// lib 是词库 JSON（vocab.payload 的 parse 结果 / 客户端上传）。形状校验失败抛错。
function assertLibrary(lib: unknown): asserts lib is { items: unknown[] } {
  if (!lib || typeof lib !== 'object' || !Array.isArray((lib as { items?: unknown }).items)) {
    throw new Error('词库格式不对：缺少 items 数组')
  }
}

function pruneSnapshots(db: DatabaseSync): void {
  const rows = db.prepare('SELECT at, item_count FROM vocab_snapshots ORDER BY at ASC').all()
  if (rows.length <= SNAP_KEEP + 1) return
  const keep = new Set<string>(rows.slice(-SNAP_KEEP).map((r) => String(r.at)))
  let largest: (typeof rows)[number] | undefined = rows[0]
  for (const r of rows) {
    if (Number(r.item_count) > Number(largest?.item_count ?? 0)) largest = r
  }
  if (largest) keep.add(String(largest.at))
  const del = db.prepare('DELETE FROM vocab_snapshots WHERE at = ?')
  for (const r of rows) {
    if (!keep.has(String(r.at))) del.run(String(r.at))
  }
}

/**
 * 启动时回收空间：删掉大量快照/文章之后，SQLite 不会自己把 .db 文件缩小，
 * 关掉进程也不 checkpoint，`-wal` 会一直留着（本库实测 55MB）。
 *
 * 只在空闲页占比明显时才 VACUUM —— 226MB 的库全量重写要几秒，不能每次启动都干。
 * 后台维护线程调用（server/sqliteMaintenance.ts）；不要在请求路径里跑。
 */
const VACUUM_MIN_FREE_PAGES = 2000
export function reclaimSpace(db: DatabaseSync): void {
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  } catch {
    // 还有别的连接在用这个库，跳过；下次启动再收
  }
  try {
    const free = Number(db.prepare('PRAGMA freelist_count').get()?.freelist_count ?? 0)
    const total = Number(db.prepare('PRAGMA page_count').get()?.page_count ?? 0)
    if (free >= VACUUM_MIN_FREE_PAGES && total > 0 && free / total >= 0.15) {
      db.exec('VACUUM')
      console.info(`[sqlite] 回收空闲页 ${free} / ${total}`)
    }
  } catch (e) {
    console.warn('[sqlite] 回收空间失败：', e instanceof Error ? e.message : e)
  }
}

/**
 * 启动时整理历史快照：新策略裁到 5 版，并把老版本存的**明文 JSON** 转成 gzip。
 *
 * 一次性成本（本库 9 版 × 16MB 明文 → 6 版 × 约 2MB），之后每次启动只做一次 count 查询。
 * 幂等：`typeof payload === 'string'` 才算待转换，转过的读出来是 BLOB。
 * 后台维护线程调用（server/sqliteMaintenance.ts）；不要在请求路径里跑。
 */
export function maintainSnapshots(db: DatabaseSync): void {
  try {
    pruneSnapshots(db)
    const legacy = db
      .prepare('SELECT at, payload FROM vocab_snapshots')
      .all()
      .filter((r) => typeof r.payload === 'string')
    if (!legacy.length) return
    const upd = db.prepare('UPDATE vocab_snapshots SET payload = ? WHERE at = ?')
    tx(db, () => {
      for (const r of legacy) upd.run(packPayload(String(r.payload)), String(r.at))
    })
    console.info(`[sqlite] 压缩历史快照 ${legacy.length} 版`)
  } catch (e) {
    // 整理失败不影响使用：快照本来就有明文/压缩两种读法
    console.warn('[sqlite] 整理快照失败：', e instanceof Error ? e.message : e)
  }
}

/** 后台维护线程调用：整库 `quick_check` 要扫所有页，别放在请求路径上。 */
export function assertDatabaseHealthy(db: DatabaseSync): void {
  const row = db.prepare('PRAGMA quick_check').get()
  const result = row ? Object.values(row)[0] : 'ok'
  if (String(result).toLowerCase() !== 'ok') {
    throw new Error(`SQLite 完整性检查未通过：${String(result)}`)
  }
}

const cache = new Map<string, Store>()

/** SQLite 行 → 目录行。`book` / `createdAt` 为空就不带这个键（和前端 `ArticleMeta` 的可选字段一致）。 */
function toArticleMetaRow(r: Record<string, unknown>): ArticleMetaRow {
  return {
    id: String(r.id),
    title: String(r.title ?? ''),
    ...(r.book ? { book: String(r.book) } : {}),
    sourceKey: r.source_key == null ? null : String(r.source_key),
    ...(r.created_at ? { createdAt: String(r.created_at) } : {}),
    updatedAt: String(r.updated_at),
  }
}

/** openStore 返回的存储句柄。方法签名对应 store 对象字面量的每个成员。 */
export interface Store {
  path: string
  db: DatabaseSync
  close(): void
  loadVocab(): unknown
  loadVocabJson(): { json: string | null; updatedAt: string | null; count: number }
  vocabMeta(): { updatedAt: string; count: number } | null
  listSnapshots(): { at: string; count: number }[]
  loadSnapshot(at: string): unknown
  saveVocab(lib: unknown, opts?: { baseUpdatedAt?: string }): Promise<{ updatedAt: string; count: number }>
  saveVocabDelta(
    delta: unknown,
    opts: { baseUpdatedAt?: string },
  ): Promise<{ updatedAt: string; count: number }>
  migrateVocab(lib: unknown): { migrated: boolean; value: unknown }
  clearVocab(): void
  loadLearning(): LearningOut
  rebuildLearningDerived(): unknown
  saveLearning(data: unknown): void
  saveLearningPartial(data: unknown): void
  purgeLearningForArticle(data: unknown): number
  migrateLearning(data: unknown): { migrated: boolean; value: unknown }
  snapshotLearning(reason?: string): string | null
  listLearningSnapshots(): LearningSnapshotMeta[]
  restoreLearningSnapshot(at: string): boolean
  listArticles(): unknown[]
  listArticleMeta(): ArticleMetaRow[]
  /**
   * 按书 + 游标分页的目录（一页）。`book` 三态：
   *   · `undefined` → 所有书；· `''` → 没归到书的（「单篇」）；· 有值 → 那本书。
   * `cursor` 是上一页返回的 `nextCursor`（`null` = 第一页）。
   */
  listArticleMetaPage(opts: {
    book?: string
    cursor?: MetaCursor | null
    limit: number
    /** 标题搜索词（已 trim、已截断）；空 / 缺省 = 不搜。 */
    q?: string
  }): ArticleMetaPage
  /** 书目录 + 每本文章数（`GROUP BY book`），按书名排，「没归书」的单独算一类。 */
  listArticleBooks(): BookSummary[]
  /**
   * 一页**语言点投影**（不含正文其余字段）。
   *
   * 学习日志 / 打印索引 / 跨文章自动补全要「扫全库」，但只需要「哪句、原文、语言点」；
   * 整份 payload 是 23.7MB，这份投影只取带语言点的句子（本机实测 2.1MB）。
   * 排序与游标和目录分页同一套，翻页不会因为有人保存文章而错位。
   *
   * 只返回**有语言点**的文章 —— 没语言点的对日志毫无贡献，白占一页的额度。
   */
  listArticleDigestPage(opts: { cursor?: MetaCursor | null; limit: number }): ArticleDigestPage
  getArticle(id: string): unknown
  saveArticle(article: unknown): void
  removeArticle(id: string): void
  exportAll(): unknown
  checkpoint(): void
  backupTo(dest: string): void
}

/**
 * 打开（并初始化）数据库；不可用时返回 null，由 API 回 503。
 * 同一个路径复用连接，避免每个请求都重新打开。
 */
export function openStore(dbPath: string): Store | null {
  if (!DatabaseSyncCtor) return null
  if (cache.has(dbPath)) return cache.get(dbPath) ?? null
  try {
    const dir = dirname(dbPath)
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    try {
      // 已有 data/ 可能是 775；WAL/SHM 由 SQLite 创建，靠目录权限一起保护。
      chmodSync(dir, 0o700)
    } catch {
      // Windows 忽略权限位
    }
    const db = new DatabaseSyncCtor(dbPath)
    db.exec('PRAGMA journal_mode = WAL')
    // 学习记录是用户资产：断电/系统崩溃时宁可慢一点，也别丢最后一笔提交。
    db.exec('PRAGMA synchronous = FULL')
    db.exec('PRAGMA busy_timeout = 3000')
    // 完整性检查 / 每日备份 / 清理快照 / 回收空间都不在这里做：它们要扫整个库，同步跑会
    // 堵住事件循环（本库 135MB 能把首屏堵几十秒）；现在走后台维护线程，见 sqliteMaintenance.ts。
    const currentVersion = Number(db.prepare('PRAGMA user_version').get()?.user_version ?? 0)
    try {
      const backup = backupBeforeMigration(db, dbPath, currentVersion, DatabaseSyncCtor)
      if (backup) console.info(`[sqlite] 迁移前备份：${backup}`)
    } catch (e) {
      // 备份失败就不冒险迁移，让前端回退 IndexedDB，人工处理后再启动。
      throw new Error(`迁移前备份失败：${e instanceof Error ? e.message : e}`)
    }
    ensureSchema(db)
    try {
      chmodSync(dbPath, 0o600)
    } catch {
      // Windows 忽略权限位
    }
    /** GET /vocab 的组装 JSON 缓存；规范化表按 updatedAt/count 变更后自动失效。 */
    let vocabJsonCache: { updatedAt: string; count: number; json: string } | null = null

    const store: Store = {
      path: dbPath,
      db,
      close() {
        try {
          // 走之前把 WAL 并回主库并截断：PASSIVE checkpoint 只「并」不「缩」，
          // 一次保存就是 16MB，留着一次就是几十 MB（本库实测 51MB）。
          db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
        } catch {
          // 还有别的连接在读，跳过；下次启动的 reclaimSpace 还会再收一次
        }
        try {
          db.close()
        } finally {
          cache.delete(dbPath)
        }
      },
      loadVocab() {
        return readVocabLibrary(db)
      },
      /**
       * `GET /vocab` 用的完整 JSON + 版本号：规范化表组装后按 (updatedAt,count) 缓存，
       * 同一版本重复翻页 / 重连不重复 stringify；delta 写入后首次 GET 才重新组装。
       */
      loadVocabJson() {
        const meta = readVocabStoredMeta(db)
        if (!meta) return { json: null, updatedAt: null, count: 0 }
        if (
          vocabJsonCache &&
          vocabJsonCache.updatedAt === meta.updatedAt &&
          vocabJsonCache.count === meta.count
        ) {
          return { json: vocabJsonCache.json, updatedAt: meta.updatedAt, count: meta.count }
        }
        const json = JSON.stringify(readVocabLibrary(db))
        vocabJsonCache = { updatedAt: meta.updatedAt, count: meta.count, json }
        return { json, updatedAt: meta.updatedAt, count: meta.count }
      },
      /** 词库的版本号（= 最后一次保存时间）与条数；乐观锁靠它判断「客户端看到的是不是最新」。 */
      vocabMeta() {
        return readVocabStoredMeta(db)
      },
      listSnapshots() {
        return db
          .prepare('SELECT at, item_count FROM vocab_snapshots ORDER BY at DESC')
          .all()
          .map((r) => ({ at: String(r.at), count: Number(r.item_count) }))
      },
      loadSnapshot(at) {
        const row = db.prepare('SELECT payload FROM vocab_snapshots WHERE at = ?').get(String(at))
        return row ? parsePayload(unpackPayload(row.payload)) : null
      },
      /**
       * 整库保存（导入 / 备份恢复 / 客户端冲突兜底）。保留给非增量场景：
       * 压缩放事务外用异步 gzip，写入规范化表，并强制留一版快照。
       */
      async saveVocab(lib, opts = {}) {
        assertLibrary(lib)
        const payload = JSON.stringify(lib)
        const count = lib.items.length
        const base = opts.baseUpdatedAt ? String(opts.baseUpdatedAt) : ''
        const contentHash = createHash('sha256').update(payload).digest('hex')

        const before = readVocabStoredMeta(db)
        if (base && before && before.updatedAt !== base) {
          throw new VocabConflictError(before.updatedAt, before.count)
        }
        // 内容没变就别再全量重建/写快照（自动补全 effect 重跑时很常见）。
        if (before && readVocabContentHash(db) === contentHash) return before
        const packed = await gzipAsync(Buffer.from(payload, 'utf8'), { level: 6 })

        const out = tx(db, () => {
          const prev = readVocabStoredMeta(db)
          if (base && prev && prev.updatedAt !== base) {
            throw new VocabConflictError(prev.updatedAt, prev.count)
          }
          if (prev && readVocabContentHash(db) === contentHash) return prev
          const at = nextVocabUpdatedAt(db)
          writeVocabLibraryNormalized(db, lib, { updatedAt: at, count, contentHash })
          db.prepare('INSERT OR REPLACE INTO vocab_snapshots (at, payload, item_count) VALUES (?, ?, ?)').run(
            nextSnapshotAt(db),
            packed,
            count,
          )
          pruneSnapshots(db)
          rebuildVocabProjection(db, lib)
          return { updatedAt: at, count }
        })
        try {
          db.exec('PRAGMA wal_checkpoint(PASSIVE)')
        } catch {
          // 有别的连接在读时 checkpoint 可能被拒，下次保存再试
        }
        return out
      },
      /**
       * 增量保存（PATCH /vocab/delta）：只写变化条目 + 单条投影更新，
       * 不整库 parse/stringify/gzip；快照按 10 分钟间隔节流。
       */
      async saveVocabDelta(input, opts = {}) {
        const delta = parseVocabDelta(input)
        const base = opts.baseUpdatedAt ? String(opts.baseUpdatedAt) : ''
        if (!base) throw new Error('词库增量保存缺少 baseUpdatedAt')
        const before = readVocabStoredMeta(db)
        if (!before) throw new VocabConflictError('', 0)
        if (before.updatedAt !== base) throw new VocabConflictError(before.updatedAt, before.count)
        if (isEmptyDelta(delta)) return before

        const out = tx(db, () => {
          const prev = readVocabStoredMeta(db)
          if (!prev) throw new VocabConflictError('', 0)
          if (prev.updatedAt !== base) throw new VocabConflictError(prev.updatedAt, prev.count)
          const at = nextVocabUpdatedAt(db)
          return applyVocabDelta(db, delta, at)
        })

        // 快照节流：没有快照或距上一版 ≥ 10 分钟才组装整库压一份。
        try {
          const last = db.prepare('SELECT at FROM vocab_snapshots ORDER BY at DESC LIMIT 1').get()
          const lastMs = last ? Date.parse(String(last.at).slice(0, 24)) : NaN
          if (!Number.isFinite(lastMs) || Date.now() - lastMs >= SNAPSHOT_MIN_INTERVAL_MS) {
            const snapshotJson = JSON.stringify(readVocabLibrary(db))
            const packed = await gzipAsync(Buffer.from(snapshotJson, 'utf8'), { level: 6 })
            tx(db, () => {
              const nowLast = db.prepare('SELECT at FROM vocab_snapshots ORDER BY at DESC LIMIT 1').get()
              if (nowLast && String(nowLast.at) === (last ? String(last.at) : '')) {
                db.prepare(
                  'INSERT OR REPLACE INTO vocab_snapshots (at, payload, item_count) VALUES (?, ?, ?)',
                ).run(nextSnapshotAt(db), packed, out.count)
                pruneSnapshots(db)
              }
            })
          }
        } catch (e) {
          console.warn('[sqlite] 词库增量快照失败：', e instanceof Error ? e.message : e)
        }
        try {
          db.exec('PRAGMA wal_checkpoint(PASSIVE)')
        } catch {
          // ignore
        }
        return out
      },
      /**
       * 首次从浏览器 IndexedDB 迁上来时用：只有服务端还没有词库才写入。
       * 放在一个写事务里检查，两个标签页同时迁移也不会互相覆盖。
       */
      migrateVocab(lib) {
        assertLibrary(lib)
        const at = nowIso()
        const count = lib.items.length
        const payload = JSON.stringify(lib)
        const packed = packPayload(payload)
        const contentHash = createHash('sha256').update(payload).digest('hex')
        return tx(db, () => {
          if (readVocabStoredMeta(db)) return { migrated: false, value: readVocabLibrary(db) }
          writeVocabLibraryNormalized(db, lib, { updatedAt: at, count, contentHash })
          db.prepare('INSERT OR REPLACE INTO vocab_snapshots (at, payload, item_count) VALUES (?, ?, ?)').run(
            nextSnapshotAt(db),
            packed,
            count,
          )
          rebuildVocabProjection(db, lib)
          return { migrated: true, value: lib }
        })
      },
      clearVocab() {
        tx(db, () => {
          clearVocabStorage(db)
          rebuildVocabProjection(db, null)
        })
        vocabJsonCache = null
      },
      loadLearning() {
        // 客户端视图只回最近 5000 条答题事件（前端本来也只留这么多）；
        // 导出 / 重建派生统计走 loadLearning(db) 全量。
        return loadLearning(db, { answerEventLimit: ANSWER_EVENT_CLIENT_CAP })
      },
      /** 用 baseline + 答题事件重建题型聚合；活动聚合保留（不碰其它学习记录）。 */
      rebuildLearningDerived() {
        return tx(db, () => {
          snapshotLearning(db, 'before-rebuild')
          return rebuildLearningDerived(db)
        })
      },
      saveLearning(data) {
        tx(db, () => {
          snapshotLearning(db, 'before-full-replace')
          writeLearning(db, data)
        })
      },
      /**
       * 只替换变化的 section。
       * 前端一次答题可能同时改 practice / kindStats / activity，但不会碰写作历史，
       * 所以不要为了三条练习把整份学习记录删掉重插。
       *
       * 写入前按 10 分钟节流拍快照：正常学习路径的写放大只多一条
       * `SELECT at ... LIMIT 1`，不会每几秒 load + gzip 整份记录。
       */
      saveLearningPartial(data) {
        if (!data || typeof data !== 'object' || Array.isArray(data)) {
          throw new Error('学习记录格式不对：需要对象')
        }
        const sections = Object.keys(data)
        for (const section of sections) {
          if (!LEARNING_SECTIONS.includes(section)) throw new Error(`未知学习记录 section: ${section}`)
        }
        if (!sections.length) return
        tx(db, () => {
          snapshotLearning(db, 'auto', { minIntervalMs: SNAPSHOT_MIN_INTERVAL_MS })
          writeLearning(db, data, sections)
        })
      },
      snapshotLearning(reason = 'manual') {
        return tx(db, () => snapshotLearning(db, reason))
      },
      purgeLearningForArticle(data) {
        return tx(db, () => {
          snapshotLearning(db, 'before-purge-article')
          return purgeArticleLearning(db, data)
        })
      },
      listLearningSnapshots() {
        return listLearningSnapshots(db)
      },
      restoreLearningSnapshot(at) {
        return tx(db, () => restoreLearningSnapshot(db, String(at)))
      },
      /**
       * 首次从 localStorage 迁上来时用：只有服务端还没有任何学习记录才写入。
       * 放在一个写事务里检查，两个标签页同时迁移也不会互相覆盖。
       */
      migrateLearning(data) {
        return tx(db, () => {
          const view = () => loadLearning(db, { answerEventLimit: ANSWER_EVENT_CLIENT_CAP })
          if (hasLearningRows(db)) return { migrated: false, value: view() }
          writeLearning(db, data)
          return { migrated: true, value: view() }
        })
      },
      listArticleMeta() {
        return db
          .prepare(
            `SELECT id, title, book, source_key, created_at, updated_at FROM articles
             ORDER BY ${META_ORDER_KEY}, title, id`,
          )
          .all()
          .map(toArticleMetaRow)
      },
      /**
       * 按书 + 游标取一页目录。
       *
       * 为什么多取一条（`limit + 1`）：要回答「还有没有下一页」。
       * 用 `COUNT(*)` 再比一次也行，但那要额外扫一遍索引；多取一条最便宜。
       *
       * `WHERE` 里 `book` 三态都用得上：
       *   · `book IS NULL`（`?book=`）→ 没归书的那批（客户端叫「单篇」）；
       *   · `book = ?` → 这一本；
       *   · 不加条件 → 全部。
       */
      listArticleMetaPage({ book, cursor = null, limit, q = '' }) {
        const where: string[] = []
        const params: (string | number)[] = []
        if (book !== undefined) {
          // 空串 = 没归书：NULL / '' / 纯空白都算（和书目录的 GROUP BY 同一个表达式）。
          where.push(book === '' ? `${META_BOOK_KEY} IS NULL` : `${META_BOOK_KEY} = ?`)
          if (book !== '') params.push(book)
        }
        if (q) {
          // 标题搜索：`LIKE` 默认对 ASCII 不区分大小写，对中文无影响（本来就没有大小写）。
          // `%` / `_` 由 likePattern 转义，`ESCAPE '\'` 必须显式加，否则用户搜 `100%` 会搜出所有。
          where.push("title LIKE ? ESCAPE '\\'")
          params.push(likePattern(q))
        }
        if (cursor) {
          // keyset：从上一页最后一行**之后**继续。三元组按 ORDER BY 的列逐个比，
          // 时间相同才比标题、再比 id —— 少一层都会漏条或重复。
          where.push(`(${META_ORDER_KEY}, title, id) > (?, ?, ?)`)
          params.push(cursor.at, cursor.title, cursor.id)
        }
        const sql =
          `SELECT id, title, book, source_key, created_at, updated_at FROM articles` +
          (where.length ? ` WHERE ${where.join(' AND ')}` : '') +
          ` ORDER BY ${META_ORDER_KEY}, title, id LIMIT ?`
        const rows = db.prepare(sql).all(...params, limit + 1)
        const hasMore = rows.length > limit
        const page = (hasMore ? rows.slice(0, limit) : rows).map(toArticleMetaRow)
        const last = page[page.length - 1]
        return {
          articles: page,
          hasMore,
          nextCursor:
            hasMore && last
              ? encodeCursor({ at: last.createdAt ?? last.updatedAt, title: last.title, id: last.id })
              : null,
        }
      },
      /**
       * 书目录。`book` 为 NULL 的文章归成一类（`book: null`），由客户端显示成「单篇」；
       * 空串书名也当没归书，否则会出现一个点不进去的「」分组。
       */
      listArticleBooks() {
        // 排序用完整表达式而不是 `ORDER BY 1 IS NULL, 1`：后者里那个 `1`
        // 会被 SQLite 当成序号去解析（报 `1st ORDER BY term out of range`）。
        return db
          .prepare(
            `SELECT ${META_BOOK_KEY} AS book, COUNT(*) AS n
             FROM articles GROUP BY 1
             ORDER BY (${META_BOOK_KEY}) IS NULL, ${META_BOOK_KEY}`,
          )
          .all()
          .map((r) => ({ book: r.book == null ? null : String(r.book), count: Number(r.n) }))
      },
      listArticles() {
        return db
          .prepare('SELECT payload, created_at FROM articles ORDER BY updated_at DESC')
          .all()
          .map((r) => articleWithCreatedAt(parsePayload(String(r.payload)), r.created_at))
      },
      // 一页语言点投影 —— 实现在 sqliteArticleDigest.ts（本文件已顶到上帝文件门禁）。
      listArticleDigestPage({ cursor = null, limit }) {
        return listDigestPage(db, { cursor, limit })
      },
      getArticle(id) {
        const row = db.prepare('SELECT payload, created_at FROM articles WHERE id = ?').get(String(id))
        return row ? articleWithCreatedAt(parsePayload(String(row.payload)), row.created_at) : null
      },
      saveArticle(article) {
        if (!isRecord(article) || typeof article.id !== 'string' || !article.id) {
          throw new Error('文章格式不对：缺少 id')
        }
        const id = article.id
        const updatedAt = typeof article.updatedAt === 'string' && article.updatedAt ? article.updatedAt : nowIso()
        // 客户端没带 createdAt（老文章 / 自动保存）时，必须沿用库里已有的建立时间；
        // 不能拿 updatedAt 顶替，否则每保存一次都等于「重新建立」。
        const prev = db.prepare('SELECT created_at FROM articles WHERE id = ?').get(id)
        const createdAt = text(article.createdAt) || text(prev?.created_at) || updatedAt
        const next = { ...article, createdAt, updatedAt }
        const title = typeof article.title === 'string' ? article.title : ''
        const book = typeof article.book === 'string' ? article.book : null
        const sourceKey = typeof article.sourceKey === 'string' ? article.sourceKey : null
        const sentences = list<unknown>(article.sentences)
        const words = new Set<string>()
        for (const s of sentences) for (const w of list<unknown>(isRecord(s) ? s.vocab : undefined)) words.add(String(w))
        const payload = JSON.stringify(next)
        tx(db, () => {
          db.prepare(`
            INSERT OR REPLACE INTO articles (
              id, payload, title, book, source_key, created_at, updated_at, sentence_count, word_count
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(id, payload, title, book, sourceKey, createdAt, updatedAt, sentences.length, words.size)
          rebuildArticleProjection(db, next)
        })
      },
      removeArticle(id) {
        tx(db, () => {
          deleteArticleProjection(db, String(id))
          db.prepare('DELETE FROM articles WHERE id = ?').run(String(id))
        })
      },
      exportAll() {
        return {
          format: 'xueba-sqlite-export',
          version: SCHEMA_VERSION,
          exportedAt: nowIso(),
          vocab: this.loadVocab(),
          vocabSnapshots: db
            .prepare('SELECT at, item_count, payload FROM vocab_snapshots ORDER BY at ASC')
            .all()
            .map((r) => ({ at: String(r.at), count: Number(r.item_count), library: parsePayload(unpackPayload(r.payload)) })),
          articles: this.listArticles(),
          // 导出是整库备份，答题事件要全量（客户端视图才有 5000 条上限）
          learning: loadLearning(db),
        }
      },
      checkpoint() {
        try {
          db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
        } catch {
          // ignore
        }
      },
      /**
       * 导出一个**一致性快照**。
       * 不能只拷主库文件：WAL 模式下最近的提交可能还在 -wal 里，
       * checkpoint 遇到读者时也可能 busy。`VACUUM INTO` 会生成一个完整、独立的新库。
       */
      backupTo(dest) {
        const target = String(dest).replace(/'/g, "''")
        db.exec(`VACUUM INTO '${target}'`)
      },
    }
    cache.set(dbPath, store)
    return store
  } catch (e) {
    // 打不开就返回 null，让前端回退 IndexedDB；错误写日志方便排查。
    // 不缓存失败：磁盘临时只读、锁冲突、备份失败修好后，下一次请求还能重试。
    console.error('[sqlite] 打开失败：', e instanceof Error ? e.message : e)
    return null
  }
}

/** 测试用：关掉所有连接。 */
export function closeAllStores() {
  for (const store of cache.values()) {
    try {
      store?.close()
    } catch {
      // ignore
    }
  }
  cache.clear()
}
