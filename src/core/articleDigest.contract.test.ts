import { describe, expect, it } from 'vitest'
import {
  DIGEST_PAGE_LIMIT_DEFAULT as CLIENT_DEFAULT,
  DIGEST_PAGE_LIMIT_MAX as CLIENT_MAX,
  pageDigest,
  digestRows,
  parseDigestLimit as clientParseLimit,
} from './articleDigest'
// 服务端另写一份（`server/` 不许 import `src/`），这里 import 是为了钉死两边口径。
import {
  DIGEST_PAGE_LIMIT_DEFAULT as SERVER_DEFAULT,
  DIGEST_PAGE_LIMIT_MAX as SERVER_MAX,
  parseDigestLimit as serverParseLimit,
} from '../../server/articleDigest.ts'
import { decodeCursor, encodeCursor } from '../../server/articlePaging.ts'
import { encodeMetaCursor } from './articleMetaPaging'
import type { SavedArticle } from '../types/document'

/**
 * 语言点投影的**契约**：客户端离线兜底与在线 SQL 必须给出同一种页、同一种游标。
 *
 * 两边各写一份实现（服务端不许 import `src/`），漂了不会有编译错误：
 * 只会表现为「在线翻页正常、断网翻页重复/漏条」这种很难复现的 bug。
 * 所以这里把常量、limit 口径、游标串三条都钉住。
 */

describe('语言点投影：客户端与服务端口径一致', () => {
  it('分页大小常量同值', () => {
    expect(CLIENT_DEFAULT).toBe(SERVER_DEFAULT)
    expect(CLIENT_MAX).toBe(SERVER_MAX)
  })

  it('limit 归一结果逐个相同（含坏值 / 0 / 负数 / 超上限）', () => {
    const cases: (string | number | null)[] = [null, '', 'abc', '0', '-3', '1', '20', '200', '500', '99999']
    for (const raw of cases) {
      expect(clientParseLimit(raw), `raw=${String(raw)}`).toBe(serverParseLimit(raw == null ? null : String(raw)))
    }
  })
})

describe('语言点投影：游标串两端完全一致', () => {
  it('客户端编的游标服务端能解出同样的排序键', () => {
    const c = { at: '2026-09-01T00:00:00.000Z', title: '中文标题 · 带换行\n第二行', id: 'saved:1' }
    const encoded = encodeMetaCursor(c)
    expect(decodeCursor(encoded)).toEqual(c)
  })

  it('服务端编的游标客户端能解出同样的排序键', () => {
    const c = { at: '2026-09-01T00:00:00.000Z', title: 'A / B + C = D', id: 'x:2' }
    const server = encodeCursor(c)
    // 客户端解的是同一套 base64url(JSON([at,title,id]))
    const bin = atob(server.replace(/-/g, '+').replace(/_/g, '/'))
    const parsed: unknown = JSON.parse(bin)
    expect(parsed).toEqual([c.at, c.title, c.id])
  })

  it('客户端翻页产出的 nextCursor 就是服务端那种串（可直接回传）', () => {
    const rows = digestRows([
      {
        id: 'saved:1',
        title: 'Title',
        text: '',
        paragraphs: [],
        sentences: [
          {
            id: 's1',
            paraId: 'p1',
            text: 'T.',
            audio: null,
            translation: null,
            grammarNote: null,
            collocations: [],
            vocab: [],
            tags: [],
            languages: [{ structure: '结构', at: '2026-10-01T00:00:00.000Z' }],
          },
        ],
        sourceKey: null,
        createdAt: '2026-09-01T00:00:00.000Z',
        updatedAt: '2026-09-01T00:00:00.000Z',
      } as unknown as SavedArticle,
      {
        id: 'saved:2',
        title: 'Title 2',
        text: '',
        paragraphs: [],
        sentences: [
          {
            id: 's1',
            paraId: 'p1',
            text: 'U.',
            audio: null,
            translation: null,
            grammarNote: null,
            collocations: [],
            vocab: [],
            tags: [],
            languages: [{ structure: '结构2', at: '2026-10-01T00:00:00.000Z' }],
          },
        ],
        sourceKey: null,
        createdAt: '2026-09-02T00:00:00.000Z',
        updatedAt: '2026-09-02T00:00:00.000Z',
      } as unknown as SavedArticle,
    ])
    const page = pageDigest(rows, { limit: 1 })
    expect(page.hasMore).toBe(true)
    // 服务端拿这个串能解成 `{ at, title, id }`
    expect(decodeCursor(page.nextCursor)).toEqual({ at: '2026-09-01T00:00:00.000Z', title: 'Title', id: 'saved:1' })
  })
})
