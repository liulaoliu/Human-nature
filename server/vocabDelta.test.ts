import { afterEach, describe, expect, it } from 'vitest'
import { createServer, type Server } from 'node:http'
import { existsSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { closeAllStores, VocabConflictError } from './sqliteStore.ts'
import {
  SCHEMA_V1,
  SCHEMA_V2,
  SCHEMA_V3,
  SCHEMA_V7,
  SCHEMA_V8,
  SCHEMA_V9,
  SCHEMA_V11,
  SCHEMA_V12,
  SCHEMA_V13,
  SCHEMA_V14,
  SCHEMA_V15,
  SCHEMA_V16,
  SCHEMA_V17,
} from './sqliteSchema.ts'
import { handleStoreApi } from './storeApi.ts'
import { mustOpen, tempDb } from './legacyTestKit.ts'

const require = createRequire(import.meta.url)
const { DatabaseSync } = require('node:sqlite')

interface Item {
  id: string
  word: string
  lemma: string
  meaning?: string
  reviewState?: { ease: number; due: string | null; interval: number; repetitions: number; lapses: number }
}
interface Lib {
  schemaVersion: number
  items: Item[]
  articleEntries: Array<{ articleId: string; lemma: string; origin: string; addedAt: string }>
  sentenceTexts: Record<string, string>
  tombstones: Array<{ kind: string; key: string; at: string; lemma?: string }>
}

const item = (id: string, meaning = ''): Item => ({ id, word: id, lemma: id, ...(meaning ? { meaning } : {}) })

const baseLib = (): Lib => ({
  schemaVersion: 1,
  items: [item('alpha', '甲'), item('beta', '乙')],
  articleEntries: [
    { articleId: 'a1', lemma: 'alpha', origin: 'manual', addedAt: '2026-01-01T00:00:00.000Z' },
  ],
  sentenceTexts: { s1: 'Alpha sentence.', s2: 'Beta sentence.' },
  tombstones: [{ kind: 'item', key: 'item:old', at: '2026-01-01T00:00:00.000Z' }],
})

const changedLib = (): Lib => ({
  schemaVersion: 1,
  items: [
    {
      ...item('alpha', '甲改'),
      reviewState: { ease: 2.6, due: '2026-12-26T00:00:00.000Z', interval: 1, repetitions: 1, lapses: 0 },
    },
    item('gamma', '丙'),
  ],
  articleEntries: [
    { articleId: 'a1', lemma: 'alpha', origin: 'manual', addedAt: '2026-01-01T00:00:00.000Z' },
    { articleId: 'a2', lemma: 'gamma', origin: 'manual', addedAt: '2026-12-25T00:00:00.000Z' },
  ],
  sentenceTexts: { s1: 'Alpha sentence updated.', s3: 'Gamma sentence.' },
  tombstones: [
    { kind: 'item', key: 'item:old', at: '2026-01-01T00:00:00.000Z' },
    { kind: 'item', key: 'item:beta', at: '2026-12-25T00:00:00.000Z', lemma: 'beta' },
  ],
})

const deltaFromBaseToChanged = {
  upserts: changedLib().items,
  removes: ['beta'],
  articleEntries: [changedLib().articleEntries[1]],
  removeArticleEntries: [],
  sentenceTexts: { s1: 'Alpha sentence updated.', s3: 'Gamma sentence.' },
  removeSentenceTexts: ['s2'],
  tombstones: [changedLib().tombstones[1]],
  removeTombstones: [],
}

afterEach(() => {
  closeAllStores()
})

describe('schema v18：词库规范化与 delta', () => {
  it('v17 → v18 迁移前自动备份，旧词库按原 updatedAt 与形状迁入规范化表', () => {
    const path = tempDb()
    const raw = new DatabaseSync(path)
    raw.exec(SCHEMA_V1)
    // v2 打开时由 addArticleColumns 补上的查询列（目录索引 v15 依赖它们）
    raw.exec(`
      ALTER TABLE articles ADD COLUMN book TEXT;
      ALTER TABLE articles ADD COLUMN source_key TEXT;
      ALTER TABLE articles ADD COLUMN created_at TEXT;
      ALTER TABLE articles ADD COLUMN sentence_count INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE articles ADD COLUMN word_count INTEGER NOT NULL DEFAULT 0;
    `)
    for (const ddl of [
      SCHEMA_V2,
      SCHEMA_V3,
      SCHEMA_V7,
      SCHEMA_V8,
      SCHEMA_V9,
      SCHEMA_V11,
      SCHEMA_V12,
      SCHEMA_V13,
      SCHEMA_V14,
      SCHEMA_V15,
      SCHEMA_V16,
      SCHEMA_V17,
    ]) {
      raw.exec(ddl)
    }
    const oldAt = '2026-12-01T00:00:00.000Z'
    const oldLib = baseLib()
    // 真实 v17 库的 vocab.payload 是 gzip BLOB（旧版本曾把主表也统一压缩）
    raw
      .prepare('INSERT INTO vocab (id, payload, item_count, updated_at) VALUES (1, ?, ?, ?)')
      .run(gzipSync(Buffer.from(JSON.stringify(oldLib), 'utf8')), oldLib.items.length, oldAt)
    raw.exec('PRAGMA user_version = 17')
    raw.close()

    const store = mustOpen(path)
    expect(store.loadVocab()).toEqual(oldLib)
    expect(store.vocabMeta()).toEqual({ updatedAt: oldAt, count: oldLib.items.length })
    const count = (table: string) =>
      Number(store.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.n ?? 0)
    expect(count('vocab_items')).toBe(2)
    expect(count('vocab_article_entries')).toBe(1)
    expect(count('vocab_sentence_texts')).toBe(2)
    expect(count('vocab_tombstones')).toBe(1)
    const backups = readdirSync(join(dirname(path), 'backups'))
    expect(backups.some((name) => /^xueba-v17-.*\.db$/.test(name))).toBe(true)
    expect(existsSync(path)).toBe(true)
  })

  it('delta 与整库 PUT 最终 GET 结果深等，派生投影只反映最新词条', async () => {
    const deltaStore = mustOpen(tempDb())
    const putStore = mustOpen(tempDb())
    const v1 = await deltaStore.saveVocab(baseLib())
    const putV1 = await putStore.saveVocab(baseLib())
    // 整库 PUT 路径作为对照（同一个新词库直接覆盖写）
    await putStore.saveVocab(changedLib(), { baseUpdatedAt: putV1.updatedAt })

    const v2 = await deltaStore.saveVocabDelta(deltaFromBaseToChanged, {
      baseUpdatedAt: v1.updatedAt,
    })
    expect(v2.updatedAt > v1.updatedAt).toBe(true)
    expect(v2.count).toBe(2)
    expect(deltaStore.loadVocab()).toEqual(changedLib())
    expect(deltaStore.loadVocab()).toEqual(putStore.loadVocab())
    expect(deltaStore.loadVocabJson().json).toBe(JSON.stringify(changedLib()))

    // 旧单行大 JSON 表不再写入；规范化表里是更新后的内容
    expect(deltaStore.db.prepare('SELECT 1 FROM vocab WHERE id = 1').get()).toBeUndefined()
    const words = deltaStore.db.prepare('SELECT id, meaning FROM words ORDER BY id').all()
    expect(words).toEqual([
      { id: 'alpha', meaning: '甲改' },
      { id: 'gamma', meaning: '丙' },
    ])
    const entries = deltaStore.db
      .prepare('SELECT article_id, lemma FROM vocab_article_entries ORDER BY ordinal')
      .all()
    expect(entries).toEqual([
      { article_id: 'a1', lemma: 'alpha' },
      { article_id: 'a2', lemma: 'gamma' },
    ])
  })

  it('baseUpdatedAt 不匹配或空库写入 delta 时抛冲突，且不改数据', async () => {
    const store = mustOpen(tempDb())
    await expect(
      store.saveVocabDelta({ upserts: [item('alpha')], removes: [] }, { baseUpdatedAt: 'x' }),
    ).rejects.toBeInstanceOf(VocabConflictError)

    const v1 = await store.saveVocab(baseLib())
    await expect(
      store.saveVocabDelta({ upserts: [item('alpha', '改')], removes: [] }, { baseUpdatedAt: 'old' }),
    ).rejects.toBeInstanceOf(VocabConflictError)
    expect(store.loadVocab()).toEqual(baseLib())

    const v2 = await store.saveVocabDelta(
      { upserts: [item('alpha', '改')], removes: [] },
      { baseUpdatedAt: v1.updatedAt },
    )
    await expect(
      store.saveVocabDelta(
        { upserts: [item('alpha', '又改')], removes: [] },
        { baseUpdatedAt: v1.updatedAt },
      ),
    ).rejects.toBeInstanceOf(VocabConflictError)
    expect(store.vocabMeta()?.updatedAt).toBe(v2.updatedAt)
    expect((store.loadVocab() as Lib).items[0]?.meaning).toBe('改')
  })

  it('delta 缺 base 或形状不对直接拒绝，不写坏数据', async () => {
    const store = mustOpen(tempDb())
    const v1 = await store.saveVocab(baseLib())
    await expect(store.saveVocabDelta({ upserts: [] }, {})).rejects.toThrow(/baseUpdatedAt/)
    await expect(
      store.saveVocabDelta({ upserts: [{ word: 'no-id' }], removes: [] }, { baseUpdatedAt: v1.updatedAt }),
    ).rejects.toThrow(/id/)
    await expect(
      store.saveVocabDelta(
        { upserts: [], removes: 'oops' },
        { baseUpdatedAt: v1.updatedAt },
      ),
    ).rejects.toThrow(/removes/)
    expect(store.loadVocab()).toEqual(baseLib())
  })

  it('delta 快照节流且后台执行：连续 20 次保存不新增快照；超过 30 分钟才在请求返回后补一版', async () => {
    const store = mustOpen(tempDb())
    let rev = (await store.saveVocab(baseLib())).updatedAt
    expect(store.listSnapshots()).toHaveLength(1)

    for (let n = 0; n < 20; n++) {
      const out = await store.saveVocabDelta(
        { upserts: [item('alpha', `m${n}`)], removes: [] },
        { baseUpdatedAt: rev },
      )
      rev = out.updatedAt
    }
    expect(store.listSnapshots()).toHaveLength(1)

    // 把唯一快照的时间挪到很久以前，下一次 delta 触发后台快照
    store.db
      .prepare('UPDATE vocab_snapshots SET at = ?')
      .run('2020-01-01T00:00:00.000Z')
    const out = await store.saveVocabDelta(
      { upserts: [item('alpha', 'after-interval')], removes: [] },
      { baseUpdatedAt: rev },
    )
    // PATCH 请求返回时后台任务还没跑（setImmediate），不能把整库快照算进响应耗时
    expect(store.listSnapshots()).toHaveLength(1)
    const deadline = Date.now() + 2000
    while (store.listSnapshots().length < 2 && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 10))
    }
    const snaps = store.listSnapshots()
    expect(snaps).toHaveLength(2)
    const newestKey = snaps.map((s) => s.at).sort().at(-1) as string
    const snapLib = store.loadSnapshot(newestKey) as Lib
    expect(snapLib.items[0]?.meaning).toBe('after-interval')
    expect(out.updatedAt).toBeTruthy()
  })
})

