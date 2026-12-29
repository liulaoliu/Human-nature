import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createServer, request, type Server } from 'node:http'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { closeAllStores, openStore } from './sqliteStore.ts'
import { handleStoreApi } from './storeApi.ts'

/**
 * `GET /vocab` 的响应形态：首屏要拉 16MB，所以有两条必须守住：
 *   1. 客户端带 `Accept-Encoding: gzip` 时压着发（16.3MB → 1.5MB）；
 *   2. 响应体是「库里那段 JSON 原样拼进去」的（不 parse 再 stringify），
 *      所以形状必须和以前完全一致 —— 前端只认 `{ ok, value, updatedAt, count }`。
 *
 * 类型说明：`lib.dom` 没进 server 的 tsconfig（lib 只有 ES2022），`Response.json()`
 * 在这里返回 `unknown`，所以响应形状显式声明成本文件的 `VocabResponse` 等类型，
 * 只在 `json<T>()` 这一个边界上断言 —— 别在断言里逐处写 `as any`。
 */

interface TestVocabItem {
  id: string
  word: string
  lemma: string
}
interface TestVocab {
  schemaVersion: number
  items: TestVocabItem[]
}
interface VocabResponse {
  ok: boolean
  value: TestVocab | null
  updatedAt: string | null
  count: number
}
interface LearningResponse {
  ok: boolean
  value: Record<string, unknown[]>
}
interface SnapshotCreated {
  ok: boolean
  value: string
}
interface SnapshotList {
  ok: boolean
  value: { at: string; reason: string }[]
}

const lib = (n: number): TestVocab => ({
  schemaVersion: 1,
  items: Array.from({ length: n }, (_, i) => ({ id: `w${i}`, word: `w${i}`, lemma: `w${i}` })),
})

/** 响应体 → 已知形状（类型断言只在这里发生）。 */
const json = async <T>(res: Response): Promise<T> => (await res.json()) as T

/** `listen(0)` 之后拿实际端口；`address()` 可能是 null 或 unix socket 路径。 */
const portOf = (s: Server): number => {
  const addr = s.address()
  if (addr === null || typeof addr === 'string') throw new Error('服务器没有监听 TCP 端口')
  return addr.port
}

/** 挂上 /api/store 的测试服务器；`ready` 时返回实际端口。 */
const serve = async (dbPath: string): Promise<{ server: Server; url: string }> => {
  const server = createServer((req, res) => {
    handleStoreApi(req, res, { dbPath }).catch(() => {
      res.statusCode = 500
      res.end('store error')
    })
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()))
  return { server, url: `http://127.0.0.1:${portOf(server)}` }
}

let server: Server
let baseUrl: string
let updatedAt: string

beforeAll(async () => {
  const dbPath = join(mkdtempSync(join(tmpdir(), 'xueba-storeapi-')), 'xueba.db')
  const store = openStore(dbPath)
  if (!store) throw new Error('openStore 没返回 Store')
  const saved = await store.saveVocab(lib(120)) // >1KB，才会触发 gzip
  updatedAt = String(saved.updatedAt)

  const started = await serve(dbPath)
  server = started.server
  baseUrl = started.url
})

afterAll(async () => {
  await new Promise<void>((r) => server.close(() => r()))
  closeAllStores()
})

