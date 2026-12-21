// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useArticleBootstrap } from './useArticleBootstrap'
import { installFakeStorage } from '../testStorage'

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  listMetaPage: vi.fn(),
  listBooks: vi.fn(),
  get: vi.fn(),
  reconcile: vi.fn(),
}))

vi.mock('../../adapters/articleRepo', () => ({
  createArticleRepo: () => ({
    list: mocks.list,
    listMetaPage: mocks.listMetaPage,
    listBooks: mocks.listBooks,
    get: mocks.get,
    reconcile: mocks.reconcile,
  }),
}))

let restoreStorage: () => void = () => {}

function mockBookFetch(ok = true) {
  const fn = vi.fn(async () => ({
    ok,
    status: ok ? 200 : 500,
    json: async () => ({ books: [] }),
  }))
  vi.stubGlobal('fetch', fn)
  return fn
}

function meta(id: string, title: string, book?: string) {
  return { id, title, ...(book ? { book } : {}), createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }
}

beforeEach(() => {
  restoreStorage = installFakeStorage()
  mocks.list.mockReset()
  mocks.listMetaPage.mockReset()
  mocks.listBooks.mockReset().mockResolvedValue(null)
  mocks.get.mockReset().mockResolvedValue(null)
  mocks.reconcile.mockReset().mockResolvedValue(undefined)
  localStorage.clear()
})
afterEach(() => {
  restoreStorage()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('useArticleBootstrap', () => {
  it('首屏拉「全部」的第一页目录；不碰全量 list', async () => {
    // 仓储没有分页接口时走全量回退，这条先覆盖「有分页接口」的正常路径。
    mocks.listMetaPage.mockResolvedValue({
      articles: [meta('a1', 'A'), meta('a2', 'B')],
      nextCursor: 'c2',
      hasMore: true,
    })
    mockBookFetch()

    const { result } = renderHook(() => useArticleBootstrap())
    await waitFor(() => expect(result.current.savedLoaded).toBe(true))

    expect(mocks.listMetaPage).toHaveBeenCalledWith({ book: undefined, cursor: null, limit: 100 })
    expect(result.current.saved.map((a) => a.id)).toEqual(['a1', 'a2'])
    expect(result.current.savedHasMore).toBe(true)
    expect(result.current.savedBook).toBe('全部')
    expect(mocks.list).not.toHaveBeenCalled()
  })

  it('加载更多用游标翻页，并留住了上一页', async () => {
    mocks.listMetaPage
      .mockResolvedValueOnce({ articles: [meta('a1', 'A')], nextCursor: 'c2', hasMore: true })
      .mockResolvedValueOnce({ articles: [meta('a2', 'B')], nextCursor: null, hasMore: false })
    mockBookFetch()

    const { result } = renderHook(() => useArticleBootstrap())
    await waitFor(() => expect(result.current.savedLoaded).toBe(true))

    await act(async () => {
      result.current.loadMoreSaved()
    })
    await waitFor(() => expect(result.current.savedHasMore).toBe(false))

    expect(mocks.listMetaPage).toHaveBeenLastCalledWith({ book: undefined, cursor: 'c2', limit: 100 })
    expect(result.current.saved.map((a) => a.id)).toEqual(['a1', 'a2'])
  })

  it('同一篇被两个范围各拉一次时按 id 去重', async () => {
    mocks.listMetaPage.mockResolvedValue({ articles: [meta('a1', 'A')], nextCursor: null, hasMore: true })
    mockBookFetch()

    const { result } = renderHook(() => useArticleBootstrap())
    await waitFor(() => expect(result.current.savedLoaded).toBe(true))
    await act(async () => {
      result.current.loadMoreSaved()
    })
    await waitFor(() => expect(result.current.saved).toHaveLength(1))
  })

  it('切换书 → 拉那一本的第一页，book 参数按「单篇」映射成空串', async () => {
    mocks.listBooks.mockResolvedValue([{ book: 'Book A', count: 2 }, { book: null, count: 1 }])
    mocks.listMetaPage.mockResolvedValue({ articles: [meta('a1', 'A', 'Book A')], nextCursor: null, hasMore: false })
    mockBookFetch()

    const { result } = renderHook(() => useArticleBootstrap())
    await waitFor(() => expect(result.current.books).toEqual([{ book: 'Book A', count: 2 }, { book: null, count: 1 }]))
    await waitFor(() => expect(result.current.savedBook).toBe('全部'))

    await act(async () => {
      result.current.setSavedBook('单篇')
    })
    await waitFor(() =>
      expect(mocks.listMetaPage).toHaveBeenLastCalledWith({ book: '', cursor: null, limit: 100 }),
    )

    await act(async () => {
      result.current.setSavedBook('Book A')
    })
    await waitFor(() =>
      expect(mocks.listMetaPage).toHaveBeenLastCalledWith({ book: 'Book A', cursor: null, limit: 100 }),
    )
  })

  it('存下来的书已经不存在时回落到「全部」', async () => {
    localStorage.setItem('reader:savedBook', 'Removed Book')
    mocks.listBooks.mockResolvedValue([{ book: 'Book A', count: 1 }])
    mocks.listMetaPage.mockResolvedValue({ articles: [meta('a1', 'A', 'Book A')], nextCursor: null, hasMore: false })
    mockBookFetch()

    const { result } = renderHook(() => useArticleBootstrap())
    await waitFor(() => expect(result.current.books).not.toBeNull())
    await waitFor(() => expect(result.current.savedBook).toBe('全部'))
  })

  it('老服务端没有分页接口 → 退回全量 list，并把对账放到后台', async () => {
    const calls: string[] = []
    const list = [{ id: 'a1', title: 'A', sentences: [] }]
    mocks.listMetaPage.mockResolvedValue(undefined)
    mocks.list.mockImplementation(async () => {
      calls.push('list')
      return list
    })
    mocks.reconcile.mockImplementation(async () => {
      calls.push('reconcile')
    })
    mockBookFetch()

    const { result } = renderHook(() => useArticleBootstrap())
    await waitFor(() => expect(result.current.savedLoaded).toBe(true))
    await waitFor(() => expect(mocks.reconcile).toHaveBeenCalled())

    expect(calls[0]).toBe('list')
    expect(result.current.saved).toEqual(list)
    expect(result.current.articles.current).toBeTruthy()
    await waitFor(() => expect(result.current.book).toEqual({ books: [] }))
    expect(result.current.bookError).toBe(false)
  })

  it('恢复上次文章只取那一篇正文，不拉全量', async () => {
    const article = { id: 'a1', title: 'A', sentences: [] }
    const full = [article, { id: 'a2', title: 'B', sentences: [] }]
    localStorage.setItem('reader:last', JSON.stringify({ id: 'a1', key: null }))
    mocks.listMetaPage.mockResolvedValue({ articles: [meta('a1', 'A')], nextCursor: null, hasMore: false })
    mocks.get.mockResolvedValue(article)
    mocks.list.mockResolvedValue(full)
    mockBookFetch()

    const { result } = renderHook(() => useArticleBootstrap())
    await waitFor(() => expect(result.current.savedLoaded).toBe(true))
    expect(mocks.get).toHaveBeenCalledWith('a1')
    expect(mocks.list).not.toHaveBeenCalled()
    await act(async () => {
      await result.current.ensureSavedFull()
    })
    expect(result.current.saved).toEqual(full)
  })

  it('目录里只有占位（正文空），全量由 ensureSavedFull 懒加载', async () => {
    const full = {
      id: 'a1',
      title: 'A',
      text: 'Full body',
      paragraphs: [],
      sentences: [],
      updatedAt: '2026-01-01T00:00:00.000Z',
    }
    localStorage.setItem('reader:last', JSON.stringify({ id: 'a1', key: null }))
    mocks.listMetaPage.mockResolvedValue({
      articles: [meta('a1', 'A'), meta('a2', 'B')],
      nextCursor: null,
      hasMore: false,
    })
    mocks.get.mockResolvedValue(full)
    mocks.list.mockResolvedValue([full, { ...full, id: 'a2', title: 'B' }])
    mockBookFetch()

    const { result } = renderHook(() => useArticleBootstrap())
    await waitFor(() => expect(result.current.savedLoaded).toBe(true))
    expect(mocks.list).not.toHaveBeenCalled()
    expect(result.current.saved).toHaveLength(2)
    expect(result.current.saved.find((a) => a.id === 'a1')?.text).toBe('Full body')
    expect(result.current.saved.find((a) => a.id === 'a2')?.text).toBe('')

    await act(async () => {
      await result.current.ensureSavedFull()
    })
    expect(mocks.list).toHaveBeenCalledTimes(1)
    expect(result.current.saved.find((a) => a.id === 'a2')?.text).toBe('Full body')
  })

  it('迁移失败只 warn，不挡列表', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    mocks.listMetaPage.mockResolvedValue(undefined)
    mocks.reconcile.mockRejectedValue(new Error('sqlite down'))
    mocks.list.mockResolvedValue([])
    mockBookFetch()

    const { result } = renderHook(() => useArticleBootstrap())
    await waitFor(() => expect(result.current.savedLoaded).toBe(true))
    await waitFor(() => expect(warn).toHaveBeenCalledWith('[文章] 启动迁移失败', expect.any(Error)))
    expect(result.current.saved).toEqual([])
  })

  it('列表失败不静默，标记 loaded 并提示', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const onError = vi.fn()
    mocks.listMetaPage.mockRejectedValue(new Error('indexeddb blocked'))
    mocks.list.mockRejectedValue(new Error('indexeddb blocked'))
    mockBookFetch()

    const { result } = renderHook(() => useArticleBootstrap(onError))
    await waitFor(() => expect(onError).toHaveBeenCalledWith(expect.stringContaining('已保存文章读取失败')))

    expect(warn).toHaveBeenCalledWith('[文章] 目录分页读取失败', expect.any(Error))
    expect(result.current.savedHasMore).toBe(false)
    expect(result.current.saved).toEqual([])
  })

  it('内置目录取不到时置 bookError', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    mocks.listMetaPage.mockResolvedValue({ articles: [], nextCursor: null, hasMore: false })
    mockBookFetch(false)

    const { result } = renderHook(() => useArticleBootstrap())
    await waitFor(() => expect(result.current.bookError).toBe(true))
    expect(result.current.book).toBeNull()
  })

  it('搜索词去抖后才请求服务端，并把 q 带上', async () => {
    mocks.listMetaPage.mockResolvedValue({ articles: [meta('a1', 'A')], nextCursor: null, hasMore: false })
    mockBookFetch()

    const { result } = renderHook(() => useArticleBootstrap())
    await waitFor(() => expect(result.current.savedLoaded).toBe(true))
    mocks.listMetaPage.mockClear()

    // 连着敲三个字母：只该发一次请求（等 250ms 停了再发）。
    act(() => {
      result.current.setSavedQuery('g')
      result.current.setSavedQuery('gr')
      result.current.setSavedQuery('gre')
    })
    expect(result.current.savedQuery).toBe('gre')
    await waitFor(() => expect(mocks.listMetaPage).toHaveBeenCalledWith({ book: undefined, cursor: null, limit: 100, q: 'gre' }))
    expect(mocks.listMetaPage).toHaveBeenCalledTimes(1)
  })

  it('搜索与不搜各用一份游标，不会互相翻页', async () => {
    mocks.listMetaPage.mockResolvedValue({ articles: [meta('a1', 'A')], nextCursor: 'c2', hasMore: true })
    mockBookFetch()

    const { result } = renderHook(() => useArticleBootstrap())
    await waitFor(() => expect(result.current.savedLoaded).toBe(true))

    await act(async () => {
      result.current.setSavedQuery('green')
    })
    await waitFor(() => expect(mocks.listMetaPage).toHaveBeenCalledWith({ book: undefined, cursor: null, limit: 100, q: 'green' }))

    // 搜索态下点「加载更多」必须用搜索自己的游标（c2），而不是「全部」那份。
    await act(async () => {
      result.current.loadMoreSaved()
    })
    await waitFor(() =>
      expect(mocks.listMetaPage).toHaveBeenLastCalledWith({ book: undefined, cursor: 'c2', limit: 100, q: 'green' }),
    )
  })

  it('清空搜索立刻回到「不搜」那份目录，不用等去抖', async () => {
    mocks.listMetaPage.mockResolvedValue({ articles: [meta('a1', 'A')], nextCursor: null, hasMore: false })
    mockBookFetch()

    const { result } = renderHook(() => useArticleBootstrap())
    await waitFor(() => expect(result.current.savedLoaded).toBe(true))

    await act(async () => {
      result.current.setSavedQuery('green')
    })
    await waitFor(() => expect(mocks.listMetaPage).toHaveBeenCalledWith({ book: undefined, cursor: null, limit: 100, q: 'green' }))

    const before = mocks.listMetaPage.mock.calls.length
    act(() => {
      result.current.setSavedQuery('')
    })
    // 清空是立即生效的：`savedQuery` 当场变空（输入框不留字），
    // 且「不搜」那份第一页已经缓存过，不需要再请求一次。
    expect(result.current.savedQuery).toBe('')
    await act(async () => {})
    expect(mocks.listMetaPage.mock.calls.length).toBe(before)
  })
})
