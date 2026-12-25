import { useCallback, useRef, useState, type SyntheticEvent } from 'react'
import { fetchLanSyncInfo } from '../../adapters/lanSync'
import type { LanSyncInfo } from '../../core/lanSyncInfo'

export interface PhoneSyncInfoProps {
  /** 测试注入用；默认走 `/api/lan-sync`。 */
  load?: () => Promise<LanSyncInfo>
}

/**
 * 侧栏「手机同步」折叠区：显示手机端要填的地址、网卡名和配对码。
 * 默认收起、展开时才请求；每次刷新都现取地址，换热点 / 开关 Wi-Fi 后能直接看到新 IP。
 */
export default function PhoneSyncInfo({ load = fetchLanSyncInfo }: PhoneSyncInfoProps) {
  const [open, setOpen] = useState(false)
  const [info, setInfo] = useState<LanSyncInfo | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const autoLoaded = useRef(false)

  const refresh = useCallback(async () => {
    setBusy(true)
    setMsg('')
    try {
      setInfo(await load())
    } catch (e) {
      setMsg(e instanceof Error ? e.message : '手机同步接口不可用')
    } finally {
      setBusy(false)
    }
  }, [load])

  const onToggle = (e: SyntheticEvent<HTMLDetailsElement>) => {
    const isOpen = e.currentTarget.open
    setOpen(isOpen)
    if (isOpen && !autoLoaded.current) {
      autoLoaded.current = true
      void refresh()
    }
  }

  const copy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setMsg(`已复制${label}`)
    } catch {
      setMsg('复制失败，手动选中复制吧')
    }
  }

  const token = info?.token ?? null

  return (
    <details className="phone-sync" onToggle={onToggle}>
      <summary>手机同步（同一热点 / Wi-Fi）</summary>
      {open ? (
        <div className="phone-sync-body">
          {info && !info.enabled ? (
            <div className="muted">手机同步已关闭（检查服务启动时是否设了 XUEBA_LAN_SYNC=0）。</div>
          ) : null}
          {info?.enabled && !info.running ? (
            <div className="phone-sync-msg">
              同步端口没起来{info.error ? `：${info.error}` : '（稍等或重启服务）'}
            </div>
          ) : null}
          {info?.enabled && info.addresses.length === 0 ? (
            <div className="phone-sync-msg">
              没检测到局域网 IPv4 地址：先把电脑连到手机热点或同一 Wi-Fi，再点刷新。
            </div>
          ) : null}
          {info?.enabled
            ? info.addresses.map((a) => (
                <div className="phone-sync-row" key={a.url}>
                  <code>{a.url}</code>
                  <span className="muted">{a.name}</span>
                  <button type="button" onClick={() => void copy(a.url, '地址')}>
                    复制
                  </button>
                </div>
              ))
            : null}
          {info?.enabled && token ? (
            <div className="phone-sync-row">
              <span>配对码</span>
              <strong>{token}</strong>
              <button type="button" onClick={() => void copy(token, '配对码')}>
                复制
              </button>
            </div>
          ) : null}
          {info?.enabled ? (
            <>
              <div className="muted">
                手机 App：设置 → 备份 → 从电脑同步，填上面的地址（带 http://）和配对码，点「从电脑拉取」。只拉不推，不会改电脑数据。
              </div>
              <div className="muted">
                有多个地址时选网卡名是 Wi-Fi / 热点的那条；172.24 之类通常是虚拟网卡。
              </div>
              <div className="muted">
                换 Wi-Fi、开关热点或重启路由器后地址可能变化，点刷新看最新；手机里存的地址也要跟着改。
              </div>
            </>
          ) : null}
          {msg ? <div className="phone-sync-msg">{msg}</div> : null}
          <div className="phone-sync-actions">
            <button type="button" onClick={() => void refresh()} disabled={busy}>
              {busy ? '读取中…' : '刷新'}
            </button>
          </div>
        </div>
      ) : null}
    </details>
  )
}
