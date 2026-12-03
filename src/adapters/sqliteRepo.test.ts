import { afterEach, describe, expect, it, vi } from 'vitest'
import { createLibrary } from '../core/vocab'
import { vocabItem } from '../core/testFixtures'
import { MemoryVocabRepo, HybridVocabRepo } from './vocabRepo'
import { MemoryArticleRepo, HybridArticleRepo } from './articleRepo'
import type { SavedArticle } from '../core/ports'

const lib = (n: number) => ({
  ...createLibrary(),
  items: Array.from({ length: n }, (_, i) => vocabItem({ id: `w${i}`, word: `w${i}`, lemma: `w${i}` })),
})

const article = (id: string, updatedAt = '2026-01-01T00:00:00.000Z'): SavedArticle => ({
  id,
  title: id,
  text: `text-${id}`,
  paragraphs: [],
  sentences: [],
  sourceKey: null,
  updatedAt,
})

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function mockStore(handlers: Record<string, (init?: RequestInit) => Response>) {
  const calls: { path: string; init?: RequestInit }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input)
      calls.push({ path, init })
      const fn = handlers[path]
      if (!fn) return jsonResponse({ ok: false, error: 'not found' }, 404)
      return fn(init)
    }),
  )
  return calls
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('HybridVocabRepo：SQLite 优先，IndexedDB 兜底', () => {
  it('服务端空库时把 IndexedDB 旧词库迁上去', async () => {
    const local = new MemoryVocabRepo()
    await local.save(lib(3))
    const calls = mockStore({
      '/api/store/health': () => jsonResponse({ ok: true }),
      '/api/store/vocab': () => jsonResponse({ ok: true, value: null }),
      '/api/store/vocab/if-empty': (init) => {
        const body = JSON.parse(String(init?.body))
        return jsonResponse({ ok: true, migrated: true, value: body })
      },
    })

    const repo = new HybridVocabRepo(local)
    const loaded = await repo.load()
    expect(loaded.items).toHaveLength(3)
    expect(calls.map((c) => c.path)).toContain('/api/store/vocab/if-empty')
  })

  it('服务端已有词库时以 SQLite 为准，不被旧 IndexedDB 覆盖', async () => {
    const local = new MemoryVocabRepo()
    await local.save(lib(2))
    mockStore({
      '/api/store/health': () => jsonResponse({ ok: true }),
      '/api/store/vocab': () =>
        jsonResponse({ ok: true, value: lib(7), updatedAt: '2026-10-01T00:00:00.000Z' }),
    })

    const repo = new HybridVocabRepo(local)
    expect((await repo.load()).items).toHaveLength(7)
  })

  it('保存写 SQLite，同时镜像 IndexedDB', async () => {
    const local = new MemoryVocabRepo()
    const calls = mockStore({
      '/api/store/health': () => jsonResponse({ ok: true }),
      '/api/store/vocab': (init) => {
        if (init?.method === 'PUT') return jsonResponse({ ok: true })
        return jsonResponse({ ok: true, value: null })
      },
    })

    const repo = new HybridVocabRepo(local)
    await repo.load()
    await repo.save(lib(4))
    expect(calls.some((c) => c.path === '/api/store/vocab' && c.init?.method === 'PUT')).toBe(true)
    expect((await local.load()).items).toHaveLength(4)
  })

  it('保存时把「我读到的那一版」带回去（乐观锁的 base）', async () => {
    const local = new MemoryVocabRepo()
    const calls = mockStore({
      '/api/store/health': () => jsonResponse({ ok: true }),
      '/api/store/vocab': (init) =>
        init?.method === 'PUT'
          ? jsonResponse({ ok: true, updatedAt: 'v2' })
          : jsonResponse({ ok: true, value: lib(3), updatedAt: 'v1' }),
    })

    const repo = new HybridVocabRepo(local)
    await repo.load()
    await repo.save(lib(4))
    const put = calls.filter((c) => c.init?.method === 'PUT').at(-1)
    expect(new Headers(put?.init?.headers as HeadersInit).get('X-Vocab-Base')).toBe('v1')

    // 写成功后版本号换成服务端返回的那个，下一次写才对得上
    await repo.save(lib(5))
    const second = calls.filter((c) => c.init?.method === 'PUT').at(-1)
    expect(new Headers(second?.init?.headers as HeadersInit).get('X-Vocab-Base')).toBe('v2')
  })

  it('别处先写过：409 自动合并一次并写回，本页改动不丢', async () => {
    const local = new MemoryVocabRepo()
    await local.save(lib(9))
    let rejected = 0
    mockStore({
      '/api/store/health': () => jsonResponse({ ok: true }),
      '/api/store/vocab': (init) => {
        if (init?.method === 'PUT') {
          rejected++
          // 第一次冲突；合并重试带新 base 再写就放行
          return rejected === 1
            ? jsonResponse({ ok: false, error: '词库已被其它页面改过', updatedAt: 'v2', count: 12 }, 409)
            : jsonResponse({ ok: true, updatedAt: 'v3' })
        }
        return jsonResponse({ ok: true, value: lib(3), updatedAt: 'v1' })
      },
    })

    const repo = new HybridVocabRepo(local)
    await repo.load()
    await repo.save(lib(4))
    // 首次 409 + 合并后重试一次（见 HybridVocabRepo.mergeAfterConflict）
    expect(rejected).toBe(2)
    // 合并结果落回本地：本页新增的词条没有因为冲突丢掉
    expect((await local.load()).items).toHaveLength(4)
  })

  it('409 且合并重试仍冲突：本页只读、本地保留改动，重新 load 才放行', async () => {
    const local = new MemoryVocabRepo()
    await local.save(lib(9))
    let rejected = 0
    mockStore({
      '/api/store/health': () => jsonResponse({ ok: true }),
      '/api/store/vocab': (init) => {
        if (init?.method === 'PUT') {
          rejected++
          // 前两次都冲突：首次写 + 合并重试都失败 → 进入只读
          return rejected <= 2
            ? jsonResponse({ ok: false, error: '词库已被其它页面改过', updatedAt: `v${rejected + 1}`, count: 12 }, 409)
            : jsonResponse({ ok: true, updatedAt: 'v4' })
        }
        return jsonResponse({ ok: true, value: lib(3), updatedAt: 'v1' })
      },
    })

    const repo = new HybridVocabRepo(local)
    await repo.load()
    await expect(repo.save(lib(4))).rejects.toThrow(/改过/)
    // 冲突不丢改动：本地留下这一版并置脏，刷新后还能合并回来
    expect((await local.load()).items).toHaveLength(4)
    expect(await local.isDirty?.()).toBe(true)

    // 本页只读：再存不再发 PUT
    await expect(repo.save(lib(4))).rejects.toThrow(/改过/)
    expect(rejected).toBe(2)

    // 重新 load 拿到服务端版本后放行
    await repo.load()
    await repo.save(lib(4))
    expect(rejected).toBe(3)
  })

  it('服务不可用时完全回退 IndexedDB', async () => {
    const local = new MemoryVocabRepo()
    await local.save(lib(5))
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ ok: false }, 503)))

    const repo = new HybridVocabRepo(local)
    expect((await repo.load()).items).toHaveLength(5)
    await repo.save(lib(6))
    expect((await local.load()).items).toHaveLength(6)
  })
})

