import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HybridVocabRepo, MemoryVocabRepo } from './vocabRepo'
import type { VocabRepoPort } from '../core/ports'
import type { VocabLibrary } from '../types/document'
import { StoreConflictError, StoreUnavailableError } from './storeApi'
import { createLibrary } from '../core/vocab'
import { hydrateSentenceTexts } from '../core/vocab/sentenceTexts'
import { applyVocabDelta, type VocabDelta } from '../core/vocab/delta'
import { vocabItem } from '../core/testFixtures'

const { storeHealth, storeRequest } = vi.hoisted(() => ({
  storeHealth: vi.fn(),
  storeRequest: vi.fn(),
}))

vi.mock('./storeApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./storeApi')>()
  return { ...actual, storeHealth, storeRequest }
})

const lib = (n: number) => ({
  ...createLibrary(),
  items: Array.from({ length: n }, (_, i) => vocabItem({ id: `w${i}`, word: `w${i}`, lemma: `w${i}` })),
})

beforeEach(() => {
  storeHealth.mockReset()
  storeRequest.mockReset()
  storeHealth.mockResolvedValue(true)
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-10-24T00:00:00.000Z'))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('HybridVocabRepo：读失败后不许强制覆盖', () => {
  it('读失败 → 服务恢复后先补 GET；服务端已有数据则按冲突拒绝，不发 PUT', async () => {
    const local = new MemoryVocabRepo()
    await local.save(lib(2))
    storeRequest.mockRejectedValueOnce(new Error('read failed'))
    const repo = new HybridVocabRepo(local)

    expect((await repo.load()).items).toHaveLength(2)
    // 跳过 HybridMode 的 30s 退避，模拟服务恢复
    vi.advanceTimersByTime(30_001)
    storeRequest.mockResolvedValueOnce({ value: lib(5), updatedAt: 'srv-2' })

    await expect(repo.save(lib(3))).rejects.toBeInstanceOf(StoreConflictError)
    expect(storeRequest).toHaveBeenCalledTimes(2)
    expect(storeRequest.mock.calls[1][0]).toBe('/vocab')
    expect(storeRequest.mock.calls[1][1]).toEqual({})
    // 没有 base 的 PUT 会强制覆盖服务器，绝不能发
    expect(storeRequest.mock.calls.some((c) => c[1]?.method === 'PUT')).toBe(false)
  })

  it('读失败但服务端确实为空：补 GET 后允许写入，且 PUT 带超时', async () => {
    const local = new MemoryVocabRepo()
    storeRequest.mockRejectedValueOnce(new Error('read failed'))
    const repo = new HybridVocabRepo(local)

    await repo.load()
    vi.advanceTimersByTime(30_001)
    storeRequest
      .mockResolvedValueOnce({ value: null, updatedAt: null })
      .mockResolvedValueOnce({ updatedAt: 'srv-1' })

    await repo.save(lib(3))
    const put = storeRequest.mock.calls.find((c) => c[1]?.method === 'PUT')
    expect(put?.[0]).toBe('/vocab')
    expect(put?.[3]).toBe(12_000)
    expect((put?.[1]?.headers as Record<string, string> | undefined)?.['X-Vocab-Base']).toBeUndefined()
  })

  it('正常读到的版本号会作为下次 PUT 的 base', async () => {
    storeRequest.mockResolvedValueOnce({ value: lib(4), updatedAt: 'srv-1' })
    const repo = new HybridVocabRepo(new MemoryVocabRepo())
    await repo.load()

    storeRequest.mockResolvedValueOnce({ updatedAt: 'srv-2' })
    await repo.save(lib(4))
    const put = storeRequest.mock.calls.find((c) => c[1]?.method === 'PUT')
    expect((put?.[1]?.headers as Record<string, string>)?.['X-Vocab-Base']).toBe('srv-1')
  })
})

