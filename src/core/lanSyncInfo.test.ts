import { describe, expect, it } from 'vitest'
import { parseLanSyncResponse } from './lanSyncInfo'

describe('parseLanSyncResponse', () => {
  it('解析开启状态的地址、网卡名和配对码', () => {
    expect(
      parseLanSyncResponse({
        ok: true,
        enabled: true,
        running: true,
        port: 5180,
        token: '469595',
        error: null,
        addresses: [
          { name: 'WLAN 2', url: 'http://192.168.34.183:5180' },
          { name: 'vEthernet', url: 'http://172.24.80.1:5180' },
        ],
      }),
    ).toEqual({
      enabled: true,
      running: true,
      port: 5180,
      token: '469595',
      error: null,
      addresses: [
        { name: 'WLAN 2', url: 'http://192.168.34.183:5180' },
        { name: 'vEthernet', url: 'http://172.24.80.1:5180' },
      ],
    })
  })

  it('关闭状态返回 enabled=false', () => {
    expect(
      parseLanSyncResponse({
        ok: true,
        enabled: false,
        running: false,
        port: null,
        token: null,
        error: null,
        addresses: [],
      }),
    ).toEqual({ enabled: false, running: false, port: null, token: null, error: null, addresses: [] })
  })

  it('坏地址被丢弃，ok 不为 true 或形状不对返回 null', () => {
    const parsed = parseLanSyncResponse({
      ok: true,
      enabled: true,
      addresses: [
        { name: 'WLAN', url: 'javascript:alert(1)' },
        { name: 'bad' },
        { name: 'WLAN 2', url: 'http://192.168.1.8:5180' },
      ],
    })
    expect(parsed?.addresses).toEqual([{ name: 'WLAN 2', url: 'http://192.168.1.8:5180' }])
    expect(parseLanSyncResponse({ ok: false })).toBeNull()
    expect(parseLanSyncResponse('oops')).toBeNull()
    expect(parseLanSyncResponse([])).toBeNull()
  })
})
