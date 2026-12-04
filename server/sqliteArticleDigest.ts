import type { DatabaseSync } from 'node:sqlite'
import { encodeCursor, META_ORDER_KEY, type MetaCursor } from './articlePaging.ts'
import type {
  ArticleDigestPage,
  ArticleDigestRow,
  DigestLanguage,
  DigestSentence,
} from './articleDigest.ts'

/**
 * 语言点投影的一页（`GET /articles/digest` 的数据来源）。
 *
 * 为什么单独一个模块：`sqliteStore.ts` 已经顶到 800 行上帝文件门禁，而这段是
 * 「只读派生表、不碰 payload」的独立查询，拆出来反而更清楚。
 *
 * 为什么不是一条大 JOIN：
 *   · 一篇几十句、每句又几条语言点，JOIN 出来的行数翻好几倍，`LIMIT` 也要按「篇」
 *     而不是按「行」数，很别扭；
 *   · 分三次按文章 id 查更直白，也更好按 `ordinal` 保证顺序。
 *
 * 为什么先筛 `EXISTS (lang_points)`：没有语言点的文章对日志毫无贡献，
 * 放进页里只会挤掉真正有用的那几篇，让前端白翻页。
 *
 * 句子只取 `text`（日志要显示原句），语言点只取日志会用到的七个字段；
 * `translation` / `audio` / `reviewState` / 段落结构一概不查 —— 这就是瘦身的意义。
 */
export function listArticleDigestPage(
  db: DatabaseSync,
  opts: { cursor?: MetaCursor | null; limit: number },
): ArticleDigestPage {
  const { cursor = null, limit } = opts
  const where = ['EXISTS (SELECT 1 FROM lang_points lp WHERE lp.article_id = a.id)']
  const params: (string | number)[] = []
  if (cursor) {
    where.push(`(${META_ORDER_KEY}, a.title, a.id) > (?, ?, ?)`)
    params.push(cursor.at, cursor.title, cursor.id)
  }
  const headSql =
    `SELECT a.id, a.title, ${META_ORDER_KEY} AS at FROM articles a` +
    ` WHERE ${where.join(' AND ')}` +
    ` ORDER BY ${META_ORDER_KEY}, a.title, a.id LIMIT ?`
  const head = db.prepare(headSql).all(...params, limit + 1) as Record<string, unknown>[]
  const hasMore = head.length > limit
  const page = hasMore ? head.slice(0, limit) : head
  const last = page[page.length - 1]
  const ids = page.map((r) => String(r.id))

  const byId = new Map<string, ArticleDigestRow>()
  for (const r of page) {
    byId.set(String(r.id), { id: String(r.id), title: String(r.title ?? ''), sentences: [] })
  }

  if (ids.length > 0) {
    const marks = ids.map(() => '?').join(', ')
    // 句子：只保留「这一句有语言点」的（日志只看得到语言点，没语言点的句子没用）。
    const sentenceRows = db
      .prepare(
        `SELECT article_id, id, text FROM article_sentences s
         WHERE s.article_id IN (${marks})
           AND EXISTS (SELECT 1 FROM lang_points lp
                       WHERE lp.article_id = s.article_id AND lp.sentence_id = s.id)
         ORDER BY s.article_id, s.ordinal`,
      )
      .all(...ids) as Record<string, unknown>[]
    const sentenceOf = new Map<string, DigestSentence>()
    for (const r of sentenceRows) {
      const row = byId.get(String(r.article_id))
      if (!row) continue
      const s: DigestSentence = { id: String(r.id), text: String(r.text ?? ''), languages: [] }
      row.sentences.push(s)
      sentenceOf.set(`${String(r.article_id)}\u0000${String(r.id)}`, s)
    }

    const pointRows = db
      .prepare(
        `SELECT id, article_id, sentence_id, source, structure, grammar, at FROM lang_points
         WHERE article_id IN (${marks}) ORDER BY article_id, sentence_id, ordinal`,
      )
      .all(...ids) as Record<string, unknown>[]
    const langOf = new Map<string, DigestLanguage>()
    for (const r of pointRows) {
      const sentence = sentenceOf.get(`${String(r.article_id)}\u0000${String(r.sentence_id)}`)
      if (!sentence) continue
      const L: DigestLanguage = {}
      if (r.structure != null) L.structure = String(r.structure)
      if (r.grammar != null) L.grammar = String(r.grammar)
      if (r.source === 'manual' || r.source === 'ai') L.source = r.source
      if (r.at != null) L.at = String(r.at)
      sentence.languages.push(L)
      langOf.set(String(r.id), L)
    }

    const pointIds = [...langOf.keys()]
    if (pointIds.length > 0) {
      const termMarks = pointIds.map(() => '?').join(', ')
      const termRows = db
        .prepare(
          `SELECT lang_point_id, kind, ordinal, text FROM lang_point_terms
           WHERE lang_point_id IN (${termMarks}) ORDER BY lang_point_id, kind, ordinal`,
        )
        .all(...pointIds) as Record<string, unknown>[]
      for (const r of termRows) {
        const L = langOf.get(String(r.lang_point_id))
        if (!L) continue
        const value = String(r.text ?? '')
        if (!value) continue
        if (r.kind === 'idiom') (L.idioms ??= []).push(value)
        else if (r.kind === 'phrase') (L.phrases ??= []).push(value)
        else if (r.kind === 'usage') (L.usage ??= []).push(value)
      }
    }
  }

  return {
    articles: ids.map((id) => byId.get(id) ?? { id, title: '', sentences: [] }),
    hasMore,
    nextCursor:
      hasMore && last
        ? encodeCursor({ at: String(last.at ?? ''), title: String(last.title ?? ''), id: String(last.id) })
        : null,
  }
}
