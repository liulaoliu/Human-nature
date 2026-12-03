import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * 服务子进程命令：
 *   static（默认）= 构建产物静态服务（dist/，5173 常驻 prod 用这个）。
 *   dev          = 实时开发服务器（Vite，HMR）。只用于临时排查；日常开发走 5174 的 dev.cmd。
 */
export interface ChildSpec {
  cmd: string
  args: string[]
}

export function resolveChild(root: string, mode: string): ChildSpec {
  if (mode === 'static') {
    return { cmd: process.execPath, args: [join(root, 'server', 'appServer.ts')] }
  }
  const viteBin = join(root, 'node_modules', 'vite', 'bin', 'vite.js')
  if (existsSync(viteBin)) return { cmd: process.execPath, args: [viteBin] }
  return { cmd: process.execPath, args: [join(root, 'server', 'appServer.ts')] }
}

export function loadMode(root: string): string {
  if (process.env.SERVE_MODE === 'static') return 'static'
  if (process.env.SERVE_MODE === 'dev') return 'dev'
  try {
    const c = JSON.parse(readFileSync(join(root, 'config.json'), 'utf8')) as { mode?: unknown }
    if (c.mode === 'static' || c.mode === 'dev') return c.mode
  } catch {
    // ignore
  }
  return 'static'
}
