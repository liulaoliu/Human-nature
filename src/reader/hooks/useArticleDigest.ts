import { useEffect, useRef, useState } from 'react'
import type { ArticleRepoPort } from '../../core/ports'
import {
  DIGEST_PAGE_LIMIT_DEFAULT,
  type ArticleDigestPage,
  type ArticleDigestRow,
} from '../../core/articleDigest'

/**
 * 全部已保存文章的**语言点投影**（只含带语言点的句子，不含整份正文）。
 *
 * 为什么有它：学习日志 / 打印索引 / 全库浏览 / 跨文章语言点自动补全都要「扫全库」，
 * 但只读「哪句、原文、语言点」。以前这里调 `ensureSavedFull()`，一按就拉 23.9MB 的
 * 整份 payload；实测这些用途只需要 0.44MB。规模不随分页走的根就在这里。
 *
 * 三条约定：
 *   1. **按页拉、拉完为止**：一页 `DIGEST_PAGE_LIMIT_DEFAULT` 篇，游标翻到底；
 *   2. **只拉一次**：拉全了就不再拉（`rows` 非 null 就记住），刷新才重来；
 *   3. **失败降级不炸**：拉不到就给 `null`，调用方回退自己手里的 `saved`，
 *      不能因为投影挂了把日志打成空白页还不说话。
 *
 * ⚠️ 返回值是 `null` 而不是空数组，正是为了区分「还没拉到 / 拉不了」和
 * 「全库真的没有语言点」—— 后者是空数组，日志该照实显示空白。
 */
export interface UseArticleDigestParams {
  articles: React.RefObject<ArticleRepoPort | null>
  /** 是否真的需要：面板没打开就别扫全库（默认 true，供单测） */
  enabled?: boolean
  /** 每页篇数（默认 200；测试会传小值来验证翻页） */
  pageLimit?: number
}

export interface UseArticleDigestResult {
  /** 全库投影（按建立时间升序，跟目录分页同序）；`null` = 还没拉到 / 拉不到，调用方回退 */
  rows: ArticleDigestRow[] | null
  /** 正在拉 */
  loading: boolean
}

export function useArticleDigest({
  articles,
  enabled = true,
  pageLimit = DIGEST_PAGE_LIMIT_DEFAULT,
}: UseArticleDigestParams): UseArticleDigestResult {
  const [rows, setRows] = useState<ArticleDigestRow[] | null>(null)
  const [loading, setLoading] = useState(false)
  /** 同一时刻只跑一趟：面板开关抖动时不要叠出两条翻页链。 */
  const running = useRef(false)
  /** 拉全了就不再拉（关掉再打开面板不重新扫全库）。 */
  const done = useRef(false)

  useEffect(() => {
    if (!enabled || done.current || running.current) return
    const repo = articles.current
    // 老仓储没有投影接口：保持 `rows: null`，调用方继续用自己的数据。
    if (!repo?.listDigestPage) return
    running.current = true
    setLoading(true)
    let alive = true

    void (async () => {
      const all: ArticleDigestRow[] = []
      let cursor: string | null = null
      try {
        // 上限兜底：真拉不完（异常大的库）也不许无限循环。
        for (let i = 0; i < 10_000; i++) {
          const page: ArticleDigestPage | undefined = await repo.listDigestPage?.({ cursor, limit: pageLimit })
          if (!page) break
          all.push(...page.articles)
          if (!page.hasMore || !page.nextCursor) break
          cursor = page.nextCursor
        }
        if (!alive) return
        setRows(all)
        done.current = true
      } catch (e) {
        console.warn('[文章] 语言点投影读取失败', e)
      } finally {
        running.current = false
        if (alive) setLoading(false)
      }
    })()

    return () => {
      alive = false
    }
  }, [articles, enabled, pageLimit])

  return { rows, loading }
}
