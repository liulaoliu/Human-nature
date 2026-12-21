#!/usr/bin/env bash
# 安装离线神经语音 Kokoro（ONNX int8，约 92MB），供服务端 local:kokoro-* 音色使用。
#
#   ./tools/install-kokoro.sh
#
# 默认装到 <仓库>/.kokoro/model（不进 git；服务端会自动在这里找）：
#   config.json / tokenizer.json / tokenizer_config.json / onnx/model_quantized.onnx
# 可用环境变量覆盖：
#   KOKORO_MODEL_DIR=/path/to/model     # 装到别处（用时服务端也读这个变量）
#   KOKORO_BASE_URL=https://hf-mirror.com/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main
#   HTTPS_PROXY=http://127.0.0.1:7897  # 本机代理（curl 自动读取）
#
# 语音向量（voices/*.bin）随 npm 依赖 kokoro-js 分发；先跑 npm install。
# 装完重启服务，顶栏音色下拉会出现「离线 · 本地语音」里的 Kokoro 音色。
# 验证：GET /api/tts/engines 的 local.reason 应该是 ok。
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MODEL_DIR="${KOKORO_MODEL_DIR:-$REPO_ROOT/.kokoro/model}"
BASE_URL="${KOKORO_BASE_URL:-https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main}"

curl_dl() {
  # 老版本 curl 没有 --retry-all-errors；这里只用兼容参数。
  curl -fL --http1.1 --retry 5 --retry-delay 2 --connect-timeout 20 --max-time 1800 "$@"
}

# 与 tools/tts-local.mjs 的 KOKORO_MODEL_FILES 保持同步
FILES=(
  "config.json"
  "tokenizer.json"
  "tokenizer_config.json"
  "onnx/model_quantized.onnx"
)

for rel in "${FILES[@]}"; do
  target="$MODEL_DIR/$rel"
  mkdir -p "$(dirname "$target")"
  if [ -s "$target" ]; then
    echo "==> 已有 $rel，跳过"
    continue
  fi
  echo "==> 下载 $rel"
  curl_dl -o "$target.part" "$BASE_URL/$rel"
  mv "$target.part" "$target"
done

MODEL_FILE="$MODEL_DIR/onnx/model_quantized.onnx"
if [ "$(wc -c < "$MODEL_FILE")" -lt 50000000 ]; then
  echo "模型文件大小异常（可能下载不完整）：$MODEL_FILE" >&2
  exit 1
fi

echo
echo "✅ Kokoro 模型安装完成"
echo "   模型: $MODEL_DIR"
echo "   音色: Heart / Bella / Nicole（美音女）/ Michael（美音男）/ Emma（英音女）/ George（英音男）"
echo "   语音向量随 npm 的 kokoro-js 包提供；若还没装依赖，请先运行 npm install"
echo
echo "下一步：重启服务，然后刷新页面，在顶栏音色里选「离线 · 本地语音」下的 Kokoro 音色。"
echo "  验证接口：GET /api/tts/engines 的 local.reason 应为 ok。"
