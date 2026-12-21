import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import {
  LOCAL_TTS_CACHE_VERSION,
  edgeLangFor,
  edgeProxyFromEnv,
  localFallbackTargets,
  parseTarget,
  pickVoiceFor,
  planAttempts,
  ttsCacheKey,
} from './tts-core.mjs'
import {
  KOKORO_VOICES,
  PIPER_VOICES,
  kokoroStatus,
  listKokoroVoices,
  listLocalVoices,
  listPiperVoices,
  localStatus,
  piperStatus,
} from './tts-local.mjs'

describe('parseTarget', () => {
  it('Edge 音色', () => {
    expect(parseTarget('en-US-AriaNeural')).toEqual({
      engine: 'edge',
      voice: 'en-US-AriaNeural',
      ext: 'mp3',
    })
  })

  it('SAPI 音色', () => {
    expect(parseTarget('sapi:Microsoft Zira Desktop')).toEqual({
      engine: 'sapi',
      voice: 'Microsoft Zira Desktop',
      ext: 'wav',
    })
  })

  it('本机离线音色只认 Kokoro / Piper 白名单', () => {
    for (const voice of [...KOKORO_VOICES, ...PIPER_VOICES]) {
      expect(parseTarget(voice.id)).toEqual({
        engine: 'local',
        voice: voice.id,
        ext: 'wav',
      })
    }
    // 已删除的旧本地音色 id 必须回落到 Edge，不能再悄悄拿去跑命令行。
    expect(parseTarget('local:en-gb-x-rp+f3')).toEqual({
      engine: 'edge',
      voice: 'en-US-AriaNeural',
      ext: 'mp3',
    })
  })

  it('非法 / 空 voice 回落默认 Edge', () => {
    const fallback = { engine: 'edge', voice: 'en-US-AriaNeural', ext: 'mp3' }
    expect(parseTarget('local:rm -rf /')).toEqual(fallback)
    expect(parseTarget('local:')).toEqual(fallback)
    expect(parseTarget('')).toEqual(fallback)
    expect(parseTarget(null)).toEqual(fallback)
  })
})

describe('ttsCacheKey：Kokoro 合成算法升级要让旧缓存失效', () => {
  const kokoro = parseTarget('local:kokoro-us-heart')
  const piper = parseTarget('local:piper-us-lessac')
  const edge = parseTarget('en-US-AriaNeural')

  it('同一音色/文本稳定；换文本或音色不撞 key；缓存代数变化要换 key', () => {
    expect(LOCAL_TTS_CACHE_VERSION).toBeGreaterThanOrEqual(2)
    expect(ttsCacheKey('Hello', kokoro)).toBe(ttsCacheKey('Hello', kokoro))
    expect(ttsCacheKey('Hello', kokoro)).not.toBe(ttsCacheKey('Bye', kokoro))
    expect(ttsCacheKey('Hello', kokoro)).not.toBe(ttsCacheKey('Hello', kokoro, LOCAL_TTS_CACHE_VERSION - 1))
    // Piper / Edge 不受 Kokoro 代数影响，沿用原 key 口径。
    expect(ttsCacheKey('Hello', piper, 1)).toBe(ttsCacheKey('Hello', piper, 2))
    expect(ttsCacheKey('Hello', edge, 1)).toBe(ttsCacheKey('Hello', edge, 2))
  })

  it('前端音频 URL 的 TTS_AUDIO_REV 与服务端 LOCAL_TTS_CACHE_VERSION 同步', () => {
    const src = readFileSync(new URL('../src/adapters/ttsCache.ts', import.meta.url), 'utf8')
    expect(src).toContain(`export const TTS_AUDIO_REV = '${LOCAL_TTS_CACHE_VERSION}'`)
  })
})

describe('edgeLangFor', () => {
  it('美式 / 加拿大用 en-US，其余英语口音用 en-GB', () => {
    expect(edgeLangFor('en-US-AriaNeural')).toBe('en-US')
    expect(edgeLangFor('en-CA-ClaraNeural')).toBe('en-US')
    expect(edgeLangFor('en-GB-SoniaNeural')).toBe('en-GB')
    expect(edgeLangFor('en-AU-NatashaNeural')).toBe('en-GB')
    expect(edgeLangFor('en-IN-NeerjaNeural')).toBe('en-GB')
  })
})

describe('pickVoiceFor', () => {
  const voices = [
    { id: 'us-f', lang: 'en-US', gender: 'Female' },
    { id: 'us-m', lang: 'en-US', gender: 'Male' },
    { id: 'gb-f', lang: 'en-GB', gender: 'Female' },
  ]

  it('优先同口音 + 同性别', () => {
    expect(pickVoiceFor(voices, 'en-US', 'Male')?.id).toBe('us-m')
    expect(pickVoiceFor(voices, 'en-US', 'Female')?.id).toBe('us-f')
    expect(pickVoiceFor(voices, 'en-GB', 'Female')?.id).toBe('gb-f')
  })

  it('没有同性别时退到同口音，再退到任意', () => {
    expect(pickVoiceFor(voices, 'en-GB', 'Male')?.id).toBe('gb-f')
    expect(pickVoiceFor(voices, 'en-AU', 'Male')?.id).toBe('us-f')
    expect(pickVoiceFor([], 'en-US', 'Male')).toBeNull()
  })
})

