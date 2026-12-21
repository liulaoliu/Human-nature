import { describe, expect, it } from 'vitest'
import {
  decodeCursor,
  encodeCursor,
  likePattern,
  META_PAGE_LIMIT_DEFAULT,
  META_PAGE_LIMIT_MAX,
  parseBook,
  parseLimit,
  parseQuery,
} from './articlePaging.ts'

describe('游标编解码', () => {
  it('编码后原样解回来（标题含中文 / 竖线 / 换行也不丢）', () => {
    const c = { at: '2026-09-05T00:00:00.000Z', title: '中|文 标题\n第二行', id: 'saved:te:2026-09-05:001' }
    expect(decodeCursor(encodeCursor(c))).toEqual(c)
  })

  it('游标只含 base64url 字符（放进 query string 不用转义）', () => {
    const s = encodeCursor({ at: '2026-01-01', title: 'A B/C?D', id: 'x' })
    expect(s).toMatch(/^[A-Za-z0-9_-]+$/)
  })

  it('null / 空串 = 从头开始', () => {
    expect(decodeCursor(null)).toBeNull()
    expect(decodeCursor(undefined)).toBeNull()
    expect(decodeCursor('')).toBeNull()
  })

  it('坏游标抛错（不能静默当第一页，否则用户以为翻页了其实又看一遍开头）', () => {
    expect(() => decodeCursor('不是base64')).toThrow(/游标无效/)
    expect(() => decodeCursor(Buffer.from('{"a":1}').toString('base64url'))).toThrow(/游标无效/)
    expect(() => decodeCursor(Buffer.from('[1,2,3]').toString('base64url'))).toThrow(/游标无效/)
    expect(() => decodeCursor(Buffer.from('["a","b",""]').toString('base64url'))).toThrow(/游标无效/)
  })
})

describe('parseLimit', () => {
  it('正常值原样返回，小数向下取整', () => {
    expect(parseLimit('50')).toBe(50)
    expect(parseLimit('50.9')).toBe(50)
  })

  it('缺省 / 坏值回默认（条数是显示偏好，不值得 400）', () => {
    expect(parseLimit(null)).toBe(META_PAGE_LIMIT_DEFAULT)
    expect(parseLimit(undefined)).toBe(META_PAGE_LIMIT_DEFAULT)
    expect(parseLimit('')).toBe(META_PAGE_LIMIT_DEFAULT)
    expect(parseLimit('abc')).toBe(META_PAGE_LIMIT_DEFAULT)
    expect(parseLimit('0')).toBe(META_PAGE_LIMIT_DEFAULT)
    expect(parseLimit('-5')).toBe(META_PAGE_LIMIT_DEFAULT)
  })

  it('超过上限夹到上限（否则一个请求又把整库拉走）', () => {
    expect(parseLimit('999999')).toBe(META_PAGE_LIMIT_MAX)
  })
})

describe('parseBook', () => {
  it('三种语义分清：不存在 = 全部，空串 = 单篇，有值 = 那本书', () => {
    expect(parseBook(null)).toBeUndefined()
    expect(parseBook(undefined)).toBeUndefined()
    expect(parseBook('')).toBe('')
    expect(parseBook('TE-2026-09-05')).toBe('TE-2026-09-05')
  })
})

describe('parseQuery / likePattern（标题搜索）', () => {
  it('缺省 / 空串 / 纯空白都算不搜', () => {
    expect(parseQuery(null)).toBe('')
    expect(parseQuery(undefined)).toBe('')
    expect(parseQuery('')).toBe('')
    expect(parseQuery('   ')).toBe('')
  })

  it('去掉首尾空白，超长截断（这是标题搜索，不是正文检索）', () => {
    expect(parseQuery('  green boom  ')).toBe('green boom')
    expect(parseQuery('x'.repeat(500))).toHaveLength(80)
  })

  it('通配符必须转义，否则搜 100% 会把整库搜出来', () => {
    expect(likePattern('100%')).toBe('%100\\%%')
    expect(likePattern('a_b')).toBe('%a\\_b%')
    expect(likePattern('c\\d')).toBe('%c\\\\d%')
  })

  it('普通词包成两侧通配', () => {
    expect(likePattern('leaders')).toBe('%leaders%')
  })
})
