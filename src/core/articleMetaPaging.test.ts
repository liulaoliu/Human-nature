import { describe, expect, it } from 'vitest'
import type { ArticleMeta } from './ports'
import {
  allMetaPages,
  compareMeta,
  decodeMetaCursor,
  encodeMetaCursor,
  filterMetaByBook,
  filterMetaByQuery,
  META_PAGE_LIMIT_MAX,
  META_QUERY_MAX,
  normalizeQuery,
  pageMeta,
  summarizeBooks,
} from './articleMetaPaging'

/**
 * 目录分页的纯函数测试。
 *
 * 这块的 bug 都很难在界面上看出来（少一条、多一条、翻到第二页回到开头），
 * 所以每条都钉死：顺序、三态过滤、游标编解码、翻到底不漏不重。
 */

function meta(id: string, opts: { book?: string; createdAt?: string; title?: string; updatedAt?: string } = {}): ArticleMeta {
  return {
    id,
    title: opts.title ?? id,
    ...(opts.book === undefined ? {} : { book: opts.book }),
    sourceKey: null,
    ...(opts.createdAt === undefined ? {} : { createdAt: opts.createdAt }),
    updatedAt: opts.updatedAt ?? '2026-12-01T00:00:00.000Z',
  }
}

/** 一本书 5 篇 + 单篇 3 篇 + 另一本 1 篇，建立时间交错。 */
function sample(): ArticleMeta[] {
  const rows: ArticleMeta[] = []
  for (let i = 1; i <= 5; i++) {
    rows.push(meta(`a${i}`, { book: 'Book A', createdAt: `2026-09-0${i}T00:00:00.000Z` }))
  }
  for (let i = 1; i <= 3; i++) rows.push(meta(`s${i}`, { createdAt: `2026-10-0${i}T00:00:00.000Z` }))
  rows.push(meta('b1', { book: 'Book B', createdAt: '2026-11-01T00:00:00.000Z' }))
  return rows
}

describe('compareMeta：目录顺序', () => {
  it('按建立时间排，不是 updatedAt（改过也不换位置）', () => {
    const early = meta('early', { createdAt: '2026-09-01T00:00:00.000Z', updatedAt: '2026-12-31T00:00:00.000Z' })
    const late = meta('late', { createdAt: '2026-09-02T00:00:00.000Z', updatedAt: '2026-09-02T00:00:00.000Z' })
    expect([late, early].sort(compareMeta).map((m) => m.id)).toEqual(['early', 'late'])
  })

  it('没有 createdAt 的退回 updatedAt', () => {
    const a = meta('a', { updatedAt: '2026-09-01T00:00:00.000Z' })
    const b = meta('b', { createdAt: '2026-09-02T00:00:00.000Z' })
    expect([b, a].sort(compareMeta).map((m) => m.id)).toEqual(['a', 'b'])
  })

  it('时间相同按标题、再按 id（游标才不会漏条）', () => {
    const at = '2026-09-01T00:00:00.000Z'
    const rows = [
      meta('x', { createdAt: at, title: 'Beta' }),
      meta('y', { createdAt: at, title: 'Alpha' }),
      meta('z', { createdAt: at, title: 'Alpha' }),
    ]
    expect([...rows].sort(compareMeta).map((m) => m.id)).toEqual(['y', 'z', 'x'])
  })
})

describe('filterMetaByBook：book 三态', () => {
  it('不传 = 全部', () => {
    expect(filterMetaByBook(sample(), undefined)).toHaveLength(9)
    expect(filterMetaByBook(sample(), null)).toHaveLength(9)
  })

  it('空串 = 只留没归书的', () => {
    expect(filterMetaByBook(sample(), '').map((m) => m.id)).toEqual(['s1', 's2', 's3'])
  })

  it('有值 = 那一本', () => {
    expect(filterMetaByBook(sample(), 'Book B').map((m) => m.id)).toEqual(['b1'])
    expect(filterMetaByBook(sample(), '没有这本')).toEqual([])
  })

  it('空串书名 / 纯空白书名都算没归书（和服务端 TRIM 口径一致）', () => {
    const rows = [meta('a', { book: '' }), meta('b', { book: '   ' }), meta('c', { book: 'Real' })]
    expect(filterMetaByBook(rows, '').map((m) => m.id)).toEqual(['a', 'b'])
  })
})

describe('filterMetaByQuery：标题搜索', () => {
  const rows = [
    meta('a', { title: 'The green boom' }),
    meta('b', { title: 'Interest rates' }),
    meta('c', { title: 'Green energy' }),
    meta('d', { title: '中文标题' }),
  ]

  it('不区分大小写；空 / 缺省 = 全留', () => {
    expect(filterMetaByQuery(rows, '').map((m) => m.id)).toEqual(['a', 'b', 'c', 'd'])
    expect(filterMetaByQuery(rows, undefined).map((m) => m.id)).toEqual(['a', 'b', 'c', 'd'])
    expect(filterMetaByQuery(rows, '   ').map((m) => m.id)).toEqual(['a', 'b', 'c', 'd'])
    expect(filterMetaByQuery(rows, 'GREEN').map((m) => m.id)).toEqual(['a', 'c'])
  })

  it('中文按子串匹配；搜不到返回空', () => {
    expect(filterMetaByQuery(rows, '标题').map((m) => m.id)).toEqual(['d'])
    expect(filterMetaByQuery(rows, 'nothing')).toEqual([])
  })

  it('normalizeQuery 去空白并截断（与服务端 parseQuery 同口径）', () => {
    expect(normalizeQuery('  green  ')).toBe('green')
    expect(normalizeQuery('x'.repeat(500))).toHaveLength(META_QUERY_MAX)
  })
})

