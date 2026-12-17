import { spawn, spawnSync } from 'node:child_process'
import { existsSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { pickKokoroDevice, prepareKokoroDmlModelDir } from './kokoro-dml.mjs'

/**
 * TTS 的本机离线引擎：Windows 系统语音（SAPI）、Kokoro（ONNX）与 Piper。
 *
 * 从 `tts-core.mjs` 抽出来的原因：这些都是「找到本机模型 / 程序 → 合成音频文件」，
 * 跟 Edge 在线合成、缓存、降级策略是两套东西。这里只管调用本机引擎，不做缓存、不排队、不管降级。
 */

export const SAPI_PREFIX = 'sapi:'
export const LOCAL_PREFIX = 'local:'

/** Piper 离线神经音色；只有模型文件存在时才出现在下拉里。 */
export const PIPER_VOICES = [
  {
    id: 'local:piper-us-lessac',
    name: 'Piper 美音 Lessac',
    model: 'en_US-lessac-medium',
    gender: 'Female',
    lang: 'en-US',
  },
  {
    id: 'local:piper-us-ryan',
    name: 'Piper 美音 Ryan（高清）',
    model: 'en_US-ryan-high',
    gender: 'Male',
    lang: 'en-US',
  },
  {
    id: 'local:piper-gb-cori',
    name: 'Piper 英音 Cori（高清）',
    model: 'en_GB-cori-high',
    gender: 'Female',
    lang: 'en-GB',
  },
  {
    id: 'local:piper-gb-northern',
    name: 'Piper 英音 Northern',
    model: 'en_GB-northern_english_male-medium',
    gender: 'Male',
    lang: 'en-GB',
  },
]

/** Kokoro 离线音色（ONNX 模型 + kokoro-js 自带语音向量）；模型就绪时才出现在下拉里。 */
export const KOKORO_VOICES = [
  {
    id: 'local:kokoro-us-heart',
    name: 'Kokoro 美音 Heart',
    voiceId: 'af_heart',
    gender: 'Female',
    lang: 'en-US',
  },
  {
    id: 'local:kokoro-us-bella',
    name: 'Kokoro 美音 Bella',
    voiceId: 'af_bella',
    gender: 'Female',
    lang: 'en-US',
  },
  {
    id: 'local:kokoro-us-nicole',
    name: 'Kokoro 美音 Nicole',
    voiceId: 'af_nicole',
    gender: 'Female',
    lang: 'en-US',
  },
  {
    id: 'local:kokoro-us-michael',
    name: 'Kokoro 美音 Michael',
    voiceId: 'am_michael',
    gender: 'Male',
    lang: 'en-US',
  },
  {
    id: 'local:kokoro-gb-emma',
    name: 'Kokoro 英音 Emma',
    voiceId: 'bf_emma',
    gender: 'Female',
    lang: 'en-GB',
  },
  {
    id: 'local:kokoro-gb-george',
    name: 'Kokoro 英音 George',
    voiceId: 'bm_george',
    gender: 'Male',
    lang: 'en-GB',
  },
]

// ---- SAPI（离线，Windows 系统语音） ----
const SAPI_SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
if ($env:TTS_VOICE) { try { $s.SelectVoice($env:TTS_VOICE) } catch {} }
$s.SetOutputToWaveFile($env:TTS_OUT)
$list = New-Object System.Collections.ArrayList
$sb = { param($sender, $e) [void]$list.Add([pscustomobject]@{ t = $e.Text; ms = [int]$e.AudioPosition.TotalMilliseconds }) }
$s.add_SpeakProgress($sb)
$txt = [Console]::In.ReadToEnd()
$s.Speak($txt)
$s.remove_SpeakProgress($sb)
$s.Dispose()
if ($env:TTS_WORDS) {
  $totalMs = 0
  try {
    $b = [System.IO.File]::ReadAllBytes($env:TTS_OUT)
    if ($b.Length -gt 44) {
      $br = [BitConverter]::ToInt32($b, 28)
      $ds = [BitConverter]::ToInt32($b, 40)
      if ($br -gt 0) { $totalMs = [int](($ds / $br) * 1000) }
    }
  } catch {}
  $parts = @()
  for ($i = 0; $i -lt $list.Count; $i++) {
    $start = $list[$i].ms
    if ($i + 1 -lt $list.Count) { $end = $list[$i + 1].ms }
    elseif ($totalMs -gt $start) { $end = $totalMs }
    else { $end = $start + 300 }
    $parts += [pscustomobject]@{ part = $list[$i].t; start = $start; end = $end }
  }
  [System.IO.File]::WriteAllText($env:TTS_WORDS, (ConvertTo-Json -InputObject $parts -Compress))
}
`.trim()

export function synthSapi(text, voiceName, outWav, outWords) {
  return new Promise((resolve, reject) => {
    if (process.platform !== 'win32') {
      reject(new Error('sapi only on Windows'))
      return
    }
    const ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', SAPI_SCRIPT], {
      env: { ...process.env, TTS_VOICE: voiceName, TTS_OUT: outWav, TTS_WORDS: outWords || '' },
      stdio: ['pipe', 'ignore', 'pipe'],
    })
    let err = ''
    ps.stderr.on('data', (d) => {
      err += String(d)
    })
    ps.on('error', reject)
    ps.on('close', (code) => {
      try {
        if (code === 0 && existsSync(outWav) && statSync(outWav).size > 44) resolve()
        else reject(new Error(`sapi exit ${code}: ${err.slice(0, 200)}`))
      } catch (e) {
        reject(e)
      }
    })
    ps.stdin.write(text)
    ps.stdin.end()
  })
}

let sapiCache = null
export function listSapiVoices() {
  if (sapiCache) return Promise.resolve(sapiCache)
  if (process.platform !== 'win32') {
    sapiCache = []
    return Promise.resolve([])
  }
  return new Promise((resolve) => {
    const script =
      'Add-Type -AssemblyName System.Speech; ' +
      '(New-Object System.Speech.Synthesis.SpeechSynthesizer).GetInstalledVoices() | ' +
      'ForEach-Object { $i=$_.VoiceInfo; "$($i.Name)`t$($i.Gender)`t$($i.Culture)" }'
    const ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    let out = ''
    ps.stdout.on('data', (d) => {
      out += String(d)
    })
    ps.on('error', () => {
      sapiCache = []
      resolve([])
    })
    ps.on('close', () => {
      const voices = out
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .map((l) => {
          const [name, gender, lang] = l.split('\t')
          return { id: `${SAPI_PREFIX}${name}`, name, gender: gender || '', lang: lang || '' }
        })
      sapiCache = voices
      resolve(voices)
    })
  })
}

// ---- local（离线，Piper） ----
let piperBin

/**
 * 仓库自带的离线引擎目录（`<repo>/.piper`，已 gitignore）。
 *
 * 为什么不只靠环境变量：这东西是「克隆下来放进去就能用」的本地依赖，
 * 要求用户先 `setx PIPER_BIN` 再重启终端太容易漏，而且换个终端就失效。
 * 约定：`<repo>/.piper/piper/piper.exe` + `<repo>/.piper/voices/*.onnx`。
 */
const REPO_PIPER_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '.piper')

