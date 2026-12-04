import type { BookSummary } from '../core/ports'
import type { ReaderScreenProps } from './ReaderScreen'

/**
 * 已保存文章「目录」这组视图模型：书目录 + 当前书的分页状态。
 *
 * 抽出来的原因有两个：
 * 1. 这几项都是启动 hook（`useArticleBootstrap`）的原始输出，不属于任何业务状态，
 *    `ReaderApp` 只该搬一次，不该在 `model` 字面量里再摊开七八行；
 * 2. `ReaderApp` 已经贴着上帝文件上限（800 行），新字段放这里还能顺手写单测。
 * 纯函数：不读 localStorage、不碰 URL、不调 hook。
 */
export interface SavedCatalogSource {
  /** 书目录（`null` = 老服务端没有 `/books`，或还没加载完）。 */
  books: BookSummary[] | null
  /** 当前选中的范围：`全部` / `单篇` / 书名。 */
  savedBook: string
  setSavedBook: (value: string) => void
  savedHasMore: boolean
  savedLoadingMore: boolean
  loadMoreSaved: () => void
  /** 选择器搜索框的值（受控；搜索本身走服务端 `?q=`，见 `useArticleBootstrap`）。 */
  savedQuery: string
  setSavedQuery: (value: string) => void
}

export interface SavedCatalogModel {
  savedBooks: ReaderScreenProps['savedBooks']
  savedPaging: ReaderScreenProps['savedPaging']
}

export function savedCatalogModel(source: SavedCatalogSource): SavedCatalogModel {
  return {
    savedBooks: source.books,
    savedPaging: {
      scope: source.savedBook,
      onScopeChange: source.setSavedBook,
      hasMore: source.savedHasMore,
      loading: source.savedLoadingMore,
      onLoadMore: source.loadMoreSaved,
      query: source.savedQuery,
      onQueryChange: source.setSavedQuery,
    },
  }
}
