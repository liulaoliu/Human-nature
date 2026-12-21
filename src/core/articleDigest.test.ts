import { describe, expect, it } from 'vitest'
import type { SavedArticle, Sentence } from '../types/document'
import {
  DIGEST_PAGE_LIMIT_DEFAULT,
  DIGEST_PAGE_LIMIT_MAX,
  digestRow,
  digestRows,
  digestSentences,
  pageDigest,
  parseDigestLimit,
  toJournalArticles,
} from './articleDigest'

/**
 * 语言点投影：全库扫描的唯一入口。
 *
 * 三条必须钉住：
 *   ① 没有语言点的文章 / 句子**不出现**（它们对日志毫无贡献，白占额度）；
 *   ② 排序与游标跟目录分页同一套，翻页不漏不重；
 *   ③ 转成日志输入时字段不多不少（日志只认 id / title / sentences）。
 */

const AT = '2026-12-01T00:00:00.000Z'

function sentence(id: string, text: string, lang?: Record<string, unknown>): Sentence {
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
    reviewState: { seen: 0, correct: 0 } as never,
    ...(lang ? { languages: [lang as never] } : {}),
  } as unknown as Sentence
}

function article(
  id: string,
  opts: { createdAt?: string; updatedAt?: string; title?: string; sentences: Sentence[] },
): SavedArticle {
  return {
    id,
    title: opts.title ?? id,
    text: `${id} 正文`,
    paragraphs: [],
    sentences: opts.sentences,
    sourceKey: null,
    ...(opts.createdAt ? { createdAt: opts.createdAt } : {}),
    updatedAt: opts.updatedAt ?? AT,
  } as SavedArticle
}

describe('digestSentences / digestRow：只留带语言点的部分', () => {
  it('没语言点的句子被丢掉', () => {
    const out = digestSentences([
      sentence('s1', 'Nothing.'),
      sentence('s2', 'Take its toll.', { structure: '省略', at: AT }),
    ])
    expect(out.map((s) => s.id)).toEqual(['s2'])
  })

  it('语言点字段原样带过来（含三个词典数组与 at / source）', () => {
    const [s] = digestSentences([
      sentence('s1', 'Take its toll.', {
        structure: '主谓宾',
        grammar: '固定搭配',
        idioms: ['take its toll — 造成损害'],
        phrases: ['take on — 承担'],
        usage: ['长期负面影响'],
        source: 'manual',
        at: '2026-10-05T08:00:00.000Z',
      }),
    ])
    expect(s?.languages[0]).toMatchObject({
      structure: '主谓宾',
      grammar: '固定搭配',
      idioms: ['take its toll — 造成损害'],
      phrases: ['take on — 承担'],
      usage: ['长期负面影响'],
      source: 'manual',
      at: '2026-10-05T08:00:00.000Z',
    })
  })

  it('老数据只有单条 language 也能还原（按 AI 来源算）', () => {
    const legacy = {
      ...sentence('s1', 'The die is cast.'),
      language: { structure: '被动语态', at: '2026-10-01T00:00:00.000Z' },
    } as unknown as Sentence
    const [s] = digestSentences([legacy])
    expect(s?.languages[0]).toMatchObject({ structure: '被动语态', source: 'ai' })
  })

  it('整篇没有语言点 → null（不占页里的额度）', () => {
    expect(digestRow(article('a', { sentences: [sentence('s1', 'Plain.')] }))).toBeNull()
    expect(digestRow(article('a', { sentences: [] }))).toBeNull()
  })

  it('正文其余字段一个都不带（瘦身的证据）', () => {
    const row = digestRow(article('a', { sentences: [sentence('s1', 'X.', { structure: 's' })] }))
    expect(Object.keys(row?.sentences[0] ?? {}).sort()).toEqual(['id', 'languages', 'text'])
    expect(Object.keys(row ?? {}).sort()).toEqual(['id', 'sentences', 'title'])
  })
})

