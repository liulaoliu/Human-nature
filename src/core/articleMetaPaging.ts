import type { ArticleMeta, ArticleMetaPage, BookSummary } from './ports'

/**
 * 文章目录的分页与分组（**客户端口径**）。
 *
 * 服务端 SQLite 已经能按书 + 游标分页（`GET /articles/meta?book=&cursor=&limit=`），
 * 但离线时走 IndexedDB 兜底，同样要能翻页 —— 两边的顺序、游标格式、`book` 三态
 * **必须一模一样**，否则「在线翻到第 3 页 → 断网 → 继续翻」会跳条或重复。
 *
 * 服务端那份在 `server/articlePaging.ts`（服务端不许 import `src/`），
 * 由 `articleMetaPaging.contract.test.ts` 钉住两边同源。
 */

/** 一行的排序键；与 `ORDER BY COALESCE(created_at, updated_at), title, id` 对齐。 */
export interface MetaCursor {
  /** 排序时间：`createdAt ?? updatedAt`，ISO 串（可按字符串比大小） */
  at: string
  title: string
  id: string
}

/** 一页默认 / 最多多少条（和服务端同值）。 */
export const META_PAGE_LIMIT_DEFAULT = 100
export const META_PAGE_LIMIT_MAX = 500

/** 目录里的先后：建立时间 → 标题 → id（后两项只是稳定兜底）。 */
export function metaSortAt(m: ArticleMeta): string {
  return m.createdAt ?? m.updatedAt ?? ''
}

export function compareMeta(a: ArticleMeta, b: ArticleMeta): number {
  return (
    metaSortAt(a).localeCompare(metaSortAt(b)) ||
    a.title.localeCompare(b.title) ||
    a.id.localeCompare(b.id)
  )
}

/**
 * `book` 归一：`null` / `undefined` / 空串 / 纯空白都算**没归书**。
 *
 * 服务端用 SQL 表达式 `NULLIF(TRIM(COALESCE(book, '')), '')` 做同一件事；
 * 两边不一致会让「单篇（37）」点进去只有 36 篇。
 */
export function normalizeBook(book: string | null | undefined): string {
  return (book ?? '').trim()
}

/**
 * 按书过滤。`book` 三态：
 *   · `undefined` → 全部；
 *   · `''`（或纯空白）→ 只留没归书的；
 *   · 有值 → 只留这一本。
 */
export function filterMetaByBook(
  metas: readonly ArticleMeta[],
  book: string | null | undefined,
): ArticleMeta[] {
  if (book === undefined || book === null) return [...metas]
  const want = normalizeBook(book)
  return metas.filter((m) => normalizeBook(m.book) === want)
}

/** 搜索词归一：去首尾空白、截断（服务端 `parseQuery` 同一口径）。 */
export const META_QUERY_MAX = 80

export function normalizeQuery(q: string | null | undefined): string {
  if (q == null) return ''
  return q.trim().slice(0, META_QUERY_MAX)
}

/**
 * 标题是否命中搜索词（**不区分大小写**）。
 *
 * 服务端用 `title LIKE '%…%'`（SQLite 的 LIKE 对 ASCII 不区分大小写），
 * 离线兜底必须同口径，否则「在线搜到 3 条、断网搜到 1 条」。
 * 中文没有大小写，`toLowerCase` 对它无影响。
 */
export function matchTitle(title: string, q: string): boolean {
  const needle = q.trim().toLowerCase()
  if (!needle) return true
  return title.toLowerCase().includes(needle)
}

/** 按搜索词过滤标题（`''` / 不传 = 全留）。 */
export function filterMetaByQuery(metas: readonly ArticleMeta[], q: string | null | undefined): ArticleMeta[] {
  const needle = normalizeQuery(q)
  if (!needle) return [...metas]
  return metas.filter((m) => matchTitle(m.title, needle))
}

/**
 * 书目录：每本多少篇，按书名排，没归书的（`null`）排最后。
 *
 * 排序规则和 `groupSavedArticles`（`src/core/articleOrder.ts`）一致 ——
 * 选择器按这个顺序列出分组，两处不一样会让分组跳位置。
 */
