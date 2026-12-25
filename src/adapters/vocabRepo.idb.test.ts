// @vitest-environment node
import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { IdbVocabRepo, MIRROR_FORMAT, SNAP_MIN_INTERVAL_MS } from './vocabRepo'
import { createLibrary } from '../core/vocab'
import { compactSentenceTexts } from '../core/vocab/sentenceTexts'
import { vocabItem } from '../core/testFixtures'

/**
 * IndexedDB 快照库的真实读写。
 *
 * 事故背景（P2-5）：v1 只在升级时建了 `library`，`snapshots` store 根本不存在；
 * `snapshot()` 里 `db.transaction('snapshots')` 同步抛 NotFoundError，被 save 的
 * try/catch 吞掉 —— 快照功能从来没工作过。`loadSnapshot()` 还走错 store，
 * 从 `library` 里按时间戳取，永远 null。
 *
 * 这里用 fake-indexeddb 真开库，覆盖：
 *   1. 新库同时建两个 store，save 后能列出/读回快照；
 *   2. 从 v1（只有 library）升级到 v2 时补建 snapshots，旧词库不丢。
 */

const lib = (n: number) => ({
  ...createLibrary(),
  items: Array.from({ length: n }, (_, i) => vocabItem({ id: `w${i}`, word: `w${i}`, lemma: `w${i}` })),
})
const blobOf = (library: ReturnType<typeof lib>) =>
  new Blob([JSON.stringify(compactSentenceTexts(library))], { type: 'application/json' })

function addRawOp(name: string, value: unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name)
    req.onsuccess = () => {
      const db = req.result
      const t = db.transaction('oplog', 'readwrite')
      t.objectStore('oplog').add(value)
      t.oncomplete = () => {
        db.close()
        resolve()
      }
      t.onerror = () => {
        db.close()
        reject(t.error)
      }
    }
    req.onerror = () => reject(req.error)
  })
}

const names: string[] = []
function dbName(): string {
  const name = `test-vocab-${Math.random().toString(36).slice(2)}`
  names.push(name)
  return name
}

function deleteDb(name: string): Promise<void> {
  return new Promise((resolve) => {
    const req = indexedDB.deleteDatabase(name)
    req.onsuccess = () => resolve()
    req.onerror = () => resolve()
    req.onblocked = () => resolve()
  })
}

function readRaw(name: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name)
    req.onsuccess = () => {
      const db = req.result
      const t = db.transaction('library', 'readonly')
      const get = t.objectStore('library').get('library')
      get.onsuccess = () => {
        db.close()
        resolve(get.result)
      }
      get.onerror = () => {
        db.close()
        reject(get.error)
      }
    }
    req.onerror = () => reject(req.error)
  })
}

function putRaw(name: string, value: unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name)
    req.onsuccess = () => {
      const db = req.result
      const t = db.transaction('library', 'readwrite')
      t.objectStore('library').put(value, 'library')
      t.oncomplete = () => {
        db.close()
        resolve()
      }
      t.onerror = () => {
        db.close()
        reject(t.error)
      }
    }
    req.onerror = () => reject(req.error)
  })
}

afterEach(async () => {
  await Promise.all(names.splice(0).map(deleteDb))
})