describe('HTTP：/vocab/meta、ETag 304、PATCH /vocab/delta', () => {
  const portOf = (s: Server): number => {
    const addr = s.address()
    if (addr === null || typeof addr === 'string') throw new Error('no tcp port')
    return addr.port
  }
  const withServer = async (
    dbPath: string,
    fn: (url: string, store: ReturnType<typeof mustOpen>) => Promise<void>,
  ): Promise<void> => {
    const store = mustOpen(dbPath)
    const server = createServer((req, res) => {
      handleStoreApi(req, res, { dbPath }).catch(() => {
        res.statusCode = 500
        res.end('store error')
      })
    })
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()))
    try {
      await fn(`http://127.0.0.1:${portOf(server)}/api/store`, store)
    } finally {
      await new Promise<void>((r) => server.close(() => r()))
      closeAllStores()
    }
  }

  it('meta 返回版本，GET /vocab 带 ETag，If-None-Match 命中返回 304', async () => {
    await withServer(tempDb(), async (url, store) => {
      const emptyMeta = await fetch(`${url}/vocab/meta`)
      expect(await emptyMeta.json()).toEqual({ ok: true, updatedAt: null, count: 0 })

      const saved = await store.saveVocab(baseLib())
      const meta = (await (await fetch(`${url}/vocab/meta`)).json()) as {
        ok: boolean
        updatedAt: string
        count: number
      }
      expect(meta).toEqual({ ok: true, updatedAt: saved.updatedAt, count: 2 })

      const first = await fetch(`${url}/vocab`)
      expect(first.status).toBe(200)
      const etag = first.headers.get('etag')
      expect(etag).toBeTruthy()
      const cached = await fetch(`${url}/vocab`, { headers: { 'if-none-match': String(etag) } })
      expect(cached.status).toBe(304)
      expect(await cached.text()).toBe('')
    })
  })

  it('PATCH delta 成功 200、过期 base 409、坏形状 400，GET 读回一致', async () => {
    await withServer(tempDb(), async (url, store) => {
      const v1 = await store.saveVocab(baseLib())
      const patch = (body: unknown) =>
        fetch(`${url}/vocab/delta`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        })

      const okRes = await patch({ ...deltaFromBaseToChanged, baseUpdatedAt: v1.updatedAt })
      expect(okRes.status).toBe(200)
      const ok = (await okRes.json()) as { ok: boolean; updatedAt: string; count: number }
      expect(ok.ok).toBe(true)
      expect(ok.count).toBe(2)

      const got = (await (await fetch(`${url}/vocab`)).json()) as {
        ok: boolean
        value: Lib
        updatedAt: string
        count: number
      }
      expect(got.value).toEqual(changedLib())
      expect(got.updatedAt).toBe(ok.updatedAt)

      const conflict = await patch({
        baseUpdatedAt: v1.updatedAt,
        upserts: [item('stale', '旧')],
        removes: [],
      })
      expect(conflict.status).toBe(409)
      const conflictBody = (await conflict.json()) as { ok: boolean; updatedAt: string; count: number }
      expect(conflictBody.ok).toBe(false)
      expect(conflictBody.updatedAt).toBe(ok.updatedAt)
      expect(conflictBody.count).toBe(2)

      const bad = await patch({ baseUpdatedAt: ok.updatedAt, upserts: [{ word: 'no-id' }] })
      expect(bad.status).toBe(400)
      expect(store.loadVocab()).toEqual(changedLib())
    })
  })
})
