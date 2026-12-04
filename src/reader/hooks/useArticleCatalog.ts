import { useEffect, useRef, useState } from 'react'
import type { ArticleMeta, ArticleMetaPage, ArticleRepoPort } from '../../core/ports'
import { META_PAGE_LIMIT_MAX } from '../../core/articleMetaPaging'

/**
 * 全部已保存文章的**轻量目录**（id / 标题 / 归属书 / sourceKey，**不含正文**）。
 *
 * 干什么用：打印面板「按文章」那一栏、词库浏览页要列出「都有哪些篇」，
 * 以前这两个面板一打开就 `ensureSavedFull()` 拉全量正文（23.7MB）—— 但它们
 * 只需要标题和 id：按篇条目在词库自带的 `articleEntries` 里，正文一条都不读。
 *
 * 为什么不用 `saved`：目录已经按书分页，`saved` 只有当前书的第一页，
 * 拿它当「全部文章」会漏掉别的书（打印少篇、浏览少篇，而且不报错）。
 *
 * 代价：1,033 篇约 222KB 明文 / 40KB gzip，一页 500 条只发三次。
 */
export interface UseArticleCatalogParams {
  articles: React.RefObject<ArticleRepoPort | null>
  /** 面板没打开就别拉（默认 true，供单测） */
  enabled?: boolean
}

export interface UseArticleCatalogResult {
  /** 全库目录（按建立时间升序，与目录分页同序） */
  metas: ArticleMeta[] | null
  /** 是否已拉全；`false` 时调用方回退自己的数据 */
  loaded: boolean
}

export function useArticleCatalog({ articles, enabled = true }: UseArticleCatalogParams): UseArticleCatalogResult {
  const [metas, setMetas] = useState<ArticleMeta[] | null>(null)
  const [loaded, setLoaded] = useState(false)
  const running = useRef(false)
  const done = useRef(false)

  useEffect(() => {
    if (!enabled || done.current || running.current) return
    const repo = articles.current
    if (!repo?.listMetaPage) {
      // 老仓储没有分页目录：标成已加载但为 null，调用方回退 `saved`。
      setLoaded(true)
      return
    }
    running.current = true
    let alive = true

    void (async () => {
      const all: ArticleMeta[] = []
      let cursor: string | null = null
      try {
        for (let i = 0; i < 10_000; i++) {
          const page: ArticleMetaPage | undefined = await repo.listMetaPage?.({ cursor, limit: META_PAGE_LIMIT_MAX })
          if (!page) break
          all.push(...page.articles)
          if (!page.hasMore || !page.nextCursor) break
          cursor = page.nextCursor
        }
        if (!alive) return
        setMetas(all)
        setLoaded(true)
        done.current = true
      } catch (e) {
        console.warn('[文章] 全库目录读取失败', e)
        if (alive) setLoaded(true)
      } finally {
        running.current = false
      }
    })()

    return () => {
      alive = false
    }
  }, [articles, enabled])

  return { metas, loaded }
}
