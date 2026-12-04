import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { closeAllStores, openStore, type Store } from './sqliteStore.ts'
import { decodeCursor } from './articlePaging.ts'
import { parseDigestLimit, DIGEST_PAGE_LIMIT_DEFAULT, DIGEST_PAGE_LIMIT_MAX } from './articleDigest.ts'

/**
 * 语言点投影分页（`/articles/digest?cursor=&limit=`）的持久层测试。
 *
 * 这一层的存在理由：日志 / 打印索引 / 跨文章自动补全要「扫全库」，
 * 但只需要「哪句、原文、语言点」。整份 payload 本机 23.9MB，这份投影 0.44MB。
 *
 * 四条必须钉住：
 *   ① 只回**有语言点**的文章与句子（没语言点的挤进页里等于白翻）；
 *   ② 语言点的七个字段逐个还原（`at` / `source` / terminology 三个数组）；
 *   ③ keyset 翻页不漏不重，且顺序与目录分页同一套；
 *   ④ 老数据只有单条 `language`（没有 `languages` 数组）也能还原。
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
  const dir = mkdtempSync(join(tmpdir(), 'xueba-digest-'))
  tmpDirs.push(dir)
  const store = openStore(join(dir, 'xueba.db'))
  if (!store) throw new Error('openStore 没返回 Store')
  return store
}

const AT = '2026-12-01T00:00:00.000Z'

/** 一句带语言点。`lang` 直接写进 `languages` 数组（新数据的形状）。 */
function sentence(id: string, text: string, lang?: Record<string, unknown>): Record<string, unknown> {
  return {
    id,
    paraId: 'p1',
    text,
    audio: null,
    translation: `${text} 的译文`,
    grammarNote: null,
    collocations: [],
    vocab: [],
    tags: [],
    ...(lang ? { languages: [lang] } : {}),
  }
}

function article(id: string, opts: { createdAt: string; title?: string; sentences: unknown[] }): ArticleFixture {
  return {
    id,
    title: opts.title ?? id,
    sourceKey: null,
    text: `${id} 正文`,
    paragraphs: [],
    sentences: opts.sentences,
    createdAt: opts.createdAt,
    updatedAt: AT,
  }
}

/** 一页一页翻到底，返回 [(文章 id, 句子数)]。 */
function drain(store: Store, limit: number): { id: string; sentences: number }[] {
  const out: { id: string; sentences: number }[] = []
  let cursor = null
  for (let guard = 0; guard < 50; guard++) {
    const page = store.listArticleDigestPage({ cursor, limit })
    out.push(...page.articles.map((a) => ({ id: a.id, sentences: a.sentences.length })))
    if (!page.hasMore || !page.nextCursor) break
    cursor = decodeCursor(page.nextCursor)
  }
  return out
}

describe('listArticleDigestPage：只取有语言点的部分', () => {
  it('没语言点的文章和句子都不出现', () => {
    const store = tempStore()
    store.saveArticle(
      article('a', {
        createdAt: '2026-09-01T00:00:00.000Z',
        sentences: [
          sentence('s1', 'Nothing here.'),
          sentence('s2', 'Take its toll.', { structure: '主语省略', at: AT }),
        ],
      }),
    )
    // 整篇没有语言点
    store.saveArticle(article('b', { createdAt: '2026-09-02T00:00:00.000Z', sentences: [sentence('s1', 'Plain.')] }))

    const page = store.listArticleDigestPage({ limit: 10 })
    expect(page.articles.map((a) => a.id)).toEqual(['a'])
    expect(page.articles[0]?.sentences.map((s) => s.id)).toEqual(['s2'])
    expect(page.hasMore).toBe(false)
    expect(page.nextCursor).toBeNull()
  })

  it('语言点七个字段逐个还原（含词典三个数组）', () => {
    const store = tempStore()
    store.saveArticle(
      article('a', {
        createdAt: '2026-09-01T00:00:00.000Z',
        sentences: [
          sentence('s1', 'Take its toll on the team.', {
            structure: '主谓宾',
            grammar: 'take 的固定搭配',
            idioms: ['take its toll — 造成损害'],
            phrases: ['take on — 承担'],
            usage: ['用于描述长期负面影响'],
            source: 'manual',
            at: '2026-10-05T08:00:00.000Z',
          }),
        ],
      }),
    )

    const row = store.listArticleDigestPage({ limit: 10 }).articles[0]
    expect(row?.title).toBe('a')
    expect(row?.sentences[0]).toMatchObject({
      id: 's1',
      text: 'Take its toll on the team.',
      languages: [
        {
          structure: '主谓宾',
          grammar: 'take 的固定搭配',
          idioms: ['take its toll — 造成损害'],
          phrases: ['take on — 承担'],
          usage: ['用于描述长期负面影响'],
          source: 'manual',
          at: '2026-10-05T08:00:00.000Z',
        },
      ],
    })
    // 正文其余字段一律不出现（这就是「瘦身」的含义）
    expect(Object.keys(row?.sentences[0] ?? {}).sort()).toEqual(['id', 'languages', 'text'])
  })

  it('老数据只有单条 language 也能还原（按 AI 来源算）', () => {
    const store = tempStore()
    const legacy = {
      id: 's1',
      paraId: 'p1',
      text: 'The die is cast.',
      audio: null,
      translation: null,
      grammarNote: null,
      collocations: [],
      vocab: [],
      tags: [],
      language: { structure: '被动语态', at: '2026-10-01T00:00:00.000Z' },
    }
    store.saveArticle(article('a', { createdAt: '2026-09-01T00:00:00.000Z', sentences: [legacy] }))

    const L = store.listArticleDigestPage({ limit: 10 }).articles[0]?.sentences[0]?.languages[0]
    expect(L?.structure).toBe('被动语态')
    expect(L?.source).toBe('ai')
    expect(L?.at).toBe('2026-10-01T00:00:00.000Z')
  })

  it('一句里有两条语言点时按写入顺序返回', () => {
    const store = tempStore()
    const s = {
      id: 's1',
      paraId: 'p1',
      text: 'Both.',
      audio: null,
      translation: null,
      grammarNote: null,
      collocations: [],
      vocab: [],
      tags: [],
      languages: [{ structure: '第一条' }, { usage: ['第二条'] }],
    }
    store.saveArticle(article('a', { createdAt: '2026-09-01T00:00:00.000Z', sentences: [s] }))

    const langs = store.listArticleDigestPage({ limit: 10 }).articles[0]?.sentences[0]?.languages ?? []
    expect(langs).toHaveLength(2)
    expect(langs[0]?.structure).toBe('第一条')
    expect(langs[1]?.usage).toEqual(['第二条'])
  })

  it('句子按原文顺序（ordinal），不是字母序', () => {
    const store = tempStore()
    store.saveArticle(
      article('a', {
        createdAt: '2026-09-01T00:00:00.000Z',
        sentences: [
          sentence('s3', 'Third.', { structure: 'c' }),
          sentence('s1', 'First.', { structure: 'a' }),
          sentence('s2', 'Second.', { structure: 'b' }),
        ],
      }),
    )
    expect(store.listArticleDigestPage({ limit: 10 }).articles[0]?.sentences.map((s) => s.id)).toEqual([
      's3',
      's1',
      's2',
    ])
  })
})