/** Piper 可执行文件名：Windows 是 piper.exe，其余是 piper。 */
function piperExe() {
  return process.platform === 'win32' ? 'piper.exe' : 'piper'
}

/**
 * 找 Piper：环境变量 → PATH → 仓库自带 .piper → 本机安装目录。
 *
 * **必须跨平台**：早先这里只写了 `~/.local/opt/piper/piper` 这类 Unix 路径，
 * Windows 上就算装了 Piper 也永远找不到（连 piper.exe 都不在候选里），
 * 顶栏下拉里那组「离线 · 本地语音」直接消失，看起来像「引擎没接进来」。
 */
function findPiper() {
  if (piperBin !== undefined) return piperBin
  const exe = piperExe()
  const home = homedir()
  const localAppData = process.env.LOCALAPPDATA || ''
  const programFiles = process.env.ProgramFiles || process.env.PROGRAMFILES || ''
  const candidates = [
    process.env.PIPER_BIN,
    exe, // 走 PATH（spawnSync 会按 PATH 解析）
    join(REPO_PIPER_DIR, 'piper', exe), // 仓库自带（本机安装走这条）
    join(REPO_PIPER_DIR, exe),
    join(home, '.local/opt/piper', exe), // Linux 解压目录
    join(home, 'piper', exe), // 通用：家目录解压（Windows 用户最容易放这儿）
    localAppData && join(localAppData, 'piper', exe),
    localAppData && join(localAppData, 'Programs', 'piper', exe),
    programFiles && join(programFiles, 'piper', exe),
    '/opt/piper/piper',
    '/usr/local/bin/piper',
    '/usr/bin/piper',
  ].filter(Boolean)
  for (const bin of candidates) {
    try {
      const r = spawnSync(bin, ['--help'], { stdio: 'ignore', timeout: 2000 })
      if (r.status === 0) {
        piperBin = bin
        return bin
      }
    } catch {
      // 试下一个
    }
  }
  piperBin = null
  return null
}

/**
 * Piper 模型目录：环境变量 → 二进制同级 / 上一级的 voices → 常见共享目录。
 * 判绝对路径必须用 `path.isAbsolute`：原来写的是 `bin.includes('/')`，
 * Windows 的 `C:\...\piper.exe` 不含 `/`，会被当成「在 PATH 里」而跳过同级目录。
 */
