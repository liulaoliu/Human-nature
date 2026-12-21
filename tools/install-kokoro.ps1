# 安装离线神经语音 Kokoro（ONNX int8，约 92MB），供服务端 local:kokoro-* 音色使用。
#
#   powershell -ExecutionPolicy Bypass -File tools\install-kokoro.ps1
#
# 默认装到 <仓库>\.kokoro\model（不进 git；服务端会自动在这里找，不用配环境变量）：
#   <仓库>\.kokoro\model\config.json
#   <仓库>\.kokoro\model\tokenizer.json
#   <仓库>\.kokoro\model\tokenizer_config.json
#   <仓库>\.kokoro\model\onnx\model_quantized.onnx
# 可用参数覆盖：
#   -Proxy http://127.0.0.1:7897     # 本地代理（Clash Verge 等；HF 直连慢/失败时用）
#   -BaseUrl https://hf-mirror.com/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main
#   -Destination D:\kokoro\model      # 装到别处（用时需设环境变量 KOKORO_MODEL_DIR）
#
# 语音向量（voices/*.bin）随 npm 依赖 kokoro-js 分发，不需要单独下载；先跑 npm install。
# 装完刷新页面，顶栏音色下拉会出现「离线 · 本地语音」下的 Kokoro 音色。
# 验证：GET /api/tts/engines 的 local.reason 应该是 ok。

param(
  [string]$Proxy = "",
  [string]$BaseUrl = "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main",
  [string]$Destination = ""
)

$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
if (-not $Proxy -and $env:HTTPS_PROXY) { $Proxy = $env:HTTPS_PROXY }
if (-not $Proxy -and $env:HTTP_PROXY) { $Proxy = $env:HTTP_PROXY }
$modelDir = if ($Destination) {
  $Destination
} elseif ($env:KOKORO_MODEL_DIR) {
  $env:KOKORO_MODEL_DIR
} else {
  Join-Path $repoRoot ".kokoro\model"
}
$onnxDir = Join-Path $modelDir "onnx"

function Invoke-Download([string]$Url, [string]$OutFile) {
  # 必须写 curl.exe：Windows PowerShell 5.1 里 curl 是 Invoke-WebRequest 的别名
  $args = @("-fL", "--http1.1", "--retry", "5", "--retry-delay", "2",
            "--connect-timeout", "20", "--max-time", "1800", "-o", $OutFile, $Url)
  if ($Proxy) { $args = @("--proxy", $Proxy) + $args }
  & curl.exe @args
  if ($LASTEXITCODE -ne 0) { throw "下载失败（exit $LASTEXITCODE）：$Url" }
}

New-Item -ItemType Directory -Force -Path $modelDir, $onnxDir | Out-Null

# 与 tools/tts-local.mjs 的 KOKORO_MODEL_FILES 保持同步
$files = @(
  "config.json",
  "tokenizer.json",
  "tokenizer_config.json",
  "onnx/model_quantized.onnx"
)

foreach ($rel in $files) {
  $target = Join-Path $modelDir ($rel -replace "/", "\")
  $parent = Split-Path -Parent $target
  New-Item -ItemType Directory -Force -Path $parent | Out-Null
  if ((Test-Path $target) -and ((Get-Item $target).Length -gt 0)) {
    Write-Host "==> 已有 $rel，跳过"
    continue
  }
  Write-Host "==> 下载 $rel"
  Invoke-Download "$BaseUrl/$rel" "$target.part"
  Move-Item -Force "$target.part" $target
}

$modelFile = Join-Path $onnxDir "model_quantized.onnx"
if ((Get-Item $modelFile).Length -lt 50000000) {
  throw "模型文件大小异常（可能下载不完整）：$modelFile"
}

Write-Host ""
Write-Host "Kokoro 模型安装完成"
Write-Host "  模型: $modelDir"
Write-Host "  音色: Heart / Bella / Nicole（美音女）/ Michael（美音男）/ Emma（英音女）/ George（英音男）"
Write-Host "  语音向量随 npm 的 kokoro-js 包提供；若还没装依赖，请先运行 npm install"
Write-Host ""
if ($Destination -and ($Destination -ne (Join-Path $repoRoot ".kokoro\model"))) {
  Write-Host "下一步：设环境变量 KOKORO_MODEL_DIR=$modelDir 并重启服务。"
} else {
  Write-Host "下一步：重启服务，刷新页面，在顶栏音色里选「离线 · 本地语音」下的 Kokoro 音色。"
}
Write-Host "        验证接口：GET /api/tts/engines 的 local.reason 应为 ok。"
