import type { DatabaseSync } from 'node:sqlite'
import {
  SCHEMA_V1,
  SCHEMA_V2,
  SCHEMA_V3,
  SCHEMA_V7,
  SCHEMA_V8,
  SCHEMA_V9,
  SCHEMA_V11,
  SCHEMA_V12,
  SCHEMA_V13,
  SCHEMA_V14,
  SCHEMA_V15,
  SCHEMA_V16,
  SCHEMA_V17,
  SCHEMA_V18,
  SCHEMA_VERSION,
} from './sqliteSchema.ts'
import {
  archiveLegacyLearningSnapshots,
  saveDerivedBaseline,
} from './sqliteLearning.ts'
import {
  normalizeLegacySourceIds,
  rebuildAllProjections,
} from './sqliteProjection.ts'
import { list, nowIso, text, tx } from './sqliteUtil.ts'
import { migrateLegacyVocabToNormalized } from './vocabStorage.ts'
import { isRecord } from './types/guards.ts'

/**
 * SQLite schema 迁移。
 *
 * 从 `sqliteStore.ts` 抽出来：这里只回答「旧库怎么一步步升到当前版本」，
 * 不参与词库/文章读写。迁移函数仍然幂等，且必须按版本号顺序执行；
 * 改这里之前先看 `sqliteSchema.ts` 的版本注释和 `sqliteStore.legacy.test.ts`。
 */

function parsePayload(payload: unknown): unknown {
  return JSON.parse(String(payload))
}

function addArticleColumns(db: DatabaseSync): void {
  const cols = new Set(db.prepare('PRAGMA table_info(articles)').all().map((r) => String(r.name)))
  const add = (name: string, ddl: string) => {
    if (!cols.has(name)) db.exec(`ALTER TABLE articles ADD COLUMN ${ddl}`)
  }
  add('book', 'book TEXT')
  add('source_key', 'source_key TEXT')
  add('created_at', 'created_at TEXT')
  add('sentence_count', 'sentence_count INTEGER NOT NULL DEFAULT 0')
  add('word_count', 'word_count INTEGER NOT NULL DEFAULT 0')
}

/**
 * v10：`writing_records` 补 `source` / `sentence_id` / `exam_id`。
 *
 * 必须在 v7 的 baseline 之前补：迁移过程里会 `loadLearning()`（读这三列），
 * 等到 v10 才 ALTER 就会 `no such column: source`（2026-10-29 踩过）。
 * 幂等：列已存在就跳过。
 */
function addWritingColumns(db: DatabaseSync): void {
  const exists = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'writing_records'")
    .get()
  if (!exists) return
  const cols = new Set(db.prepare('PRAGMA table_info(writing_records)').all().map((r) => String(r.name)))
  const add = (name: string, ddl: string) => {
    if (!cols.has(name)) db.exec(`ALTER TABLE writing_records ADD COLUMN ${ddl}`)
  }
  add('source', 'source TEXT')
  add('sentence_id', 'sentence_id TEXT')
  add('exam_id', 'exam_id TEXT')
}

/** 从 JSON payload 回填 articles 的查询列；只在迁移时做一次。 */
function backfillArticleColumns(db: DatabaseSync): void {
  const rows = db.prepare('SELECT id, payload FROM articles').all()
  const upd = db.prepare(
    'UPDATE articles SET title = ?, book = ?, source_key = ?, created_at = ?, sentence_count = ?, word_count = ? WHERE id = ?',
  )
  for (const row of rows) {
    const a = isRecord(parsePayload(String(row.payload))) ? (parsePayload(String(row.payload)) as Record<string, unknown>) : {}
    const sentences = list<unknown>(a.sentences)
    const words = new Set<string>()
    for (const s of sentences) for (const w of list<unknown>(isRecord(s) ? s.vocab : undefined)) words.add(String(w))
    upd.run(
      text(a.title) ?? '',
      text(a.book),
      text(a.sourceKey),
      text(a.createdAt) ?? text(a.updatedAt) ?? nowIso(),
      sentences.length,
      words.size,
      String(row.id),
    )
  }
}

/**
 * 把数据库逐版本升级到 `SCHEMA_VERSION`，返回升级后的版本号。
 *
 * **不要跳版本**：每个 `if (version < N)` 都依赖前一版留下的表/列。
 * v10 的 `writing_records` 列必须在 v7 baseline 之前补，已有单独注释。
 */
