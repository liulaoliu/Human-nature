import { describe, expect, it } from 'vitest'
import type { SavedArticle } from './ports'
import { applySavedPatch, orderSavedArticles } from './savedList'

const a = (id: string, over: Partial<SavedArticle> = {}): SavedArticle => ({
  id,
  title: id,
  sourceKey: null,
  text: '',
  paragraphs: [],
  sentences: [],
  updatedAt: '2026-10-20T00:00:00.000Z',
  ...over,
})

describe('orderSavedArticles', () => {
  it('按 updatedAt 倒序：刚存过的排最前', () => {
    const out = orderSavedArticles([
      a('old', { updatedAt: '2026-10-01T00:00:00.000Z' }),
      a('new', { updatedAt: '2026-10-03T00:00:00.000Z' }),
      a('mid', { updatedAt: '2026-10-02T00:00:00.000Z' }),
    ])
    expect(out.map((x) => x.id)).toEqual(['new', 'mid', 'old'])
  })

  it('同一时间按标题再按 id，顺序稳定', () => {
    const at = '2026-10-01T00:00:00.000Z'
    const out = orderSavedArticles([
      a('b', { title: 'Beta', updatedAt: at }),
      a('a', { title: 'Alpha', updatedAt: at }),
      a('c', { title: 'Alpha', updatedAt: at }),
    ])
    expect(out.map((x) => x.id)).toEqual(['a', 'c', 'b'])
  })

  it('不改原数组', () => {
    const input = [a('x'), a('y', { updatedAt: '2026-10-19T00:00:00.000Z' })]
    const copy = input.map((x) => x.id)
    orderSavedArticles(input)
    expect(input.map((x) => x.id)).toEqual(copy)
  })
})

describe('applySavedPatch', () => {
  it('存一篇已经存在的：原地替换，并挪到最前', () => {
    const before = [a('x', { updatedAt: '2026-10-02T00:00:00.000Z' }), a('y')]
    const after = applySavedPatch(before, {
      upsert: [a('y', { title: 'Y2', updatedAt: '2026-10-03T00:00:00.000Z' })],
    })
    expect(after.map((x) => x.id)).toEqual(['y', 'x'])
    expect(after[0]?.title).toBe('Y2')
    expect(after).toHaveLength(2)
  })

  it('存一篇新的：加进去（不会重复）', () => {
    const after = applySavedPatch([a('x')], {
      upsert: [a('z', { updatedAt: '2026-10-21T00:00:00.000Z' })],
    })
    expect(after.map((x) => x.id)).toEqual(['z', 'x'])
  })

  it('一次存多篇（EPUB / 多文件导入）：都进列表，按时间排', () => {
    const after = applySavedPatch([a('old', { updatedAt: '2026-10-01T00:00:00.000Z' })], {
      upsert: [
        a('c1', { updatedAt: '2026-10-03T00:00:00.000Z' }),
        a('c2', { updatedAt: '2026-10-04T00:00:00.000Z' }),
      ],
    })
    expect(after.map((x) => x.id)).toEqual(['c2', 'c1', 'old'])
  })

  it('删一篇：只去掉那一条', () => {
    const after = applySavedPatch([a('x'), a('y')], { remove: ['x'] })
    expect(after.map((x) => x.id)).toEqual(['y'])
  })

  it('删不存在的 id：内容不变', () => {
    const after = applySavedPatch([a('x')], { remove: ['nope'] })
    expect(after.map((x) => x.id)).toEqual(['x'])
  })

  it('没给 patch：不产生新数组', () => {
    const before = [a('x')]
    expect(applySavedPatch(before, {})).toBe(before)
  })

  it('同时 upsert 与 remove：先删后存', () => {
    const after = applySavedPatch([a('x'), a('y'), a('z')], {
      remove: ['y'],
      upsert: [a('x', { updatedAt: '2026-10-22T00:00:00.000Z' })],
    })
    expect(after.map((x) => x.id)).toEqual(['x', 'z'])
  })
})
