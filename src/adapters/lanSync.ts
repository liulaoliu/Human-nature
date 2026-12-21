import { parseLanSyncResponse, type LanSyncInfo } from '../core/lanSyncInfo'

/** `/api/lan-sync` 客户端：只连本机主服务，响应先过 core 守卫。 */
export async function fetchLanSyncInfo(): Promise<LanSyncInfo> {
  const res = await fetch('/api/lan-sync', { headers: { Accept: 'application/json' } })
  if (!res.ok) throw new Error(`手机同步接口不可用（HTTP ${res.status}）`)
  const raw: unknown = await res.json()
  const info = parseLanSyncResponse(raw)
  if (!info) throw new Error('手机同步接口返回格式不对')
  return info
}
