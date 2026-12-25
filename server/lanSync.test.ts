import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { request, type IncomingHttpHeaders } from 'node:http'
import { createServer } from 'node:http'
import type { NetworkInterfaceInfo } from 'node:os'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import {
  DEFAULT_LAN_SYNC_PORT,
  createLanSyncHandler,
  formatLanSyncInfo,
  lanAddressEntries,
  lanAddresses,
  lanSyncEnabled,
  lanSyncUiInfo,
  loadOrCreateLanToken,
  resolveLanSyncPort,
  startLanSyncServer,
  type RunningLanSync,
} from './lanSync.ts'
import { createRequestHandler } from './httpApp.ts'
import { openStore, closeAllStores } from './sqliteStore.ts'

interface BackupJson {
  version: number
  exportedAt: string
  library: { items: { id: string; word: string }[] } | null
  articles: { id: string; title: string; book?: string; text?: string }[]
  stats: unknown[]
  studyStats: unknown[]
  activity: unknown[]
  practice: { kind: string; total: number; correct: number }[]
  mistakes: unknown[]
  readDone: unknown[]
  writingHistory: unknown[]
  backTranslations: unknown[]
  retells: unknown[]
  studiedDays: unknown[]
  skimmed: unknown[]
  kindStats: unknown
  answerEvents: unknown[]
  goldenDrills: unknown[]
  writingErrorProgress: unknown[]
  productionProgress: unknown[]
}

interface RawResult {
  status: number | undefined
  headers: IncomingHttpHeaders
  body: Buffer
}

const rawRequest = (url: string, opts: { method?: string; headers?: Record<string, string> } = {}): Promise<RawResult> =>
  new Promise((resolve, reject) => {
    const req = request(url, { method: opts.method ?? 'GET', headers: opts.headers ?? {} }, (res) => {
      const chunks: Buffer[] = []
      res.on('data', (c: Buffer) => chunks.push(c))
      res.on('end', () =>
        resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }),
      )
    })
    req.on('error', reject)
    req.end()
  })

const jsonOf = <T>(body: Buffer): T => JSON.parse(body.toString('utf8')) as T

const tmpDataDir = (): string => mkdtempSync(join(tmpdir(), 'xueba-lansync-'))

