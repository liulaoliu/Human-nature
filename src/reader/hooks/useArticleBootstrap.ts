import { useCallback, useEffect, useRef, useState } from 'react'
import type { ArticleBook } from '../../core/matchArticle'
import type { ArticleMeta, ArticleRepoPort, SavedArticle } from '../../core/ports'
import { createArticleRepo } from '../../adapters/articleRepo'

/** 元数据占位：只有目录字段，正文在真正打开时再 `get(id)`。 */
function metaToArticle(meta: ArticleMeta): SavedArticle {
  return {
    id: meta.id,
    title: meta.title,
    ...(meta.book ? { book: meta.book } : {}),
    sourceKey: meta.sourceKey ?? null,
    ...(meta.createdAt ? { createdAt: meta.createdAt } : {}),
    text: '',
    paragraphs: [],
    sentences: [],
    updatedAt: meta.updatedAt,
  }
}

/**
 * 启动时加载：文章目录（轻量元数据）+ 上次打开的文章正文 + 内置文章目录。
 *
 * 文章数量大时，首屏只拉元数据和当前这一篇；全量正文由需要它的面板
 * （学习日志 / 打印 / 全库浏览 / 导入）再通过 `ensureSavedFull()` 懒加载。
 */
export function useArticleBootstrap(onError?: (message: string) => void) {
  const [book, setBook] = useState<ArticleBook | null>(null)
  const [bookError, setBookError] = useState(false)
  const [saved, setSaved] = useState<SavedArticle[]>([])
  const [savedLoaded, setSavedLoaded] = useState(false)
  const articles = useRef<ArticleRepoPort | null>(null)
  const fullLoaded = useRef(false)
  const fullListRef = useRef<SavedArticle[] | null>(null)
  const fullPending = useRef<Promise<SavedArticle[]> | null>(null)

  const ensureSavedFull = useCallback(async (): Promise<SavedArticle[]> => {
    if (fullLoaded.current) return fullListRef.current ?? saved
    if (fullPending.current) return fullPending.current
    const ar = articles.current
    if (!ar) return []
    const promise = ar
      .list()
      .then((list) => {
        fullLoaded.current = true
        fullListRef.current = list
        setSaved(list)
        void ar.reconcile?.().catch((e) => console.warn('[文章] 启动迁移失败', e))
        return list
      })
      .catch((e) => {
        console.warn('[文章] 已保存列表加载失败', e)
        onError?.('已保存文章读取失败：列表可能不完整；请先导出备份，再刷新重试')
        return []
      })
      .finally(() => {
        fullPending.current = null
      })
    fullPending.current = promise
    return promise
  }, [saved, onError])

  const loadSavedById = useCallback(async (id: string): Promise<SavedArticle | null> => {
    const ar = articles.current
    if (!ar) return null
    try {
      const a = await ar.get(id)
      if (a) {
        setSaved((prev) => (prev.some((x) => x.id === id) ? prev.map((x) => (x.id === id ? a : x)) : [a, ...prev]))
        if (fullListRef.current) {
          fullListRef.current = fullListRef.current.some((x) => x.id === id)
            ? fullListRef.current.map((x) => (x.id === id ? a : x))
            : [a, ...fullListRef.current]
        }
      }
      return a
    } catch (e) {
      console.warn('[文章] 单篇读取失败', e)
      return null
    }
  }, [])

  useEffect(() => {
    const ar = createArticleRepo()
    articles.current = ar
    let alive = true

    const readLastId = (): string | null => {
      try {
        const last = JSON.parse(localStorage.getItem('reader:last') ?? 'null') as { id?: unknown } | null
        return typeof last?.id === 'string' ? last.id : null
      } catch {
        return null
      }
    }

    void (async () => {
      const lastId = readLastId()
      // 1) 轻量目录；只有老服务端没有 /articles/meta 时才退回全量 list。
      let meta: ArticleMeta[] | null = null
      try {
        meta = (await ar.listMeta?.()) ?? null
      } catch (e) {
        console.warn('[文章] 目录读取失败，回退全量列表', e)
      }
      if (!alive) return

      if (!meta) {
        try {
          const list = await ar.list()
          if (!alive) return
          fullLoaded.current = true
          fullListRef.current = list
          setSaved(list)
          setSavedLoaded(true)
          void ar.reconcile?.().catch((e) => console.warn('[文章] 启动迁移失败', e))
        } catch (e) {
          console.warn('[文章] 已保存列表加载失败', e)
          if (!alive) return
          setSavedLoaded(true)
          onError?.('已保存文章读取失败：列表可能不完整；请先导出备份，再刷新重试')
        }
        return
      }

      // 2) 目录先用元数据占位；只把上次打开的那一篇换成完整正文。
      let last: SavedArticle | null = null
      if (lastId) {
        try {
          last = await ar.get(lastId)
        } catch (e) {
          console.warn('[文章] 上次文章读取失败', e)
        }
      }
      if (!alive) return
      const initial = meta.map((m) => (last && last.id === m.id ? last : metaToArticle(m)))
      if (last && !initial.some((a) => a.id === last.id)) initial.unshift(last)
      setSaved(initial)
      setSavedLoaded(true)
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
    }
  }, [onError])

  return { book, bookError, saved, setSaved, savedLoaded, articles, ensureSavedFull, loadSavedById }
}
