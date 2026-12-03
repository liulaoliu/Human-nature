import { useEffect, useRef, useState } from 'react'
import type { ArticleBook } from '../../core/matchArticle'
import type { ArticleRepoPort, SavedArticle } from '../../core/ports'
import { createArticleRepo } from '../../adapters/articleRepo'

/**
 * 启动时加载：文章仓储（本地兜底 → 列表）+ 内置文章目录 `articles.json`。
 *
 * 两件事都失败不阻塞页面：已保存列表失败只 warn 并标记 loaded，内置目录失败交给
 * `bookError` 让界面提示「要 http://localhost 打开」。仓储实例通过 ref 暴露，
 * 供后续 `useReaderDoc` / 导入导出复用。
 */
export function useArticleBootstrap(onError?: (message: string) => void) {
  const [book, setBook] = useState<ArticleBook | null>(null)
  const [bookError, setBookError] = useState(false)
  const [saved, setSaved] = useState<SavedArticle[]>([])
  const [savedLoaded, setSavedLoaded] = useState(false)
  const articles = useRef<ArticleRepoPort | null>(null)

  useEffect(() => {
    const ar = createArticleRepo()
    articles.current = ar
    let alive = true
    let cancelReconcile: (() => void) | null = null
    let cancelFullList: (() => void) | null = null

    /** 对账会拉整库文章并逐篇写本地镜像，放到首屏之后，别和正文加载抢主线程。 */
    const scheduleReconcile = () => {
      const run = () => {
        if (!alive) return
        void ar
          .reconcile?.()
          .catch((e) => {
            console.warn('[文章] 启动迁移失败', e)
          })
      }
      const ric = (globalThis as { requestIdleCallback?: (cb: () => void, opts: { timeout: number }) => number })
        .requestIdleCallback
      if (typeof ric === 'function') {
        const id = ric(run, { timeout: 2000 })
        cancelReconcile = () => {
          ;(globalThis as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback?.(id)
        }
        return
      }
      const id = window.setTimeout(run, 0)
      cancelReconcile = () => window.clearTimeout(id)
    }

    /** 全量列表不再挡首屏：先把上次文章取回来，再在空闲时补全。 */
    const scheduleFullList = (whenDone?: () => void) => {
      const run = () => {
        if (!alive) return
        void ar
          .list()
          .then((list) => {
            if (alive) setSaved(list)
          })
          .catch((e) => {
            console.warn('[文章] 已保存列表加载失败', e)
            onError?.('已保存文章读取失败：列表可能不完整；请先导出备份，再刷新重试')
          })
          .finally(() => {
            if (!alive) return
            whenDone?.()
            scheduleReconcile()
          })
      }
      const ric = (globalThis as { requestIdleCallback?: (cb: () => void, opts: { timeout: number }) => number })
        .requestIdleCallback
      if (typeof ric === 'function') {
        const id = ric(run, { timeout: 2000 })
        cancelFullList = () => {
          ;(globalThis as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback?.(id)
        }
        return
      }
      const id = window.setTimeout(run, 0)
      cancelFullList = () => window.clearTimeout(id)
    }

    void (async () => {
      // 恢复上次文章只需要单篇 `get`，不需要等全量 25MB 列表。
      // 这是「文章数增长时首屏不变慢」的第一层：列表放到空闲再补。
      let lastId: string | null = null
      try {
        const last = JSON.parse(localStorage.getItem('reader:last') ?? 'null') as { id?: unknown } | null
        lastId = typeof last?.id === 'string' ? last.id : null
      } catch {
        lastId = null
      }

      if (lastId) {
        try {
          const a = await ar.get(lastId)
          if (!alive) return
          if (a) {
            setSaved([a])
            setSavedLoaded(true)
            scheduleFullList()
            return
          }
        } catch (e) {
          console.warn('[文章] 上次文章读取失败', e)
        }
        if (!alive) return
      }

      // 没有上次文章（或单篇读失败）：先让界面可用，列表在后台补齐。
      setSavedLoaded(true)
      scheduleFullList()
    })()
    fetch(`${import.meta.env.BASE_URL}articles.json`)
      .then((x) => (x.ok ? x.json() : Promise.reject(new Error(String(x.status)))))
      .then((b: ArticleBook) => {
        if (alive) setBook(b)
      })
      .catch((e) => {
        console.warn('[文章] 内置目录加载失败', e)
        if (alive) setBookError(true)
      })

    return () => {
      alive = false
      cancelReconcile?.()
      cancelFullList?.()
    }
  }, [onError])

  return { book, bookError, saved, setSaved, savedLoaded, articles }
}