describe('edgeProxyFromEnv', () => {
  it('优先 HTTPS_PROXY，兼容小写 / HTTP_PROXY', () => {
    expect(edgeProxyFromEnv({ HTTPS_PROXY: 'http://a:1', HTTP_PROXY: 'http://b:2' })).toBe('http://a:1')
    expect(edgeProxyFromEnv({ https_proxy: 'http://c:3', http_proxy: 'http://d:4' })).toBe('http://c:3')
    expect(edgeProxyFromEnv({ HTTP_PROXY: 'http://b:2' })).toBe('http://b:2')
  })

  it('没有代理返回空串', () => {
    expect(edgeProxyFromEnv({})).toBe('')
  })
})

describe('localFallbackTargets：Edge 挂了时的本地兜底候选（Kokoro → Piper）', () => {
  it('对任意 Edge 音色都不抛异常，返回的都是合法 local 目标', () => {
    // 回归：兜底解析里的笔误曾让任意 TTS 请求变成 502；这条用例钉住「不炸 + 形状对」。
    for (const voice of ['en-US-AriaNeural', 'en-GB-RyanNeural', 'en-AU-NatashaNeural']) {
      const targets = localFallbackTargets(voice)
      expect(Array.isArray(targets)).toBe(true)
      expect(targets.length).toBeLessThanOrEqual(2) // 每种本地引擎最多一个候选
      expect(new Set(targets.map((t) => t.voice)).size).toBe(targets.length)
      for (const t of targets) {
        expect(t.engine).toBe('local')
        expect(t.ext).toBe('wav')
        expect(t.voice.startsWith('local:')).toBe(true)
        // 必须是白名单音色，否则 parseTarget 不会认
        expect(parseTarget(t.voice)).toEqual({ engine: 'local', voice: t.voice, ext: 'wav' })
      }
    }
  })

  it('没装任何本地引擎时返回空数组（交给浏览器语音），而不是抛错', () => {
    // 本机装没装模型都有可能，这里只钉住「要么空数组、要么合法候选」这个契约
    const targets = localFallbackTargets('en-US-AriaNeural')
    const expected = Number(listKokoroVoices().length > 0) + Number(listPiperVoices().length > 0)
    expect(targets.length).toBe(expected)
  })
})

describe('planAttempts：降级期不能把兜底一起跳过', () => {
  const edge = { engine: 'edge', voice: 'en-GB-LibbyNeural', ext: 'mp3' }
  const piper = { engine: 'local', voice: 'local:piper-us-lessac', ext: 'wav' }

  it('主引擎正常时只排主目标，兜底保持惰性', () => {
    const fallback = vi.fn(() => [piper])
    expect(planAttempts(edge, { fallback })).toEqual([edge])
    expect(fallback).not.toHaveBeenCalled()
  })

  it('主引擎冷却中时直接排兜底', () => {
    // 回归：Edge 失败后 20 秒冷却期内，这句以前返回空队列 → 每个新句子秒回 502
    // `tts failed: tts failed`，而 Piper 明明装着。
    expect(planAttempts(edge, { primaryDown: true, fallback: () => [piper] })).toEqual([piper])
  })

  it('兜底解析抛错只丢兜底并 warn，不把异常抛给调用方', () => {
    const warn = vi.fn()
    const boom = () => {
      throw new Error('boom')
    }
    expect(planAttempts(edge, { primaryDown: true, fallback: boom, warn })).toEqual([])
    expect(warn).toHaveBeenCalledOnce()
    expect(String(warn.mock.calls[0][0])).toContain('boom')
  })
})

describe('piperStatus / kokoroStatus / localStatus：离线引擎为什么不可用', () => {
  it('只会返回约定的结论之一，且不抛异常', () => {
    // 回归：没装离线引擎时，下拉里那组「离线 · 本地语音」直接消失，
    // 界面上看不出到底是「没装」「没模型」还是「路径没找对」。把结论暴露出来。
    expect(['ok', 'no-binary', 'no-voices-dir', 'no-models']).toContain(piperStatus())
    expect(['ok', 'no-package', 'no-model-dir', 'no-models']).toContain(kokoroStatus())
    expect(typeof localStatus()).toBe('string')
    expect(localStatus().length).toBeGreaterThan(0)
  })

  it('ok 与「有音色」必须一致（不能一边说 ok 一边空列表）', () => {
    expect(piperStatus() === 'ok').toBe(listPiperVoices().length > 0)
    expect(kokoroStatus() === 'ok').toBe(listKokoroVoices().length > 0)
    expect(localStatus() === 'ok').toBe(listLocalVoices().length > 0)
  })
})
