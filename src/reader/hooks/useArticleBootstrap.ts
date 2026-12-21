import { useCallback, useEffect, useRef, useState } from 'react'
import type { ArticleBook } from '../../core/matchArticle'
import type { ArticleMeta, ArticleRepoPort, BookSummary, SavedArticle } from '../../core/ports'
import { META_PAGE_LIMIT_DEFAULT, normalizeQuery } from '../../core/articleMetaPaging'
import { SINGLE_ARTICLE_GROUP } from '../../core/articleOrder'
import { createArticleRepo } from '../../adapters/articleRepo'
import { persistentString, useLocalStorageState } from './useLocalStorageState'

/** 顶栏「按书筛选」里代表不筛的那一项（也是 localStorage 里的字面量）。 */
export const ALL_BOOKS = '全部'

/**
 * 界面上的书选择 → 接口的 `book` 参数。
 * `undefined` = 不带这个参数（全部）；`''` = 只要没归书的（单篇）；其余是书名。
 */
function scopeToBook(scope: string): string | undefined {
  if (scope === ALL_BOOKS) return undefined
  if (scope === SINGLE_ARTICLE_GROUP) return ''
  return scope
}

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

/** 某个书范围的分页游标状态。 */
interface ScopePage {
  hasMore: boolean
  loading: boolean
}

/**
 * 分页缓存的键：书 + 搜索词。
 *
 * 搜索也要能翻页，而且和「不搜」是两份独立的游标 —— 否则在搜过的结果上点
 * 「加载更多」会拿搜索的游标去翻全量。`\u0000` 分隔避免书名里带空格时撞车。
 */
function catalogKey(scope: string, q: string): string {
  return q ? `${scope}\u0000${q}` : scope
}

/**
 * 启动时加载：书目录（`/books`）+ 当前书的第一页目录 + 上次打开的那篇文章正文 + 内置文章目录。
 *
 * 以前这里一次拉全部目录元数据（1,000 篇约 222KB），文章多了以后这个数会继续涨。
 * 现在按「书 + 游标」分页：首屏只拉当前选中书的第一页，选择器底部「加载更多」
 * 再往后翻。全文正文一律等真正打开时 `get(id)`，需要全量的面板（学习日志 /
 * 打印 / 全库浏览 / 导入）再通过 `ensureSavedFull()` 懒加载。
 */
