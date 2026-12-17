import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'

/**
 * Kokoro 的 DirectML 加速（Windows / 有 GPU 时）。
 *
 * 背景：官方 `model_quantized.onnx` 里有 3 个 group=512/1090 的 ConvTranspose，
 * onnxruntime 的 DirectML EP 跑到这里会报 `80070057` 直接失败（CPU EP 没问题）。
 * 这几个节点都是 stride=2、kernel=3、padding=1、output_padding=1 的逐通道上采样，
 * 等价于「偶数位 × w1；奇数位 × w2 + 右移一位 × w0；再拼起来」。
 * 这里直接把 ONNX 图改写成基础算子（不依赖 Python / onnx 包），已验证 CPU 输出逐位一致。
 *
 * 改写后的模型缓存在 `.kokoro/dml-model/`，只生成一次；失败/无 GPU 时上层自动回退 CPU。
 */

export const KOKORO_DML_PATCH_VERSION = 1
const DML_MARKER = '.kokoro-dml-patch.json'
const MODEL_SUBFILES = ['config.json', 'tokenizer.json', 'tokenizer_config.json']

/** 选 Kokoro 设备：默认 Windows 尝试 DirectML（失败自动回退 CPU），其他平台 CPU。 */
export function pickKokoroDevice(env = process.env, platform = process.platform) {
  const raw = String(env.KOKORO_DEVICE || 'auto').trim().toLowerCase()
  if (raw === 'cpu' || raw === 'wasm' || raw === 'off' || raw === 'false') return 'cpu'
  if (raw === 'dml' || raw === 'directml' || raw === 'gpu') return platform === 'win32' ? 'dml' : 'cpu'
  return platform === 'win32' ? 'dml' : 'cpu'
}

// ---- 最小 ONNX protobuf 读写（只处理 ModelProto / GraphProto / NodeProto / TensorProto / AttributeProto） ----

function readVarint(buf, pos) {
  let result = 0n
  let shift = 0n
  while (pos < buf.length && shift <= 63n) {
    const b = buf[pos++]
    result |= BigInt(b & 0x7f) << shift
    if ((b & 0x80) === 0) return { value: result, next: pos }
    shift += 7n
  }
  throw new Error('invalid protobuf varint')
}

function varintBytes(value) {
  let v = BigInt(value)
  const bytes = []
  do {
    let b = Number(v & 0x7fn)
    v >>= 7n
    if (v > 0n) b |= 0x80
    bytes.push(b)
  } while (v > 0n)
  return Buffer.from(bytes)
}

function tagBytes(field, wire) {
  return varintBytes(field * 8 + wire)
}

function varintField(field, value) {
  return Buffer.concat([tagBytes(field, 0), varintBytes(value)])
}

function bytesField(field, payload) {
  const buf = Buffer.isBuffer(payload) ? payload : Buffer.from(payload)
  return Buffer.concat([tagBytes(field, 2), varintBytes(buf.length), buf])
}

/** 解析一层 protobuf message，保留每个字段的原始字节（未改写字段原样写回）。 */
function readFields(buf) {
  const fields = []
  let pos = 0
  while (pos < buf.length) {
    const start = pos
    const tag = readVarint(buf, pos)
    pos = tag.next
    const wire = Number(tag.value & 7n)
    const field = Number(tag.value >> 3n)
    let value
    if (wire === 0) {
      const v = readVarint(buf, pos)
      pos = v.next
      value = v.value
    } else if (wire === 1) {
      value = buf.subarray(pos, pos + 8)
      pos += 8
    } else if (wire === 2) {
      const len = readVarint(buf, pos)
      pos = len.next
      const n = Number(len.value)
      value = buf.subarray(pos, pos + n)
      pos += n
    } else if (wire === 5) {
      value = buf.subarray(pos, pos + 4)
      pos += 4
    } else {
      throw new Error(`unsupported protobuf wire type: ${wire}`)
    }
    if (pos > buf.length) throw new Error('truncated protobuf field')
    fields.push({ field, wire, value, raw: buf.subarray(start, pos) })
  }
  return fields
}

function parsePackedVarints(buf) {
  const out = []
  let pos = 0
  while (pos < buf.length) {
    const v = readVarint(buf, pos)
    out.push(Number(v.value))
    pos = v.next
  }
  return out
}

function parseTensor(payload) {
  let name = ''
  let dataType = 0
  let rawData = null
  const dims = []
  for (const f of readFields(payload)) {
    if (f.field === 1) {
      if (f.wire === 0) dims.push(Number(f.value))
      else if (f.wire === 2) dims.push(...parsePackedVarints(f.value))
    } else if (f.field === 2 && f.wire === 0) {
      dataType = Number(f.value)
    } else if (f.field === 8 && f.wire === 2) {
      name = f.value.toString('utf8')
    } else if (f.field === 9 && f.wire === 2) {
      rawData = f.value
    }
  }
  return { name, dataType, rawData, dims }
}

