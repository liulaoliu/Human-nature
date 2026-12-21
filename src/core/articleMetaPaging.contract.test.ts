import { describe, expect, it } from 'vitest'
import { decodeMetaCursor, encodeMetaCursor, normalizeBook, normalizeQuery, META_QUERY_MAX } from './articleMetaPaging'
import { META_PAGE_LIMIT_DEFAULT, META_PAGE_LIMIT_MAX } from './articleMetaPaging'
import {
  decodeCursor,
  encodeCursor,
  META_PAGE_LIMIT_DEFAULT as SERVER_DEFAULT,
  META_PAGE_LIMIT_MAX as SERVER_MAX,
  META_QUERY_MAX as SERVER_QUERY_MAX,
  parseQuery,
} from '../../server/articlePaging.ts'

/**
 * 目录分页的**契约测试**：客户端游标与服务端游标必须是同一种串。
 *
 * 为什么必须钉死：`/articles/meta` 的 `nextCursor` 由服务端 `Buffer...base64url` 生成，
 * 而离线时 `pageMeta()` 自己生成一份。如果两边的 base64 变体 / JSON 形状 / 字段顺序
 * 有任何差别，用户「在线翻到第 3 页 → 断网 → 点下一页」就会跳条或重复，
 * 而且**在线时完全看不出来**（在线永远走服务端那份）。
 *
 * 放在 `src/core/` 而不是 `server/`：这个断言天生要同时 import 两侧，
 * 而服务端 tsconfig（NodeNext + 只有 ES2022）吃不下 `src/` 的模块；
 * `server/articlePaging.ts` 除了 `Buffer` 没有别的依赖，拉进来不会污染依赖方向。
 */
describe('目录分页：客户端与服务端同源', () => {
  const cases = [
    { at: '2026-09-01T00:00:00.000Z', title: 'A|B', id: 'saved:1' },
    { at: '2026-10-01T00:00:00.000Z', title: '中文标题\n换行', id: 'saved:2' },
    { at: '2026-11-01T00:00:00.000Z', title: '', id: 'x' },
    { at: '', title: 'T', id: 'y' },
  ]

  it('同一排序键编出来的游标串完全一致', () => {
    for (const c of cases) {
      expect(encodeMetaCursor(c)).toBe(encodeCursor(c))
    }
  })

  it('对方编的游标，自己也能解回来', () => {
    for (const c of cases) {
      expect(decodeMetaCursor(encodeCursor(c))).toEqual(c)
      expect(decodeCursor(encodeMetaCursor(c))).toEqual(c)
    }
  })

  it('分页条数的默认值与上限一致', () => {
    expect(META_PAGE_LIMIT_DEFAULT).toBe(SERVER_DEFAULT)
    expect(META_PAGE_LIMIT_MAX).toBe(SERVER_MAX)
  })

  it('书名为空 / 纯空白都算「没归书」', () => {
    for (const raw of ['', '   ', '\t\n', null, undefined]) {
      expect(normalizeBook(raw)).toBe('')
    }
    expect(normalizeBook(' Book A ')).toBe('Book A')
  })

  it('搜索词归一两边同口径（trim + 同一个长度上限）', () => {
    expect(META_QUERY_MAX).toBe(SERVER_QUERY_MAX)
    for (const raw of ['', '   ', null, undefined, '  green  ', 'x'.repeat(500)]) {
      expect(normalizeQuery(raw)).toBe(parseQuery(raw))
    }
  })
})
