/**
 * One-command development supervisor.
 *
 * - 5173 is the resident production service. Start it if it is not running.
 * - 5174 is the Vite dev server (HMR).
 * - A Vite build watcher keeps dist/ fresh, so refreshing 5173 shows the latest build.
 *
 * Run from dev.cmd (recommended) or `npm run dev:all`.
 * Ctrl+C stops the dev server + build watcher; the resident 5173 service keeps running.
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const viteBin = join(root, 'node_modules', 'vite', 'bin', 'vite.js')
const PROD = 'http://localhost:5173'
const DEV = 'http://localhost:5174/reader'
const children = new Set()
let stopping = false

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function probeProd() {
  try {
    const res = await fetch(`${PROD}/api/status`, { signal: AbortSignal.timeout(1200) })
    const text = await res.text()
    if (!res.ok) return { kind: 'other', status: res.status }
    try {
      const json = JSON.parse(text)
      return json && json.ok ? { kind: 'prod' } : { kind: 'other', status: res.status }
    } catch {
      // Vite serves index.html for unknown paths, so non-JSON means a dev server.
      return { kind: 'dev' }
    }
  } catch {
    return null
  }
}

async function waitFor(check, timeoutMs, label) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    if (await check()) return true
    await sleep(400)
  }
  console.error(`[dev-all] timed out waiting for ${label}`)
  return false
}

function runOnce(args, label) {
  return new Promise((resolve, reject) => {
    console.log(`[dev-all] ${label}...`)
    const child = spawn(process.execPath, args, { cwd: root, stdio: 'inherit', windowsHide: true })
    child.on('error', reject)
    child.on('exit', (code) => {
      if (code === 0) resolve()
      else reject(new Error(`${label} exited with ${code}`))
    })
  })
}

function track(child, label) {
  children.add(child)
  child.on('exit', (code) => {
    children.delete(child)
    if (!stopping && code !== 0) {
      console.error(`[dev-all] ${label} exited with ${code}`)
      shutdown(1)
    }
  })
}

function openBrowser(url) {
  try {
    if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref()
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref()
    } else {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref()
    }
  } catch {
    // Opening the browser is a convenience; failure is non-fatal.
  }
}

function shutdown(code = 0) {
  if (stopping) return
  stopping = true
  for (const child of children) {
    try {
      child.kill()
    } catch {
      // ignore
    }
  }
  setTimeout(() => process.exit(code), 250)
}

process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))

async function main() {
  let prod = await probeProd()
  if (prod?.kind === 'dev') {
    console.error('[dev-all] 5173 is the Vite dev server, not the resident prod service.')
    console.error('[dev-all] Close that dev window first; then run dev.cmd again.')
    process.exit(1)
  }
  if (prod?.kind === 'other') {
    console.error(`[dev-all] 5173 is occupied by another service (HTTP ${prod.status}). Stop it first.`)
    process.exit(1)
  }
  if (!prod) {
    console.log('[dev-all] starting resident prod service on 5173...')
    await runOnce([join(root, 'server', 'silent-start.ts')], 'start 5173 service')
    const ok = await waitFor(async () => (await probeProd())?.kind === 'prod', 20000, '5173 prod')
    if (!ok) process.exit(1)
  }

  if (!existsSync(join(root, 'dist', 'index.html'))) {
    await runOnce([viteBin, 'build'], 'initial production build')
  }

  console.log('[dev-all] starting dev server on 5174...')
  track(
    spawn(process.execPath, [viteBin, '--port', '5174'], { cwd: root, stdio: 'inherit', windowsHide: true }),
    'dev 5174',
  )

  console.log('[dev-all] starting production build watcher for 5173...')
  track(
    spawn(process.execPath, [viteBin, 'build', '--watch'], { cwd: root, stdio: 'inherit', windowsHide: true }),
    'build watch',
  )

  if (await waitFor(async () => {
    try {
      return (await fetch(DEV, { signal: AbortSignal.timeout(1000) })).ok
    } catch {
      return false
    }
  }, 30000, '5174 dev')) {
    openBrowser(DEV)
  }

  console.log('')
  console.log('[dev-all] ready')
  console.log('  dev (HMR):  http://localhost:5174/reader   <- edit here')
  console.log('  prod:       http://localhost:5173/reader   <- resident, rebuilds on save')
  console.log('  Ctrl+C stops dev + build watcher; 5173 keeps running.')
  console.log('')
}

main().catch((e) => {
  console.error(`[dev-all] ${e instanceof Error ? e.message : String(e)}`)
  shutdown(1)
})