function parseAttribute(payload) {
  let name = ''
  let i = 0
  let s = ''
  let ints = []
  for (const f of readFields(payload)) {
    if (f.field === 1 && f.wire === 2) name = f.value.toString('utf8')
    else if (f.field === 3 && f.wire === 0) i = Number(f.value)
    else if (f.field === 4 && f.wire === 2) s = f.value.toString('utf8')
    else if (f.field === 8) {
      if (f.wire === 2) ints.push(...parsePackedVarints(f.value))
      else if (f.wire === 0) ints.push(Number(f.value))
    }
  }
  return { name, i, s, ints }
}

function parseNode(payload) {
  const inputs = []
  const outputs = []
  const attrs = []
  let name = ''
  let opType = ''
  for (const f of readFields(payload)) {
    if (f.field === 1 && f.wire === 2) inputs.push(f.value.toString('utf8'))
    else if (f.field === 2 && f.wire === 2) outputs.push(f.value.toString('utf8'))
    else if (f.field === 3 && f.wire === 2) name = f.value.toString('utf8')
    else if (f.field === 4 && f.wire === 2) opType = f.value.toString('utf8')
    else if (f.field === 5 && f.wire === 2) attrs.push(parseAttribute(f.value))
  }
  return { name, opType, inputs, outputs, attrs }
}

function encodeTensor({ name, dims, dataType, rawData }) {
  const parts = []
  for (const d of dims) parts.push(varintField(1, d))
  parts.push(varintField(2, dataType))
  parts.push(bytesField(8, Buffer.from(name, 'utf8')))
  parts.push(bytesField(9, rawData))
  return Buffer.concat(parts)
}

function encodeIntAttr(name, value) {
  return Buffer.concat([
    bytesField(1, Buffer.from(name, 'utf8')),
    varintField(3, value),
    varintField(20, 2), // AttributeProto.INT
  ])
}

function encodeNode({ name, opType, inputs, outputs, attrs = [] }) {
  const parts = []
  for (const s of inputs) parts.push(bytesField(1, Buffer.from(s, 'utf8')))
  for (const s of outputs) parts.push(bytesField(2, Buffer.from(s, 'utf8')))
  parts.push(bytesField(3, Buffer.from(name, 'utf8')))
  parts.push(bytesField(4, Buffer.from(opType, 'utf8')))
  for (const attr of attrs) parts.push(bytesField(5, attr))
  return Buffer.concat(parts)
}

function int64Buffer(values) {
  const buf = Buffer.allocUnsafe(values.length * 8)
  values.forEach((v, i) => buf.writeBigInt64LE(BigInt(v), i * 8))
  return buf
}

function float32Buffer(values) {
  const buf = Buffer.allocUnsafe(values.length * 4)
  values.forEach((v, i) => buf.writeFloatLE(v, i * 4))
  return buf
}

function attrMap(node) {
  return Object.fromEntries(node.attrs.map((a) => [a.name, a]))
}

/** 校验是否是我们已验证过的「分组 ConvTranspose」形态（stride=2 / kernel=3 / pad=1 / out_pad=1）。 */
function canRewriteConvTranspose(node, attrs, weight, bias, group) {
  if (!weight || !bias || group <= 1) return false
  if (weight.dataType !== 1 || bias.dataType !== 1) return false
  if (!weight.rawData || !bias.rawData) return false
  if (weight.dims.length !== 3 || weight.dims[0] !== group || weight.dims[1] !== 1 || weight.dims[2] !== 3) return false
  if (bias.dims.length !== 1 || bias.dims[0] !== group) return false
  if (weight.rawData.length !== group * 3 * 4 || bias.rawData.length !== group * 4) return false
  if (node.inputs.length < 3 || node.outputs.length !== 1) return false
  const eq = (name, expected) => {
    const got = attrs[name]?.ints ?? []
    return got.length === expected.length && got.every((v, idx) => v === expected[idx])
  }
  if (attrs.auto_pad?.s && attrs.auto_pad.s !== 'NOTSET') return false
  return (
    eq('kernel_shape', [3]) &&
    eq('strides', [2]) &&
    eq('pads', [1, 1]) &&
    eq('output_padding', [1]) &&
    eq('dilations', [1])
  )
}

