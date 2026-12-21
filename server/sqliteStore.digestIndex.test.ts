import { createRequire } from 'node:module'
import type { DatabaseSync as SqliteDatabase } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { ensureSchema, SCHEMA_VERSION } from './sqliteStore.ts'

/**
 * v17：语言点投影（`GET /articles/digest`）的覆盖索引（2026-12-04 实测换来的一条硬约束）。
 *
 * 病理：日志打开时服务端要按页拉「哪些句子里有语言点」。1,033 篇 / 63 篇有语言点时整份投影
 * **120.6ms**，分段实测后 46ms 全花在句子那一段：
 *
 *   `SELECT s.id, s.text, s.article_id FROM article_sentences s WHERE s.article_id IN (...)`
 *     `AND EXISTS (SELECT 1 FROM lang_points lp
 *                  WHERE lp.article_id = s.article_id AND lp.sentence_id = s.id)`
 *
 * 原来只有 `idx_lang_points_sentence(sentence_id)`：`EXISTS` 每次只能按 `sentence_id` 单向查，
 * 找回来还得核对 `article_id` 是否相等，计划是 `USING INDEX`（回表）。
 * 补上 `(article_id, sentence_id, ordinal, id, source, structure, grammar, at)` 之后，
 * `EXISTS` 能一路在索引里比完 → `USING COVERING INDEX`，这一段 46ms → 15ms。
 *
 * 和第 24 页的 v15/v16 一样，这条测试盯**查询计划**而不是毫秒数：
 * 一旦有人删了索引、或把 `EXISTS` 的判据从「两列都相等」改成只比 `sentence_id`，
 * 计划就会退回 `USING INDEX`，这里立刻红 —— 那正是当初 46ms 的来源。
 */

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as {
  DatabaseSync: new (path: string) => SqliteDatabase
}

const INDEX = 'idx_lang_points_article_sentence'

const freshDb = (): SqliteDatabase => {
  const db = new DatabaseSync(':memory:')
  ensureSchema(db)
  return db
}

const plan = (db: SqliteDatabase, sql: string): string =>
  db
    .prepare(`EXPLAIN QUERY PLAN ${sql}`)
    .all()
    .map((r) => String(r.detail))
    .join(' | ')

/** 与 `server/sqliteArticleDigest.ts` 里那条句子查询逐字一致。 */
const SENTENCE_SQL =
  'SELECT s.id, s.text, s.article_id FROM article_sentences s' +
  ' WHERE s.article_id IN (?, ?)' +
  ' AND EXISTS (SELECT 1 FROM lang_points lp' +
  ' WHERE lp.article_id = s.article_id AND lp.sentence_id = s.id)' +
  ' ORDER BY s.article_id, s.ordinal'

describe('v17：语言点投影的句子查询走覆盖索引', () => {
  it('索引建出来了，首列是 article_id、次列是 sentence_id', () => {
    const db = freshDb()
    const row = db
      .prepare("SELECT sql FROM sqlite_master WHERE type='index' AND name=?")
      .get(INDEX)
    expect(row).toBeTruthy()
    const sql = String(row?.sql ?? '')
    // 顺序有意义：EXISTS 先按 article_id 定位、再按 sentence_id 精确命中。
    expect(sql).toMatch(/\(\s*article_id\s*,\s*sentence_id/)
    db.close()
  })

  it('句子查询走**覆盖**索引（不回表），没有 temp b-tree 排序', () => {
    const db = freshDb()
    const p = plan(db, SENTENCE_SQL)
    // COVERING 是关键：只说 `USING INDEX` 意味着 `EXISTS` 还要回表核对 article_id，
    // v17 之前就是栽在这里（46ms 而不是 15ms）。
    expect(p).toContain(`USING COVERING INDEX ${INDEX}`)
    expect(p).not.toContain('TEMP B-TREE')
    db.close()
  })

  it('语言点那一段同样不回表（source/structure/grammar/at 都在索引里）', () => {
    const db = freshDb()
    const p = plan(
      db,
      'SELECT id, article_id, sentence_id, source, structure, grammar, at FROM lang_points' +
        ' WHERE article_id IN (?, ?) ORDER BY article_id, sentence_id, ordinal',
    )
    expect(p).toContain(`USING COVERING INDEX ${INDEX}`)
    expect(p).not.toContain('TEMP B-TREE')
    db.close()
  })

  it('从 v16 升级到 v17：索引被补上，句子查询随之变覆盖', () => {
    const db = freshDb()
    // 模拟 v16 的库：没有这条索引，user_version 停在 16
    db.exec(`DROP INDEX ${INDEX}`)
    db.exec('PRAGMA user_version = 16')
    expect(plan(db, SENTENCE_SQL)).not.toContain(`COVERING INDEX ${INDEX}`)

    expect(ensureSchema(db)).toBe(SCHEMA_VERSION)
    expect(Number(db.prepare('PRAGMA user_version').get()?.user_version)).toBe(SCHEMA_VERSION)
    expect(plan(db, SENTENCE_SQL)).toContain(`USING COVERING INDEX ${INDEX}`)
    db.close()
  })
})