describe('HybridVocabRepo：409 后自动合并并重试', () => {
  const one = (id: string) => ({
    ...createLibrary(),
    items: [vocabItem({ id, word: id, lemma: id })],
  })

  it('把本页的新增与服务端版本合并，带新 base 重写，本地镜像也更新', async () => {
    const server = one('server')
    storeRequest.mockResolvedValueOnce({ value: server, updatedAt: 'srv-1' })
    const local = new MemoryVocabRepo()
    const repo = new HybridVocabRepo(local)
    await repo.load()

    // 本页这次新增 local，但别处已经先写了 server → 409
    storeRequest.mockRejectedValueOnce(
      new StoreConflictError('词库已被其它页面改过', { updatedAt: 'srv-2', count: 1 }),
    )
    storeRequest.mockResolvedValueOnce({ value: server, updatedAt: 'srv-2' })
    storeRequest.mockResolvedValueOnce({ updatedAt: 'srv-3' })

    await repo.save(one('local'))

    const puts = storeRequest.mock.calls.filter((c) => c[1]?.method === 'PUT')
    expect(puts).toHaveLength(2)
    expect((puts[1][1]?.headers as Record<string, string>)?.['X-Vocab-Base']).toBe('srv-2')
    const rawBody = puts[1][1]?.body
    const bodyText = rawBody instanceof Blob ? await rawBody.text() : String(rawBody)
    const body = JSON.parse(bodyText) as { items: { lemma: string }[] }
    expect(body.items.map((it) => it.lemma).sort()).toEqual(['local', 'server'])
    expect((await local.load()).items.map((it) => it.lemma).sort()).toEqual(['local', 'server'])
    expect(await local.isDirty()).toBe(false)
  })

  it('服务端已经包含本页内容 → 不重复 PUT，直接用服务端版本', async () => {
    const server = { ...createLibrary(), items: [vocabItem({ id: 'local', word: 'local', lemma: 'local' }), vocabItem({ id: 'server', word: 'server', lemma: 'server' })] }
    storeRequest.mockResolvedValueOnce({ value: server, updatedAt: 'srv-1' })
    const local = new MemoryVocabRepo()
    const repo = new HybridVocabRepo(local)
    await repo.load()

    storeRequest.mockRejectedValueOnce(new StoreConflictError('conflict', { updatedAt: 'srv-2', count: 2 }))
    storeRequest.mockResolvedValueOnce({ value: server, updatedAt: 'srv-2' })

    await repo.save(one('local'))
    const puts = storeRequest.mock.calls.filter((c) => c[1]?.method === 'PUT')
    expect(puts).toHaveLength(1)
    expect((await local.load()).items.map((it) => it.lemma).sort()).toEqual(['local', 'server'])
  })

  it('合并后再次冲突 → 本页只读，但这次改动已落到本地并标脏', async () => {
    const server = one('server')
    storeRequest.mockResolvedValueOnce({ value: server, updatedAt: 'srv-1' })
    const local = new MemoryVocabRepo()
    const repo = new HybridVocabRepo(local)
    await repo.load()

    storeRequest.mockRejectedValueOnce(new StoreConflictError('conflict', { updatedAt: 'srv-2', count: 1 }))
    storeRequest.mockResolvedValueOnce({ value: server, updatedAt: 'srv-2' })
    storeRequest.mockRejectedValueOnce(new StoreConflictError('still conflict', { updatedAt: 'srv-3', count: 1 }))

    await expect(repo.save(one('local'))).rejects.toBeInstanceOf(StoreConflictError)
    expect(await local.isDirty()).toBe(true)
    expect((await local.load()).items.map((it) => it.lemma)).toContain('local')

    // 冲突后本页停写：下一次自动保存不再发请求
    storeRequest.mockClear()
    await expect(repo.save(one('local'))).rejects.toBeInstanceOf(StoreConflictError)
    expect(storeRequest).not.toHaveBeenCalled()
  })
})

