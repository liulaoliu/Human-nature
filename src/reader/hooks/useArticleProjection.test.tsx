// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useArticleProjection } from './useArticleProjection'
import type { ArticleMetaPage, ArticleRepoPort } from '../../core/ports'
import type { ArticleDigestPage } from '../../core/articleDigest'
import type { Sentence } from '../../types/document'

const digestPage = (): ArticleDigestPage => ({
  articles: [
    {
      id: 'far',
      title: '别的书',
      sentences: [{ id: 'far:s1', text: 'A point.', languages: [{ at: '2026-10-19T00:00:00.000Z' }] }],
    },
  ],
  nextCursor: null,
  hasMore: false,
})

const emptyPage = (): ArticleDigestPage => ({ articles: [], nextCursor: null, hasMore: false })

const metaPage = (): ArticleMetaPage => ({
  articles: [{ id: 'm1', title: 'M1', updatedAt: '2026-10-19T00:00:00.000Z' }],
  nextCursor: null,
  hasMore: false,
})

/**
 * 必须稳定：`articles` 在 hook 的 effect 依赖里，每次 render 新建就会无限 cleanup
 * （`alive` 立刻被置 false，异步结果永远写不回去）—— 这是写这类 hook 测试最容易踩的坑。
 */
function refOf(repo: ArticleRepoPort | null) {
  return { current: repo }
}

const saved = [{ id: 'page1', title: '当前页', sentences: [{ id: 's1', text: 'Only here.' }] as unknown as Sentence[] }]

describe('useArticleProjection：投影打包', () => {
  it('投影拉到了就用它，自动补全不吃当前页', async () => {
    const repo = { listDigestPage: vi.fn(async () => digestPage()) } as unknown as ArticleRepoPort
    const articles = refOf(repo)
    const { result } = renderHook(() =>
      useArticleProjection({ articles, digestEnabled: true, catalogEnabled: false, fullEnabled: false, saved }),
    )
    await waitFor(() => expect(result.current.digest?.map((r) => r.id)).toEqual(['far']))
    expect(result.current.articlesForAutofill.map((a) => a.id)).toEqual(['far'])
  })

  it('投影是空数组也算「拉到了」：不回退当前页', async () => {
    const repo = { listDigestPage: vi.fn(async () => emptyPage()) } as unknown as ArticleRepoPort
    const articles = refOf(repo)
    const { result } = renderHook(() =>
      useArticleProjection({ articles, digestEnabled: true, catalogEnabled: false, fullEnabled: false, saved }),
    )
    await waitFor(() => expect(result.current.digest).toEqual([]))
    expect(result.current.articlesForAutofill).toEqual([])
  })

  it('投影还没拉到：回退当前页（首屏不空）', () => {
    const articles = refOf({} as unknown as ArticleRepoPort)
    const { result } = renderHook(() =>
      useArticleProjection({ articles, digestEnabled: true, catalogEnabled: false, fullEnabled: false, saved }),
    )
    expect(result.current.digest).toBeNull()
    expect(result.current.articlesForAutofill.map((a) => a.id)).toEqual(['page1'])
  })

  it('整份正文只在 fullEnabled 时拉：日志/打印/浏览都不该触发', async () => {
    const onNeedFull = vi.fn()
    const repo = {
      listDigestPage: vi.fn(async () => digestPage()),
      listMetaPage: vi.fn(async () => metaPage()),
    } as unknown as ArticleRepoPort
    const articles = refOf(repo)

    const { rerender } = renderHook(
      ({ full }: { full: boolean }) =>
        useArticleProjection({ articles, digestEnabled: true, catalogEnabled: true, fullEnabled: full, onNeedFull, saved }),
      { initialProps: { full: false } },
    )
    expect(onNeedFull).not.toHaveBeenCalled()

    rerender({ full: true })
    await waitFor(() => expect(onNeedFull).toHaveBeenCalledTimes(1))
  })

  it('目录只在 catalogEnabled 时拉', () => {
    const listMetaPage = vi.fn(async () => metaPage())
    const articles = refOf({ listMetaPage } as unknown as ArticleRepoPort)
    const { result } = renderHook(() =>
      useArticleProjection({ articles, digestEnabled: false, catalogEnabled: false, fullEnabled: false, saved }),
    )
    expect(listMetaPage).not.toHaveBeenCalled()
    expect(result.current.catalog).toBeNull()
  })
})
