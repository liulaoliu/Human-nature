import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { closeAllStores, openStore, type Store } from './sqliteStore.ts'
import { decodeCursor, type ArticleMetaPage, type MetaCursor } from './articlePaging.ts'

/**
 * 目录分页（`/books` + `/articles/meta?book=&cursor=&limit=`）的持久层测试。
 *
 * 只测这一层：真实 SQL、真实游标，不碰 HTTP。三条必须钉住：
 *   ① keyset 翻页**不漏条不重复**（这是从全量改成分页最容易出的 bug）；
 *   ② `book` 三态不混（`undefined` = 全部 / `''` = 单篇 / 有值 = 那本）；
 *   ③ `/books` 的条数和分页过滤**同源**，否则「单篇（3）」点进去只有 2 篇。
 */

/** 只写这篇文章用到的字段（服务端不许 import `src/`，所以不借 `SavedArticle`）。 */
interface ArticleFixture {
  id: string
  title: string
  book?: string
  sourceKey: string | null
  text: string
  paragraphs: unknown[]
  sentences: unknown[]
  createdAt: string
  updatedAt: string
}

const tmpDirs: string[] = []

afterEach(() => {
  closeAllStores()
  for (const dir of tmpDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function tempStore(): Store {
  const dir = mkdtempSync(join(tmpdir(), 'xueba-paging-'))
  tmpDirs.push(dir)
  const store = openStore(join(dir, 'xueba.db'))
  if (!store) throw new Error('openStore 没返回 Store')
  return store
}

/** 一篇文章；`createdAt` 决定目录顺序（不是 updatedAt）。 */
function article(id: string, opts: { book?: string; createdAt: string; title?: string }): ArticleFixture {
  return {
    id,
    title: opts.title ?? id,
    ...(opts.book === undefined ? {} : { book: opts.book }),
    sourceKey: null,
    text: `${id} 正文`,
    paragraphs: [],
    sentences: [],
    createdAt: opts.createdAt,
    updatedAt: '2026-12-01T00:00:00.000Z',
  }
}

/** 一本书 5 篇 + 单篇 3 篇，建立时间交错，用来验排序与分页边界。 */
function seed(store: Store): void {
  const rows: ArticleFixture[] = []
  for (let i = 1; i <= 5; i++) {
    rows.push(article(`book-a:${i}`, { book: 'Book A', createdAt: `2026-09-0${i}T00:00:00.000Z` }))
  }
  for (let i = 1; i <= 3; i++) {
    rows.push(article(`single:${i}`, { createdAt: `2026-10-0${i}T00:00:00.000Z` }))
  }
  rows.push(article('book-b:1', { book: 'Book B', createdAt: '2026-11-01T00:00:00.000Z' }))
  for (const r of rows) store.saveArticle(r)
}

/** 一页一页翻到底，返回所有 id（顺带验证游标能一直用下去）。 */
function drain(store: Store, opts: { book?: string; limit: number; q?: string }): string[] {
  const ids: string[] = []
  let cursor: MetaCursor | null = null
  for (let guard = 0; guard < 50; guard++) {
    const page: ArticleMetaPage = store.listArticleMetaPage({ ...opts, cursor })
    ids.push(...page.articles.map((a) => a.id))
    if (!page.hasMore || !page.nextCursor) break
    // 游标是「不透明字符串」，进来前先解码 —— 客户端走的也是这条路。
    cursor = decodeCursor(page.nextCursor)
  }
  return ids
}

describe('listArticleMetaPage：按书 + 游标分页', () => {
  it('翻完所有页，条数与全量一致且不重复（keyset 的核心保证）', () => {
    const store = tempStore()
    seed(store)

    const all = store.listArticleMeta().map((a) => a.id)
    const paged = drain(store, { limit: 3 })
    expect(paged).toEqual(all)
    expect(new Set(paged).size).toBe(all.length)
  })

  it('每页不超过 limit；最后一页 hasMore=false 且没有 nextCursor', () => {
    const store = tempStore()
    seed(store)

    const first = store.listArticleMetaPage({ limit: 4 })
    expect(first.articles).toHaveLength(4)
    expect(first.hasMore).toBe(true)
    expect(first.nextCursor).toBeTypeOf('string')

    const last = store.listArticleMetaPage({ book: 'Book B', limit: 4 })
    expect(last.articles.map((a) => a.id)).toEqual(['book-b:1'])
    expect(last.hasMore).toBe(false)
    expect(last.nextCursor).toBeNull()
  })

  it('顺序按建立时间（不是 updatedAt）：读/改过也不换位置', () => {
    const store = tempStore()
    seed(store)
    // 把最早那篇「改」到最新（updatedAt 变了，createdAt 不动）
    const first = store.listArticleMetaPage({ book: 'Book A', limit: 10 }).articles[0]
    expect(first?.id).toBe('book-a:1')
    store.saveArticle({ ...article('book-a:1', { book: 'Book A', createdAt: '2026-09-01T00:00:00.000Z' }), updatedAt: '2026-12-31T00:00:00.000Z' })
    expect(store.listArticleMetaPage({ book: 'Book A', limit: 10 }).articles[0]?.id).toBe('book-a:1')
  })

  it('建立时间相同时按标题、再按 id 排（游标才不会漏条）', () => {
    const store = tempStore()
    const at = '2026-09-01T00:00:00.000Z'
    store.saveArticle(article('x', { book: 'Same', createdAt: at, title: 'Beta' }))
    store.saveArticle(article('y', { book: 'Same', createdAt: at, title: 'Alpha' }))
    store.saveArticle(article('z', { book: 'Same', createdAt: at, title: 'Alpha' }))

    expect(store.listArticleMetaPage({ book: 'Same', limit: 10 }).articles.map((a) => a.id)).toEqual(['y', 'z', 'x'])
    expect(drain(store, { book: 'Same', limit: 1 })).toEqual(['y', 'z', 'x'])
  })

  it('book 三态：不传 = 全部；空串 = 单篇；有值 = 那一本', () => {
    const store = tempStore()
    seed(store)

    expect(store.listArticleMetaPage({ limit: 100 }).articles).toHaveLength(9)
    expect(store.listArticleMetaPage({ book: '', limit: 100 }).articles.map((a) => a.id)).toEqual([
      'single:1',
      'single:2',
      'single:3',
    ])
    expect(store.listArticleMetaPage({ book: 'Book B', limit: 100 }).articles.map((a) => a.id)).toEqual(['book-b:1'])
    // 不存在的书：空页，不是报错
    expect(store.listArticleMetaPage({ book: '没有这本', limit: 100 })).toMatchObject({ articles: [], hasMore: false })
  })

  it('空串书名 / 纯空白书名都归「单篇」（和书目录同一口径）', () => {
    const store = tempStore()
    store.saveArticle(article('a', { book: '', createdAt: '2026-09-01T00:00:00.000Z' }))
    store.saveArticle(article('b', { book: '   ', createdAt: '2026-09-02T00:00:00.000Z' }))
    store.saveArticle(article('c', { book: 'Real', createdAt: '2026-09-03T00:00:00.000Z' }))

    expect(store.listArticleMetaPage({ book: '', limit: 10 }).articles.map((a) => a.id)).toEqual(['a', 'b'])
    expect(store.listArticleBooks()).toEqual([
      { book: 'Real', count: 1 },
      { book: null, count: 2 },
    ])
  })

  it('目录行不带正文（分页的意义就是只读索引列）', () => {
    const store = tempStore()
    seed(store)
    const row = store.listArticleMetaPage({ limit: 1 }).articles[0]
    expect(row).toBeDefined()
    const keys = Object.keys(row ?? {}).sort()
    // 允许的键只有这几个：payload / text / paragraphs / sentences 一个都不许出现
    expect(keys.every((k) => ['book', 'createdAt', 'id', 'sourceKey', 'title', 'updatedAt'].includes(k))).toBe(true)
    expect(keys).not.toContain('payload')
    expect(keys).not.toContain('text')
  })
})

describe('listArticleMetaPage：标题搜索（q）', () => {
  it('只按标题过滤，能跟书过滤叠加', () => {
    const store = tempStore()
    store.saveArticle(article('a', { book: 'Book A', createdAt: '2026-09-01T00:00:00.000Z', title: 'The green boom' }))
    store.saveArticle(article('b', { book: 'Book A', createdAt: '2026-09-02T00:00:00.000Z', title: 'Interest rates' }))
    store.saveArticle(article('c', { book: 'Book B', createdAt: '2026-09-03T00:00:00.000Z', title: 'Green energy' }))

    expect(store.listArticleMetaPage({ limit: 10, q: 'green' }).articles.map((a) => a.id)).toEqual(['a', 'c'])
    expect(store.listArticleMetaPage({ book: 'Book A', limit: 10, q: 'green' }).articles.map((a) => a.id)).toEqual([
      'a',
    ])
    expect(store.listArticleMetaPage({ limit: 10, q: 'nothing' })).toMatchObject({ articles: [], hasMore: false })
  })

  it('搜索结果照样能按游标翻页，不漏不重', () => {
    const store = tempStore()
    for (let i = 1; i <= 5; i++) {
      store.saveArticle(
        article(`t${i}`, { createdAt: `2026-09-0${i}T00:00:00.000Z`, title: `Tech ${i}` }),
      )
    }
    store.saveArticle(article('other', { createdAt: '2026-09-09T00:00:00.000Z', title: 'Sport' }))
    expect(drain(store, { book: undefined, limit: 2, q: 'Tech' })).toEqual(['t1', 't2', 't3', 't4', 't5'])
  })

  it('通配符按字面匹配：搜 100% 不会把整库搜出来', () => {
    const store = tempStore()
    store.saveArticle(article('p', { createdAt: '2026-09-01T00:00:00.000Z', title: 'Growth 100% up' }))
    store.saveArticle(article('q', { createdAt: '2026-09-02T00:00:00.000Z', title: 'Nothing here' }))

    expect(store.listArticleMetaPage({ limit: 10, q: '100%' }).articles.map((a) => a.id)).toEqual(['p'])
  })
})

describe('listArticleBooks：书目录与分页同源', () => {
  it('每本书的 count 与按书分页翻出来的条数一致', () => {
    const store = tempStore()
    seed(store)

    for (const b of store.listArticleBooks()) {
      const key = b.book ?? ''
      expect(drain(store, { book: key, limit: 2 })).toHaveLength(b.count)
    }
  })

  it('按书名排，没归书的（null）排最后', () => {
    const store = tempStore()
    seed(store)
    expect(store.listArticleBooks()).toEqual([
      { book: 'Book A', count: 5 },
      { book: 'Book B', count: 1 },
      { book: null, count: 3 },
    ])
  })

  it('空库返回空数组（不是 [{book:null,count:0}]）', () => {
    expect(tempStore().listArticleBooks()).toEqual([])
  })
})
