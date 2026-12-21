import { createHash, randomInt, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { networkInterfaces } from 'node:os'
import type { NetworkInterfaceInfo } from 'node:os'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { gzip } from 'node:zlib'
import { buildPhoneBackup } from './phoneBackup.ts'
import { openStore } from './sqliteStore.ts'

const gzipAsync = promisify(gzip)

/** 手机同步监听的默认端口（只读备份接口，与 5173 主服务分开监听）。 */
export const DEFAULT_LAN_SYNC_PORT = 5180

/** 监听所有网卡：手机经热点 / Wi-Fi 连过来，不能只绑 127.0.0.1。 */
export const LAN_SYNC_HOST = '0.0.0.0'

/** 配对码文件（放在 data/ 下，和数据库一起被 gitignore）。 */
export const LAN_TOKEN_FILE = 'lan-sync-token.txt'

/** 环境变量：`XUEBA_LAN_SYNC=0` 关闭手机同步监听；`XUEBA_LAN_PORT` 改端口；`XUEBA_LAN_TOKEN` 改配对码。 */
export function lanSyncEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.XUEBA_LAN_SYNC !== '0'
}

export function resolveLanSyncPort(env: Record<string, string | undefined> = process.env): number {
  const raw = env.XUEBA_LAN_PORT?.trim()
  if (raw && /^\d+$/.test(raw)) {
    const n = Number(raw)
    if (n > 0 && n < 65536) return n
  }
  return DEFAULT_LAN_SYNC_PORT
}

export function generateLanToken(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0')
}

/**
 * 取配对码：环境变量优先；否则读 data 目录下的文件；都没有就生成一个 6 位码并落盘。
 * 落盘是为了重启服务后手机不用重新填。
 */
export function loadOrCreateLanToken(
  dataDir: string,
  env: Record<string, string | undefined> = process.env,
): string {
  const fromEnv = env.XUEBA_LAN_TOKEN?.trim()
  if (fromEnv) return fromEnv
  const file = join(dataDir, LAN_TOKEN_FILE)
  if (existsSync(file)) {
    try {
      const saved = readFileSync(file, 'utf8').trim()
      if (saved) return saved
    } catch {
      // 读不到就当没有，下面重新生成
    }
  }
  const token = generateLanToken()
  mkdirSync(dataDir, { recursive: true, mode: 0o700 })
  writeFileSync(file, `${token}\n`, { encoding: 'utf8', mode: 0o600 })
  return token
}

/** 电脑可被手机访问的一个局域网 IPv4 地址（带网卡名，界面用来区分真实 Wi-Fi 和虚拟网卡）。 */
export interface LanAddressEntry {
  name: string
  address: string
}

/** 电脑当前可被手机访问的局域网 IPv4 地址（去掉回环 / 169.254 自动私有地址）。 */
export function lanAddressEntries(
  interfaces: () => NodeJS.Dict<NetworkInterfaceInfo[]> = networkInterfaces,
): LanAddressEntry[] {
  const out: LanAddressEntry[] = []
  const seen = new Set<string>()
  for (const [name, list] of Object.entries(interfaces())) {
    for (const info of list ?? []) {
      if (info.family !== 'IPv4' || info.internal) continue
      if (info.address.startsWith('169.254.')) continue
      if (seen.has(info.address)) continue
      seen.add(info.address)
      out.push({ name, address: info.address })
    }
  }
  out.sort((a, b) => a.address.localeCompare(b.address))
  return out
}

export function lanAddresses(
  interfaces: () => NodeJS.Dict<NetworkInterfaceInfo[]> = networkInterfaces,
): string[] {
  return lanAddressEntries(interfaces).map((e) => e.address)
}

/** 主服务 `/api/lan-sync` 与 Web 界面共享的同步状态。 */
export interface LanSyncState {
  enabled: boolean
  running: boolean
  port: number | null
  token: string | null
  error: string | null
}

export interface LanSyncUiAddress {
  name: string
  url: string
}

export interface LanSyncUiInfo extends LanSyncState {
  addresses: LanSyncUiAddress[]
}

/**
 * 把进程内的同步状态 + 当前网卡地址拼成 Web 界面显示的内容。
 * 地址每次现取：电脑换了 Wi-Fi / 重开热点后 DHCP 可能分到新 IP，刷新就能看到最新的。
 */
export function lanSyncUiInfo(
  state: LanSyncState | null,
  interfaces: () => NodeJS.Dict<NetworkInterfaceInfo[]> = networkInterfaces,
): LanSyncUiInfo {
  if (!state?.enabled) {
    return { enabled: false, running: false, port: null, token: null, error: null, addresses: [] }
  }
  const port = state.port
  const addresses =
    port === null
      ? []
      : lanAddressEntries(interfaces).map((e) => ({ name: e.name, url: `http://${e.address}:${port}` }))
  return { ...state, addresses }
}

/** 给命令行 / 启动日志用的配对信息文本。 */
export function formatLanSyncInfo(addresses: string[], port: number, token: string): string {
  const lines = ['手机同步（手机和电脑连同一个热点 / Wi-Fi）：']
  if (addresses.length === 0) {
    lines.push('  没检测到局域网 IPv4 地址：先把电脑连到手机热点（或同一 Wi-Fi）')
  } else {
    for (const ip of addresses) lines.push(`  地址： http://${ip}:${port}`)
  }
  lines.push(`  配对码：${token}`)
  lines.push('  手机端：设置 → 备份 → 从电脑同步，填上面的地址和配对码后点「从电脑拉取」')
  lines.push('  电脑端要先把常驻服务跑起来（启动服务.cmd）；Windows 防火墙弹窗要允许访问')
  return lines.join('\n')
}

