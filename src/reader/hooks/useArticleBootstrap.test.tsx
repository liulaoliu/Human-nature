// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useArticleBootstrap } from './useArticleBootstrap'
import { installFakeStorage } from '../testStorage'

const mocks = vi.hoisted(() => ({ list: vi.fn(), listMeta: vi.fn(), get: vi.fn(), reconcile: vi.fn() }))
vi.mock('../../adapters/articleRepo', () => ({
  createArticleRepo: () => ({ list: mocks.list, listMeta: mocks.listMeta, get: mocks.get, reconcile: mocks.reconcile }),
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

beforeEach(() => {
  restoreStorage = installFakeStorage()
  mocks.list.mockReset()
  mocks.listMeta.mockReset().mockResolvedValue(null)
  mocks.get.mockReset().mockResolvedValue(null)
  mocks.reconcile.mockReset().mockResolvedValue(undefined)
  localStorage.clear()
})
afterEach(() => {
  restoreStorage()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('useArticleBootstrap', () => {
  it('先取列表，再把对账放到后台；内置目录并行加载', async () => {
    const calls: string[] = []
    const list = [{ id: 'a1', title: 'A', sentences: [] }]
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

  it('恢复上次文章只取单篇，全量列表在后台补齐', async () => {
    const article = { id: 'a1', title: 'A', sentences: [] }
    const full = [article, { id: 'a2', title: 'B', sentences: [] }]
    localStorage.setItem('reader:last', JSON.stringify({ id: 'a1', key: null }))
    mocks.listMeta.mockResolvedValue([])
    mocks.get.mockResolvedValue(article)
    mocks.list.mockResolvedValue(full)
    mockBookFetch()

    const { result } = renderHook(() => useArticleBootstrap())
    await waitFor(() => expect(result.current.savedLoaded).toBe(true))
    expect(mocks.get).toHaveBeenCalledWith('a1')
    expect(result.current.saved).toEqual([article])
    expect(mocks.list).not.toHaveBeenCalled()
    await act(async () => {
      await result.current.ensureSavedFull()
    })
    expect(result.current.saved).toEqual(full)
  })

  it('有目录元数据时先占位，打开哪篇才取正文；全量由 ensureSavedFull 懒加载', async () => {
    const full = { id: 'a1', title: 'A', text: 'Full body', paragraphs: [], sentences: [], updatedAt: '2026-01-01T00:00:00.000Z' }
    const meta = [
      { id: 'a1', title: 'A', updatedAt: '2026-01-01T00:00:00.000Z' },
      { id: 'a2', title: 'B', updatedAt: '2026-01-02T00:00:00.000Z' },
    ]
    localStorage.setItem('reader:last', JSON.stringify({ id: 'a1', key: null }))
    mocks.listMeta.mockResolvedValue(meta)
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
    mocks.reconcile.mockRejectedValue(new Error('sqlite down'))
    mocks.list.mockResolvedValue([])
    mockBookFetch()

    const { result } = renderHook(() => useArticleBootstrap())
    await waitFor(() => expect(result.current.savedLoaded).toBe(true))
    await waitFor(() => expect(warn).toHaveBeenCalledWith('[文章] 启动迁移失败', expect.any(Error)))
    expect(result.current.saved).toEqual([])
  })

  it('列表失败不静默，标记 loaded 并保留空表', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const onError = vi.fn()
    mocks.list.mockRejectedValue(new Error('indexeddb blocked'))
    mockBookFetch()

    const { result } = renderHook(() => useArticleBootstrap(onError))
    await waitFor(() => expect(result.current.savedLoaded).toBe(true))

    expect(warn).toHaveBeenCalledWith('[文章] 已保存列表加载失败', expect.any(Error))
    expect(onError).toHaveBeenCalledWith(expect.stringContaining('已保存文章读取失败'))
    expect(result.current.saved).toEqual([])
  })

  it('内置目录取不到时置 bookError', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    mocks.list.mockResolvedValue([])
    mockBookFetch(false)

    const { result } = renderHook(() => useArticleBootstrap())
    await waitFor(() => expect(result.current.bookError).toBe(true))
    expect(result.current.book).toBeNull()
  })
})
