/**
 * 查看手机同步地址与配对码：`npm run lan:info`（或双击 同步信息.cmd）。
 *
 * 为什么单独一个命令：常驻服务是后台静默启动的（控制台看不到），手机配对
 * 又必须知道电脑的热点 IP / 端口 / 配对码。这个脚本和 appServer 共用
 * `lanSync.ts` 的端口 / 配对码 / 网卡枚举逻辑，所以两边不会对不上。
 */
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import {
  formatLanSyncInfo,
  lanAddresses,
  lanDataDir,
  lanSyncEnabled,
  loadOrCreateLanToken,
  resolveLanSyncPort,
} from './lanSync.ts'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const dbPath = process.env.XUEBA_DB || join(root, 'data', 'xueba.db')

if (!lanSyncEnabled()) {
  console.log('手机同步已关闭（环境变量 XUEBA_LAN_SYNC=0）。去掉它再重启服务即可打开。')
} else {
  const port = resolveLanSyncPort()
  const token = loadOrCreateLanToken(lanDataDir(dbPath))
  console.log(formatLanSyncInfo(lanAddresses(), port, token))
}