describe('HybridArticleRepo：SQLite 优先，IndexedDB 兜底', () => {
  it('服务端没有的文章从 IndexedDB 补上去', async () => {
    const local = new MemoryArticleRepo()
    await local.save(article('a1'))
    let saved = false
    const calls = mockStore({
      '/api/store/health': () => jsonResponse({ ok: true }),
      '/api/store/articles': () => jsonResponse({ ok: true, articles: saved ? [article('a1')] : [] }),
      '/api/store/articles/a1': (init) => {
        if (init?.method === 'PUT') saved = true
        return jsonResponse({ ok: true })
      },
    })

    const repo = new HybridArticleRepo(local)
    await repo.reconcile?.()
    const list = await repo.list()
    expect(list.map((a) => a.id)).toEqual(['a1'])
    expect(calls.some((c) => c.path === '/api/store/articles/a1' && c.init?.method === 'PUT')).toBe(true)
  })

  it('list 是只读的：本地较新的文章只合并显示，不顺手 PUT', async () => {
    const local = new MemoryArticleRepo()
    await local.save(article('a1'))
    const calls = mockStore({
      '/api/store/health': () => jsonResponse({ ok: true }),
      '/api/store/articles': () => jsonResponse({ ok: true, articles: [] }),
    })

    const repo = new HybridArticleRepo(local)
    const list = await repo.list()
    expect(list.map((a) => a.id)).toEqual(['a1'])
    expect(calls.some((c) => c.init?.method === 'PUT')).toBe(false)
    // get 同理：读不到就读本地兜底，迁移交给 reconcile
    const got = await repo.get('a1')
    expect(got?.id).toBe('a1')
    expect(calls.some((c) => c.init?.method === 'PUT')).toBe(false)
  })

  it('list 后紧接 reconcile 复用同一份服务端列表，不再拉第二次整库', async () => {
    const local = new MemoryArticleRepo()
    const calls = mockStore({
      '/api/store/health': () => jsonResponse({ ok: true }),
      '/api/store/articles': () => jsonResponse({ ok: true, articles: [article('a1')] }),
    })

    const repo = new HybridArticleRepo(local)
    await repo.list()
    await repo.reconcile()

    expect(calls.filter((c) => c.path === '/api/store/articles').length).toBe(1)
    expect((await local.get('a1'))?.id).toBe('a1')
  })

  it('保存 / 删除同时写 SQLite 与 IndexedDB 镜像', async () => {
    const local = new MemoryArticleRepo()
    const calls = mockStore({
      '/api/store/health': () => jsonResponse({ ok: true }),
      '/api/store/articles/a2': () => jsonResponse({ ok: true }),
      '/api/store/articles': () => jsonResponse({ ok: true, articles: [] }),
    })

    const repo = new HybridArticleRepo(local)
    await repo.save(article('a2'))
    expect((await local.get('a2'))?.id).toBe('a2')
    await repo.remove('a2')
    expect(await local.get('a2')).toBeNull()
    expect(calls.filter((c) => c.path === '/api/store/articles/a2').length).toBe(2)
  })

  it('服务端失败时回退 IndexedDB', async () => {
    const local = new MemoryArticleRepo()
    await local.save(article('a3'))
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ ok: false }, 503)))

    const repo = new HybridArticleRepo(local)
    expect((await repo.list()).map((a) => a.id)).toEqual(['a3'])
    await repo.save(article('a4'))
    expect((await local.get('a4'))?.id).toBe('a4')
  })
})