function tokenMatches(given: string | string[] | undefined, expected: string): boolean {
  const raw = Array.isArray(given) ? given[0] : given
  if (!raw) return false
  // 先各做一次 sha256，长度就一致了；再用 timingSafeEqual 防长度/逐字符时序探测。
  const a = createHash('sha256').update(raw).digest()
  const b = createHash('sha256').update(expected).digest()
  return timingSafeEqual(a, b)
}

function sendJson(
  res: ServerResponse,
  code: number,
  body: unknown,
  headers: Record<string, string | number> = {},
): void {
  const text = JSON.stringify(body)
  res.statusCode = code
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, String(v))
  res.end(text)
}

export interface LanSyncHandlerOptions {
  dbPath: string
  token: string
}

/**
 * 同步备份的 `exportedAt` 取数据库（含 WAL）的最后修改时间，而不是请求时刻。
 *
 * 为什么不用 `new Date()`：手机端 `BackupService.merge` 按「整段备份文本的指纹」跳过
 * 已合并过的文件；如果每次请求都换时间戳，电脑数据没变也会被当成新备份重新解析 / 合并
 * （33MB+ 白忙两分钟）。数据没变时 mtime 不变 → 整份 JSON 逐字节一致 → 手机直接跳过；
 * 数据一改（WAL 追加或 checkpoint）mtime 就更新 → 生成新指纹正常合并。
 */
function backupExportedAt(dbPath: string): string {
  let ms = 0
  for (const file of [dbPath, `${dbPath}-wal`]) {
    try {
      const t = statSync(file).mtimeMs
      if (t > ms) ms = t
    } catch {
      // 没有 WAL 文件很正常
    }
  }
  return new Date(ms > 0 ? ms : Date.now()).toISOString()
}

/**
 * 局域网只读同步接口：
 *   GET /phone/backup  + 请求头 `X-Sync-Token: <配对码>` → 浏览器 / App 备份格式 JSON
 *
 * 安全边界：
 *   - 单独端口（默认 5180）只暴露这一个接口，主服务 5173 仍只听 127.0.0.1；
 *   - 必须带配对码（持久化在 data/lan-sync-token.txt，不进仓库）；
 *   - 没有任何写接口：手机只能拉，不能改电脑数据；
 *   - 不发 CORS 头；浏览器网页读不到响应，手机原生 HTTP 客户端不需要 CORS。
 */
export function createLanSyncHandler(
  opts: LanSyncHandlerOptions,
): (req: IncomingMessage, res: ServerResponse) => void {
  return (req, res) => {
    void handle(req, res).catch((e: unknown) => {
      if (res.headersSent) {
        res.end()
        return
      }
      sendJson(res, 500, {
        ok: false,
        error: e instanceof Error ? e.message : '生成备份失败',
      })
    })
  }

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://lan.local')
    if (url.pathname !== '/phone/backup') {
      sendJson(res, 404, { ok: false, error: '接口不存在' })
      return
    }
    if (req.method !== 'GET') {
      sendJson(res, 405, { ok: false, error: '只支持 GET' }, { Allow: 'GET' })
      return
    }
    if (!tokenMatches(req.headers['x-sync-token'], opts.token)) {
      sendJson(res, 401, { ok: false, error: '配对码不对' })
      return
    }
    const store = openStore(opts.dbPath)
    if (!store) {
      sendJson(res, 503, { ok: false, error: 'SQLite 不可用' })
      return
    }
    const backup = buildPhoneBackup(store, backupExportedAt(opts.dbPath))
    const buf = Buffer.from(JSON.stringify(backup), 'utf8')
    const accepts = String(req.headers['accept-encoding'] || '').includes('gzip')
    res.statusCode = 200
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Sync-Backup-Version', '1')
    if (accepts && buf.length > 1024) {
      const gz = await gzipAsync(buf, { level: 6 })
      res.setHeader('Content-Encoding', 'gzip')
      res.setHeader('Vary', 'Accept-Encoding')
      res.setHeader('Content-Length', gz.length)
      res.end(gz)
      return
    }
    res.setHeader('Content-Length', buf.length)
    res.end(buf)
  }
}

export interface RunningLanSync {
  port: number
  token: string
  close: () => Promise<void>
}

export interface StartLanSyncOptions extends LanSyncHandlerOptions {
  port?: number
  host?: string
}

/** 启动独立的同步监听（和主服务同一个进程，但单独端口）。 */
export function startLanSyncServer(opts: StartLanSyncOptions): Promise<RunningLanSync> {
  const port = opts.port ?? DEFAULT_LAN_SYNC_PORT
  const host = opts.host ?? LAN_SYNC_HOST
  const server: Server = createServer(createLanSyncHandler(opts))
  return new Promise((resolve, reject) => {
    const onError = (e: Error): void => {
      server.off('listening', onListening)
      reject(e)
    }
    const onListening = (): void => {
      server.off('error', onError)
      const addr = server.address()
      const actual = typeof addr === 'object' && addr !== null ? addr.port : port
      resolve({
        port: actual,
        token: opts.token,
        close: () =>
          new Promise<void>((done) => {
            server.close(() => done())
          }),
      })
    }
    server.once('error', onError)
    server.once('listening', onListening)
    server.listen(port, host)
  })
}

/** data 目录：与数据库同目录（XUEBA_DB 覆盖时也跟着走）。 */
export function lanDataDir(dbPath: string): string {
  return dirname(dbPath)
}
