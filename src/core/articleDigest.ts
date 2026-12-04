/**
 * 语言点投影（瘦身目录）：全库扫描的**唯一**入口。
 *
 * 学习日志 / 打印索引 / 全库浏览 / 跨文章语言点自动补全都要「扫全库」，
 * 但它们真正需要的只是「哪句、原文、语言点」。整份 payload 本机 23.7MB，
 * 只取带语言点的句子是 **2.1MB** —— 小 11.3 倍（不是先前估的 0.44MB；那个数只算了
 * 「有 `at` 的文本」，漏了整句 text、全部词条和 JSON 开销，实测差 4.7 倍）。
 *
 * 所以：`GET /articles`（整份正文）只留给「导出备份 / 导出文章包」；
 * 其余全库扫描一律走这里。**别再为了日志把正文全拉一遍。**
 *
 * 服务端另写一份同构实现（`server/articleDigest.ts`，不许互相 import），
 * 游标格式与排序口径由 `articleDigest.contract.test.ts` 钉死。
 */
import type { SavedArticle, Sentence, SentenceLanguage } from '../types/document'
import { getSentenceLanguages } from './language'
import { decodeMetaCursor, encodeMetaCursor } from './articleMetaPaging'

/** 一句里的语言点（与服务端 `DigestLanguage`、前端 `SentenceLanguage` 同形）。 */
export type DigestLanguage = SentenceLanguage

/** 投影里的一句：**只有带语言点的句子会出现**（没语言点的对日志毫无贡献）。 */
export interface DigestSentence {
  id: string
  text: string
  languages: DigestLanguage[]
}

/** 一篇文章的投影：标题够日志显示，句子只带语言点。 */
export interface ArticleDigestRow {
  id: string
  title: string
  sentences: DigestSentence[]
}

/** 一页投影。`nextCursor` 为 `null` 表示到头了（`hasMore` 一定也是 false）。 */
export interface ArticleDigestPage {
  articles: ArticleDigestRow[]
  nextCursor: string | null
  hasMore: boolean
}

/** 投影分页的参数：`cursor` 是上一页的 `nextCursor`（`null` / 不传 = 第一页）。 */
export interface ArticleDigestQuery {
  cursor?: string | null
  limit: number
}

/**
 * 一页多少篇。比目录页小：每篇还要连带句子与语言点，
 * 而目录页一行只有五个字段，同样条数代价完全不同。
 */
export const DIGEST_PAGE_LIMIT_DEFAULT = 200
export const DIGEST_PAGE_LIMIT_MAX = 500

/** `limit` → 实际篇数：坏值回默认、超限夹上限（与服务端 `parseDigestLimit` 同口径）。 */
export function parseDigestLimit(raw: string | number | null | undefined): number {
  const n = Number(raw)
  if (!Number.isFinite(n) || n <= 0) return DIGEST_PAGE_LIMIT_DEFAULT
  return Math.min(Math.floor(n), DIGEST_PAGE_LIMIT_MAX)
}

/** 句子的语言点（复用 `getSentenceLanguages`：它负责老数据兼容与空条目过滤）。 */
export function digestSentences(sentences: readonly Sentence[] | null | undefined): DigestSentence[] {
  if (!sentences?.length) return []
  const out: DigestSentence[] = []
  for (const s of sentences) {
    const languages = getSentenceLanguages(s)
    if (languages.length === 0) continue
    out.push({ id: s.id, text: s.text, languages })
  }
  return out
}

/**
 * 一篇 → 一行投影；没有语言点返回 `null`（整篇对日志没贡献，不该占一页的额度）。
 */
export function digestRow(article: SavedArticle): ArticleDigestRow | null {
  const sentences = digestSentences(article.sentences)
  if (sentences.length === 0) return null
  return { id: article.id, title: article.title, sentences }
}

/** 排序键：与目录分页同一套（`createdAt ?? updatedAt`），保证翻页稳定。 */
export function digestSortAt(article: Pick<SavedArticle, 'createdAt' | 'updatedAt'>): string {
  return article.createdAt ?? article.updatedAt ?? ''
}

/** 带排序键的投影行（离线翻页要用它算游标）。 */
export interface DigestSourceRow extends ArticleDigestRow {
  at: string
}

/** 一批文章 → 按「建立时间 → 标题 → id」排好的投影行（没有语言点的丢掉）。 */
export function digestRows(articles: readonly SavedArticle[]): DigestSourceRow[] {
  const rows: DigestSourceRow[] = []
  for (const a of articles) {
    const row = digestRow(a)
    if (row) rows.push({ ...row, at: digestSortAt(a) })
  }
  return rows.sort(
    (a, b) => a.at.localeCompare(b.at) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id),
  )
}

/** 去掉排序键（对外的投影行形状与服务端 JSON 一致）。 */
export function stripDigestAt(row: DigestSourceRow): ArticleDigestRow {
  return { id: row.id, title: row.title, sentences: row.sentences }
}

/**
 * 取一页投影（离线兜底用；在线时走服务端 SQL）。
 *
 * 与服务端 keyset 同一套语义：从游标之后取 `limit + 1` 条，多出来那条只用来
 * 回答「还有没有下一页」。坏游标当第一页（客户端不像服务端那样回 400）。
 */
export function pageDigest(
  rows: readonly DigestSourceRow[],
  opts: ArticleDigestQuery,
): ArticleDigestPage {
  const limit = parseDigestLimit(opts.limit)
  const cursor = decodeMetaCursor(opts.cursor)
  let from = 0
  if (cursor) {
    // 二分第一条严格在游标之后（与服务端 SQL 的 `> (at, title, id)` 同语义）。
    let lo = 0
    let hi = rows.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      const r = rows[mid]
      const cmp = r
        ? r.at.localeCompare(cursor.at) ||
          r.title.localeCompare(cursor.title) ||
          r.id.localeCompare(cursor.id)
        : -1
      if (r && cmp <= 0) lo = mid + 1
      else hi = mid
    }
    from = lo
  }
  const slice = rows.slice(from, from + limit + 1)
  const hasMore = slice.length > limit
  const page = hasMore ? slice.slice(0, limit) : slice
  const last = page[page.length - 1]
  return {
    articles: page.map(stripDigestAt),
    hasMore,
    nextCursor: hasMore && last ? encodeMetaCursor({ at: last.at, title: last.title, id: last.id }) : null,
  }
}

/**
 * 投影行 → 日志的输入形状（`JournalArticle`）。
 *
 * 日志只要 `id` / `title` / `sentences[].id|text|languages`，投影正好都有，
 * 所以这里只是「换个字段名」（`languages` 已经是数组，不需要再兼容老的单条 `language`）。
 */
export function toJournalArticles(
  rows: readonly ArticleDigestRow[],
): { id: string; title: string; sentences: { id: string; text: string; languages: DigestLanguage[] }[] }[] {
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    sentences: r.sentences.map((s) => ({ id: s.id, text: s.text, languages: s.languages })),
  }))
}
