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

// 最小 ONNX 模型：input x [1,2,5] → 分组 ConvTranspose(group=2,k=3,s=2,p=1,op=1) → y [1,2,10]；
// 另带一条简化相位支路（real/imag [4] → 幅度 + 原版 Div/Atan/象限判断 atan2 → Concat_3），
// 用来验证「ConvTranspose 改写 + STFT 相位稳定」两处图级补丁。
const FIXTURE = Buffer.from(
  'CAk6gg0KoQEKAXgKAXcKAWISAXkaAmN0Ig1Db252VHJhbnNwb3NlKhUKCGF1dG9fcGFkIgZOT1RTRVSgAQMqEAoJZGlsYXRpb25zQAGgAQcqDAoFZ3JvdXAYAqABAioTCgxrZXJuZWxfc2hhcGVAA6ABByoVCg5vdXRwdXRfcGFkZGluZ0ABoAEHKg0KBHBhZHNAAUABoAEHKg4KB3N0cmlkZXNAAqABBwpjCgRpbWFnEiwvZGVjb2Rlci9kZWNvZGVyL2dlbmVyYXRvci9HYXRoZXJfNV9vdXRwdXRfMBojL2RlY29kZXIvZGVjb2Rlci9nZW5lcmF0b3IvR2F0aGVyXzUiCElkZW50aXR5CmkKLC9kZWNvZGVyL2RlY29kZXIvZ2VuZXJhdG9yL0dhdGhlcl81X291dHB1dF8wCglwaGFzZV90d28SB2ltYWdfc3EaIC9kZWNvZGVyL2RlY29kZXIvZ2VuZXJhdG9yL1Bvd18xIgNQb3cKOgoEcmVhbAoEcmVhbBIHcmVhbF9zcRoeL2RlY29kZXIvZGVjb2Rlci9nZW5lcmF0b3IvUG93IgNNdWwKPwoHcmVhbF9zcQoHaW1hZ19zcRIGc3VtX3NxGh4vZGVjb2Rlci9kZWNvZGVyL2dlbmVyYXRvci9BZGQiA0FkZApZCgZzdW1fc3ESKC9kZWNvZGVyL2RlY29kZXIvZ2VuZXJhdG9yL1NxcnRfb3V0cHV0XzAaHy9kZWNvZGVyL2RlY29kZXIvZ2VuZXJhdG9yL1NxcnQiBFNxcnQKYgosL2RlY29kZXIvZGVjb2Rlci9nZW5lcmF0b3IvR2F0aGVyXzVfb3V0cHV0XzAKBHJlYWwSB2Rpdl9vdXQaHi9kZWNvZGVyL2RlY29kZXIvZ2VuZXJhdG9yL0RpdiIDRGl2CjoKB2Rpdl9vdXQSCGF0YW5fb3V0Gh8vZGVjb2Rlci9kZWNvZGVyL2dlbmVyYXRvci9BdGFuIgRBdGFuCm8KLC9kZWNvZGVyL2RlY29kZXIvZ2VuZXJhdG9yL0dhdGhlcl81X291dHB1dF8wCgpwaGFzZV96ZXJvEgZndF9vdXQaIi9kZWNvZGVyL2RlY29kZXIvZ2VuZXJhdG9yL0dyZWF0ZXIiB0dyZWF0ZXIKRAoIYXRhbl9vdXQKCHBoYXNlX3BpEgdhZGRfb3V0GiAvZGVjb2Rlci9kZWNvZGVyL2dlbmVyYXRvci9BZGRfMSIDQWRkCkIKCGF0YW5fb3V0CghwaGFzZV9waRIHc3ViX291dBoeL2RlY29kZXIvZGVjb2Rlci9nZW5lcmF0b3IvU3ViIgNTdWIKTgoGZ3Rfb3V0CgdhZGRfb3V0CgdzdWJfb3V0Egl3aGVyZV9vdXQaIC9kZWNvZGVyL2RlY29kZXIvZ2VuZXJhdG9yL1doZXJlIgVXaGVyZQpBCgRyZWFsCgpwaGFzZV96ZXJvEgZsdF9vdXQaHy9kZWNvZGVyL2RlY29kZXIvZ2VuZXJhdG9yL0xlc3MiBExlc3MKdQoGbHRfb3V0Cgl3aGVyZV9vdXQKCGF0YW5fb3V0EisvZGVjb2Rlci9kZWNvZGVyL2dlbmVyYXRvci9XaGVyZV8xX291dHB1dF8wGiIvZGVjb2Rlci9kZWNvZGVyL2dlbmVyYXRvci9XaGVyZV8xIgVXaGVyZQqcAQooL2RlY29kZXIvZGVjb2Rlci9nZW5lcmF0b3IvU3FydF9vdXRwdXRfMAorL2RlY29kZXIvZGVjb2Rlci9nZW5lcmF0b3IvV2hlcmVfMV9vdXRwdXRfMBIJcGhhc2Vfb3V0GiMvZGVjb2Rlci9kZWNvZGVyL2dlbmVyYXRvci9Db25jYXRfMyIGQ29uY2F0KgsKBGF4aXMYAKABAhIEdGlueSolCAIIAQgDEAFCAXdKGAAAAD8AAIA/AAAAvwAAgD4AAEA/AAAAPioRCAIQAUIBYkoIzczMPc3MTL4qFBABQgpwaGFzZV96ZXJvSgQAAAAAKhIQAUIIcGhhc2VfcGlKBNsPSUAqExABQglwaGFzZV90d29KBAAAAEBaFwoBeBISChAIARIMCgIIAQoCCAIKAggFWhIKBHJlYWwSCgoICAESBAoCCARaEgoEaW1hZxIKCggIARIECgIIBGIXCgF5EhIKEAgBEgwKAggBCgIIAgoCCApiFwoJcGhhc2Vfb3V0EgoKCAgBEgQKAggIQgQKABAU',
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
  it('改写分组 ConvTranspose 并稳定 STFT 相位，CPU 推理结果符合预期', async () => {
    const { buffer, rewritten, phaseStabilized } = rewriteKokoroModelForDml(FIXTURE)
    expect(rewritten).toBe(1)
    expect(phaseStabilized).toBe(true)
    expect(buffer.equals(FIXTURE)).toBe(false)

    const input = new Float32Array([0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9])
    const real = new Float32Array([1, -1, 0.001, -0.001])
    const imag = new Float32Array([-0.0001, -0.0001, 0.0005, -0.0005])
    const feeds = {
      x: new Tensor('float32', input, [1, 2, 5]),
      real: new Tensor('float32', real, [4]),
      imag: new Tensor('float32', imag, [4]),
    }
    const orig = await InferenceSession.create(FIXTURE, { intraOpNumThreads: 1 })
    const patched = await InferenceSession.create(buffer, { intraOpNumThreads: 1 })
    const a = await orig.run(feeds)
    const b = await patched.run(feeds)
    expect(Array.from(b.y.data)).toHaveLength(20)
    for (let i = 0; i < a.y.data.length; i++) {
      expect(Math.abs(Number(a.y.data[i]) - Number(b.y.data[i]))).toBeLessThan(1e-5)
    }
    // 前 4 位是幅度（不改）；后 4 位是相位。
    for (let i = 0; i < 4; i++) {
      expect(Math.abs(Number(a.phase_out.data[i]) - Number(b.phase_out.data[i]))).toBeLessThan(1e-5)
    }
    // real=+1 且 imag<0：象限分支不受影响。
    expect(b.phase_out.data[4]).toBeCloseTo(a.phase_out.data[4], 4)
    // real=-1、imag=-0.0001：加 bias 后走 +π 象限，不再随近零虚部抖到 -π。
    expect(a.phase_out.data[5]).toBeLessThan(-3)
    expect(b.phase_out.data[5]).toBeGreaterThan(3)
    // 幅度低于 magEps 的近静音频点：相位归零。
    expect(Math.abs(a.phase_out.data[6])).toBeGreaterThan(0.1)
    expect(b.phase_out.data[6]).toBe(0)
    expect(b.phase_out.data[7]).toBe(0)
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
      expect(first.phaseStabilized).toBe(true)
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