describe('HybridVocabRepo：冲突后本页只读', () => {
  it('撞过 409 后，下一次自动保存不许拿新版本号把旧词库写上去', async () => {
    storeRequest.mockResolvedValueOnce({ value: lib(4), updatedAt: 'srv-1' })
    const repo = new HybridVocabRepo(new MemoryVocabRepo())
    await repo.load()

    // 第一次写：别处已经写过 → 409，并带回服务端的最新版本号
    storeRequest.mockRejectedValueOnce(
      new StoreConflictError('词库已被其它页面改过', { updatedAt: 'srv-2', count: 5 }),
    )
    // 自动合并拿不到服务端版本 → 直接进入只读
    storeRequest.mockResolvedValueOnce({ value: null, updatedAt: null })
    await expect(repo.save(lib(3))).rejects.toBeInstanceOf(StoreConflictError)

    // 第二次（自动补全触发的保存）：绝不能带着 srv-2 去 PUT
    storeRequest.mockClear()
    await expect(repo.save(lib(3))).rejects.toBeInstanceOf(StoreConflictError)
    expect(storeRequest).not.toHaveBeenCalled()
  })

  it('重新 load 之后解除封锁（刷新页面才继续写）', async () => {
    storeRequest.mockResolvedValueOnce({ value: lib(4), updatedAt: 'srv-1' })
    const repo = new HybridVocabRepo(new MemoryVocabRepo())
    await repo.load()
    storeRequest.mockRejectedValueOnce(new StoreConflictError('conflict', { updatedAt: 'srv-2', count: 5 }))
    storeRequest.mockResolvedValueOnce({ value: null, updatedAt: null })
    await expect(repo.save(lib(3))).rejects.toBeInstanceOf(StoreConflictError)

    storeRequest.mockResolvedValueOnce({ value: lib(4), updatedAt: 'srv-2' })
    await repo.load()
    storeRequest.mockClear()
    storeRequest.mockResolvedValueOnce({ updatedAt: 'srv-3' })
    await repo.save(lib(4))
    const put = storeRequest.mock.calls.find((c) => c[1]?.method === 'PUT')
    expect((put?.[1]?.headers as Record<string, string>)?.['X-Vocab-Base']).toBe('srv-2')
  })
})