export function ensureSchema(db: DatabaseSync): number {
  const row = db.prepare('PRAGMA user_version').get()
  let version = Number(row?.user_version ?? 0)
  if (version > SCHEMA_VERSION) {
    throw new Error(`数据库版本 ${version} 高于当前程序支持的 ${SCHEMA_VERSION}`)
  }
  if (version < 1) {
    tx(db, () => { db.exec(SCHEMA_V1); db.exec('PRAGMA user_version = 1') })
    version = 1
  }
  if (version < 2) {
    tx(db, () => {
      db.exec(SCHEMA_V2)
      addArticleColumns(db)
      backfillArticleColumns(db)
      rebuildAllProjections(db)
      db.exec('PRAGMA user_version = 2')
    })
    version = 2
  }
  if (version < 3) {
    tx(db, () => { db.exec(SCHEMA_V3); db.exec('PRAGMA user_version = 3') })
    version = 3
  }
  // v10 的列要在 v7 baseline 之前就位（迁移会读 writing_records）
  addWritingColumns(db)
  if (version < 4) {
    tx(db, () => { normalizeLegacySourceIds(db); db.exec('PRAGMA user_version = 4') })
    version = 4
  }
  if (version < 5) {
    // v5（原学习记录快照）已退役：不建表，只把版本号推过去。
    tx(db, () => { db.exec('PRAGMA user_version = 5') })
    version = 5
  }
  if (version < 6) {
    // v6（原文章上一版）已退役：不建表，只把版本号推过去。
    tx(db, () => { db.exec('PRAGMA user_version = 6') })
    version = 6
  }
  if (version < 7) {
    tx(db, () => {
      db.exec(SCHEMA_V7)
      // v8 回译表 / v9 金句进度表 / v11 错因复习表要先建：saveDerivedBaseline 会读整份学习记录。
      db.exec(SCHEMA_V8)
      db.exec(SCHEMA_V9)
      db.exec(SCHEMA_V11)
      db.exec(SCHEMA_V13)
      // 历史只有聚合值：先存成 baseline，之后的事件才可逐题对账/重建。
      saveDerivedBaseline(db, nowIso())
      db.exec('PRAGMA user_version = 7')
    })
    version = 7
  }
  if (version < 8) {
    tx(db, () => { db.exec(SCHEMA_V8); db.exec('PRAGMA user_version = 8') })
    version = 8
  }
  if (version < 9) {
    tx(db, () => { db.exec(SCHEMA_V9); db.exec('PRAGMA user_version = 9') })
    version = 9
  }
  if (version < 10) {
    tx(db, () => { addWritingColumns(db); db.exec('PRAGMA user_version = 10') })
    version = 10
  }
  if (version < 11) {
    tx(db, () => { db.exec(SCHEMA_V11); db.exec('PRAGMA user_version = 11') })
    version = 11
  }
  if (version < 12) {
    tx(db, () => {
      archiveLegacyLearningSnapshots(db)
      db.exec(SCHEMA_V12)
      db.exec('PRAGMA user_version = 12')
    })
    version = 12
  }
  if (version < 13) {
    tx(db, () => { db.exec(SCHEMA_V13); db.exec('PRAGMA user_version = 13') })
    version = 13
  }
  if (version < 14) {
    // 老库的 answer_events 没有唯一索引，每次整份同步都在重复追加：
    // 先去重再建索引。这一步只在老库第一次打开时做，跑完 user_version=14 就不再进来。
    tx(db, () => { db.exec(SCHEMA_V14); db.exec('PRAGMA user_version = 14') })
    version = 14
  }
  if (version < 15) {
    // 目录分页 / 标题搜索的第一版索引：不加的话 1,033 篇上每次翻页都要扫
    // 25MB 的宽表（实测 90ms）。
    tx(db, () => { db.exec(SCHEMA_V15); db.exec('PRAGMA user_version = 15') })
    version = 15
  }
  if (version < 16) {
    // v15 漏了 created_at / updated_at，目录行要返回它们 → 逐行回表 17.7ms。
    // v16 重建同名索引补齐，变成不回表的覆盖索引（0.11ms）。
    tx(db, () => { db.exec(SCHEMA_V16); db.exec('PRAGMA user_version = 16') })
    version = 16
  }
  if (version < 17) {
    // 语言点投影的句子查询：lang_points 上补 (article_id, sentence_id, ...) 复合索引，
    // 让 `EXISTS (...)` 从回表变覆盖（投影 120.6 → 87.5ms）。
    tx(db, () => { db.exec(SCHEMA_V17); db.exec('PRAGMA user_version = 17') })
    version = 17
  }
  if (version < 18) {
    // 词库主存从单行大 JSON 拆成按 item/篇条目/句子/墓碑的规范化表；
    // 旧 vocab.payload 在同一事务里迁移，updated_at 令牌原样保留。
    tx(db, () => {
      db.exec(SCHEMA_V18)
      migrateLegacyVocabToNormalized(db)
      db.exec('PRAGMA user_version = 18')
    })
    version = 18
  }
  return version
}