describe('listArticleDigestPage：游标翻页', () => {
  /** 5 篇有语言点 + 3 篇没有，用来验「没语言点的不占额度」。 */
  function seed(store: Store): void {
    for (let i = 1; i <= 5; i++) {
      store.saveArticle(
        article(`with:${i}`, {
          createdAt: `2026-09-0${i}T00:00:00.000Z`,
          sentences: [sentence('s1', `Text ${i}.`, { structure: `结构 ${i}`, at: AT })],
        }),
      )
    }
    for (let i = 1; i <= 3; i++) {
      store.saveArticle(
        article(`without:${i}`, {
          createdAt: `2026-08-0${i}T00:00:00.000Z`,
          sentences: [sentence('s1', 'Plain.')],
        }),
      )
    }
  }

  it('翻到底不漏不重，且没语言点的文章完全不出现在页里', () => {
    const store = tempStore()
    seed(store)

    expect(drain(store, 2)).toEqual([
      { id: 'with:1', sentences: 1 },
      { id: 'with:2', sentences: 1 },
      { id: 'with:3', sentences: 1 },
      { id: 'with:4', sentences: 1 },
      { id: 'with:5', sentences: 1 },
    ])
  })

  it('每页不超过 limit；末页 hasMore=false 且没有 nextCursor', () => {
    const store = tempStore()
    seed(store)

    const first = store.listArticleDigestPage({ limit: 2 })
    expect(first.articles).toHaveLength(2)
    expect(first.hasMore).toBe(true)
    expect(first.nextCursor).toBeTypeOf('string')

    const last = store.listArticleDigestPage({ limit: 10 })
    expect(last.articles).toHaveLength(5)
    expect(last.hasMore).toBe(false)
    expect(last.nextCursor).toBeNull()
  })

  it('顺序与目录分页同一套：建立时间 → 标题 → id', () => {
    const store = tempStore()
    const at = '2026-09-01T00:00:00.000Z'
    const lang = { structure: '有语言点', at }
    store.saveArticle(article('x', { createdAt: at, title: 'Beta', sentences: [sentence('s1', 'B.', lang)] }))
    store.saveArticle(article('y', { createdAt: at, title: 'Alpha', sentences: [sentence('s1', 'A.', lang)] }))
    store.saveArticle(article('z', { createdAt: '2026-09-02T00:00:00.000Z', sentences: [sentence('s1', 'Z.', lang)] }))

    expect(store.listArticleDigestPage({ limit: 10 }).articles.map((a) => a.id)).toEqual(['y', 'x', 'z'])
    expect(drain(store, 1).map((a) => a.id)).toEqual(['y', 'x', 'z'])
  })

  it('空库返回空页（不是报错）', () => {
    expect(tempStore().listArticleDigestPage({ limit: 10 })).toMatchObject({
      articles: [],
      hasMore: false,
      nextCursor: null,
    })
  })

  it('删掉文章后投影跟着消失（不会留下孤儿语言点）', () => {
    const store = tempStore()
    seed(store)
    store.removeArticle('with:3')
    expect(drain(store, 10).map((a) => a.id)).toEqual(['with:1', 'with:2', 'with:4', 'with:5'])
  })
})

describe('parseDigestLimit', () => {
  it('缺省 / 坏值回默认，超上限夹到上限', () => {
    expect(parseDigestLimit(null)).toBe(DIGEST_PAGE_LIMIT_DEFAULT)
    expect(parseDigestLimit('abc')).toBe(DIGEST_PAGE_LIMIT_DEFAULT)
    expect(parseDigestLimit('0')).toBe(DIGEST_PAGE_LIMIT_DEFAULT)
    expect(parseDigestLimit('-3')).toBe(DIGEST_PAGE_LIMIT_DEFAULT)
    expect(parseDigestLimit('20')).toBe(20)
    expect(parseDigestLimit(String(DIGEST_PAGE_LIMIT_MAX + 1000))).toBe(DIGEST_PAGE_LIMIT_MAX)
  })
})