describe('HybridVocabRepo：本地镜像比服务端新', () => {
  it('离线期间写进 IndexedDB 的改动不被服务端旧版顶掉', async () => {
    const local = new MemoryVocabRepo()
    const localLib = {
      ...lib(2),
      items: [vocabItem({ id: 'local', word: 'local', lemma: 'local' })],
    }
    await local.save(localLib) // fake time 2026-10-24
    await local.markDirty() // 模拟离线期间服务端写失败
    storeRequest.mockResolvedValueOnce({
      value: { ...lib(1), items: [vocabItem({ id: 'server', word: 'server', lemma: 'server' })] },
      updatedAt: '2026-10-23T00:00:00.000Z',
    })

    const repo = new HybridVocabRepo(local)
    const loaded = await repo.load()
    // 本机离线词 + 服务端旧词都保留：按 lemma 合并，不再整库二选一。
    expect(loaded.items.map((it) => it.id)).toEqual(['server', 'local'])
    expect(repo.takeNotice()?.message).toContain('已合并')
  })

  it('服务端确实更新时仍用服务端版本', async () => {
    const local = new MemoryVocabRepo()
    vi.setSystemTime(new Date('2026-10-20T00:00:00.000Z'))
    await local.save({ ...lib(1), items: [vocabItem({ id: 'old-local', word: 'old', lemma: 'old' })] })
    vi.setSystemTime(new Date('2026-10-24T00:00:00.000Z'))
    storeRequest.mockResolvedValueOnce({
      value: { ...lib(1), items: [vocabItem({ id: 'server-new', word: 'new', lemma: 'new' })] },
      updatedAt: '2026-10-23T00:00:00.000Z',
    })

    const loaded = await new HybridVocabRepo(local).load()
    expect(loaded.items.map((it) => it.id)).toEqual(['server-new'])
  })

  it('镜像时间更晚但没有未同步标记 → 仍用服务端（别把镜像当成改动）', async () => {
    const local = new MemoryVocabRepo()
    await local.save(lib(2)) // 只是成功保存后的镜像，没有 markDirty
    storeRequest.mockResolvedValueOnce({
      value: { ...lib(1), items: [vocabItem({ id: 'server', word: 'server', lemma: 'server' })] },
      updatedAt: '2026-10-23T00:00:00.000Z',
    })

    const loaded = await new HybridVocabRepo(local).load()
    expect(loaded.items.map((it) => it.id)).toEqual(['server'])
  })

  it('服务端保存失败 → 本机置脏，下次启动才允许本机优先', async () => {
    const local = new MemoryVocabRepo()
    storeRequest.mockRejectedValueOnce(new Error('offline'))
    const repo = new HybridVocabRepo(local)

    await repo.save(lib(3))

    expect(await local.isDirty()).toBe(true)
    expect((await local.load()).items).toHaveLength(3)
  })

  it('服务端保存成功 → 清掉之前的未同步标记', async () => {
    const local = new MemoryVocabRepo()
    await local.markDirty()
    storeRequest
      .mockResolvedValueOnce({ value: null, updatedAt: null }) // ensureRevisionKnown：服务端为空
      .mockResolvedValueOnce({ updatedAt: 'srv-1' }) // PUT 成功
    const repo = new HybridVocabRepo(local)

    await repo.save(lib(2))
    await Promise.resolve()
    await Promise.resolve()

    expect(await local.isDirty()).toBe(false)
  })
})

class MirrorFake implements VocabRepoPort {
  saved: VocabLibrary | null = null
  loadCalls = 0
  saveCalls = 0
  serialized: Blob | null = null
  savedDirty: boolean | null = null
  dirty = false
  clearDirtyCalls = 0
  markDirtyCalls = 0
  failSerialize = false
  private sequential = 0
  async load(): Promise<VocabLibrary> {
    this.loadCalls += 1
    return this.saved ?? createLibrary()
  }
  async save(library: VocabLibrary): Promise<void> {
    this.saveCalls += 1
    this.saved = library
  }
  async saveSerialized(payload: Blob, meta: { count: number }): Promise<void> {
    if (this.failSerialize) throw new Error('idb 写入失败')
    this.serialized = payload
    this.savedDirty = null
    this.sequential += 1
    this.saved = { ...createLibrary(), items: Array.from({ length: meta.count }, (_, i) => vocabItem({ id: `m${this.sequential}-${i}`, word: 'm', lemma: 'm' })) }
  }
  async markDirty(): Promise<void> {
    this.dirty = true
    this.markDirtyCalls += 1
  }
  async isDirty(): Promise<boolean> {
    return this.dirty
  }
  async clearDirty(): Promise<void> {
    this.dirty = false
    this.clearDirtyCalls += 1
  }
  async clear(): Promise<void> {
    this.saved = null
  }
}