describe('lanSync 配置 / 配对码 / 地址', () => {
  it('端口与开关：默认 5180，XUEBA_LAN_PORT 可改，非法值退回默认；XUEBA_LAN_SYNC=0 关闭', () => {
    expect(resolveLanSyncPort({})).toBe(DEFAULT_LAN_SYNC_PORT)
    expect(resolveLanSyncPort({ XUEBA_LAN_PORT: '6123' })).toBe(6123)
    expect(resolveLanSyncPort({ XUEBA_LAN_PORT: 'abc' })).toBe(DEFAULT_LAN_SYNC_PORT)
    expect(resolveLanSyncPort({ XUEBA_LAN_PORT: '99999' })).toBe(DEFAULT_LAN_SYNC_PORT)
    expect(lanSyncEnabled({})).toBe(true)
    expect(lanSyncEnabled({ XUEBA_LAN_SYNC: '0' })).toBe(false)
  })

  it('配对码生成 6 位数字并落盘；再次读取复用同一个；环境变量优先', () => {
    const dir = tmpDataDir()
    const token = loadOrCreateLanToken(dir, {})
    expect(token).toMatch(/^\d{6}$/)
    expect(readFileSync(join(dir, 'lan-sync-token.txt'), 'utf8').trim()).toBe(token)
    expect(loadOrCreateLanToken(dir, {})).toBe(token)
    expect(loadOrCreateLanToken(dir, { XUEBA_LAN_TOKEN: 'my-code' })).toBe('my-code')
    expect(loadOrCreateLanToken(dir, {})).toBe(token)
  })

  it('局域网地址只留非回环 IPv4，去掉 169.254，排序去重', () => {
    const v4 = (address: string, internal = false): NetworkInterfaceInfo => ({
      address,
      netmask: '255.255.255.0',
      family: 'IPv4',
      mac: '00:00:00:00:00:00',
      internal,
      cidr: null,
    })
    const v6: NetworkInterfaceInfo = {
      address: 'fe80::1',
      netmask: 'ffff:ffff:ffff:ffff::',
      family: 'IPv6',
      mac: '00:00:00:00:00:00',
      internal: false,
      cidr: null,
      scopeid: 1,
    }
    const got = lanAddresses(() => ({
      lo: [v4('127.0.0.1', true)],
      wifi: [v4('192.168.43.20'), v4('192.168.43.20')],
      link: [v4('169.254.1.2')],
      v6: [v6],
      eth: [v4('10.0.0.8')],
    }))
    expect(got).toEqual(['10.0.0.8', '192.168.43.20'])
  })

  it('配对信息文本包含地址、配对码与防火墙提醒；没有网卡地址时给出提示', () => {
    const text = formatLanSyncInfo(['192.168.43.20'], 5180, '123456')
    expect(text).toContain('http://192.168.43.20:5180')
    expect(text).toContain('123456')
    expect(text).toContain('防火墙')
    expect(formatLanSyncInfo([], 5180, '123456')).toContain('没检测到局域网 IPv4 地址')
  })

  it('界面用地址带网卡名，网卡变了再次调用会拿到新地址', () => {
    const v4 = (address: string, internal = false): NetworkInterfaceInfo => ({
      address,
      netmask: '255.255.255.0',
      family: 'IPv4',
      mac: '00:00:00:00:00:00',
      internal,
      cidr: null,
    })
    const wifi = () => ({ 'WLAN 2': [v4('192.168.34.183')], lo: [v4('127.0.0.1', true)] })
    expect(lanAddressEntries(wifi)).toEqual([{ name: 'WLAN 2', address: '192.168.34.183' }])

    let nic: () => NodeJS.Dict<NetworkInterfaceInfo[]> = wifi
    const state = { enabled: true, running: true, port: 5180, token: '469595', error: null }
    const shown = lanSyncUiInfo(state, nic)
    expect(shown.addresses).toEqual([{ name: 'WLAN 2', url: 'http://192.168.34.183:5180' }])
    expect(shown.token).toBe('469595')

    // 换到手机热点：DHCP 分了新地址，同一次服务进程里刷新即可看到。
    nic = () => ({ 'WLAN 2': [v4('192.168.43.77')] })
    expect(lanSyncUiInfo(state, nic).addresses).toEqual([
      { name: 'WLAN 2', url: 'http://192.168.43.77:5180' },
    ])

    expect(lanSyncUiInfo(null, wifi)).toEqual({
      enabled: false,
      running: false,
      port: null,
      token: null,
      error: null,
      addresses: [],
    })
  })
})

describe('主服务 /api/lan-sync 配对信息接口', () => {
  it('返回同步状态与地址；拒绝跨站与 POST；未配置时 enabled=false', async () => {
    const root = tmpDataDir()
    const dist = join(root, 'dist')
    const pub = join(root, 'public')
    mkdirSync(dist)
    mkdirSync(pub)
    const state = { enabled: true, running: true, port: 5180, token: '469595', error: null }
    const server = createServer(
      createRequestHandler({ distDir: dist, publicDir: pub, lanSync: () => state }),
    )
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
    const addr = server.address()
    if (addr === null || typeof addr === 'string') throw new Error('没有端口')
    const base = `http://127.0.0.1:${addr.port}`
    try {
      const res = await fetch(`${base}/api/lan-sync`)
      expect(res.status).toBe(200)
      const json = (await res.json()) as {
        ok: boolean
        enabled: boolean
        running: boolean
        token: string
        addresses: { name: string; url: string }[]
      }
      expect(json).toMatchObject({ ok: true, enabled: true, running: true, token: '469595' })
      for (const a of json.addresses) expect(a.url).toContain(':5180')

      const cross = await fetch(`${base}/api/lan-sync`, {
        headers: { 'Sec-Fetch-Site': 'cross-site' },
      })
      expect(cross.status).toBe(403)

      const post = await fetch(`${base}/api/lan-sync`, { method: 'POST' })
      expect(post.status).toBe(405)

      const off = createServer(createRequestHandler({ distDir: dist, publicDir: pub }))
      await new Promise<void>((resolve) => off.listen(0, '127.0.0.1', () => resolve()))
      const offAddr = off.address()
      if (offAddr === null || typeof offAddr === 'string') throw new Error('没有端口')
      try {
        const offJson = (await (
          await fetch(`http://127.0.0.1:${offAddr.port}/api/lan-sync`)
        ).json()) as { enabled: boolean; addresses: unknown[] }
        expect(offJson.enabled).toBe(false)
        expect(offJson.addresses).toEqual([])
      } finally {
        await new Promise((resolve) => off.close(() => resolve(undefined)))
      }
    } finally {
      await new Promise((resolve) => server.close(() => resolve(undefined)))
    }
  })
})