describe('summarizeBooks：书目录', () => {
  it('每本多少篇，按书名排，没归书的排最后', () => {
    expect(summarizeBooks(sample())).toEqual([
      { book: 'Book A', count: 5 },
      { book: 'Book B', count: 1 },
      { book: null, count: 3 },
    ])
  })

  it('空库返回空数组（不是 [{book:null,count:0}]）', () => {
    expect(summarizeBooks([])).toEqual([])
  })

  it('条数与按书过滤后的条数一致', () => {
    for (const b of summarizeBooks(sample())) {
      expect(filterMetaByBook(sample(), b.book ?? '')).toHaveLength(b.count)
    }
  })
})

describe('游标编解码', () => {
  it('往返不丢信息（含中文 / 竖线 / 换行标题）', () => {
    const c = { at: '2026-09-01T00:00:00.000Z', title: '中文|标题\n换行', id: 'saved:1' }
    expect(decodeMetaCursor(encodeMetaCursor(c))).toEqual(c)
  })

  it('游标只含 base64url 字符（能直接塞进 query string）', () => {
    const raw = encodeMetaCursor({ at: '2026-09-01T00:00:00.000Z', title: 'a+b/c=', id: 'x' })
    expect(raw).toMatch(/^[A-Za-z0-9_-]+$/)
  })

  it('空值 = 第一页', () => {
    expect(decodeMetaCursor(null)).toBeNull()
    expect(decodeMetaCursor(undefined)).toBeNull()
    expect(decodeMetaCursor('')).toBeNull()
  })

  it('坏游标回 null（客户端当第一页，不白屏）', () => {
    expect(decodeMetaCursor('不是游标')).toBeNull()
    expect(decodeMetaCursor(btoa('[1,2]'))).toBeNull()
    expect(decodeMetaCursor(btoa('["a","b",3]'))).toBeNull()
    expect(decodeMetaCursor(btoa('["a","b",""]'))).toBeNull()
  })
})

describe('pageMeta：游标分页', () => {
  it('第一页给 limit 条，并说还有下一页', () => {
    const page = pageMeta(sample(), { limit: 4 })
    expect(page.articles).toHaveLength(4)
    expect(page.hasMore).toBe(true)
    expect(page.nextCursor).toBeTypeOf('string')
  })

  it('翻到底：不漏条、不重复、末页 hasMore=false', () => {
    const all = [...sample()].sort(compareMeta).map((m) => m.id)
    expect(allMetaPages(sample(), { limit: 3 }).map((m) => m.id)).toEqual(all)
  })

  it('刚好整页时不会多出空页（hasMore 靠多取一条判断）', () => {
    const rows = [meta('1', { createdAt: '2026-09-01T00:00:00.000Z' }), meta('2', { createdAt: '2026-09-02T00:00:00.000Z' })]
    const page = pageMeta(rows, { limit: 2 })
    expect(page.articles).toHaveLength(2)
    expect(page.hasMore).toBe(false)
    expect(page.nextCursor).toBeNull()
  })

  it('按书翻页只翻这一本', () => {
    expect(allMetaPages(sample(), { book: 'Book A', limit: 2 }).map((m) => m.id)).toEqual(['a1', 'a2', 'a3', 'a4', 'a5'])
    expect(allMetaPages(sample(), { book: '', limit: 2 }).map((m) => m.id)).toEqual(['s1', 's2', 's3'])
  })

  it('limit 坏值回默认、超上限夹到上限、0 也不死循环', () => {
    expect(pageMeta(sample(), { limit: 0 }).articles.length).toBeGreaterThan(0)
    expect(pageMeta(sample(), { limit: Number.NaN }).articles).toHaveLength(9)
    expect(pageMeta(sample(), { limit: 99_999 }).articles).toHaveLength(9)
    expect(META_PAGE_LIMIT_MAX).toBe(500)
  })

  it('坏游标当第一页（而不是空页）', () => {
    expect(pageMeta(sample(), { limit: 2, cursor: '坏游标' }).articles.map((m) => m.id)).toEqual(['a1', 'a2'])
  })

  it('空库返回空页', () => {
    expect(pageMeta([], { limit: 10 })).toEqual({ articles: [], hasMore: false, nextCursor: null })
  })

  it('带搜索词翻页：只在这一批里翻，不漏不重', () => {
    const rows = [
      meta('t1', { createdAt: '2026-09-01T00:00:00.000Z', title: 'Tech 1' }),
      meta('t2', { createdAt: '2026-09-02T00:00:00.000Z', title: 'Tech 2' }),
      meta('t3', { createdAt: '2026-09-03T00:00:00.000Z', title: 'Tech 3' }),
      meta('o1', { createdAt: '2026-09-04T00:00:00.000Z', title: 'Sport' }),
    ]
    expect(allMetaPages(rows, { limit: 2, q: 'tech' }).map((m) => m.id)).toEqual(['t1', 't2', 't3'])
    expect(pageMeta(rows, { limit: 2, q: 'tech' })).toMatchObject({ hasMore: true })
  })
})
