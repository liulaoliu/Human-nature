import { afterEach, describe, expect, it, vi } from 'vitest'
import { storeHealth, storeRequest } from './storeApi'

type PrefetchGlobal = {
  __storePrefetch?: Record<string, Promise<Response | null>>
}

const g = globalThis as PrefetchGlobal

function response(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response
}

afterEach(() => {
  delete g.__storePrefetch
})

describe('storeRequest：首屏预取', () => {
  it('消费 index.html 预取的响应，不再发第二次请求', async () => {
    g.__storePrefetch = {
      '/api/store/articles': Promise.resolve(response({ ok: true, articles: [{ id: 'a1' }] })),
    }
    const fetchImpl = vi.fn()

    const out = await storeRequest<{ ok: boolean; articles: { id: string }[] }>('/articles', {}, fetchImpl as never)

    expect(out.articles[0]?.id).toBe('a1')
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(g.__storePrefetch?.['/api/store/articles']).toBeUndefined()
  })

  it('只消费一次：后续再读同一路径会正常发请求', async () => {
    g.__storePrefetch = {
      '/api/store/articles': Promise.resolve(response({ ok: true, articles: [] })),
    }
    const fetchImpl = vi.fn().mockResolvedValue(response({ ok: true, articles: [{ id: 'a2' }] }))

    await storeRequest('/articles', {}, fetchImpl as never)
    const second = await storeRequest<{ articles: { id: string }[] }>('/articles', {}, fetchImpl as never)

    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(second.articles[0]?.id).toBe('a2')
  })

  it('预取为空 / 失败时回退到正常请求', async () => {
    g.__storePrefetch = {
      '/api/store/learning': Promise.resolve(null),
      '/api/store/articles': Promise.reject(new Error('offline')),
    }
    const fetchImpl = vi.fn().mockResolvedValue(response({ ok: true, value: { version: 1 } }))

    const a = await storeRequest<{ ok: boolean }>('/learning', {}, fetchImpl as never)
    const b = await storeRequest<{ ok: boolean }>('/articles', {}, fetchImpl as never)

    expect(a.ok).toBe(true)
    expect(b.ok).toBe(true)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('非 GET 不消费预取（预取只读接口）', async () => {
    const pending = Promise.resolve(response({ ok: true }))
    g.__storePrefetch = { '/api/store/articles': pending }
    const fetchImpl = vi.fn().mockResolvedValue(response({ ok: true }))

    await storeRequest('/articles', { method: 'POST', body: '{}' }, fetchImpl as never)

    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(g.__storePrefetch?.['/api/store/articles']).toBe(pending)
  })

  it('健康检查也消费预取（提前打开 SQLite / 调度维护）', async () => {
    g.__storePrefetch = {
      '/api/store/health': Promise.resolve(response({ ok: true })),
    }
    const fetchImpl = vi.fn()

    await expect(storeHealth(fetchImpl as never)).resolves.toBe(true)

    expect(fetchImpl).not.toHaveBeenCalled()
    expect(g.__storePrefetch?.['/api/store/health']).toBeUndefined()
  })
})
