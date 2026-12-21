// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { LanSyncInfo } from '../../core/lanSyncInfo'
import PhoneSyncInfo from './PhoneSyncInfo'

function openDetails(container: HTMLElement) {
  const details = container.querySelector('details')!
  details.open = true
  fireEvent(details, new Event('toggle'))
}

const ENABLED: LanSyncInfo = {
  enabled: true,
  running: true,
  port: 5180,
  token: '469595',
  error: null,
  addresses: [
    { name: 'WLAN 2', url: 'http://192.168.34.183:5180' },
    { name: 'vEthernet', url: 'http://172.24.80.1:5180' },
  ],
}

beforeEach(() => {
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    writable: true,
    value: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  })
})

describe('PhoneSyncInfo', () => {
  it('默认收起，展开后显示地址、网卡名、配对码和步骤', async () => {
    const load = vi.fn().mockResolvedValue(ENABLED)
    const { container } = render(<PhoneSyncInfo load={load} />)
    expect(load).not.toHaveBeenCalled()

    openDetails(container)

    await waitFor(() => expect(screen.getByText('http://192.168.34.183:5180')).toBeTruthy())
    expect(load).toHaveBeenCalledTimes(1)
    expect(screen.getByText('WLAN 2')).toBeTruthy()
    expect(screen.getByText('http://172.24.80.1:5180')).toBeTruthy()
    expect(screen.getByText('469595')).toBeTruthy()
    expect(screen.getByText(/手机 App：设置 → 备份 → 从电脑同步/)).toBeTruthy()
  })

  it('刷新会重新取地址；接口失败显示错误并可重试', async () => {
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error('手机同步接口不可用（HTTP 404）'))
      .mockResolvedValueOnce({ ...ENABLED, addresses: [{ name: 'WLAN', url: 'http://192.168.43.8:5180' }] })
    const { container } = render(<PhoneSyncInfo load={load} />)
    openDetails(container)
    await waitFor(() => expect(screen.getByText('手机同步接口不可用（HTTP 404）')).toBeTruthy())

    fireEvent.click(screen.getByRole('button', { name: '刷新' }))
    await waitFor(() => expect(screen.getByText('http://192.168.43.8:5180')).toBeTruthy())
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('关闭状态和没有地址时给出说明', async () => {
    const load = vi.fn().mockResolvedValue({ ...ENABLED, enabled: false, token: null, addresses: [] })
    const { container, unmount } = render(<PhoneSyncInfo load={load} />)
    openDetails(container)
    await waitFor(() => expect(screen.getByText(/手机同步已关闭/)).toBeTruthy())
    unmount()

    const noAddr = vi.fn().mockResolvedValue({ ...ENABLED, addresses: [] })
    const r2 = render(<PhoneSyncInfo load={noAddr} />)
    openDetails(r2.container)
    await waitFor(() => expect(screen.getByText(/没检测到局域网 IPv4 地址/)).toBeTruthy())
  })
})