describe('IdbVocabRepo：快照库', () => {
  it('新库同时建 library 与 snapshots，保存后能列出并读回快照', async () => {
    const repo = new IdbVocabRepo(dbName())
    await repo.save(lib(3))

    const snapshots = await repo.listSnapshots()
    expect(snapshots).toHaveLength(1)
    expect(snapshots[0].count).toBe(3)

    const back = await repo.loadSnapshot(snapshots[0].at)
    expect(back?.items).toHaveLength(3)
    expect(back?.items[0].word).toBe('w0')
  })

  it('保存时把重复句子原文收进 sentenceTexts，读回仍完整', async () => {
    const name = dbName()
    const repo = new IdbVocabRepo(name)
    const source = { articleId: 'art-1', fileName: null, sentenceId: 's1', sentenceText: 'The bank raised its rate.' }
    await repo.save({
      ...createLibrary(),
      items: [
        vocabItem({ id: 'a', lemma: 'bank', source }),
        vocabItem({ id: 'b', lemma: 'rate', source }),
      ],
    })

    const raw = (await readRaw(name)) as { format?: string; value?: Record<string, unknown> }
    expect(raw.format).toBe(MIRROR_FORMAT)
    const rawLib = raw.value as Record<string, unknown>
    expect(Object.keys(rawLib.sentenceTexts as Record<string, string>)).toHaveLength(1)
    const rawItems = rawLib.items as { source?: { sentenceText?: string } }[]
    expect(rawItems[0].source?.sentenceText).toBe('')

    const back = await repo.load()
    expect(back.items[0].source?.sentenceText).toBe('The bank raised its rate.')
    expect(back.items[1].source?.sentenceText).toBe('The bank raised its rate.')
  })

  it('saveSerialized 存整库 Blob：load / 快照都能读回且原文完整', async () => {
    const name = dbName()
    const repo = new IdbVocabRepo(name)
    const source = { articleId: 'art-1', fileName: null, sentenceId: 's1', sentenceText: 'The bank raised its rate.' }
    const hydrated = {
      ...createLibrary(),
      items: [vocabItem({ id: 'a', lemma: 'bank', source })],
    }
    const compact = compactSentenceTexts(hydrated)
    const blob = new Blob([JSON.stringify(compact)], { type: 'application/json' })

    await repo.saveSerialized(blob, { count: compact.items.length })

    const raw = (await readRaw(name)) as { format?: string; value?: unknown; count?: number }
    expect(raw.format).toBe(MIRROR_FORMAT)
    expect(raw.value instanceof Blob).toBe(true)
    expect(raw.count).toBe(compact.items.length)
    const back = await repo.load()
    expect(back.items).toHaveLength(1)
    expect(back.items[0].source?.sentenceText).toBe('The bank raised its rate.')

    const snapshots = await repo.listSnapshots()
    expect(snapshots).toHaveLength(1)
    expect(snapshots[0].count).toBe(1)
    expect((await repo.loadSnapshot(snapshots[0].at))?.items[0].source?.sentenceText).toBe(
      'The bank raised its rate.',
    )
  })

  it('未同步标记能落盘、读回并清除（v3 的 meta store）', async () => {
    const repo = new IdbVocabRepo(dbName())
    expect(await repo.isDirty()).toBe(false)
    await repo.markDirty()
    expect(await repo.isDirty()).toBe(true)
    await repo.clearDirty()
    expect(await repo.isDirty()).toBe(false)
  })

  it('从 v1 旧库升级：补建 snapshots，旧词库还在', async () => {
    const name = dbName()
    // 模拟线上旧库：version 1，只有 library store
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open(name, 1)
      req.onupgradeneeded = () => {
        req.result.createObjectStore('library')
      }
      req.onsuccess = () => {
        const db = req.result
        const t = db.transaction('library', 'readwrite')
        t.objectStore('library').put(lib(2), 'library')
        t.oncomplete = () => {
          db.close()
          resolve()
        }
        t.onerror = () => reject(t.error)
      }
      req.onerror = () => reject(req.error)
    })

    const repo = new IdbVocabRepo(name)
    expect((await repo.load()).items).toHaveLength(2)
    await repo.save(lib(4))
    const snapshots = await repo.listSnapshots()
    expect(snapshots).toHaveLength(1)
    expect((await repo.loadSnapshot(snapshots[0].at))?.items).toHaveLength(4)
  })

  it('旧版裸 Blob 镜像仍可读（升级兼容）', async () => {
    const name = dbName()
    const repo = new IdbVocabRepo(name)
    await repo.isDirty() // 先建出 v3 的 store
    const blob = new Blob([JSON.stringify(compactSentenceTexts(lib(2)))], { type: 'application/json' })
    await putRaw(name, blob)
    expect((await repo.load()).items.map((it) => it.id)).toEqual(['w0', 'w1'])
  })

  it('未知格式版本显式报错，不静默当词库对象', async () => {
    const name = dbName()
    const repo = new IdbVocabRepo(name)
    await repo.isDirty()
    await putRaw(name, { format: 'vocab-blob-v9', value: null, count: 0 })
    await expect(repo.load()).rejects.toThrow(/不支持的本机词库镜像格式/)
  })

  it('镜像坏条目被过滤并提示，顶层坏形状直接失败（R-7）', async () => {
    const name = dbName()
    const repo = new IdbVocabRepo(name)
    await repo.isDirty()
    const good = vocabItem({ id: 'w1', word: 'w1', lemma: 'w1' })
    const rawBad = new Blob(
      [JSON.stringify({ schemaVersion: 1, items: [good, null, { id: 'no-text' }] })],
      { type: 'application/json' },
    )
    await putRaw(name, rawBad)
    const loaded = await repo.load()
    expect(loaded.items.map((it) => it.id)).toEqual(['w1'])
    expect(repo.takeNotice()?.message).toMatch(/2 处损坏/)

    await putRaw(name, new Blob([JSON.stringify([])], { type: 'application/json' }))
    await expect(repo.load()).rejects.toThrow(/顶层不是对象/)
  })

  it('自动保存快照按 10 分钟节流：首版必留，间隔内不双写', async () => {
    let nowMs = Date.parse('2026-10-24T00:00:00.000Z')
    const repo = new IdbVocabRepo(dbName(), () => new Date(nowMs))
    await repo.save(lib(1))
    expect(await repo.listSnapshots()).toHaveLength(1)

    nowMs += SNAP_MIN_INTERVAL_MS - 1
    await repo.save(lib(2))
    expect(await repo.listSnapshots()).toHaveLength(1)

    nowMs += 1
    await repo.save(lib(3))
    const snaps = await repo.listSnapshots()
    expect(snaps).toHaveLength(2)
    expect(snaps[0].count).toBe(3)
    expect((await repo.load()).items).toHaveLength(3)
  })
})