describe('digestRows：排序与目录分页同一套', () => {
  it('按建立时间 → 标题 → id 排，不是 updatedAt', () => {
    const rows = digestRows([
      article('x', { createdAt: '2026-09-01T00:00:00.000Z', title: 'Beta', sentences: [sentence('s1', 'B.', { structure: 'x' })] }),
      article('y', { createdAt: '2026-09-01T00:00:00.000Z', title: 'Alpha', sentences: [sentence('s1', 'A.', { structure: 'x' })] }),
      // 更新过，但建立时间最早
      article('z', {
        createdAt: '2026-08-01T00:00:00.000Z',
        updatedAt: '2026-12-31T00:00:00.000Z',
        sentences: [sentence('s1', 'Z.', { structure: 'x' })],
      }),
    ])
    expect(rows.map((r) => r.id)).toEqual(['z', 'y', 'x'])
  })

  it('没有 createdAt 的老数据回落到 updatedAt', () => {
    const rows = digestRows([
      article('old', { updatedAt: '2026-07-01T00:00:00.000Z', sentences: [sentence('s1', 'O.', { structure: 'x' })] }),
    ])
    expect(rows[0]?.at).toBe('2026-07-01T00:00:00.000Z')
  })

  it('没有语言点的文章整行不出现', () => {
    const rows = digestRows([
      article('with', { sentences: [sentence('s1', 'W.', { structure: 'x' })] }),
      article('without', { sentences: [sentence('s1', 'N.')] }),
    ])
    expect(rows.map((r) => r.id)).toEqual(['with'])
  })
})

describe('pageDigest：游标翻页', () => {
  function seedRows(n: number) {
    return digestRows(
      Array.from({ length: n }, (_, i) =>
        article(`a${i + 1}`, {
          createdAt: `2026-09-0${i + 1}T00:00:00.000Z`,
          sentences: [sentence('s1', `Text ${i + 1}.`, { structure: `结构 ${i + 1}`, at: AT })],
        }),
      ),
    )
  }

  it('翻到底不漏不重', () => {
    const rows = seedRows(5)
    const seen: string[] = []
    let cursor: string | null = null
    for (let i = 0; i < 10; i++) {
      const page = pageDigest(rows, { cursor, limit: 2 })
      seen.push(...page.articles.map((a) => a.id))
      if (!page.hasMore || !page.nextCursor) break
      cursor = page.nextCursor
    }
    expect(seen).toEqual(['a1', 'a2', 'a3', 'a4', 'a5'])
    expect(new Set(seen).size).toBe(5)
  })

  it('每页不超过 limit；末页 hasMore=false 且没有 nextCursor', () => {
    const rows = seedRows(5)
    const first = pageDigest(rows, { limit: 2 })
    expect(first.articles).toHaveLength(2)
    expect(first.hasMore).toBe(true)
    expect(first.nextCursor).toBeTypeOf('string')

    const last = pageDigest(rows, { limit: 10 })
    expect(last.articles).toHaveLength(5)
    expect(last.hasMore).toBe(false)
    expect(last.nextCursor).toBeNull()
  })

  it('坏游标当第一页（客户端降级，不像服务端回 400）', () => {
    const rows = seedRows(3)
    expect(pageDigest(rows, { cursor: '不是游标', limit: 2 }).articles.map((a) => a.id)).toEqual(['a1', 'a2'])
  })

  it('空列表返回空页', () => {
    expect(pageDigest([], { limit: 10 })).toMatchObject({ articles: [], hasMore: false, nextCursor: null })
  })

  it('limit 坏值回默认、超上限夹上限', () => {
    expect(parseDigestLimit(null)).toBe(DIGEST_PAGE_LIMIT_DEFAULT)
    expect(parseDigestLimit('abc')).toBe(DIGEST_PAGE_LIMIT_DEFAULT)
    expect(parseDigestLimit(0)).toBe(DIGEST_PAGE_LIMIT_DEFAULT)
    expect(parseDigestLimit(String(DIGEST_PAGE_LIMIT_MAX + 1))).toBe(DIGEST_PAGE_LIMIT_MAX)
  })
})

describe('toJournalArticles：换字段名给日志用', () => {
  it('只留日志认的三个字段，languages 是数组', () => {
    const rows = digestRows([
      article('a', { sentences: [sentence('s1', 'Text.', { structure: '结构' })] }),
    ])
    const out = toJournalArticles(rows)
    expect(out).toEqual([
      { id: 'a', title: 'a', sentences: [{ id: 's1', text: 'Text.', languages: [{ structure: '结构' }] }] },
    ])
  })

  it('空输入返回空数组', () => {
    expect(toJournalArticles([])).toEqual([])
  })
})
