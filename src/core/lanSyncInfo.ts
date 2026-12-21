/** 主服务 `/api/lan-sync` 返回的手机同步配对信息（只在本机网页显示）。 */

export interface LanSyncAddress {
  /** 网卡名（例如 WLAN 2 / vEthernet），帮用户区分真实 Wi-Fi 和虚拟网卡。 */
  name: string
  /** 手机端要填的完整地址，例如 http://192.168.1.5:5180 */
  url: string
}

export interface LanSyncInfo {
  enabled: boolean
  running: boolean
  port: number | null
  token: string | null
  error: string | null
  addresses: LanSyncAddress[]
}

function asRecord(raw: unknown): Record<string, unknown> | null {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null
}

/** 外部响应守卫：形状不对返回 null，界面提示接口不可用而不是显示半截配对码。 */
export function parseLanSyncResponse(raw: unknown): LanSyncInfo | null {
  const r = asRecord(raw)
  if (!r || r.ok !== true || typeof r.enabled !== 'boolean') return null

  const addresses: LanSyncAddress[] = []
  if (Array.isArray(r.addresses)) {
    for (const item of r.addresses) {
      const a = asRecord(item)
      if (!a || typeof a.name !== 'string' || typeof a.url !== 'string') continue
      if (!/^https?:\/\/\S+$/i.test(a.url)) continue
      addresses.push({ name: a.name, url: a.url })
    }
  }

  return {
    enabled: r.enabled,
    running: r.running === true,
    port: typeof r.port === 'number' && Number.isFinite(r.port) ? r.port : null,
    token: typeof r.token === 'string' && r.token ? r.token : null,
    error: typeof r.error === 'string' && r.error ? r.error : null,
    addresses,
  }
}