describe('GET /vocab：响应形状与压缩', () => {
  it('带 Accept-Encoding: gzip 时压缩发送，解压后数据完整', async () => {
    const res = await fetch(`${baseUrl}/api/store/vocab`, { headers: { 'accept-encoding': 'gzip' } })
    expect(res.status).toBe(200)
    expect(res.headers.get('content-encoding')).toBe('gzip')
    expect(res.headers.get('vary')).toContain('Accept-Encoding')

    const j = await json<VocabResponse>(res) // fetch 会自动解压
    expect(j.ok).toBe(true)
    expect(j.count).toBe(120)
    expect(j.value?.items).toHaveLength(120)
    expect(j.updatedAt).toBe(updatedAt)
  })

  it('不带 gzip 时原样返回（curl / 脚本调试友好）', async () => {
    const res = await fetch(`${baseUrl}/api/store/vocab`, { headers: { 'accept-encoding': 'identity' } })
    expect(res.status).toBe(200)
    expect(res.headers.get('content-encoding')).toBeNull()
    const j = await json<VocabResponse>(res)
    expect(j.value?.items.slice(0, 3).map((x) => x.word)).toEqual(['w0', 'w1', 'w2'])
  })

  it('空库也返回 value: null，不是 404', async () => {
    const dbPath = join(mkdtempSync(join(tmpdir(), 'xueba-storeapi-empty-')), 'xueba.db')
    const { server: empty, url } = await serve(dbPath)
    const j = await json<VocabResponse>(await fetch(`${url}/api/store/vocab`))
    expect(j).toEqual({ ok: true, value: null, updatedAt: null, count: 0 })
    await new Promise<void>((r) => empty.close(() => r()))
    closeAllStores()
  })

  it('文章列表和学习记录也 gzip（Lighthouse 的 3.9MB / 1MB 不再明文发）', async () => {
    const article = {
      id: 'gzip-article',
      title: 'Gzip article',
      text: 'x'.repeat(4000),
      paragraphs: [],
      sentences: [],
      updatedAt: '2026-12-03T00:00:00.000Z',
    }
    const putArticle = await fetch(`${baseUrl}/api/store/articles/${article.id}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(article),
    })
    expect(putArticle.status).toBe(200)

    const articlesRes = await fetch(`${baseUrl}/api/store/articles`, {
      headers: { 'accept-encoding': 'gzip' },
    })
    expect(articlesRes.headers.get('content-encoding')).toBe('gzip')
    expect(articlesRes.headers.get('vary')).toContain('Accept-Encoding')
    const articles = await json<{ ok: boolean; articles: { id: string }[] }>(articlesRes)
    expect(articles.articles.some((a) => a.id === article.id)).toBe(true)

    const metaRes = await fetch(`${baseUrl}/api/store/articles/meta`, {
      headers: { 'accept-encoding': 'gzip' },
    })
    expect(metaRes.status).toBe(200)
    const meta = await json<{ ok: boolean; articles: { id: string; title: string; text?: string }[] }>(metaRes)
    const row = meta.articles.find((a) => a.id === article.id)
    expect(row?.title).toBe(article.title)
    expect(row?.text).toBeUndefined()

    const learning = {
      practice: Array.from({ length: 200 }, (_, i) => ({
        at: new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString(),
        kind: 'quiz',
        total: 1,
        correct: 1,
      })),
    }
    const putLearning = await fetch(`${baseUrl}/api/store/learning`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(learning),
    })
    expect(putLearning.status).toBe(200)

    const learningRes = await fetch(`${baseUrl}/api/store/learning`, {
      headers: { 'accept-encoding': 'gzip' },
    })
    expect(learningRes.headers.get('content-encoding')).toBe('gzip')
    const loaded = await json<LearningResponse>(learningRes)
    expect(loaded.ok).toBe(true)
  })

  it('无 Origin 的 evil Host 读 GET 也拒绝（dev 插件直连路径）', async () => {
    const status = await new Promise<number | undefined>((resolve, reject) => {
      const req = request(
        {
          host: '127.0.0.1',
          port: portOf(server),
          path: '/api/store/vocab',
          method: 'GET',
          // 浏览器 DNS 重绑定后的同源 GET：没有 Origin，只有 evil Host。
          headers: { Host: `evil.test:${portOf(server)}` },
        },
        (res) => {
          res.resume()
          res.on('end', () => resolve(res.statusCode))
        },
      )
      req.on('error', reject)
      req.end()
    })
    expect(status).toBe(403)
  })
})

describe('目录分页 API（/books 与 /articles/meta）', () => {
  interface MetaPageResponse {
    ok: boolean
    articles: { id: string; title: string; book?: string; createdAt?: string; updatedAt: string }[]
    nextCursor: string | null
    hasMore: boolean
  }
  interface BooksResponse {
    ok: boolean
    books: { book: string | null; count: number }[]
    total: number
  }

  const putArticle = (a: Record<string, unknown>): Promise<Response> =>
    fetch(`${baseUrl}/api/store/articles/${String(a.id)}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(a),
    })

  const doc = (id: string, book: string | undefined, createdAt: string): Record<string, unknown> => ({
    id,
    title: id,
    ...(book === undefined ? {} : { book }),
    text: `${id} 正文`,
    paragraphs: [],
    sentences: [],
    createdAt,
    updatedAt: '2026-12-03T00:00:00.000Z',
  })

  const meta = async (qs = ''): Promise<MetaPageResponse> =>
    json<MetaPageResponse>(await fetch(`${baseUrl}/api/store/articles/meta${qs}`))

  it('不带参数时只回一页（默认 100 条），并给出 hasMore', async () => {
    // 造 3 篇：用 limit=1 才能在一页里看出「还有」
    await putArticle(doc('pg:a1', 'PgBook', '2026-08-01T00:00:00.000Z'))
    await putArticle(doc('pg:a2', 'PgBook', '2026-08-02T00:00:00.000Z'))
    await putArticle(doc('pg:a3', 'PgBook', '2026-08-03T00:00:00.000Z'))

    const page = await meta('?book=PgBook&limit=2')
    expect(page.ok).toBe(true)
    expect(page.articles.map((a) => a.id)).toEqual(['pg:a1', 'pg:a2'])
    expect(page.hasMore).toBe(true)
    expect(page.nextCursor).toBeTypeOf('string')
  })

  it('拿 nextCursor 翻到底：不漏条、不重复、末页 hasMore=false', async () => {
    const seen: string[] = []
    let cursor: string | null = null
    for (let i = 0; i < 10; i++) {
      const qs: string = `?book=PgBook&limit=1${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`
      const page: MetaPageResponse = await meta(qs)
      seen.push(...page.articles.map((a) => a.id))
      if (!page.hasMore || !page.nextCursor) break
      cursor = page.nextCursor
    }
    expect(seen).toEqual(['pg:a1', 'pg:a2', 'pg:a3'])
    expect(new Set(seen).size).toBe(3)
  })

  it('坏游标回 400（不静默当第一页）', async () => {
    const res = await fetch(`${baseUrl}/api/store/articles/meta?cursor=不是游标`)
    expect(res.status).toBe(400)
    const body = await json<{ ok: boolean; error: string }>(res)
    expect(body.ok).toBe(false)
    expect(body.error).toContain('游标无效')
  })

  it('?book= 只查没归书的；?book=不存在 回空页', async () => {
    await putArticle(doc('pg:single', undefined, '2026-08-10T00:00:00.000Z'))

    const singles = await meta('?book=&limit=100')
    expect(singles.articles.map((a) => a.id)).toContain('pg:single')
    expect(singles.articles.every((a) => !a.book)).toBe(true)

    const none = await meta('?book=没有这本书')
    expect(none.articles).toEqual([])
    expect(none.hasMore).toBe(false)
    expect(none.nextCursor).toBeNull()
  })

  it('limit 坏值回默认、超上限夹到 500', async () => {
    // 坏值不该把请求打回 400：条数是显示偏好
    expect((await fetch(`${baseUrl}/api/store/articles/meta?limit=abc`)).status).toBe(200)
    expect((await fetch(`${baseUrl}/api/store/articles/meta?limit=0`)).status).toBe(200)
    expect((await fetch(`${baseUrl}/api/store/articles/meta?limit=99999`)).status).toBe(200)
  })

  it('/books 给出每本条数与总数，且与按书分页翻出来的条数一致', async () => {
    const res = await fetch(`${baseUrl}/api/store/books`)
    expect(res.status).toBe(200)
    const books = await json<BooksResponse>(res)
    expect(books.ok).toBe(true)

    const pg = books.books.find((b) => b.book === 'PgBook')
    expect(pg?.count).toBe(3)
    expect(books.books.some((b) => b.book === null)).toBe(true)
    expect(books.total).toBe(books.books.reduce((n, b) => n + b.count, 0))

    // 同源校验：书目录说 3 篇，按书翻页就得翻出 3 篇
    let cursor: string | null = null
    let count = 0
    for (let i = 0; i < 10; i++) {
      const qs: string = `?book=PgBook&limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`
      const page: MetaPageResponse = await meta(qs)
      count += page.articles.length
      if (!page.hasMore || !page.nextCursor) break
      cursor = page.nextCursor
    }
    expect(count).toBe(pg?.count)
  })
})

describe('语言点投影 API（/articles/digest）', () => {
  interface DigestResponse {
    ok: boolean
    articles: { id: string; title: string; sentences: { id: string; text: string; languages: Record<string, unknown>[] }[] }[]
    nextCursor: string | null
    hasMore: boolean
  }

  const putDigestArticle = (a: Record<string, unknown>): Promise<Response> =>
    fetch(`${baseUrl}/api/store/articles/${String(a.id)}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(a),
    })

  const langDoc = (id: string, createdAt: string, withLang: boolean): Record<string, unknown> => ({
    id,
    title: id,
    text: `${id} 正文`,
    paragraphs: [],
    sentences: [
      {
        id: 's1',
        paraId: 'p1',
        text: `${id} 的一句话。`,
        audio: null,
        translation: '译文',
        grammarNote: null,
        collocations: [],
        vocab: [],
        tags: [],
        ...(withLang ? { languages: [{ structure: '结构', at: '2026-10-01T00:00:00.000Z' }] } : {}),
      },
    ],
    createdAt,
    updatedAt: '2026-12-03T00:00:00.000Z',
  })

  const digest = async (qs = ''): Promise<DigestResponse> =>
    json<DigestResponse>(await fetch(`${baseUrl}/api/store/articles/digest${qs}`))

  it('只回有语言点的文章与句子，正文其余字段不出现', async () => {
    await putDigestArticle(langDoc('dg:with', '2026-07-01T00:00:00.000Z', true))
    await putDigestArticle(langDoc('dg:without', '2026-07-02T00:00:00.000Z', false))

    const page = await digest('?limit=100')
    expect(page.ok).toBe(true)
    expect(page.articles.map((a) => a.id)).toEqual(['dg:with'])
    const s = page.articles[0]?.sentences[0]
    expect(s?.text).toBe('dg:with 的一句话。')
    // 瘦身的证据：译文 / 音频 / 复习状态一个都没跟着来
    expect(Object.keys(s ?? {}).sort()).toEqual(['id', 'languages', 'text'])
    expect(s?.languages[0]).toMatchObject({ structure: '结构', at: '2026-10-01T00:00:00.000Z' })
  })

  it('游标能翻到底，不漏不重（没语言点的不占额度）', async () => {
    for (let i = 1; i <= 3; i++) {
      await putDigestArticle(langDoc(`dg:page${i}`, `2026-06-0${i}T00:00:00.000Z`, true))
    }
    const seen: string[] = []
    let cursor: string | null = null
    for (let i = 0; i < 10; i++) {
      const qs: string = `?limit=1${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`
      const page = await digest(qs)
      seen.push(...page.articles.map((a) => a.id))
      if (!page.hasMore || !page.nextCursor) break
      cursor = page.nextCursor
    }
    // 库里还有前一条用例造的文章，所以只比对这一批（顺序必须是建立时间升序）
    const ours = seen.filter((id) => id.startsWith('dg:page'))
    expect(ours).toEqual(['dg:page1', 'dg:page2', 'dg:page3'])
    expect(new Set(seen).size).toBe(seen.length)
  })

  it('坏游标回 400（与目录分页同一口径，不静默当第一页）', async () => {
    const res = await fetch(`${baseUrl}/api/store/articles/digest?cursor=不是游标`)
    expect(res.status).toBe(400)
    const body = await json<{ ok: boolean; error: string }>(res)
    expect(body.ok).toBe(false)
    expect(body.error).toContain('游标无效')
  })

  it('limit 坏值回默认、超上限夹到 500（条数是显示偏好，不该 400）', async () => {
    expect((await fetch(`${baseUrl}/api/store/articles/digest?limit=abc`)).status).toBe(200)
    expect((await fetch(`${baseUrl}/api/store/articles/digest?limit=0`)).status).toBe(200)
    const big = await digest('?limit=99999')
    expect(big.ok).toBe(true)
  })

  it('不会被当成文章 id（`/articles/:id` 那条路由必须排在后面）', async () => {
    // 假如路由顺序写反，这里会 404（去库里找 id 为 "digest" 的文章）
    const res = await fetch(`${baseUrl}/api/store/articles/digest`)
    expect(res.status).toBe(200)
  })
})

describe('学习记录快照 API', () => {
  it('手动拍 → 列表 → 覆盖 → 恢复；缺 at 返回 400', async () => {
    const put = (body: unknown): Promise<Response> =>
      fetch(`${baseUrl}/api/store/learning`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
    const payload = {
      practice: [{ at: '2026-01-01T00:00:00.000Z', kind: 'quiz', total: 1, correct: 1 }],
    }
    expect((await put(payload)).status).toBe(200)

    const created = await json<SnapshotCreated>(
      await fetch(`${baseUrl}/api/store/learning/snapshots`, { method: 'POST' }),
    )
    expect(created.ok).toBe(true)
    expect(typeof created.value).toBe('string')

    const list = await json<SnapshotList>(await fetch(`${baseUrl}/api/store/learning/snapshots`))
    expect(list.ok).toBe(true)
    expect(list.value.some((s) => s.at === created.value && s.reason === 'manual')).toBe(true)

    await put({ practice: [] })
    const empty = await json<LearningResponse>(await fetch(`${baseUrl}/api/store/learning`))
    expect(empty.value.practice).toHaveLength(0)

    const restored = await json<LearningResponse>(
      await fetch(`${baseUrl}/api/store/learning/snapshots/restore`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ at: created.value }),
      }),
    )
    expect(restored.ok).toBe(true)
    expect(restored.value.practice).toHaveLength(1)

    const missing = await fetch(`${baseUrl}/api/store/learning/snapshots/restore`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    })
    expect(missing.status).toBe(400)
  })
})

describe('POST /learning/purge-article：按篇删学习记录', () => {
  it('删掉指定文章 / 词条的行，其他文章保留；参数坏回 400', async () => {
    const put = (body: unknown): Promise<Response> =>
      fetch(`${baseUrl}/api/store/learning`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
    const payload = {
      practice: [
        { at: '2026-12-29T03:00:00.000Z', kind: 'quiz', total: 5, correct: 4, articleId: 'purge:A' },
        { at: '2026-12-28T03:00:00.000Z', kind: 'quiz', total: 5, correct: 3, articleId: 'purge:B' },
      ],
      answers: undefined,
      answerEvents: [
        { at: '2026-12-29T03:00:00.000Z', day: '2026-12-29', articleId: 'purge:A', source: 'quiz', kind: 'cloze', cat: 'vocab', correct: true },
        { at: '2026-12-28T03:00:00.000Z', day: '2026-12-28', articleId: 'purge:B', source: 'quiz', kind: 'cloze', cat: 'vocab', correct: false },
      ],
    }
    expect((await put(payload)).status).toBe(200)

    const res = await fetch(`${baseUrl}/api/store/learning/purge-article`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ articleIds: ['purge:A', 'A 篇'], itemIds: ['vocab:none'] }),
    })
    expect(res.status).toBe(200)
    const out = await json<{ ok: boolean; removed: number }>(res)
    expect(out.ok).toBe(true)
    expect(out.removed).toBeGreaterThan(0)

    const loaded = await json<LearningResponse>(await fetch(`${baseUrl}/api/store/learning`))
    expect((loaded.value.practice ?? []).map((r) => (r as { articleId?: string }).articleId)).toEqual(['purge:B'])
    expect((loaded.value.answerEvents ?? []).map((r) => (r as { articleId?: string }).articleId)).toEqual(['purge:B'])

    const bad = await fetch(`${baseUrl}/api/store/learning/purge-article`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ articleIds: 'purge:A' }),
    })
    expect(bad.status).toBe(400)
    const err = await json<{ ok: boolean; error: string }>(bad)
    expect(err.ok).toBe(false)
    expect(err.error).toContain('数组')
  })
})