describe('HybridVocabRepo：生产本机镜像路径（saveSerialized）', () => {
  it('本机干净时 load 不解析本地镜像，直接用服务端', async () => {
    const local = new MirrorFake()
    storeRequest.mockResolvedValueOnce({ value: lib(3), updatedAt: 'srv-1' })
    const repo = new HybridVocabRepo(local)
    const got = await repo.load()
    expect(got.items).toHaveLength(3)
    expect(local.loadCalls).toBe(0)
  })

  it('在线保存走 saveSerialized（Blob），不走对象 save；成功后清脏', async () => {
    const local = new MirrorFake()
    local.dirty = true
    storeRequest.mockResolvedValueOnce({ value: lib(2), updatedAt: 'srv-1' })
    const repo = new HybridVocabRepo(local)
    await repo.load()
    storeRequest.mockResolvedValueOnce({ updatedAt: 'srv-2' })

    await repo.save(lib(4))
    expect(local.saveCalls).toBe(0)
    expect(local.serialized).not.toBeNull()
    const text = await local.serialized!.text()
    expect(JSON.parse(text)).toMatchObject({ items: expect.any(Array) })
    expect(local.clearDirtyCalls).toBeGreaterThan(0)
    expect(await local.isDirty()).toBe(false)
  })

  it('本地镜像写入失败不影响已成功的服务端保存', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const local = new MirrorFake()
    local.failSerialize = true
    storeRequest.mockResolvedValueOnce({ value: lib(1), updatedAt: 'srv-1' })
    const repo = new HybridVocabRepo(local)
    await repo.load()
    storeRequest.mockResolvedValueOnce({ updatedAt: 'srv-2' })
    await expect(repo.save(lib(2))).resolves.toBeUndefined()
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })

  it('本地标记脏时 load 会读本机镜像并按 lemma 合并服务端', async () => {
    const local = new MirrorFake()
    local.dirty = true
    local.saved = {
      ...createLibrary(),
      items: [vocabItem({ id: 'local', word: 'local', lemma: 'local' })],
    }
    storeRequest.mockResolvedValueOnce({
      value: { ...createLibrary(), items: [vocabItem({ id: 'server', word: 'server', lemma: 'server' })] },
      updatedAt: 'srv-1',
    })
    const repo = new HybridVocabRepo(local)
    const got = await repo.load()
    expect(local.loadCalls).toBe(1)
    expect(got.items.map((it) => it.id).sort()).toEqual(['local', 'server'])
    expect(repo.takeNotice()?.needsSave).toBe(true)
  })

  it('本地镜像损坏时退回服务端并提示原因（R-7）', async () => {
    const local = new MirrorFake()
    local.dirty = true
    local.load = async () => {
      throw new Error('顶层不是对象')
    }
    storeRequest.mockResolvedValueOnce({ value: lib(2), updatedAt: 'srv-1' })
    const repo = new HybridVocabRepo(local)
    const got = await repo.load()
    expect(got.items).toHaveLength(2)
    expect(repo.takeNotice()?.message).toContain('本机词库镜像读取失败')
  })

  it('旧的成功镜像回调不能清掉并发离线保存的脏标记（R-6）', async () => {
    let releaseWrite!: () => void
    const writeGate = new Promise<void>((resolve) => {
      releaseWrite = resolve
    })
    let writeStarted!: () => void
    const started = new Promise<void>((resolve) => {
      writeStarted = resolve
    })
    const ops: string[] = []
    let dirty = false
    const local: VocabRepoPort = {
      load: async () => createLibrary(),
      save: async () => {},
      saveSerialized: async () => {
        ops.push('write-start')
        writeStarted()
        await writeGate
        ops.push('write-end')
      },
      markDirty: async () => {
        ops.push('mark')
        dirty = true
      },
      isDirty: async () => dirty,
      clearDirty: async () => {
        ops.push('clear')
        dirty = false
      },
      clear: async () => {},
    }
    storeRequest.mockResolvedValueOnce({ value: lib(2), updatedAt: 'srv-1' })
    const repo = new HybridVocabRepo(local)
    await repo.load()

    storeRequest.mockResolvedValueOnce({ updatedAt: 'srv-2' })
    const first = repo.save(lib(3))
    await started

    storeRequest.mockRejectedValueOnce(new Error('offline'))
    const second = repo.save(lib(4))
    // 等第二个 save 走到排队（PUT 已被调用）；序列化很小，微任务足够
    for (let i = 0; i < 20 && storeRequest.mock.calls.length < 3; i++) await Promise.resolve()
    expect(storeRequest.mock.calls.length).toBe(3)

    releaseWrite()
    await Promise.all([first, second])
    expect(ops.indexOf('mark')).toBeGreaterThan(-1)
    expect(ops.indexOf('clear')).toBe(-1)
    expect(await local.isDirty?.()).toBe(true)
  })
})

