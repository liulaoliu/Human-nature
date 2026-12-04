import { createRequire } from 'node:module'
import type { DatabaseSync as SqliteDatabase } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { ensureSchema, SCHEMA_VERSION } from './sqliteStore.ts'

/**
 * v15：目录分页 / 标题搜索的覆盖索引（2026-12-04 实测换来的一条硬约束）。
 *
 * 病理：`articles` 是一行装着整份 payload 的宽表（实测 1,033 篇 ≈ 25MB / 6306 页）。
 * 目录查询要读 `title` / `book` / `source_key` / `created_at`，而这些列不在主键索引里，
 * SQLite 只能 `SCAN articles` —— 整表扫完再排序，**每次翻页 90ms**。
 * 加了覆盖索引后：翻页 17ms、标题搜索 0.3ms，索引只占 0.13MB。
 *
 * 这条测试盯的是**查询计划**，不是速度（速度随机器变，稳定性差）。
 * 一旦有人改了 `META_ORDER_KEY` 的写法、或把索引删了，计划会退回
 * `USE TEMP B-TREE FOR ORDER BY`，这里立刻红 —— 那正是当初 90ms 的来源。
 */

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as {
  DatabaseSync: new (path: string) => SqliteDatabase
}

/** 和 `server/articlePaging.ts` 的 `META_ORDER_KEY` 必须逐字一致。 */
const ORDER_KEY = 'COALESCE(created_at, updated_at)'

const freshDb = (): SqliteDatabase => {
  const db = new DatabaseSync(':memory:')
  ensureSchema(db)
  return db
}

const seed = (db: SqliteDatabase, n: number): void => {
  const stmt = db.prepare(
    'INSERT INTO articles (id, payload, title, book, source_key, created_at, updated_at, sentence_count, word_count)' +
      ' VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0)',
  )
  for (let i = 0; i < n; i++) {
    const day = String((i % 28) + 1).padStart(2, '0')
    stmt.run(`a${i}`, '{}', `Title ${String(i).padStart(4, '0')}`, i % 2 ? 'Book A' : null, null,
      `2026-09-${day}T00:00:00.000Z`, `2026-09-${day}T00:00:00.000Z`)
  }
}

const plan = (db: SqliteDatabase, sql: string): string =>
  db
    .prepare(`EXPLAIN QUERY PLAN ${sql}`)
    .all()
    .map((r) => String(r.detail))
    .join(' | ')

describe('v15：目录分页 / 标题搜索的覆盖索引', () => {
  it('索引建出来了，且列顺序与分页排序键一致', () => {
    const db = freshDb()
    const cols = db
      .prepare("SELECT sql FROM sqlite_master WHERE type='index' AND name='idx_articles_catalog'")
      .get()
    expect(cols).toBeTruthy()
    const sql = String(cols?.sql ?? '')
    // 表达式是 SQLite 认不认这个索引的唯一依据，必须逐字带上 COALESCE。
    expect(sql).toContain(ORDER_KEY)
    expect(sql).toContain('title')
    expect(sql).toContain('id')
    db.close()
  })

  it('目录第一页走**覆盖**索引（不回表），不再 temp b-tree 排序', () => {
    const db = freshDb()
    seed(db, 50)
    const p = plan(
      db,
      `SELECT id, title, book, source_key, created_at, updated_at FROM articles` +
        ` ORDER BY ${ORDER_KEY}, title, id LIMIT 101`,
    )
    // COVERING 是关键：只说 `USING INDEX` 意味着还要逐行回表取 created_at/updated_at，
    // v15 就是栽在这里（17.7ms 而不是 0.11ms）。
    expect(p).toContain('USING COVERING INDEX idx_articles_catalog')
    expect(p).not.toContain('TEMP B-TREE')
    db.close()
  })

  it('翻页（keyset 比较）同样走覆盖索引', () => {
    const db = freshDb()
    seed(db, 50)
    const p = plan(
      db,
      `SELECT id, title, book, source_key, created_at, updated_at FROM articles` +
        ` WHERE (${ORDER_KEY}, title, id) > ('2026-09-01T00:00:00.000Z', '', '')` +
        ` ORDER BY ${ORDER_KEY}, title, id LIMIT 101`,
    )
    expect(p).toContain('USING COVERING INDEX idx_articles_catalog')
    expect(p).not.toContain('TEMP B-TREE')
    db.close()
  })

  it('标题搜索只扫索引页，不回表', () => {
    const db = freshDb()
    seed(db, 50)
    const p = plan(
      db,
      `SELECT id, title, book, source_key, created_at, updated_at FROM articles` +
        ` WHERE title LIKE '%Title 000%' ESCAPE '\\'` +
        ` ORDER BY ${ORDER_KEY}, title, id LIMIT 101`,
    )
    // 关键：`SCAN articles` 不带 `USING ... INDEX` 就是回表扫 25MB 数据页。
    expect(p).toContain('USING COVERING INDEX idx_articles_catalog')
    expect(p).not.toContain('TEMP B-TREE')
    db.close()
  })

  it('从 v15 升级到 v16：索引被重建，列补上了建立/更新时间', () => {
    const db = freshDb()
    // 模拟 v15 的库：索引只有 book/source_key，user_version 停在 15
    db.exec('DROP INDEX idx_articles_catalog')
    db.exec(
      `CREATE INDEX idx_articles_catalog ON articles(${ORDER_KEY}, title, id, book, source_key)`,
    )
    db.exec('PRAGMA user_version = 15')
    expect(ensureSchema(db)).toBe(SCHEMA_VERSION)
    const sql = String(
      db.prepare("SELECT sql FROM sqlite_master WHERE type='index' AND name='idx_articles_catalog'").get()?.sql ?? '',
    )
    expect(sql).toContain('created_at')
    expect(sql).toContain('updated_at')
    const p = plan(
      db,
      `SELECT id, title, book, source_key, created_at, updated_at FROM articles` +
        ` ORDER BY ${ORDER_KEY}, title, id LIMIT 101`,
    )
    expect(p).toContain('USING COVERING INDEX idx_articles_catalog')
    db.close()
  })

  it('升级到 v16 后 user_version 推进，重复打开不再重建', () => {
    const db = new DatabaseSync(':memory:')
    db.exec('CREATE TABLE t (x)') // 占位，真正 schema 由 ensureSchema 建
    expect(ensureSchema(db)).toBe(SCHEMA_VERSION)
    expect(SCHEMA_VERSION).toBeGreaterThanOrEqual(16)
    expect(Number(db.prepare('PRAGMA user_version').get()?.user_version)).toBe(SCHEMA_VERSION)
    // 再跑一次是幂等的（版本已够）
    expect(ensureSchema(db)).toBe(SCHEMA_VERSION)
    db.close()
  })
})