export function summarizeBooks(metas: readonly ArticleMeta[]): BookSummary[] {
  const counts = new Map<string, number>()
  for (const m of metas) {
    const key = normalizeBook(m.book)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([key, count]) => ({ book: key === '' ? null : key, count }))
    .sort((a, b) => {
      if (a.book === null) return b.book === null ? 0 : 1
      if (b.book === null) return -1
      return a.book.localeCompare(b.book)
    })
}

/** 排序键 → 游标串（`base64url(UTF-8 JSON)`，和服务端同格式）。 */
export function encodeMetaCursor(c: MetaCursor): string {
  const bytes = new TextEncoder().encode(JSON.stringify([c.at, c.title, c.id]))
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/**
 * 游标串 → 排序键；坏值返回 `null`（**当第一页**）。
 *
 * 和服务端不同：服务端收到坏游标要回 400（让调用方知道地址是坏的），
 * 客户端这里是「地址栏里塞了别人家的游标」这类情况，回退到第一页比白屏好。
 */
export function decodeMetaCursor(raw: string | null | undefined): MetaCursor | null {
  if (raw == null || raw === '') return null
  try {
    const b64 = raw.replace(/-/g, '+').replace(/_/g, '/')
    const bin = atob(b64)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes))
    if (!Array.isArray(parsed) || parsed.length !== 3) return null
    const [at, title, id] = parsed
    if (typeof at !== 'string' || typeof title !== 'string' || typeof id !== 'string') return null
    if (!id) return null
    return { at, title, id }
  } catch {
    return null
  }
}

/** 排序后的数组里，第一条**严格在游标之后**的下标。 */
function startAfter(sorted: readonly ArticleMeta[], cursor: MetaCursor): number {
  const at = (m: ArticleMeta): number =>
    metaSortAt(m).localeCompare(cursor.at) ||
    m.title.localeCompare(cursor.title) ||
    m.id.localeCompare(cursor.id)
  let lo = 0
  let hi = sorted.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    const m = sorted[mid]
    if (m && at(m) <= 0) lo = mid + 1
    else hi = mid
  }
  return lo
}

/**
 * 取一页目录（离线兜底用；在线时走服务端 SQL）。
 *
 * 和 SQL 的 keyset 分页同一套语义：先按书过滤，再从游标之后取 `limit + 1` 条，
 * 多出来的那一条只用来回答「还有没有下一页」。
 */
export function pageMeta(
  metas: readonly ArticleMeta[],
  opts: { book?: string; cursor?: string | null; limit: number; q?: string },
): ArticleMetaPage {
  const limit = Math.max(1, Math.min(Math.floor(opts.limit) || META_PAGE_LIMIT_DEFAULT, META_PAGE_LIMIT_MAX))
  const sorted = filterMetaByQuery(filterMetaByBook(metas, opts.book), opts.q).sort(compareMeta)
  const cursor = decodeMetaCursor(opts.cursor)
  const from = cursor ? startAfter(sorted, cursor) : 0
  const slice = sorted.slice(from, from + limit + 1)
  const hasMore = slice.length > limit
  const articles = hasMore ? slice.slice(0, limit) : slice
  const last = articles[articles.length - 1]
  return {
    articles,
    hasMore,
    nextCursor: hasMore && last ? encodeMetaCursor({ at: metaSortAt(last), title: last.title, id: last.id }) : null,
  }
}

/** 一页一页翻到底（测试与「确实要全量」的场景用；首屏别调）。 */
export function allMetaPages(
  metas: readonly ArticleMeta[],
  opts: { book?: string; limit: number; q?: string },
): ArticleMeta[] {
  const out: ArticleMeta[] = []
  let cursor: string | null = null
  for (let guard = 0; guard < 10_000; guard++) {
    const page: ArticleMetaPage = pageMeta(metas, { ...opts, cursor })
    out.push(...page.articles)
    if (!page.hasMore || !page.nextCursor) break
    cursor = page.nextCursor
  }
  return out
}