/** 支持 v4 op log 的内存镜像假实现（行为对齐 IdbVocabRepo）。 */
class DeltaLocalFake implements VocabRepoPort {
  base: VocabLibrary = createLibrary()
  ops: VocabDelta[] = []
  revision: string | null = null
  dirty = false
  saveSerializedCalls = 0
  saveCalls = 0
  appendCalls = 0
  cleared = 0
  async load(): Promise<VocabLibrary> {
    let library = hydrateSentenceTexts(this.base)
    for (const op of this.ops) library = hydrateSentenceTexts(applyVocabDelta(library, op))
    return library
  }
  async save(library: VocabLibrary): Promise<void> {
    this.saveCalls += 1
    this.base = library
    this.ops = []
  }
  async saveSerialized(
    payload: Blob,
    meta: { count: number; serverRevision?: string | null },
  ): Promise<void> {
    this.saveSerializedCalls += 1
    this.base = JSON.parse(await payload.text()) as VocabLibrary
    this.ops = []
    this.revision = meta.serverRevision ?? null
  }
  async appendLocalDelta(
    delta: VocabDelta,
    meta: { count: number; serverRevision?: string | null },
  ): Promise<void> {
    this.appendCalls += 1
    this.ops.push(delta)
    this.revision = meta.serverRevision ?? null
  }
  async getServerRevision(): Promise<string | null> {
    return this.revision
  }
  async markDirty(): Promise<void> {
    this.dirty = true
  }
  async isDirty(): Promise<boolean> {
    return this.dirty
  }
  async clearDirty(): Promise<void> {
    this.dirty = false
  }
  async clear(): Promise<void> {
    this.cleared += 1
    this.base = createLibrary()
    this.ops = []
    this.revision = null
    this.dirty = false
  }
}

const flushBackground = async (until: () => boolean) => {
  for (let i = 0; i < 40 && !until(); i++) {
    await vi.runAllTimersAsync()
    await Promise.resolve()
  }
}

const updatedLib = (source: VocabLibrary, id: string, meaning: string): VocabLibrary => ({
  ...source,
  items: source.items.map((it) =>
    it.id === id ? { ...it, meaning, updatedAt: '2026-12-25T00:00:00.000Z' } : it,
  ),
})