describe('手机同步接口 /phone/backup', () => {
  let dir: string
  let dbPath: string
  let running: RunningLanSync
  let base: string

  beforeAll(async () => {
    dir = tmpDataDir()
    dbPath = join(dir, 'xueba.db')
    const store = openStore(dbPath)
    if (!store) throw new Error('openStore 没返回 Store')
    const items = Array.from({ length: 40 }, (_, i) => ({
      id: `w${i}`,
      word: `word${i}`,
      lemma: `word${i}`,
      meaning: `释义 ${i}`,
    }))
    await store.saveVocab({ schemaVersion: 1, items })
    store.saveArticle({
      id: 'a1',
      title: 'Growth Story',
      book: 'Book A',
      text: 'x'.repeat(2000),
      paragraphs: [{ id: 'p1', sentenceIds: ['s1'] }],
      sentences: [{ id: 's1', text: 'Growth slowed.' }],
      sourceKey: null,
      createdAt: '2026-12-20T00:00:00.000Z',
      updatedAt: '2026-12-20T00:00:00.000Z',
    })
    store.saveLearningPartial({
      practice: [{ at: '2026-12-21T01:00:00.000Z', kind: 'choice', total: 2, correct: 1 }],
      studyDays: [{ day: '2026-12-21', seconds: 120, cards: 5 }],
      sessions: [{ at: '2026-12-21T02:00:00.000Z', seconds: 60, picked: 3 }],
    })
    running = await startLanSyncServer({
      dbPath,
      token: '123456',
      port: 0,
      host: '127.0.0.1',
    })
    base = `http://127.0.0.1:${running.port}`
  })

  afterAll(async () => {
    await running.close()
    closeAllStores()
  })

  it('配对码缺失 / 错误：401，不泄露备份内容', async () => {
    const missing = await fetch(`${base}/phone/backup`)
    expect(missing.status).toBe(401)
    const missingJson = (await missing.json()) as { ok: boolean; error: string }
    expect(missingJson.ok).toBe(false)
    expect(JSON.stringify(missingJson)).not.toContain('Growth Story')

    const wrong = await fetch(`${base}/phone/backup`, { headers: { 'X-Sync-Token': '000000' } })
    expect(wrong.status).toBe(401)
    expect(((await wrong.json()) as { error: string }).error).toBe('配对码不对')
  })

  it('配对码正确：返回与 Web / 手机备份同格式的 JSON', async () => {
    const res = await fetch(`${base}/phone/backup`, { headers: { 'X-Sync-Token': '123456' } })
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('application/json')
    expect(res.headers.get('cache-control')).toBe('no-store')
    const backup = (await res.json()) as BackupJson
    expect(backup.version).toBe(1)
    // 导出时间取数据库最后修改时间：合法 ISO，且数据没变时重复请求逐字节一致（手机按文本指纹跳过）。
    expect(Number.isNaN(Date.parse(backup.exportedAt))).toBe(false)
    const again = (await (
      await fetch(`${base}/phone/backup`, { headers: { 'X-Sync-Token': '123456' } })
    ).json()) as BackupJson
    expect(again.exportedAt).toBe(backup.exportedAt)
    expect(again.library?.items).toHaveLength(40)
    expect(backup.library?.items).toHaveLength(40)
    expect(backup.library?.items[0]).toMatchObject({ id: 'w0', word: 'word0' })
    expect(backup.articles).toHaveLength(1)
    expect(backup.articles[0]).toMatchObject({ id: 'a1', title: 'Growth Story', book: 'Book A' })
    // 学习记录沿用备份的历史键名。
    expect(backup.studyStats).toHaveLength(1)
    expect(backup.stats).toHaveLength(1)
    expect(backup.practice).toHaveLength(1)
    expect(backup.practice[0]).toMatchObject({ kind: 'choice', total: 2, correct: 1 })
    expect(backup.activity).toEqual([])
    expect(backup.answerEvents).toEqual([])
    expect(backup.readDone).toEqual([])
  })

  it('Accept-Encoding: gzip 时压缩返回，解压后内容一致', async () => {
    const raw = await rawRequest(`${base}/phone/backup`, {
      headers: { 'X-Sync-Token': '123456', 'Accept-Encoding': 'gzip' },
    })
    expect(raw.status).toBe(200)
    expect(raw.headers['content-encoding']).toBe('gzip')
    const parsed = jsonOf<BackupJson>(gunzipSync(raw.body))
    expect(parsed.articles[0]?.title).toBe('Growth Story')
    expect(parsed.library?.items).toHaveLength(40)
  })

  it('只接受 GET /phone/backup，其它路由 / 方法明确拒绝', async () => {
    const post = await fetch(`${base}/phone/backup`, {
      method: 'POST',
      headers: { 'X-Sync-Token': '123456' },
    })
    expect(post.status).toBe(405)
    expect(post.headers.get('allow')).toBe('GET')

    const other = await fetch(`${base}/api/store/db`, { headers: { 'X-Sync-Token': '123456' } })
    expect(other.status).toBe(404)
  })

  it('SQLite 打不开时回 503，不抛未捕获异常', async () => {
    const file = join(dir, 'not-a-dir')
    writeFileSync(file, 'x')
    const broken = createServer(
      createLanSyncHandler({ dbPath: join(file, 'xueba.db'), token: '123456' }),
    )
    await new Promise<void>((resolve) => broken.listen(0, '127.0.0.1', () => resolve()))
    try {
      const addr = broken.address()
      if (addr === null || typeof addr === 'string') throw new Error('没有端口')
      const res = await fetch(`http://127.0.0.1:${addr.port}/phone/backup`, {
        headers: { 'X-Sync-Token': '123456' },
      })
      expect(res.status).toBe(503)
      expect(((await res.json()) as { error: string }).error).toContain('SQLite')
    } finally {
      await new Promise((resolve) => broken.close(() => resolve(undefined)))
    }
  })

  it('电脑数据写入后 exportedAt 跟着变（手机不会把新备份当旧的跳过）', async () => {
    const before = (await (
      await fetch(`${base}/phone/backup`, { headers: { 'X-Sync-Token': '123456' } })
    ).json()) as BackupJson
    await new Promise((resolve) => setTimeout(resolve, 30))
    const store = openStore(dbPath)
    if (!store) throw new Error('openStore 没返回 Store')
    store.saveArticle({
      id: 'a2',
      title: 'Second Story',
      book: 'Book B',
      text: 'y'.repeat(50),
      paragraphs: [],
      sentences: [],
      sourceKey: null,
      createdAt: '2026-12-21T00:00:00.000Z',
      updatedAt: '2026-12-21T00:00:00.000Z',
    })
    const after = (await (
      await fetch(`${base}/phone/backup`, { headers: { 'X-Sync-Token': '123456' } })
    ).json()) as BackupJson
    expect(Date.parse(after.exportedAt)).toBeGreaterThan(Date.parse(before.exportedAt))
    expect(after.articles.map((a) => a.id)).toContain('a2')
  })
})

// 测试文件末尾不再需要额外导出。