function rewriteConvTranspose(node, weight, bias, group, emitInit) {
  const x = node.inputs[0]
  const out = node.outputs[0]
  const C = group
  const w = weight.rawData
  const b = bias.rawData
  const w0 = new Float32Array(C)
  const w1 = new Float32Array(C)
  const w2 = new Float32Array(C)
  const biasVals = new Float32Array(C)
  for (let c = 0; c < C; c++) {
    w0[c] = w.readFloatLE((c * 3 + 0) * 4)
    w1[c] = w.readFloatLE((c * 3 + 1) * 4)
    w2[c] = w.readFloatLE((c * 3 + 2) * 4)
    biasVals[c] = b.readFloatLE(c * 4)
  }
  const p = node.name || out
  const initName = (suffix) => `${p}/dml_${suffix}`
  const nodeName = (suffix) => `${p}/dml_${suffix}`
  const t = (suffix) => `${p}/dml_${suffix}`

  const init = (suffix, dims, dataType, rawData) => {
    const name = initName(suffix)
    emitInit(name, encodeTensor({ name, dims, dataType, rawData }))
    return name
  }

  const w0Name = init('w0', [1, C, 1], 1, float32Buffer(w0))
  const w1Name = init('w1', [1, C, 1], 1, float32Buffer(w1))
  const w2Name = init('w2', [1, C, 1], 1, float32Buffer(w2))
  const bName = init('bias', [1, C, 1], 1, float32Buffer(biasVals))
  const padsName = init('pads', [6], 7, int64Buffer([0, 0, 0, 0, 0, 1]))
  const zeroName = init('zero', [], 1, float32Buffer([0]))
  const startsName = init('starts', [1], 7, int64Buffer([1]))
  const endsName = init('ends', [1], 7, int64Buffer([2147483647]))
  const sliceAxesName = init('slice_axes', [1], 7, int64Buffer([2]))
  const unsqAxesName = init('unsq_axes', [1], 7, int64Buffer([3]))
  const reshapeName = init('reshape', [3], 7, int64Buffer([0, 0, -1]))

  const tPadded = t('padded')
  const tNext = t('x_next')
  const tEvenMul = t('even_mul')
  const tEven = t('even')
  const tOddA = t('odd_a')
  const tOddB = t('odd_b')
  const tOddSum = t('odd_sum')
  const tOdd = t('odd')
  const tEvenU = t('even_u')
  const tOddU = t('odd_u')
  const tInter = t('inter')

  const nodes = [
    { name: nodeName('Pad'), opType: 'Pad', inputs: [x, padsName, zeroName], outputs: [tPadded] },
    { name: nodeName('Slice'), opType: 'Slice', inputs: [tPadded, startsName, endsName, sliceAxesName], outputs: [tNext] },
    { name: nodeName('even_mul'), opType: 'Mul', inputs: [x, w1Name], outputs: [tEvenMul] },
    { name: nodeName('even_add'), opType: 'Add', inputs: [tEvenMul, bName], outputs: [tEven] },
    { name: nodeName('odd_mul_a'), opType: 'Mul', inputs: [x, w2Name], outputs: [tOddA] },
    { name: nodeName('odd_mul_b'), opType: 'Mul', inputs: [tNext, w0Name], outputs: [tOddB] },
    { name: nodeName('odd_sum'), opType: 'Add', inputs: [tOddA, tOddB], outputs: [tOddSum] },
    { name: nodeName('odd_add'), opType: 'Add', inputs: [tOddSum, bName], outputs: [tOdd] },
    { name: nodeName('unsq_even'), opType: 'Unsqueeze', inputs: [tEven, unsqAxesName], outputs: [tEvenU] },
    { name: nodeName('unsq_odd'), opType: 'Unsqueeze', inputs: [tOdd, unsqAxesName], outputs: [tOddU] },
    {
      name: nodeName('concat'),
      opType: 'Concat',
      inputs: [tEvenU, tOddU],
      outputs: [tInter],
      attrs: [encodeIntAttr('axis', 3)],
    },
    { name: nodeName('reshape'), opType: 'Reshape', inputs: [tInter, reshapeName], outputs: [out] },
  ]
  return nodes
}

/**
 * 把官方 Kokoro ONNX 模型里 DirectML 不兼容的分组 ConvTranspose 改写成等价基础算子。
 * 纯函数：输入输出都是模型文件 Buffer；返回 { buffer, rewritten }。
 */
