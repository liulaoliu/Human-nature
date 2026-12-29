import { createHash, randomUUID } from 'node:crypto'
import { chmodSync, createReadStream, rmSync, statSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveDbPath, openStore, SCHEMA_VERSION, VocabConflictError } from './sqliteStore.ts'
import { decodeCursor, parseBook, parseLimit, parseQuery } from './articlePaging.ts'
import { parseDigestLimit } from './articleDigest.ts'
import { startBackgroundMaintenance } from './sqliteMaintenance.ts'
import { allowLocalRequest } from './sameOrigin.ts'
import { localDayKey } from './localDate.ts'
import { gzip } from 'node:zlib'
import { promisify } from 'node:util'

const gzipAsync = promisify(gzip)

/** 大 JSON 的压缩缓存键：内容哈希，避免「同长度不同内容」误命中。 */
function contentKey(prefix: string, body: string): string {
  return `${prefix}:${createHash('sha1').update(body).digest('hex')}`
}

const MAX_BODY = 64 * 1024 * 1024

function sendJson(res: ServerResponse, code: number, obj: unknown, headers: Record<string, string | number> = {}): void {
  res.statusCode = code
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, String(v))
  res.end(JSON.stringify(obj))
}

function fail(res: ServerResponse, code: number, message: string): void {
  sendJson(res, code, { ok: false, error: message })
}

/**
 * 发大 JSON：body 已经是拼好的字符串，按需 gzip。
 *
 * 词库 16.3MB（gzip 后 ~1.5MB）。注意：**本机回环上压缩本身是有成本的**
 * （16MB gzip ≈ 280ms，而回环传 16MB 几乎不要钱），所以压缩结果按版本号缓存，
 * 同一版只压一次；换个设备/局域网访问时省的是实打实的流量。
 */
const gzCache = new Map<string, Buffer>() // key → Buffer（最多留 4 版，避免按 db 累积）
async function sendBigJson(
  req: IncomingMessage,
  res: ServerResponse,
  code: number,
  body: string,
  cacheKey: string,
): Promise<void> {
  const buf = Buffer.from(body, 'utf8')
  const accepts = String(req.headers['accept-encoding'] || '').includes('gzip')
  res.statusCode = code
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Vary', 'Accept-Encoding')
  if (accepts && buf.length > 1024) {
    let gz = cacheKey ? gzCache.get(cacheKey) : undefined
    if (!gz) {
      gz = await gzipAsync(buf, { level: 6 })
      if (cacheKey) {
        gzCache.set(cacheKey, gz)
        if (gzCache.size > 4) gzCache.delete(gzCache.keys().next().value as string)
      }
    }
    res.setHeader('Content-Encoding', 'gzip')
    res.setHeader('Content-Length', gz.length)
    res.end(gz)
    return
  }
  res.setHeader('Content-Length', buf.length)
  res.end(buf)
}

function readBody(req: IncomingMessage, limit = MAX_BODY): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    let tooLarge = false
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > limit) {
        tooLarge = true
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (tooLarge) reject(new Error('请求体太大'))
      else resolve(Buffer.concat(chunks).toString('utf8'))
    })
    req.on('error', reject)
  })
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const raw = await readBody(req)
  try {
    return JSON.parse(raw)
  } catch {
    throw new Error('请求体不是合法 JSON')
  }
}

/**
 * 写接口必须同源：本地服务没有登录态，任何网页都能往 127.0.0.1 POST。
 * 校验 Origin（有就必填且 Host 一致）挡住浏览器里的跨站写入；curl / 脚本不带 Origin 仍可用。
 */
function sameOrigin(req: IncomingMessage): boolean {
  return allowLocalRequest(req)
}

function decodePart(s: string): string {
  try {
    return decodeURIComponent(s)
  } catch {
    return ''
  }
}

/**
 * `/api/store/*` 路由（dev 的 Vite 插件和 static 的 httpApp 共用）。
 * 所有数据都是 JSON；音频等二进制留给下一阶段。
 */