export function useArticleBootstrap(onError?: (message: string) => void) {
  const [book, setBook] = useState<ArticleBook | null>(null)
  const [bookError, setBookError] = useState(false)
  /**
   * 书目录（`GET /books`）：每本多少篇，首屏用它渲染顶栏的「按书筛选」下拉。
   *
   * 以前这个下拉是从**全量目录**里数出来的（`savedGroups.map(...)`），
   * 那要求目录里有所有文章；现在首屏只拉当前这一本书，数不出来。
   * `null` = 还在加载 / 老服务端没有 `/books`，调用方回退到自己数。
   */
  const [books, setBooks] = useState<BookSummary[] | null>(null)
  const [saved, setSaved] = useState<SavedArticle[]>([])
  const [savedLoaded, setSavedLoaded] = useState(false)
  /**
   * 当前读哪本书（顶栏下拉的值）：`全部` / `单篇` / 书名。
   *
   * 状态放在这里而不是顶栏组件里，因为**它决定拉哪一页数据**：切换书要触发
   * 那一本的第一页请求。顶栏只是把它渲染成 `<select>`。
   */
  const [savedBook, setSavedBook] = useLocalStorageState('reader:savedBook', ALL_BOOKS, persistentString)
  /**
   * 选择器里的搜索词。
   *
   * 为什么要放到这里：目录已经分页了，客户端手里只有**当前这几页**。
   * 在客户端过滤等于「只在已加载的几十篇里搜」，用户搜一个明明存在的标题却搜不到。
   * 所以搜索词要发给服务端（`?q=`），由 SQL 在整库标题上过滤。
   *
   * 输入框的值是 `savedQueryInput`（每敲一下就变），
   * 真正发请求的是去抖后的 `savedQuery` —— 否则一个词打下来要发七八次。
   */
  const [savedQueryInput, setSavedQueryInput] = useState('')
  const [savedQuery, setSavedQuery] = useState('')
  const [pages, setPages] = useState<Record<string, ScopePage>>({})
  const articles = useRef<ArticleRepoPort | null>(null)
  const fullLoaded = useRef(false)
  const fullListRef = useRef<SavedArticle[] | null>(null)
  const fullPending = useRef<Promise<SavedArticle[]> | null>(null)
  /** 范围 → 下一页游标；**键存在**表示这个范围已经拉过至少一页。 */
  const cursors = useRef(new Map<string, string | null>())
  const inflight = useRef(new Set<string>())
  const [repoReady, setRepoReady] = useState(false)

  /** 把新拉到的一页元数据并进目录，按 id 去重（同一篇可能被两个范围各拉一次）。 */
  const mergeMetas = useCallback((metas: readonly ArticleMeta[]) => {
    if (metas.length === 0) return
    setSaved((prev) => {
      const have = new Set(prev.map((a) => a.id))
      const added = metas.filter((m) => !have.has(m.id)).map(metaToArticle)
      return added.length > 0 ? [...prev, ...added] : prev
    })
  }, [])

  /** 老服务端没有分页接口时的退路：照旧一次拉全量正文列表。 */
  const loadAll = useCallback(async (ar: ArticleRepoPort): Promise<SavedArticle[]> => {
    const list = await ar.list()
    fullLoaded.current = true
    fullListRef.current = list
    setSaved(list)
    setSavedLoaded(true)
    void ar.reconcile?.().catch((e) => console.warn('[文章] 启动迁移失败', e))
    return list
  }, [])

  /** 拉某个（书 + 搜索词）范围的下一页。 */
  const loadNext = useCallback(
    async (scope: string, q: string) => {
      const ar = articles.current
      if (!ar) return
      const key = catalogKey(scope, q)
      if (inflight.current.has(key)) return
      inflight.current.add(key)
      const cursor = cursors.current.get(key) ?? null
      setPages((p) => ({ ...p, [key]: { hasMore: p[key]?.hasMore ?? true, loading: true } }))
      try {
        const page = await ar.listMetaPage?.({
          book: scopeToBook(scope),
          cursor,
          limit: META_PAGE_LIMIT_DEFAULT,
          ...(q ? { q } : {}),
        })
        if (!page) {
          // 老服务端 / 老仓储：退回全量，之后不再分页。
          cursors.current.set(key, null)
          await loadAll(ar)
          setPages((p) => ({ ...p, [key]: { hasMore: false, loading: false } }))
          return
        }
        cursors.current.set(key, page.nextCursor)
        mergeMetas(page.articles)
        setSavedLoaded(true)
        setPages((p) => ({ ...p, [key]: { hasMore: page.hasMore, loading: false } }))
      } catch (e) {
        console.warn('[文章] 目录分页读取失败', e)
        setPages((p) => ({ ...p, [key]: { hasMore: false, loading: false } }))
        if (!savedLoaded) onError?.('已保存文章读取失败：列表可能不完整；请先导出备份，再刷新重试')
      } finally {
        inflight.current.delete(key)
      }
    },
    [loadAll, mergeMetas, onError, savedLoaded],
  )

  /** 首次进入某个（书 + 搜索词）范围时补一页（已经拉过就什么都不做）。 */
  const ensureScope = useCallback(
    (scope: string, q: string) => {
      const key = catalogKey(scope, q)
      if (cursors.current.has(key)) return
      void loadNext(scope, q)
    },
    [loadNext],
  )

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
    setRepoReady(true)

    const readLastId = (): string | null => {
      try {
        const last = JSON.parse(localStorage.getItem('reader:last') ?? 'null') as { id?: unknown } | null
        return typeof last?.id === 'string' ? last.id : null
      } catch {
        return null
      }
    }

    /*
     * 书目录单独拉一次（`GET /books`，SQL `GROUP BY book`），不依赖分页。
     * 没有它顶栏下拉只能显示「已加载的那点文章」数，数不准。
     */
    void (async () => {
      try {
        const list = await ar.listBooks?.()
        if (alive && list) setBooks(list)
      } catch (e) {
        console.warn('[文章] 书目录读取失败', e)
      }
    })()

    // 上次打开的那一篇：直接取全文，保证刷新后正文立刻在。
    const lastId = readLastId()
    if (lastId) void loadSavedById(lastId)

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
  }, [loadSavedById])

  /*
   * 存下来的书可能已经不存在了（书删了 / 换了机器 / 备份导入）。
   * 落到一个能拉数据的范围上，否则首屏会是空白目录。
   */
  useEffect(() => {
    if (!books || books.length === 0) return
    if (savedBook === ALL_BOOKS) return
    const known = books.some((b) => (b.book ?? SINGLE_ARTICLE_GROUP) === savedBook)
    if (!known) setSavedBook(ALL_BOOKS)
  }, [books, savedBook, setSavedBook])

  // 换书（或仓储刚就绪）→ 补那一本的第一页。
  useEffect(() => {
    if (!repoReady) return
    ensureScope(savedBook, savedQuery)
  }, [repoReady, savedBook, savedQuery, ensureScope])

  /*
   * 搜索去抖：敲字时只更新输入框，停下来 250ms 才真去查。
   *
   * 搜索是服务端的（`?q=`），一次查询要往返；每敲一个字母发一次既慢又浪费。
   * 清空搜索**立刻**生效（不用等 250ms），否则删掉搜索框里的字还要愣一下。
   */
  useEffect(() => {
    const next = normalizeQuery(savedQueryInput)
    if (next === savedQuery) return
    if (!next) {
      setSavedQuery('')
      return
    }
    const timer = setTimeout(() => setSavedQuery(next), 250)
    return () => clearTimeout(timer)
  }, [savedQueryInput, savedQuery])

  const loadMoreSaved = useCallback(() => {
    void loadNext(savedBook, savedQuery)
  }, [loadNext, savedBook, savedQuery])

  const page = pages[catalogKey(savedBook, savedQuery)]

  return {
    book,
    bookError,
    books,
    savedBook,
    setSavedBook,
    /** 选择器搜索：输入框的值 / 去抖后的词 / 写输入框。 */
    savedQuery: savedQueryInput,
    setSavedQuery: setSavedQueryInput,
    savedHasMore: page?.hasMore ?? false,
    savedLoadingMore: page?.loading ?? false,
    loadMoreSaved,
    saved,
    setSaved,
    savedLoaded,
    articles,
    ensureSavedFull,
    loadSavedById,
  }
}
