#!/usr/bin/env bash
# 一键开发：5173 常驻 prod（构建产物）+ 5174 Vite 开发（HMR）+ dist 监听重建。
# 对应 Windows 的 dev.cmd。对应文件 tools/dev-all.mjs。
#
# 不要把 dev 起在 5173：5173 是常驻服务的端口，顶掉它会让「常驻页」和「开发页」
# 变成两套不同的东西（而且 IndexedDB 也按 origin 隔离）。
set -uo pipefail
cd "$(dirname "$0")" || exit 1
exec node tools/dev-all.mjs