function piperVoicesDir() {
  const bin = findPiper()
  const binDir = bin && isAbsolute(bin) ? dirname(bin) : ''
  const localAppData = process.env.LOCALAPPDATA || ''
  const candidates = [
    process.env.PIPER_VOICES_DIR,
    join(REPO_PIPER_DIR, 'voices'), // 仓库自带
    binDir ? join(binDir, 'voices') : '',
    binDir ? join(binDir, '..', 'voices') : '',
    join(homedir(), '.local/share/piper-voices'),
    localAppData ? join(localAppData, 'piper', 'voices') : '',
    '/usr/local/share/piper-voices',
    '/usr/share/piper-voices',
    '/opt/piper/voices',
  ].filter(Boolean)
  for (const d of candidates) {
    if (existsSync(d)) return d
  }
  return ''
}

function piperModelPath(model) {
  const dir = piperVoicesDir()
  if (!dir) return null
  const path = join(dir, `${model}.onnx`)
  return existsSync(path) && existsSync(`${path}.json`) ? path : null
}

let piperCache = null
/** 已安装模型的 Piper 音色；模型不存在就不显示。 */
export function listPiperVoices() {
  if (piperCache) return piperCache
  if (!findPiper()) {
    piperCache = []
    return piperCache
  }
  piperCache = PIPER_VOICES.filter((v) => piperModelPath(v.model)).map(
    ({ id, name, gender, lang }) => ({ id, name, gender, lang }),
  )
  return piperCache
}

// ---- local（离线，Kokoro ONNX） ----
const REPO_KOKORO_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '.kokoro')
const KOKORO_MODEL_FILES = [
  'config.json',
  'tokenizer.json',
  'tokenizer_config.json',
  join('onnx', 'model_quantized.onnx'),
]
const nodeRequire = createRequire(import.meta.url)

/** Kokoro 模型目录：环境变量 KOKORO_MODEL_DIR → 仓库自带 `<repo>/.kokoro/model`（已 gitignore）。 */
function kokoroModelDir() {
  const env = process.env.KOKORO_MODEL_DIR?.trim()
  return env || join(REPO_KOKORO_DIR, 'model')
}

function hasKokoroPackage() {
  try {
    nodeRequire.resolve('kokoro-js')
    return true
  } catch {
    return false
  }
}

/** Kokoro 离线引擎为什么可用 / 不可用：给 `/api/tts/engines` 的 `local.reason` 与排障用。 */
export function kokoroStatus() {
  if (!hasKokoroPackage()) return 'no-package'
  const dir = kokoroModelDir()
  if (!existsSync(dir)) return 'no-model-dir'
  return KOKORO_MODEL_FILES.every((f) => existsSync(join(dir, f))) ? 'ok' : 'no-models'
}

let kokoroCache = null
/** 已就绪模型的 Kokoro 音色（语音向量随 kokoro-js 包分发，模型文件缺失就不显示）。 */
export function listKokoroVoices() {
  if (kokoroCache !== null) return kokoroCache
  kokoroCache =
    kokoroStatus() === 'ok'
      ? KOKORO_VOICES.map(({ id, name, gender, lang }) => ({ id, name, gender, lang }))
      : []
  return kokoroCache
}

let kokoroTts = null
let kokoroLoading = null
let kokoroQueue = Promise.resolve()
let kokoroDeviceUsed = null
let kokoroWarmPromise = null

/** DirectML 改写模型缓存目录（默认 `.kokoro/dml-model`，已 gitignore）。 */
function kokoroDmlDir() {
  const env = process.env.KOKORO_DML_MODEL_DIR?.trim()
  return env || join(REPO_KOKORO_DIR, 'dml-model')
}

async function loadKokoroOnDevice(device) {
  const { KokoroTTS } = await import('kokoro-js')
  const sourceDir = kokoroModelDir()
  const modelDir = device === 'dml' ? prepareKokoroDmlModelDir(sourceDir, kokoroDmlDir()).dir : sourceDir
  const modelPath = modelDir.replace(/\\/g, '/')
  return KokoroTTS.from_pretrained(modelPath, { dtype: 'q8', device })
}

async function warmupKokoroTts(tts) {
  const audio = await tts.generate('Hi.', { voice: 'af_heart' })
  if (Buffer.from(audio.toWav()).length <= 44) throw new Error('kokoro warmup produced empty audio')
}

