import type { DatabaseSync } from 'node:sqlite'
import { isRecord } from './types/guards.ts'

function idList(raw: unknown, field: string, max: number): string[] {
  if (raw === undefined) return []
  if (!Array.isArray(raw)) throw new Error(`${field} 必须是数组`)
  const out: string[] = []
  const seen = new Set<string>()
  for (const v of raw) {
    if (typeof v !== 'string') continue
    const s = v.trim()
    if (!s || seen.has(s)) continue
    seen.add(s)
    out.push(s)
    if (out.length >= max) break
  }
  return out
}

/**
 * 删掉某一篇文章在这份学习记录里的全部数据。
 *
 * 为什么不能只让前端把 localStorage 清掉再走 `savePartial`：答题事件 / 回译 /
 * 金句进度 / 错因状态在服务端是 append-only / 只 upsert，永远不会因缺条目而删行。
 * 这里按归属键（saved id / sourceKey / 标题别名）直接 DELETE，并带上被整条删除的
 * 词条 id（每日学词、词条错题、奶牛工棚目标块进度）。
 */
export function purgeArticleLearning(db: DatabaseSync, raw: unknown): number {
  if (!isRecord(raw) || Array.isArray(raw)) throw new Error('清理参数格式不对：需要对象')
  const articleIds = idList(raw.articleIds, 'articleIds', 200)
  const itemIds = idList(raw.itemIds, 'itemIds', 5000)
  if (!articleIds.length && !itemIds.length) return 0

  let removed = 0
  const run = (sql: string, ids: string[]): void => {
    for (let start = 0; start < ids.length; start += 500) {
      const chunk = ids.slice(start, start + 500)
      const ph = chunk.map(() => '?').join(',')
      const res = db.prepare(sql.replace('(?)', `(${ph})`)).run(...chunk)
      removed += Number(res.changes ?? 0)
    }
  }

  if (articleIds.length) {
    for (const table of [
      'practice_records',
      'mistake_records',
      'reading_progress',
      'writing_records',
      'back_translation_records',
      'retell_records',
      'kind_stats',
      'answer_events',
      'golden_drill_records',
      'writing_error_progress',
      'skimmed_articles',
    ]) {
      run(`DELETE FROM ${table} WHERE article_id IN (?)`, articleIds)
    }
  }
  if (itemIds.length) {
    run('DELETE FROM mistake_records WHERE item_id IN (?)', itemIds)
    run('DELETE FROM study_word_days WHERE word_id IN (?)', itemIds)
    run('DELETE FROM production_progress WHERE item_id IN (?)', itemIds)
  }
  return removed
}
