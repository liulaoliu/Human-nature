/**
 * 文章的**语言点瘦身投影**（服务端）。
 *
 * 为什么单独一个接口：学习日志 / 打印索引 / 全库浏览 / 跨文章语言点自动补全都要「扫全库」，
 * 但它们真正需要的只是「哪句、原文、语言点」这三个东西 —— 翻译 / 音频 / 复习状态 / 段落结构
 * 一概不读。整份 `payload` 本机实测 23.7MB，这份投影 **2.1MB**（只取带语言点的句子）。
 *
 * 所以：`GET /articles` 的全量正文只留给「导出备份 / 导出文章包」，
 * 其余全库扫描一律走这里。**别再为了日志把 payload 全拉一遍。**
 *
 * 分页沿用目录那套游标（`articlePaging.ts`）：同一棵 B 树索引、同样的
 * `COALESCE(created_at, updated_at) → title → id` 顺序，翻页不会因为有人保存文章而错位。
 */

/**
 * 一句里的语言点。字段与前端 `SentenceLanguage`（`src/types/document.ts`）一一对应，
 * 但两边各写一份（服务端不许 import `src/`），由契约测试钉死同步。
 */
export interface DigestLanguage {
  structure?: string
  grammar?: string
  idioms?: string[]
  phrases?: string[]
  usage?: string[]
  source?: 'ai' | 'manual'
  /** 添加 / 生成时刻（ISO）；老数据没有 */
  at?: string
}

/** 投影里的一句：**只有带语言点的句子会出现**（没语言点的句子对日志毫无贡献）。 */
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

/**
 * 一页多少篇。比目录页小：每篇还要连带它的句子和语言点，
 * 而目录页一行只有五个字段，同样的条数代价完全不同。
 */
export const DIGEST_PAGE_LIMIT_DEFAULT = 200
export const DIGEST_PAGE_LIMIT_MAX = 500

/**
 * `?limit=` → 实际篇数。
 *
 * 与目录的 `parseLimit` 同一条规矩：坏值回默认（分页大小是显示偏好，不值得为它 400），
 * 超上限夹到上限（别让一个请求把整库拉走 —— 那等于没分页）。
 */
export function parseDigestLimit(raw: string | null | undefined): number {
  const n = Number(raw)
  if (!Number.isFinite(n) || n <= 0) return DIGEST_PAGE_LIMIT_DEFAULT
  return Math.min(Math.floor(n), DIGEST_PAGE_LIMIT_MAX)
}
