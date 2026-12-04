/**
 * 文章目录分页的**排序键与游标**（服务端）。
 *
 * 为什么用游标（keyset）而不是 `OFFSET`：
 *   · 目录顺序是 `createdAt → 标题 → id`（见 `src/core/articleOrder.ts`），
 *     用 OFFSET 时只要有人保存/删除一篇文章，后面每一页都会错位，翻页会漏条或重复；
 *   · OFFSET 100000 时 SQLite 仍要数完前面十万行，翻到后面越来越慢；
 *   · keyset 每页都是「从上一页最后一行之后继续」，代价与页码无关。
 *
 * 游标对客户端**不透明**：只把它当字符串原样回传。格式变了不会影响旧客户端
 * （它们不会解析），但**必须**能解析出自己写出去的值 —— 由 `articlePaging.test.ts` 钉住。
 */

/** 一行的排序键；三列都与 `ORDER BY COALESCE(created_at, updated_at), title, id` 对齐。 */
export interface MetaCursor {
  /** 排序时间：`COALESCE(created_at, updated_at)`，ISO 串（可直接按字符串比大小） */
  at: string
  title: string
  id: string
}

/**
 * 目录里的一行（**不含正文**）。
 *
 * 服务端只回这五个字段：`GET /articles/meta` 的全部意义就是「不读 payload」。
 * 前端 `ArticleMeta` 与它同形，但两边各写一份（服务端不许 import `src/`），
 * 由 `articleMetaContract.test.ts` 钉住字段一致。
 */
export interface ArticleMetaRow {
  id: string
  title: string
  book?: string
  sourceKey?: string | null
  createdAt?: string
  updatedAt: string
}

/** 一页目录。`nextCursor` 为 `null` 表示到头了（`hasMore` 一定也是 false）。 */
export interface ArticleMetaPage {
  articles: ArticleMetaRow[]
  nextCursor: string | null
  hasMore: boolean
}

/** 书目录的一项：`book: null` = 没归到书的（客户端显示「单篇」）。 */
export interface BookSummary {
  book: string | null
  count: number
}

/** 目录的排序键表达式：**只有这一份**，分页游标与 ORDER BY 必须同源。 */
export const META_ORDER_KEY = 'COALESCE(created_at, updated_at)'

/**
 * 「这本书」的归一表达式：`NULL` / 空串 / 纯空白都算**没归书**。
 *
 * 三处必须用同一个表达式（分页过滤、书目录 GROUP BY、单本过滤），
 * 否则「单篇」的条数会在两个接口之间对不上，用户会看到
 * 「单篇（37）」点进去只有 36 篇。
 */
export const META_BOOK_KEY = "NULLIF(TRIM(COALESCE(book, '')), '')"

/** 一页默认 / 最多多少条。上限是为了别让一个请求把整库拉走（那等于没分页）。 */
export const META_PAGE_LIMIT_DEFAULT = 100
export const META_PAGE_LIMIT_MAX = 500

/**
 * 排序键 → 游标串（`base64url(JSON)`）。
 *
 * 用 base64url 而不是明文：标题里可能有 `|` / 换行 / 中文，直接拼分隔符迟早会解析错；
 * base64url 只含 `[A-Za-z0-9_-]`，放进 query string 不需要额外转义。
 */
export function encodeCursor(c: MetaCursor): string {
  return Buffer.from(JSON.stringify([c.at, c.title, c.id]), 'utf8').toString('base64url')
}

/**
 * 游标串 → 排序键；`null` / 空串表示「从头开始」。
 *
 * 坏游标**抛错**（由 storeApi 统一回 400），不能静默当成第一页：
 * 那会让用户以为翻到了下一页，其实又看了一遍开头。
 */
export function decodeCursor(raw: string | null | undefined): MetaCursor | null {
  if (raw == null || raw === '') return null
  let parsed: unknown
  try {
    parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'))
  } catch {
    throw new Error('游标无效：不是合法的分页位置')
  }
  if (!Array.isArray(parsed) || parsed.length !== 3) throw new Error('游标无效：格式不对')
  const [at, title, id] = parsed
  if (typeof at !== 'string' || typeof title !== 'string' || typeof id !== 'string') {
    throw new Error('游标无效：字段类型不对')
  }
  if (!id) throw new Error('游标无效：缺少文章 id')
  return { at, title, id }
}

/**
 * `?limit=` → 实际条数。
 *
 * 坏值（非数字 / 0 / 负数）一律回默认值而不是报错：分页条数是「显示偏好」，
 * 为它把整个目录请求打回 400 不值得。超过上限就夹到上限。
 */
export function parseLimit(raw: string | null | undefined): number {
  const n = Number(raw)
  if (!Number.isFinite(n) || n <= 0) return META_PAGE_LIMIT_DEFAULT
  return Math.min(Math.floor(n), META_PAGE_LIMIT_MAX)
}

/**
 * `?book=` → 过滤条件。
 *
 * 三种语义必须分清，否则「单篇」和「全部」会混成一锅：
 *   · 参数不存在（`undefined`）→ 所有书；
 *   · 参数存在但为空串（`?book=`）→ 只查**没归到书**的文章（客户端显示成「单篇」）；
 *   · 有值 → 只查这本书。
 */
export function parseBook(raw: string | null | undefined): string | undefined {
  if (raw === null || raw === undefined) return undefined
  return raw
}

/**
 * `?q=` → 标题搜索词。
 *
 * 空串 / 缺省都算「不搜」。超长截断：这是**标题**搜索，不是正文检索
 * （正文检索要 FTS5，见 HANDOFF 的待办），一句 500 字的粘贴不该拿去扫全表。
 */
export const META_QUERY_MAX = 80

export function parseQuery(raw: string | null | undefined): string {
  if (raw == null) return ''
  return raw.trim().slice(0, META_QUERY_MAX)
}

/**
 * 搜索词 → `LIKE` 模式（配合 `ESCAPE '\'`）。
 *
 * 用户在标题里搜 `100%` 或 `a_b` 时，`%` 和 `_` 必须当普通字符，否则会变成通配符、
 * 搜出不相干的一大堆。反斜杠本身也要先转义，否则 `\%` 会被解析成「字面百分号」。
 */
export function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
}