describe('HybridVocabRepo：增量保存、op log 与 R-8 快速启动', () => {
  it('load 全量后在后台写基础镜像并记录 revision；评分保存走 PATCH delta 且只追加一条 op', async () => {
    const local = new DeltaLocalFake()
    storeRequest.mockResolvedValueOnce({ value: lib(2), updatedAt: 'rev-1' })
    const repo = new HybridVocabRepo(local)
    const got = await repo.load()
    expect(got.items).toHaveLength(2)
    await flushBackground(() => local.saveSerializedCalls > 0)
    expect(local.saveSerializedCalls).toBe(1)
    expect(local.revision).toBe('rev-1')
    expect(storeRequest.mock.calls[0]?.[0]).toBe('/vocab')

    const next = updatedLib(got, 'w0', '改')
    storeRequest.mockResolvedValueOnce({ updatedAt: 'rev-2', count: 2 })
    await repo.save(next)

    expect(storeRequest.mock.calls.map((c) => c[0])).toEqual(['/vocab', '/vocab/delta'])
    const init = storeRequest.mock.calls[1]?.[1] as RequestInit
    expect(init.method).toBe('PATCH')
    const body = JSON.parse(String(init.body)) as {
      baseUpdatedAt: string
      upserts: Array<{ id: string }>
      removes: string[]
    }
    expect(body.baseUpdatedAt).toBe('rev-1')
    expect(body.upserts.map((it) => it.id)).toEqual(['w0'])
    expect(body.removes).toEqual([])
    expect(local.appendCalls).toBe(1)
    expect(local.ops).toHaveLength(1)
    expect(local.saveSerializedCalls).toBe(1)
    expect(local.revision).toBe('rev-2')
    expect(await local.isDirty()).toBe(false)
    expect(await local.load()).toEqual(next)
  })

  it('R-8：本机干净且 /vocab/meta 版本一致 → 直接读本机（基础 + op log），跳过整库 GET', async () => {
    const local = new DeltaLocalFake()
    local.base = lib(2)
    local.revision = 'rev-1'
    storeRequest.mockResolvedValueOnce({ updatedAt: 'rev-1', count: 2 })
    const repo = new HybridVocabRepo(local)
    const got = await repo.load()
    expect(got.items).toHaveLength(2)
    expect(storeRequest.mock.calls.map((c) => c[0])).toEqual(['/vocab/meta'])

    const next = updatedLib(got, 'w1', '快')
    storeRequest.mockResolvedValueOnce({ updatedAt: 'rev-2', count: 2 })
    await repo.save(next)
    expect(storeRequest.mock.calls.map((c) => c[0])).toEqual(['/vocab/meta', '/vocab/delta'])
    expect(local.appendCalls).toBe(1)
    expect(await local.load()).toEqual(next)
  })

  it('R-8：meta 版本不一致 → 回退完整 GET，并在后台重写基础镜像、记录新 revision', async () => {
    const local = new DeltaLocalFake()
    local.base = lib(1)
    local.revision = 'rev-old'
    storeRequest
      .mockResolvedValueOnce({ updatedAt: 'rev-2', count: 2 })
      .mockResolvedValueOnce({ value: lib(2), updatedAt: 'rev-2' })
    const repo = new HybridVocabRepo(local)
    const got = await repo.load()
    expect(got.items).toHaveLength(2)
    expect(storeRequest.mock.calls.map((c) => c[0])).toEqual(['/vocab/meta', '/vocab'])
    await flushBackground(() => local.saveSerializedCalls > 0)
    expect(local.saveSerializedCalls).toBe(1)
    expect(local.revision).toBe('rev-2')
    expect((await local.load()).items).toHaveLength(2)
  })

  it('PATCH delta 409 → GET 最新版合并后整库 PUT 重试，本机写回新基础镜像', async () => {
    const local = new DeltaLocalFake()
    local.base = lib(2)
    local.revision = 'rev-1'
    storeRequest.mockResolvedValueOnce({ updatedAt: 'rev-1', count: 2 })
    const repo = new HybridVocabRepo(local)
    const got = await repo.load()

    const localNext: VocabLibrary = {
      ...got,
      items: [...got.items, vocabItem({ id: 'local-new', word: 'local', lemma: 'local' })],
    }
    const serverLib: VocabLibrary = {
      ...createLibrary(),
      items: [
        ...lib(2).items,
        vocabItem({ id: 'server-new', word: 'server', lemma: 'server' }),
      ],
    }
    storeRequest
      .mockRejectedValueOnce(new StoreConflictError('stale', { updatedAt: 'rev-2', count: 3 }))
      .mockResolvedValueOnce({ value: serverLib, updatedAt: 'rev-2' })
      .mockResolvedValueOnce({ updatedAt: 'rev-3', count: 4 })

    await repo.save(localNext)

    expect(storeRequest.mock.calls.map((c) => c[0])).toEqual([
      '/vocab/meta',
      '/vocab/delta',
      '/vocab',
      '/vocab',
    ])
    const putInit = storeRequest.mock.calls[3]?.[1] as RequestInit
    expect(putInit.method).toBe('PUT')
    expect((putInit.headers as Record<string, string>)['X-Vocab-Base']).toBe('rev-2')
    expect(local.saveSerializedCalls).toBe(1)
    expect(local.revision).toBe('rev-3')
    expect(local.ops).toHaveLength(0)
    expect(await local.isDirty()).toBe(false)
    expect((await local.load()).items.map((it) => it.id).sort()).toEqual([
      'local-new',
      'server-new',
      'w0',
      'w1',
    ])
  })

  it('离线时 delta 失败：追加 op + 置脏，本地能回放；新启动 load 合并出本机改动', async () => {
    const local = new DeltaLocalFake()
    local.base = lib(2)
    local.revision = 'rev-1'
    storeRequest.mockResolvedValueOnce({ updatedAt: 'rev-1', count: 2 })
    const repo = new HybridVocabRepo(local)
    const got = await repo.load()
    const next = updatedLib(got, 'w0', '离线改')
    storeRequest.mockRejectedValueOnce(new Error('offline'))
    await repo.save(next)

    expect(local.appendCalls).toBe(1)
    expect(local.ops).toHaveLength(1)
    expect(local.revision).toBeNull()
    expect(await local.isDirty()).toBe(true)
    expect(await local.load()).toEqual(next)

    // 模拟刷新 / 新页面启动：脏 + 无 revision → 完整 GET 后合并本地增量日志
    storeRequest.mockReset()
    storeRequest.mockResolvedValueOnce({ value: lib(2), updatedAt: 'rev-1' })
    const reloaded = new HybridVocabRepo(local)
    const merged = await reloaded.load()
    expect((merged.items.find((it) => it.id === 'w0') as { meaning?: string }).meaning).toBe('离线改')
    expect(reloaded.takeNotice()?.needsSave).toBe(true)
  })

  it('旧服务端不支持 PATCH（HTTP 404）时回退整库 PUT，不误判成离线', async () => {
    const local = new DeltaLocalFake()
    local.base = lib(2)
    local.revision = 'rev-1'
    storeRequest.mockResolvedValueOnce({ updatedAt: 'rev-1', count: 2 })
    const repo = new HybridVocabRepo(local)
    const got = await repo.load()
    const next = updatedLib(got, 'w0', '旧服务端也能存')
    storeRequest
      .mockRejectedValueOnce(new StoreUnavailableError('存储服务返回 404', 404))
      .mockResolvedValueOnce({ updatedAt: 'rev-2', count: 2 })
    await repo.save(next)

    expect(storeRequest.mock.calls.map((c) => c[0])).toEqual([
      '/vocab/meta',
      '/vocab/delta',
      '/vocab',
    ])
    expect((storeRequest.mock.calls[2]?.[1] as RequestInit).method).toBe('PUT')
    expect(local.saveSerializedCalls).toBe(1)
    expect(local.ops).toHaveLength(0)
    expect(local.revision).toBe('rev-2')
    expect(await local.isDirty()).toBe(false)
    expect(await local.load()).toEqual(next)
  })

  it('顺序变化等不适合增量时回退整库 PUT，并清空旧 op log', async () => {
    const local = new DeltaLocalFake()
    local.base = lib(2)
    local.revision = 'rev-1'
    storeRequest.mockResolvedValueOnce({ updatedAt: 'rev-1', count: 2 })
    const repo = new HybridVocabRepo(local)
    const got = await repo.load()
    const reordered: VocabLibrary = { ...got, items: [...got.items].reverse() }
    storeRequest.mockResolvedValueOnce({ updatedAt: 'rev-2', count: 2 })
    await repo.save(reordered)

    expect(storeRequest.mock.calls.map((c) => c[0])).toEqual(['/vocab/meta', '/vocab'])
    expect((storeRequest.mock.calls[1]?.[1] as RequestInit).method).toBe('PUT')
    expect(local.appendCalls).toBe(0)
    expect(local.saveSerializedCalls).toBe(1)
    expect(local.ops).toHaveLength(0)
    expect(await local.load()).toEqual(reordered)
  })
})