describe('HybridArticleRepo：本地镜像与服务端删除/离线的状态机', () => {
  const health = () => jsonResponse({ ok: true })

  it('reconcile 不把已同步的本地镜像当新建：服务端已删就清镜像，不再 PUT', async () => {
    const local = new MemoryArticleRepo()
    await local.save(article('a1'))
    await local.setSync({ id: 'a1' })
    const calls = mockStore({
      '/api/store/health': health,
      '/api/store/articles': () => jsonResponse({ ok: true, articles: [] }),
    })

    const repo = new HybridArticleRepo(local)
    await repo.reconcile()

    expect(calls.some((c) => c.path === '/api/store/articles/a1' && c.init?.method === 'PUT')).toBe(false)
    expect(await local.get('a1')).toBeNull()
    expect(await repo.list()).toEqual([])
  })

  it('离线保存标 pendingUpload，恢复后 reconcile 才上传', async () => {
    const local = new MemoryArticleRepo()
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ ok: false }, 503)))
    const repo = new HybridArticleRepo(local)
    await repo.save(article('a2'))
    expect((await local.getSync('a2'))?.pendingUpload).toBe(true)

    const calls = mockStore({
      '/api/store/health': health,
      '/api/store/articles': () => jsonResponse({ ok: true, articles: [] }),
      '/api/store/articles/a2': () => jsonResponse({ ok: true }),
    })
    vi.advanceTimersByTime(31_000)
    await repo.reconcile()

    expect(calls.some((c) => c.path === '/api/store/articles/a2' && c.init?.method === 'PUT')).toBe(true)
    expect((await local.getSync('a2'))?.pendingUpload).toBeUndefined()
  })

  it('DELETE 失败留墓碑：list 不把服务端旧文章放回来，恢复后重试删除', async () => {
    const local = new MemoryArticleRepo()
    await local.save(article('a1'))
    await local.setSync({ id: 'a1' })
    let deleted = false
    let failDelete = true
    const calls = mockStore({
      '/api/store/health': health,
      '/api/store/articles': () => jsonResponse({ ok: true, articles: deleted ? [] : [article('a1')] }),
      '/api/store/articles/a1': (init) => {
        if (init?.method === 'DELETE') {
          if (failDelete) return jsonResponse({ ok: false }, 500)
          deleted = true
          return jsonResponse({ ok: true })
        }
        return jsonResponse({ ok: true, value: article('a1') })
      },
    })

    const repo = new HybridArticleRepo(local)
    await repo.remove('a1')
    expect(await local.get('a1')).toBeNull()
    expect((await local.getSync('a1'))?.pendingDelete).toBe(true)

    const fresh = new HybridArticleRepo(local)
    expect(await fresh.list()).toEqual([])

    failDelete = false
    await fresh.reconcile()
    expect(calls.some((c) => c.path === '/api/store/articles/a1' && c.init?.method === 'DELETE')).toBe(true)
    expect(await local.getSync('a1')).toBeNull()
    expect(await fresh.list()).toEqual([])
  })

  it('get 本地更新优先；服务端删掉的已同步镜像不能从本地复活', async () => {
    const local = new MemoryArticleRepo()
    await local.save(article('a1', '2026-01-02T00:00:00.000Z'))
    await local.setSync({ id: 'a1' })
    mockStore({
      '/api/store/health': health,
      '/api/store/articles/a1': () =>
        jsonResponse({ ok: true, value: article('a1', '2026-01-01T00:00:00.000Z') }),
    })
    const repo = new HybridArticleRepo(local)
    expect((await repo.get('a1'))?.updatedAt).toBe('2026-01-02T00:00:00.000Z')

    mockStore({
      '/api/store/health': health,
      '/api/store/articles/a1': () => jsonResponse({ ok: true, value: null }),
    })
    const afterDelete = new HybridArticleRepo(local)
    expect(await afterDelete.get('a1')).toBeNull()
    expect(await local.get('a1')).toBeNull()
  })
})