export function rewriteKokoroModelForDml(modelBuffer) {
  const modelFields = readFields(modelBuffer)
  const graphField = modelFields.find((f) => f.field === 7 && f.wire === 2)
  if (!graphField) throw new Error('not an ONNX ModelProto: missing graph')
  const graphFields = readFields(graphField.value)

  const initializers = new Map()
  for (const f of graphFields) {
    if (f.field === 5 && f.wire === 2) {
      const t = parseTensor(f.value)
      if (t.name) initializers.set(t.name, t)
    }
  }

  const generatedNodes = []
  const generatedInits = []
  const keptInitFields = []
  const removeCandidates = new Set()
  const usedInputs = new Set()
  let rewritten = 0

  for (const f of graphFields) {
    if (f.field !== 1 || f.wire !== 2) continue
    const node = parseNode(f.value)
    const attrs = attrMap(node)
    const group = attrs.group?.i ?? 0
    const weight = initializers.get(node.inputs[1])
    const bias = initializers.get(node.inputs[2])
    if (node.opType === 'ConvTranspose' && canRewriteConvTranspose(node, attrs, weight, bias, group)) {
      const emitInit = (name, payload) => generatedInits.push({ name, payload })
      const nodes = rewriteConvTranspose(node, weight, bias, group, emitInit)
      for (const n of nodes) {
        generatedNodes.push(bytesField(1, encodeNode(n)))
        for (const inp of n.inputs) usedInputs.add(inp)
        for (const out of n.outputs) usedInputs.add(out)
      }
      removeCandidates.add(weight.name)
      removeCandidates.add(bias.name)
      rewritten++
    } else {
      generatedNodes.push(f.raw)
      for (const inp of node.inputs) usedInputs.add(inp)
      for (const out of node.outputs) usedInputs.add(out)
    }
  }

  for (const f of graphFields) {
    if (f.field !== 5 || f.wire !== 2) continue
    const t = parseTensor(f.value)
    if (removeCandidates.has(t.name) && !usedInputs.has(t.name)) continue
    keptInitFields.push(f.raw)
  }

  const generatedInitFields = generatedInits.map(({ payload }) => bytesField(5, payload))
  const otherGraphFields = []
  for (const f of graphFields) {
    if (f.field === 1 || f.field === 5) continue
    otherGraphFields.push(f.raw)
  }
  const newGraph = Buffer.concat([...generatedNodes, ...otherGraphFields, ...keptInitFields, ...generatedInitFields])
  const newGraphField = bytesField(7, newGraph)
  const outParts = []
  for (const f of modelFields) {
    if (f === graphField) outParts.push(newGraphField)
    else outParts.push(f.raw)
  }
  return { buffer: Buffer.concat(outParts), rewritten }
}

function readMarker(dir) {
  try {
    return JSON.parse(readFileSync(join(dir, DML_MARKER), 'utf8'))
  } catch {
    return null
  }
}

/**
 * 准备 DirectML 用的模型目录（官方模型 + 改写后的 onnx + tokenizer 小文件）。
 * 已生成且版本/源模型未变时直接复用；只读一次源模型并原子落盘。
 */
export function prepareKokoroDmlModelDir(sourceDir, destDir) {
  const sourceOnnx = join(sourceDir, 'onnx', 'model_quantized.onnx')
  const destOnnx = join(destDir, 'onnx', 'model_quantized.onnx')
  if (!existsSync(sourceOnnx)) throw new Error(`kokoro model missing: ${sourceOnnx}`)
  const sourceStat = statSync(sourceOnnx)
  const marker = readMarker(destDir)
  if (
    existsSync(destOnnx) &&
    MODEL_SUBFILES.every((f) => existsSync(join(destDir, f))) &&
    marker &&
    marker.version === KOKORO_DML_PATCH_VERSION &&
    marker.sourceSize === sourceStat.size &&
    marker.sourceMtimeMs === sourceStat.mtimeMs
  ) {
    return { dir: destDir, cached: true }
  }
  const source = readFileSync(sourceOnnx)
  const { buffer, rewritten } = rewriteKokoroModelForDml(source)
  if (rewritten === 0) throw new Error('no grouped ConvTranspose found; model layout not supported for DML patch')
  mkdirSync(join(destDir, 'onnx'), { recursive: true })
  for (const f of MODEL_SUBFILES) {
    const src = join(sourceDir, f)
    if (existsSync(src)) copyFileSync(src, join(destDir, f))
  }
  const tmp = `${destOnnx}.part`
  writeFileSync(tmp, buffer)
  renameSync(tmp, destOnnx)
  writeFileSync(
    join(destDir, DML_MARKER),
    JSON.stringify({
      version: KOKORO_DML_PATCH_VERSION,
      sourceSize: sourceStat.size,
      sourceMtimeMs: sourceStat.mtimeMs,
      rewritten,
    }),
    'utf8',
  )
  return { dir: destDir, cached: false, rewritten }
}
