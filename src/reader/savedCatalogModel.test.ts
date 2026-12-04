import { describe, expect, it, vi } from 'vitest'
import { savedCatalogModel } from './savedCatalogModel'
import type { BookSummary } from '../core/ports'

const books: BookSummary[] = [
  { book: 'Book A', count: 5 },
  { book: null, count: 3 },
]

const noop = () => {}

function source(over: Partial<Parameters<typeof savedCatalogModel>[0]> = {}) {
  return {
    books,
    savedBook: '全部',
    setSavedBook: noop,
    savedHasMore: false,
    savedLoadingMore: false,
    loadMoreSaved: noop,
    savedQuery: '',
    setSavedQuery: noop,
    ...over,
  }
}

describe('savedCatalogModel（已保存目录的视图模型）', () => {
  it('书目录原样透传，null 也保留（调用方靠它判断要不要回退自己数）', () => {
    expect(savedCatalogModel(source()).savedBooks).toBe(books)
    expect(savedCatalogModel(source({ books: null })).savedBooks).toBeNull()
  })

  it('分页状态按字段搬运，不重新算 hasMore / loading', () => {
    const { savedPaging } = savedCatalogModel(source({ savedHasMore: true, savedLoadingMore: true }))
    expect(savedPaging.hasMore).toBe(true)
    expect(savedPaging.loading).toBe(true)
  })

  it('scope 就是 savedBook，回调原样接线（不在这一层做「存的书不存在」校验）', () => {
    const onScopeChange = vi.fn()
    const onLoadMore = vi.fn()
    const { savedPaging } = savedCatalogModel(
      source({ savedBook: 'Book A', setSavedBook: onScopeChange, loadMoreSaved: onLoadMore }),
    )
    expect(savedPaging.scope).toBe('Book A')
    savedPaging.onScopeChange('单篇')
    savedPaging.onLoadMore()
    expect(onScopeChange).toHaveBeenCalledWith('单篇')
    expect(onLoadMore).toHaveBeenCalledTimes(1)
  })

  it('搜索词也按字段搬运，回调原样接线（搜索本身在服务端做，这一层不查）', () => {
    const onQueryChange = vi.fn()
    const { savedPaging } = savedCatalogModel(source({ savedQuery: 'green', setSavedQuery: onQueryChange }))
    expect(savedPaging.query).toBe('green')
    savedPaging.onQueryChange('tech')
    expect(onQueryChange).toHaveBeenCalledWith('tech')
  })
})
