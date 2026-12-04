import { useEffect, useMemo, type RefObject } from 'react'
import type { ArticleMeta, ArticleRepoPort } from '../../core/ports'
import type { Sentence } from '../../types/document'
import type { ArticleDigestRow } from '../../core/articleDigest'
import { useArticleDigest } from './useArticleDigest'
import { useArticleCatalog } from './useArticleCatalog'

/** 自动补全只读句子的这四样，投影行与正文行都满足。 */
export type AutofillArticle = { id: string; sentences: Pick<Sentence, 'id' | 'text' | 'language' | 'languages'>[] }

/**
 * 「要扫全库、但其实只读一小块」的两种投影，打包成一个出口。
 *
 * 为什么单独有这一层：日志 / 打印索引 / 全库浏览 / 跨文章语言点自动补全以前都调
 * `ensureSavedFull()` 拉整份 payload（1,033 篇 23.9MB）。实测它们真正需要的：
 *   - 日志 / 自动补全：**带语言点的句子**（0.44MB）→ `digest`
 *   - 打印索引 / 词库浏览：**id + 标题 + 别名**（222KB）→ `catalog`
 *
 * 三条约束（改动时别破坏）：
 *   1. `digest` / `catalog` 为 `null` 表示「还没拉到 / 拉不了」，调用方必须回退；
 *      空数组是有效值（全库真没有），**不能**当「没拉到」处理；
 *   2. 面板没打开就别扫（`enabled` 由调用方按 URL 面板状态给）；
 *   3. 拉过一次就记住，关掉面板再打开不重扫。
 */
export interface UseArticleProjectionParams {
  articles: RefObject<ArticleRepoPort | null>
  /** 日志 / 全库浏览要语言点投影 */
  digestEnabled: boolean
  /** 打印面板 / 词库浏览要全库目录 */
  catalogEnabled: boolean
  /**
   * 只有「导出备份 / 导出文章包」要**整份正文**（它要把每篇的 text/paragraphs/sentences
   * 原样写进 JSON）。以前日志、打印、浏览也走这条，一开面板就拉 23.9MB —— 那是债 #6 的根。
   */
  fullEnabled: boolean
  /** 拉整份正文（`useArticleBootstrap` 的 `ensureSavedFull`） */
  onNeedFull?: () => void
  /** 回退用：已加载的那几页（目录分页后只有当前书前几页） */
  saved: { id: string; title: string; sentences: Sentence[] }[]
}

export interface UseArticleProjectionResult {
  /** 语言点投影；`null` = 没拉到，调用方回退 */
  digest: ArticleDigestRow[] | null
  /** 全库轻量目录；`null` = 没拉到，调用方回退 */
  catalog: ArticleMeta[] | null
  /** 自动补全用：投影优先、没拉到回退当前页 */
  articlesForAutofill: AutofillArticle[]
}

export function useArticleProjection({
  articles,
  digestEnabled,
  catalogEnabled,
  fullEnabled,
  onNeedFull,
  saved,
}: UseArticleProjectionParams): UseArticleProjectionResult {
  const { rows: digest } = useArticleDigest({ articles, enabled: digestEnabled })
  const { metas: catalog } = useArticleCatalog({ articles, enabled: catalogEnabled })

  // 整份正文只给导出用：其余面板都吃投影，别再顺手把 23.9MB 拉下来。
  useEffect(() => {
    if (fullEnabled) onNeedFull?.()
  }, [fullEnabled, onNeedFull])

  const articlesForAutofill = useMemo<AutofillArticle[]>(
    () =>
      digest
        ? digest.map((r) => ({ id: r.id, sentences: r.sentences }))
        : saved.map((a) => ({ id: a.id, sentences: a.sentences })),
    [digest, saved],
  )

  return { digest, catalog, articlesForAutofill }
}