export async function handleStoreApi(
  req: IncomingMessage,
  res: ServerResponse,
  { root, dbPath }: { root?: string; dbPath?: string } = {},
): Promise<void> {
  const url = new URL(req.url || '/', 'http://localhost')
  const path = url.pathname.replace(/^\/api\/store/, '') || '/'
  const method = req.method || 'GET'

  // GET 也暴露整库（/vocab、/learning、/export、/db），不能因为“只读”跳过 Host 校验。
  if (!sameOrigin(req)) {
    fail(res, 403, '跨站请求被拒绝')
    return
  }

  const storePath = dbPath || resolveDbPath(root || process.cwd())
  const store = openStore(storePath)
  if (!store) {
    sendJson(res, 503, { ok: false, error: 'SQLite 不可用（需要 Node 22.5+）' })
    return
  }
  // 完整性检查 / 快照整理 / 每日备份都在后台线程里跑（只调度一次）。
  // 以前它们在 openStore 里同步跑，135MB 的库能把 dev server 堵几分钟，首屏直接打不开。
  startBackgroundMaintenance(storePath)

  try {
    if (path === '/health') {
      sendJson(res, 200, {
        ok: true,
        engine: 'sqlite',
        version: SCHEMA_VERSION,
      })
      return
    }

    if (path === '/vocab/meta' && method === 'GET') {
      const meta = store.vocabMeta()
      sendJson(res, 200, {
        ok: true,
        updatedAt: meta?.updatedAt ?? null,
        count: meta?.count ?? 0,
      })
      return
    }

    if (path === '/vocab' && method === 'GET') {
      const { json, updatedAt, count } = store.loadVocabJson()
      const etag = updatedAt ? `"vocab-${updatedAt}-${count}"` : '"vocab-empty"'
      if (req.headers['if-none-match'] === etag) {
        res.statusCode = 304
        res.setHeader('ETag', etag)
        res.setHeader('Cache-Control', 'no-store')
        res.end()
        return
      }
      res.setHeader('ETag', etag)
      // 规范化表组装好后的 JSON 直接拼进响应，再 gzip
      const body =
        '{"ok":true,"value":' + (json === null ? 'null' : json) +
        ',"updatedAt":' + JSON.stringify(updatedAt) +
        ',"count":' + Number(count) + '}'
      await sendBigJson(req, res, 200, body, `${updatedAt ?? 'none'}:${body.length}`)
      return
    }

    if (path === '/vocab' && method === 'PUT') {
      // 不带 `X-Vocab-Base` = 强制写（迁移脚本 / curl 手工操作）；带了就必须对得上。
      // headers 值可能是 string | string[]：baseUpdatedAt 只认单个字符串，
      // 数组（理论上重复头）走 String() 与旧代码一致。
      const baseHeader = req.headers['x-vocab-base']
      const base = typeof baseHeader === 'string' ? baseHeader : undefined
      try {
        const out = await store.saveVocab(await readJson(req), { baseUpdatedAt: base })
        sendJson(res, 200, { ok: true, ...out })
      } catch (e) {
        // VocabConflictError 是 store 层抛出的具体类型，用 instanceof 收窄（规范 §4.1
        // 禁止把 unknown 当 any 用，`.code` 直接访问会绕过类型检查）。
        if (e instanceof VocabConflictError) {
          sendJson(res, 409, { ok: false, error: e.message, updatedAt: e.updatedAt, count: e.count })
          return
        }
        throw e
      }
      return
    }

    if (path === '/vocab/delta' && method === 'PATCH') {
      const body = await readJson(req)
      const bodyRec =
        body && typeof body === 'object' && !Array.isArray(body)
          ? (body as Record<string, unknown>)
          : null
      const baseHeader = req.headers['x-vocab-base']
      const base =
        typeof bodyRec?.baseUpdatedAt === 'string'
          ? bodyRec.baseUpdatedAt
          : typeof baseHeader === 'string'
            ? baseHeader
            : undefined
      try {
        const out = await store.saveVocabDelta(body, { baseUpdatedAt: base })
        sendJson(res, 200, { ok: true, ...out })
      } catch (e) {
        if (e instanceof VocabConflictError) {
          sendJson(res, 409, { ok: false, error: e.message, updatedAt: e.updatedAt, count: e.count })
          return
        }
        throw e
      }
      return
    }

    if (path === '/vocab/if-empty' && method === 'PUT') {
      const out = store.migrateVocab(await readJson(req))
      sendJson(res, 200, { ok: true, ...out, updatedAt: store.vocabMeta()?.updatedAt ?? null })
      return
    }

    if (path === '/vocab' && method === 'DELETE') {
      store.clearVocab()
      sendJson(res, 200, { ok: true })
      return
    }

    if (path === '/vocab/snapshots' && method === 'GET') {
      sendJson(res, 200, { ok: true, snapshots: store.listSnapshots() })
      return
    }

    const snap = path.match(/^\/vocab\/snapshots\/(.+)$/)
    if (snap && method === 'GET') {
      sendJson(res, 200, { ok: true, value: store.loadSnapshot(decodePart(snap[1] ?? '')) })
      return
    }

    if (path === '/articles/meta' && method === 'GET') {
      // 分页四参数：`book`（三态，见 parseBook）/ `cursor`（上一页的 nextCursor）/ `limit` /
      // `q`（标题搜索，见 parseQuery；空 = 不搜）。
      // 不带任何参数时**仍然是一整页**（默认 100 条），不再是全量 ——
      // 全量 1,033 条现在只是「100 页」，到十万级也不会再一次性压给浏览器。
      const book = parseBook(url.searchParams.get('book'))
      const limit = parseLimit(url.searchParams.get('limit'))
      const q = parseQuery(url.searchParams.get('q'))
      let cursor
      try {
        cursor = decodeCursor(url.searchParams.get('cursor'))
      } catch (e) {
        fail(res, 400, e instanceof Error ? e.message : '游标无效')
        return
      }
      const page = store.listArticleMetaPage({ book, cursor, limit, q })
      const body = JSON.stringify({ ok: true, ...page })
      await sendBigJson(req, res, 200, body, contentKey('articles-meta-page', body))
      return
    }

    if (path === '/books' && method === 'GET') {
      // 书目录：每本多少篇。`book: null` 那一条是「没归书」（客户端显示「单篇」）。
      const books = store.listArticleBooks()
      const body = JSON.stringify({
        ok: true,
        books,
        total: books.reduce((n, b) => n + b.count, 0),
      })
      await sendBigJson(req, res, 200, body, contentKey('books', body))
      return
    }

    if (path === '/articles' && method === 'GET') {
      const body = JSON.stringify({ ok: true, articles: store.listArticles() })
      await sendBigJson(req, res, 200, body, contentKey('articles', body))
      return
    }

    if (path === '/articles/digest' && method === 'GET') {
      // 语言点投影：日志 / 打印索引 / 跨文章自动补全要「扫全库」，但只要「哪句、原文、语言点」。
      // 整份 payload 23.7MB（本机实测），这一份 2.1MB —— 别再为了日志把正文全拉一遍。
      // 必须在下面 `/articles/:id` 的 match 之前，否则 `digest` 会被当成文章 id。
      const limit = parseDigestLimit(url.searchParams.get('limit'))
      let cursor
      try {
        cursor = decodeCursor(url.searchParams.get('cursor'))
      } catch (e) {
        fail(res, 400, e instanceof Error ? e.message : '游标无效')
        return
      }
      const page = store.listArticleDigestPage({ cursor, limit })
      const body = JSON.stringify({ ok: true, ...page })
      await sendBigJson(req, res, 200, body, contentKey('articles-digest', body))
      return
    }

    const article = path.match(/^\/articles\/(.+)$/)
    if (article) {
      const id = decodePart(article[1] ?? '')
      if (!id) {
        fail(res, 400, '缺少文章 id')
        return
      }
      if (method === 'GET') {
        sendJson(res, 200, { ok: true, value: store.getArticle(id) })
        return
      }
      if (method === 'PUT') {
        const value = await readJson(req)
        if (!value || typeof value !== 'object' || (value as { id?: unknown }).id !== id) {
          fail(res, 400, '文章 id 不一致')
          return
        }
        store.saveArticle(value)
        sendJson(res, 200, { ok: true })
        return
      }
      if (method === 'DELETE') {
        store.removeArticle(id)
        sendJson(res, 200, { ok: true })
        return
      }
    }

    if (path === '/learning/rebuild-derived' && method === 'POST') {
      store.rebuildLearningDerived()
      sendJson(res, 200, { ok: true, value: store.loadLearning() })
      return
    }

    if (path === '/learning/snapshots' && method === 'GET') {
      sendJson(res, 200, { ok: true, value: store.listLearningSnapshots() })
      return
    }

    if (path === '/learning/snapshots' && method === 'POST') {
      sendJson(res, 200, { ok: true, value: store.snapshotLearning('manual') })
      return
    }

    if (path === '/learning/snapshots/restore' && method === 'POST') {
      const body = await readJson(req)
      const at = body && typeof body === 'object' ? String((body as { at?: unknown }).at ?? '') : ''
      if (!at) {
        fail(res, 400, '缺少要恢复的快照时间')
        return
      }
      if (!store.restoreLearningSnapshot(at)) {
        fail(res, 404, '找不到这张学习快照')
        return
      }
      sendJson(res, 200, { ok: true, value: store.loadLearning() })
      return
    }

    if (path === '/learning' && method === 'GET') {
      const body = JSON.stringify({ ok: true, value: store.loadLearning() })
      await sendBigJson(req, res, 200, body, contentKey('learning', body))
      return
    }

    if (path === '/learning' && method === 'PUT') {
      store.saveLearning(await readJson(req))
      sendJson(res, 200, { ok: true })
      return
    }

    if (path === '/learning/partial' && method === 'PUT') {
      store.saveLearningPartial(await readJson(req))
      sendJson(res, 200, { ok: true })
      return
    }

    if (path === '/learning/purge-article' && method === 'POST') {
      try {
        const removed = store.purgeLearningForArticle(await readJson(req))
        sendJson(res, 200, { ok: true, removed })
      } catch (e) {
        fail(res, 400, e instanceof Error ? e.message : '清理参数不对')
      }
      return
    }

    if (path === '/learning/if-empty' && method === 'PUT') {
      sendJson(res, 200, { ok: true, ...store.migrateLearning(await readJson(req)) })
      return
    }

    if (path === '/export' && method === 'GET') {
      const download = url.searchParams.get('download') === '1'
      sendJson(
        res,
        200,
        store.exportAll(),
        download
          ? { 'Content-Disposition': `attachment; filename="xueba-export-${localDayKey()}.json"` }
          : {},
      )
      return
    }

    if (path === '/db' && method === 'GET') {
      // 生成一致性快照再下载；直接 stream 主库会漏掉还在 WAL 里的最新提交。
      const file = join(tmpdir(), `xueba-${randomUUID()}.db`)
      try {
        store.backupTo(file)
        try {
          chmodSync(file, 0o600)
        } catch {
          // Windows 忽略权限位
        }
        const st = statSync(file)
        res.statusCode = 200
        res.setHeader('Content-Type', 'application/vnd.sqlite3')
        res.setHeader('Content-Length', st.size)
        res.setHeader('Cache-Control', 'no-store')
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="xueba-${localDayKey()}.db"`,
        )
        const stream = createReadStream(file)
        const cleanup = () => rmSync(file, { force: true })
        stream.once('close', cleanup)
        stream.once('error', cleanup)
        stream.pipe(res)
      } catch (e) {
        rmSync(file, { force: true })
        throw e
      }
      return
    }

    fail(res, 404, '接口不存在')
  } catch (e) {
    fail(res, 400, e instanceof Error ? e.message : '存储操作失败')
  }
}
