import { handleTts, resolveTtsCacheDir } from './tts-core.mjs'
import { warmKokoro } from './tts-local.mjs'
import { allowLocalRequest } from '../server/sameOrigin.ts'

/**
 * dev-only：把 `/api/tts` 接到 Edge TTS（见 tts-core.mjs）。
 * 静态模式由 server/httpApp.js 提供同款接口。
 *
 * 放 .mjs 是因为要用 node:fs / 动态 import node-edge-tts，
 * 而前端 tsconfig 不装 @types/node。
 */
export function ttsEndpointPlugin() {
  return {
    name: 'shadowing-tts-endpoint',
    configureServer(server) {
      const cacheDir = resolveTtsCacheDir(server.config.root)
      if (!process.env.VITEST && process.env.KOKORO_WARMUP !== '0') void warmKokoro()
      server.middlewares.use((req, res, next) => {
        const path = (req.url || '').split('?')[0]
        if (!path.startsWith('/api/tts')) return next()
        if (!allowLocalRequest(req)) {
          res.statusCode = 403
          res.setHeader('Content-Type', 'text/plain; charset=utf-8')
          res.end('跨站请求被拒绝')
          return
        }
        handleTts(req, res, { cacheDir }).catch(() => {
          if (!res.headersSent) {
            res.statusCode = 500
            res.end('tts error')
          }
        })
      })
    },
  }
}
