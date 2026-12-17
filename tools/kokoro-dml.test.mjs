import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { InferenceSession, Tensor } from 'onnxruntime-node'
import { describe, expect, it } from 'vitest'
import {
  pickKokoroDevice,
  prepareKokoroDmlModelDir,
  rewriteKokoroModelForDml,
} from './kokoro-dml.mjs'

// 一个最小的 ONNX 模型：input x [1,2,5] → 分组 ConvTranspose(group=2, k=3, s=2, p=1, op=1) → y [1,2,10]。
// 特意只带这 3 个带 group 的节点形态，用来验证改写后的数值等价。
const FIXTURE = Buffer.from(
  'CAk6lgIKoQEKAXgKAXcKAWISAXkaAmN0Ig1Db252VHJhbnNwb3NlKhUKCGF1dG9fcGFkIgZOT1RTRVSgAQMqEAoJZGlsYXRpb25zQAGgAQcqDAoFZ3JvdXAYAqABAioTCgxrZXJuZWxfc2hhcGVAA6ABByoVCg5vdXRwdXRfcGFkZGluZ0ABoAEHKg0KBHBhZHNAAUABoAEHKg4KB3N0cmlkZXNAAqABBxIEdGlueSolCAIIAQgDEAFCAXdKGAAAAD8AAIA/AAAAvwAAgD4AAEA/AAAAPioRCAIQAUIBYkoIzczMPc3MTL5aFwoBeBISChAIARIMCgIIAQoCCAIKAggFYhcKAXkSEgoQCAESDAoCCAEKAggCCgIICkIECgAQFA==',
  'base64',
)

describe('pickKokoroDevice', () => {
  it('Windows 默认 DirectML，其他平台默认 CPU', () => {
    expect(pickKokoroDevice({}, 'win32')).toBe('dml')
    expect(pickKokoroDevice({}, 'linux')).toBe('cpu')
    expect(pickKokoroDevice({}, 'darwin')).toBe('cpu')
  })

  it('KOKORO_DEVICE=cpu 强制 CPU，dml 在非 Windows 也回落 CPU', () => {
    expect(pickKokoroDevice({ KOKORO_DEVICE: 'cpu' }, 'win32')).toBe('cpu')
    expect(pickKokoroDevice({ KOKORO_DEVICE: ' CPU ' }, 'win32')).toBe('cpu')
    expect(pickKokoroDevice({ KOKORO_DEVICE: 'dml' }, 'linux')).toBe('cpu')
    expect(pickKokoroDevice({ KOKORO_DEVICE: 'auto' }, 'win32')).toBe('dml')
  })
})

describe('rewriteKokoroModelForDml', () => {
  it('把分组 ConvTranspose 改写成等价基础算子，CPU 推理结果一致', async () => {
    const { buffer, rewritten } = rewriteKokoroModelForDml(FIXTURE)
    expect(rewritten).toBe(1)
    expect(buffer.equals(FIXTURE)).toBe(false)

    const input = new Float32Array([0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9])
    const feeds = { x: new Tensor('float32', input, [1, 2, 5]) }
    const orig = await InferenceSession.create(FIXTURE, { intraOpNumThreads: 1 })
    const patched = await InferenceSession.create(buffer, { intraOpNumThreads: 1 })
    const a = (await orig.run(feeds)).y.data
    const b = (await patched.run(feeds)).y.data
    expect(Array.from(b)).toHaveLength(20)
    for (let i = 0; i < a.length; i++) {
      expect(Math.abs(Number(a[i]) - Number(b[i]))).toBeLessThan(1e-5)
    }
  })

  it('非 ONNX 输入直接抛错（由上层回退 CPU）', () => {
    expect(() => rewriteKokoroModelForDml(Buffer.from('not an onnx model'))).toThrow()
  })
})

describe('prepareKokoroDmlModelDir', () => {
  it('首次生成改写模型并缓存；源模型变化后重新生成', () => {
    const root = mkdtempSync(join(tmpdir(), 'kokoro-dml-test-'))
    try {
      const src = join(root, 'src')
      const dest = join(root, 'dml')
      mkdirSync(join(src, 'onnx'), { recursive: true })
      const srcModel = join(src, 'onnx', 'model_quantized.onnx')
      writeFileSync(srcModel, FIXTURE)
      writeFileSync(join(src, 'config.json'), '{}')
      writeFileSync(join(src, 'tokenizer.json'), '{}')
      writeFileSync(join(src, 'tokenizer_config.json'), '{}')

      const first = prepareKokoroDmlModelDir(src, dest)
      expect(first.cached).toBe(false)
      expect(first.rewritten).toBe(1)
      expect(existsSync(join(dest, 'onnx', 'model_quantized.onnx'))).toBe(true)
      expect(existsSync(join(dest, 'config.json'))).toBe(true)

      const second = prepareKokoroDmlModelDir(src, dest)
      expect(second.cached).toBe(true)
      expect(second.rewritten).toBeUndefined()

      const future = new Date(Date.now() + 5000)
      utimesSync(srcModel, future, future)
      const third = prepareKokoroDmlModelDir(src, dest)
      expect(third.cached).toBe(false)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
