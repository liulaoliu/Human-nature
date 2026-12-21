// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useArticleCatalog } from './useArticleCatalog'
import type { ArticleMeta, ArticleMetaPage, ArticleRepoPort } from '../../core/ports'

function meta(id: string): ArticleMeta {
  return { id, title: id, updatedAt: '2026-10-19T00:00:00.000Z' }
}

function page(articles: ArticleMeta[], nextCursor: string | null): ArticleMetaPage {
  return { articles, nextCursor, hasMore: !!nextCursor }
}

function refOf(repo: ArticleRepoPort | null) {
  // 必须稳定：ref 在 effect 依赖里，每次 render 新建就会无限 cleanup（`alive` 立刻被置 false）
  return { current: repo }
}

describe('useArticleCatalog：全库轻量目录', () => {
  it('一页页翻到底拼出全库目录', async () => {
    const pages = [page([meta('a')], 'c2'), page([meta('b')], null)]
    const listMetaPage = vi.fn(async () => pages.shift() ?? page([], null))
    const articles = refOf({ listMetaPage } as unknown as ArticleRepoPort)
    const { result } = renderHook(() => useArticleCatalog({ articles }))
    await waitFor(() => expect(result.current.metas?.map((m) => m.id)).toEqual(['a', 'b']))
    expect(listMetaPage).toHaveBeenCalledTimes(2)
    expect(result.current.loaded).toBe(true)
  })

  it('没启用就保持 null（调用方回退当前页）', () => {
    const listMetaPage = vi.fn()
    const articles = refOf({ listMetaPage } as unknown as ArticleRepoPort)
    const { result } = renderHook(() => useArticleCatalog({ articles, enabled: false }))
    expect(result.current.metas).toBeNull()
    expect(listMetaPage).not.toHaveBeenCalled()
  })

  it('老仓储没有分页目录：保持 null，不炸', async () => {
    const articles = refOf({} as unknown as ArticleRepoPort)
    const { result } = renderHook(() => useArticleCatalog({ articles }))
    await waitFor(() => expect(result.current.loaded).toBe(true))
    expect(result.current.metas).toBeNull()
  })

  it('拉失败只 warn，metas 保持 null', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const listMetaPage = vi.fn(async () => {
      throw new Error('nope')
    })
    const articles = refOf({ listMetaPage } as unknown as ArticleRepoPort)
    const { result } = renderHook(() => useArticleCatalog({ articles }))
    await waitFor(() => expect(result.current.loaded).toBe(true))
    expect(result.current.metas).toBeNull()
    expect(warn).toHaveBeenCalledWith('[文章] 全库目录读取失败', expect.anything())
    warn.mockRestore()
  })

  it('空库给空数组（不是 null），打印面板据实显示没有文章', async () => {
    const listMetaPage = vi.fn(async () => page([], null))
    const articles = refOf({ listMetaPage } as unknown as ArticleRepoPort)
    const { result } = renderHook(() => useArticleCatalog({ articles }))
    await waitFor(() => expect(result.current.metas).toEqual([]))
  })
})