describe('IdbVocabRepo：增量 op log（v4）', () => {
  it('基础 Blob + appendLocalDelta 重放；新实例看到同一结果；整库写清空日志并记 revision', async () => {
    const name = dbName()
    const repo = new IdbVocabRepo(name)
    await repo.saveSerialized(blobOf(lib(2)), { count: 2, serverRevision: 'rev-1' })
    expect(await repo.getServerRevision()).toBe('rev-1')

    await repo.appendLocalDelta(
      {
        upserts: [
          vocabItem({ id: 'w0', word: 'w0', lemma: 'w0', meaning: '改' }),
          vocabItem({ id: 'w2', word: 'w2', lemma: 'w2' }),
        ],
        removes: ['w1'],
        sentenceTexts: { k1: '句一' },
        tombstones: [],
      },
      { count: 2, serverRevision: 'rev-2' },
    )
    const loaded = await repo.load()
    expect(loaded.items.map((it) => it.id)).toEqual(['w0', 'w2'])
    expect(loaded.items[0]?.meaning).toBe('改')
    expect(loaded.sentenceTexts).toEqual({ k1: '句一' })
    expect(await repo.getServerRevision()).toBe('rev-2')

    const reopened = new IdbVocabRepo(name)
    expect((await reopened.load()).items.map((it) => it.id)).toEqual(['w0', 'w2'])
    expect(await reopened.getServerRevision()).toBe('rev-2')

    // 整库写回到基础镜像：日志清空
    await repo.saveSerialized(blobOf(lib(1)), { count: 1, serverRevision: 'rev-3' })
    expect((await repo.load()).items.map((it) => it.id)).toEqual(['w0'])
    expect(await repo.getServerRevision()).toBe('rev-3')
    expect(await repo.listSnapshots()).toHaveLength(1)

    // serverRevision: null = 离线 / 未同步，不能留下旧 rev 让下次快速启动误用
    await repo.markDirty()
    await repo.saveSerialized(blobOf(lib(1)), { count: 1, serverRevision: null })
    expect(await repo.getServerRevision()).toBeNull()
  })

  it('坏 op 忽略并提示，不拖垮同日志里的其它 op；没有基础镜像不能追加', async () => {
    const name = dbName()
    const repo = new IdbVocabRepo(name)
    await repo.saveSerialized(blobOf(lib(1)), { count: 1, serverRevision: 'rev-1' })
    await repo.appendLocalDelta(
      { upserts: [vocabItem({ id: 'w9', word: 'w9', lemma: 'w9' })], removes: [] },
      { count: 2, serverRevision: 'rev-2' },
    )
    await addRawOp(name, { delta: { upserts: [{ word: 'no-id' }], removes: [] }, count: 0 })
    const loaded = await repo.load()
    expect(loaded.items.map((it) => it.id)).toEqual(['w0', 'w9'])
    expect(repo.takeNotice()?.message).toContain('1 处损坏')

    const empty = new IdbVocabRepo(dbName())
    await expect(
      empty.appendLocalDelta({ upserts: [], removes: ['w0'] }, { count: 0, serverRevision: null }),
    ).rejects.toThrow(/基础镜像不存在/)
  })

  it('从 v3（无 oplog）升级到 v4：补建 oplog、保留旧镜像与 meta 标记', async () => {
    const name = dbName()
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open(name, 3)
      req.onupgradeneeded = () => {
        const db = req.result
        db.createObjectStore('library')
        db.createObjectStore('snapshots')
        db.createObjectStore('meta')
      }
      req.onsuccess = () => {
        const db = req.result
        const t = db.transaction(['library', 'meta'], 'readwrite')
        t.objectStore('library').put(
          { format: MIRROR_FORMAT, value: blobOf(lib(2)), count: 2, at: '2026-10-24T00:00:00.000Z' },
          'library',
        )
        t.objectStore('meta').put('rev-old', 'vocab:server-rev')
        t.oncomplete = () => {
          db.close()
          resolve()
        }
        t.onerror = () => reject(t.error)
      }
      req.onerror = () => reject(req.error)
    })
    const repo = new IdbVocabRepo(name)
    expect((await repo.load()).items.map((it) => it.id)).toEqual(['w0', 'w1'])
    expect(await repo.getServerRevision()).toBe('rev-old')
    await expect(
      repo.appendLocalDelta({ upserts: [], removes: ['w0'] }, { count: 1, serverRevision: 'rev-2' }),
    ).resolves.toBeUndefined()
    expect((await repo.load()).items.map((it) => it.id)).toEqual(['w1'])
  })
})