async function loadKokoro() {
  if (kokoroTts) return kokoroTts
  if (!kokoroLoading) {
    kokoroLoading = (async () => {
      const status = kokoroStatus()
      if (status !== 'ok') throw new Error(`kokoro not ready: ${status}`)
      if (pickKokoroDevice() === 'dml') {
        try {
          const tts = await loadKokoroOnDevice('dml')
          // DirectML 首次推理要编译内核；顺便把图/驱动不兼容在预热阶段暴露出来。
          // 失败（无 GPU / 驱动 / 模型版本不对）就回退 CPU，不影响其他逻辑。
          await warmupKokoroTts(tts)
          kokoroTts = tts
          kokoroDeviceUsed = 'dml'
          console.info('[tts] Kokoro 使用 DirectML 加速')
          return tts
        } catch (e) {
          console.warn(`[tts] Kokoro DirectML 不可用，回退 CPU：${e && e.message ? e.message : e}`)
        }
      }
      const tts = await loadKokoroOnDevice('cpu')
      kokoroTts = tts
      kokoroDeviceUsed = 'cpu'
      return tts
    })().catch((e) => {
      kokoroLoading = null
      throw e
    })
  }
  return kokoroLoading
}

/**
 * 服务启动后预热 Kokoro（加载模型 + 初始化 espeak/推理内核）。
 * DirectML 首次推理本来要现编译，预热过第一次点击就不用再等几秒。
 * `KOKORO_DEVICE=cpu` 可强制 CPU；默认 Windows 尝试 DirectML，失败自动回退。
 */
export function warmKokoro() {
  if (kokoroStatus() !== 'ok') return Promise.resolve(false)
  if (kokoroWarmPromise) return kokoroWarmPromise
  kokoroWarmPromise = (async () => {
    const tts = await loadKokoro()
    if (kokoroDeviceUsed !== 'dml') {
      const job = kokoroQueue.then(() => warmupKokoroTts(tts))
      kokoroQueue = job.catch(() => {})
      await job
    }
    return true
  })().catch((e) => {
    kokoroWarmPromise = null
    console.warn(`[tts] Kokoro 预热失败：${e && e.message ? e.message : e}`)
    return false
  })
  return kokoroWarmPromise
}

/**
 * 用 Kokoro 把文本合成到 wav（模型缺失/加载失败时 reject，由上层降级处理）。
 * 同一进程共用一个模型实例；生成串行排队，避免并发请求同时跑 ONNX 推理吃爆内存。
 */
export function synthKokoro(text, voiceId, outWav) {
  const run = async () => {
    const tts = await loadKokoro()
    const audio = await tts.generate(text, { voice: voiceId })
    const wav = Buffer.from(audio.toWav())
    if (wav.length <= 44) throw new Error('kokoro produced empty audio')
    writeFileSync(outWav, wav)
  }
  const job = kokoroQueue.then(run, run)
  kokoroQueue = job.catch(() => {})
  return job
}

/** 顶栏下拉的离线音色：Kokoro 优先（新引擎），其次 Piper。 */
export function listLocalVoices() {
  return [...listKokoroVoices(), ...listPiperVoices()]
}

/**
 * 本机离线引擎为什么不可用 —— 给 `/api/tts/engines` 与排障用。
 *
 * 之前这个信息完全不可见：`listLocalVoices()` 返回空数组，前端只是「不显示那一组」，
 * 看起来像功能没接上，实际是路径 / 模型 / 依赖之一断了。
 * 任一引擎有可用音色就是 ok；都没装时优先报 Kokoro（模型目录），其次 Piper。
 */
export function localStatus() {
  if (listLocalVoices().length) return 'ok'
  const kokoro = kokoroStatus()
  return kokoro === 'no-package' ? piperStatus() : kokoro
}

/**
 * 本机 Piper 离线引擎为什么不可用 —— 给 `/api/tts/engines` 与排障用。
 */
export function piperStatus() {
  if (!findPiper()) return 'no-binary'
  if (!piperVoicesDir()) return 'no-voices-dir'
  return listPiperVoices().length ? 'ok' : 'no-models'
}

/** 用 Piper 把文本合成到 wav（模型缺失时 reject，由上层降级处理）。 */
export function synthPiper(text, model, outWav) {
  return new Promise((resolve, reject) => {
    const bin = findPiper()
    const modelPath = piperModelPath(model)
    if (!bin || !modelPath) {
      reject(new Error('piper not installed'))
      return
    }
    const ps = spawn(bin, ['--model', modelPath, '--output_file', outWav, '--quiet'], {
      stdio: ['pipe', 'ignore', 'pipe'],
    })
    let err = ''
    ps.stderr.on('data', (d) => {
      err += String(d)
    })
    ps.on('error', reject)
    ps.on('close', (code) => {
      try {
        if (code === 0 && existsSync(outWav) && statSync(outWav).size > 44) resolve()
        else reject(new Error(`piper exit ${code}: ${err.slice(0, 200)}`))
      } catch (e) {
        reject(e)
      }
    })
    ps.stdin.write(text)
    ps.stdin.end()
  })
}
