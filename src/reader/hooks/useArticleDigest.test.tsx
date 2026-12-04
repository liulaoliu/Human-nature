// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useArticleDigest } from './useArticleDigest'
import type { ArticleRepoPort } from '../../core/ports'
import type { ArticleDigestPage, ArticleDigestRow } from '../../core/articleDigest'

function row(id: string): ArticleDigestRow {
  return { id, title: id, sentences: [{ id: `${id}:s1`, text: 'A sentence.', languages: [{ at: '2026-10-19T00:00:00.000Z' }] }] }
}

function page(articles: ArticleDigestRow[], nextCursor: string | null): ArticleDigestPage {
  return { articles, nextCursor, hasMore: !!nextCursor }
}

function repoOf(pages: ArticleDigestPage[]) {
  const listDigestPage = vi.fn(async () => pages.shift() ?? page([], null))
  return { repo: { listDigestPage } as unknown as ArticleRepoPort, listDigestPage }
}

function refOf(repo: ArticleRepoPort | null) {
  // 必须稳定：ref 在 effect 依赖里，每次 render 新建就会无限 cleanup（`alive` 立刻被置 false）
  return { current: repo }
}

describe('useArticleDigest：语言点投影', () => {
  it('一页页翻到底，按顺序拼起来', async () => {
    const { repo, listDigestPage } = repoOf([page([row('a')], 'c2'), page([row('b')], null)])
    const articles = refOf(repo)
    const { result } = renderHook(() => useArticleDigest({ articles, pageLimit: 1 }))
    await waitFor(() => expect(result.current.rows?.map((r) => r.id)).toEqual(['a', 'b']))
    expect(listDigestPage).toHaveBeenCalledTimes(2)
    expect(result.current.loading).toBe(false)
  })

  it('拉过就不再拉：重新启用不重复扫全库', async () => {
    const { repo, listDigestPage } = repoOf([page([row('a')], null)])
    const articles = refOf(repo)
    const { result, rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) => useArticleDigest({ articles, enabled }),
      { initialProps: { enabled: true } },
    )
    await waitFor(() => expect(result.current.rows).not.toBeNull())
    rerender({ enabled: false })
    rerender({ enabled: true })
    await waitFor(() => expect(result.current.rows?.length).toBe(1))
    expect(listDigestPage).toHaveBeenCalledTimes(1)
  })

  it('没启用就不拉，rows 保持 null（调用方回退 saved）', () => {
    const { repo, listDigestPage } = repoOf([page([row('a')], null)])
    const articles = refOf(repo)
    const { result } = renderHook(() => useArticleDigest({ articles, enabled: false }))
    expect(result.current.rows).toBeNull()
    expect(listDigestPage).not.toHaveBeenCalled()
  })

  it('老仓储没有投影接口：不炸，rows 仍是 null', async () => {
    const articles = refOf({} as unknown as ArticleRepoPort)
    const { result } = renderHook(() => useArticleDigest({ articles }))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.rows).toBeNull()
  })

  it('拉失败降级不炸：rows 仍是 null，只 warn', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const repo = {
      listDigestPage: vi.fn(async () => {
        throw new Error('boom')
      }),
    } as unknown as ArticleRepoPort
    const articles = refOf(repo)
    const { result } = renderHook(() => useArticleDigest({ articles }))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.rows).toBeNull()
    expect(warn).toHaveBeenCalledWith('[文章] 语言点投影读取失败', expect.anything())
    warn.mockRestore()
  })

  it('全库真没有语言点：给空数组（不是 null），调用方据实显示空白', async () => {
    const { repo } = repoOf([page([], null)])
    const articles = refOf(repo)
    const { result } = renderHook(() => useArticleDigest({ articles }))
    await waitFor(() => expect(result.current.rows).toEqual([]))
  })
})
