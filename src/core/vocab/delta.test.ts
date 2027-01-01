import { describe, expect, it } from 'vitest'
import type { ArticleVocabEntry, VocabItem, VocabLibrary, VocabTombstone } from '../../types/document'
import { vocabItem } from '../testFixtures'
import {
  applyVocabDelta,
  countVocabDeltaChanges,
  diffVocabLibraries,
  shouldSendVocabDelta,
  VOCAB_DELTA_MAX_ITEMS,
} from './delta'

const item = (id: string, meaning = '义'): VocabItem =>
  vocabItem({
    id,
    word: id,
    lemma: id,
    meaning,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  })

const entry = (articleId: string, lemma: string): ArticleVocabEntry => ({
  articleId,
  lemma,
  origin: 'manual',
  addedAt: '2026-01-01T00:00:00.000Z',
})

const tomb = (key: string): VocabTombstone => ({
  kind: 'item',
  key: `item:${key}`,
  at: '2026-01-01T00:00:00.000Z',
  lemma: key,
})

const base = (): VocabLibrary => ({
  schemaVersion: 4,
  items: [item('alpha'), item('beta'), item('gamma')],
  articleEntries: [entry('a1', 'alpha'), entry('a2', 'beta')],
  sentenceTexts: { 'a1\0s1': 'Alpha one', 'a2\0s1': 'Beta one' },
  tombstones: [tomb('old')],
})

describe('diffVocabLibraries / applyVocabDelta', () => {
  it('只发送变化条目，保留顺序；回放 delta 得到完全一致的新词库', () => {
    const prev = base()
    const next: VocabLibrary = {
      ...prev,
      items: [
        prev.items[0] as VocabItem,
        { ...(prev.items[1] as VocabItem), meaning: '乙改', updatedAt: '2026-12-25T00:00:00.000Z' },
        prev.items[2] as VocabItem,
        item('delta'),
      ],
      articleEntries: [
        prev.articleEntries?.[0] as ArticleVocabEntry,
        entry('a3', 'delta'),
      ],
      sentenceTexts: { 'a1\0s1': 'Alpha updated', 'a3\0s1': 'Delta one' },
      tombstones: [prev.tombstones?.[0] as VocabTombstone, tomb('beta')],
    }
    const delta = diffVocabLibraries(prev, next)
    expect(delta).not.toBeNull()
    if (!delta) return
    expect(delta.removes).toEqual([])
    expect(delta.upserts.map((it) => it.id)).toEqual(['beta', 'delta'])
    expect(delta.articleEntries?.map((e) => `${e.articleId}:${e.lemma}`)).toEqual(['a3:delta'])
    expect(delta.removeArticleEntries).toEqual([{ articleId: 'a2', lemma: 'beta' }])
    expect(delta.sentenceTexts).toEqual({ 'a1\0s1': 'Alpha updated', 'a3\0s1': 'Delta one' })
    expect(delta.removeSentenceTexts).toEqual(['a2\0s1'])
    expect(delta.tombstones?.map((t) => t.key)).toEqual(['item:beta'])
    expect(countVocabDeltaChanges(delta)).toBe(2 + 1 + 1 + 2 + 1 + 1)
    expect(applyVocabDelta(prev, delta)).toEqual(next)
  })

  it('删除中间词条 / 新增词条按末尾追加对位，apply 后顺序一致', () => {
    const prev = base()
    const next: VocabLibrary = {
      ...prev,
      items: [prev.items[0] as VocabItem, prev.items[2] as VocabItem, item('new1'), item('new2')],
    }
    const delta = diffVocabLibraries(prev, next)
    expect(delta?.removes).toEqual(['beta'])
    expect(delta?.upserts.map((it) => it.id)).toEqual(['new1', 'new2'])
    expect(applyVocabDelta(prev, delta as NonNullable<typeof delta>)).toEqual(next)
  })

  it('顺序变化、presence 变化、未知顶层字段、重复 id 都返回 null（回退整库 PUT）', () => {
    const prev = base()
    expect(diffVocabLibraries(prev, { ...prev, items: [prev.items[1] as VocabItem, prev.items[0] as VocabItem] })).toBeNull()
    const withoutEntries = { ...prev }
    delete withoutEntries.articleEntries
    expect(diffVocabLibraries(prev, withoutEntries)).toBeNull()
    expect(diffVocabLibraries(prev, { ...prev, extra: 1 } as unknown as VocabLibrary)).toBeNull()
    expect(
      diffVocabLibraries(prev, { ...prev, items: [prev.items[0] as VocabItem, { ...(prev.items[0] as VocabItem) }] }),
    ).toBeNull()
    expect(diffVocabLibraries(prev, { ...prev, items: [{ ...(prev.items[0] as VocabItem), id: '' }] })).toBeNull()
  })

  it('改动太大时 shouldSendVocabDelta 返回 false', () => {
    const prev = base()
    const many = Array.from({ length: VOCAB_DELTA_MAX_ITEMS + 1 }, (_, i) => item(`n${i}`))
    const delta = diffVocabLibraries(prev, { ...prev, items: many })
    expect(delta).not.toBeNull()
    expect(shouldSendVocabDelta(delta as NonNullable<typeof delta>, prev.items.length)).toBe(false)
    const small = diffVocabLibraries(prev, {
      ...prev,
      items: [prev.items[0] as VocabItem, prev.items[1] as VocabItem, prev.items[2] as VocabItem, item('one')],
    })
    expect(shouldSendVocabDelta(small as NonNullable<typeof small>, prev.items.length)).toBe(true)
  })

  it('深比较：updatedAt 没变也能识别字段/嵌套数组变化；键顺序按 JSON 语义忽略', () => {
    const prev = base()
    const sameUpdatedAtChanged: VocabLibrary = {
      ...prev,
      items: [
        prev.items[0] as VocabItem,
        { ...(prev.items[1] as VocabItem), meaning: '乙改' },
        prev.items[2] as VocabItem,
      ],
    }
    const d1 = diffVocabLibraries(prev, sameUpdatedAtChanged)
    expect(d1?.upserts.map((it) => it.id)).toEqual(['beta'])

    const alpha = prev.items[0] as VocabItem
    const reorderedKeys = Object.fromEntries(Object.entries(alpha).reverse()) as VocabItem
    const d2 = diffVocabLibraries(prev, {
      ...prev,
      items: [reorderedKeys, prev.items[1] as VocabItem, prev.items[2] as VocabItem],
    })
    expect(d2?.upserts).toEqual([])
  })

  it('diff hints：只深比较提示集合里的保留项，新增项照常 upsert', () => {
    const prev = base()
    const next: VocabLibrary = {
      ...prev,
      items: [
        prev.items[0] as VocabItem,
        { ...(prev.items[1] as VocabItem), meaning: 'β 改' },
        prev.items[2] as VocabItem,
        item('delta'),
      ],
      articleEntries: [
        prev.articleEntries?.[0] as ArticleVocabEntry,
        { ...(prev.articleEntries?.[1] as ArticleVocabEntry), via: 'ai' },
        entry('a3', 'delta'),
      ],
    }
    const delta = diffVocabLibraries(prev, next, {
      changedItemIds: new Set(['beta']),
      changedEntryKeys: new Set(['a2\u0000beta']),
    })
    expect(delta?.upserts.map((it) => it.id)).toEqual(['beta', 'delta'])
    expect(delta?.articleEntries?.map((e) => `${e.articleId}:${e.lemma}`)).toEqual(['a2:beta', 'a3:delta'])
  })

  it('sentenceTexts 同值不重复发；apply 不修改原对象', () => {
    const prev = base()
    const next: VocabLibrary = {
      ...prev,
      sentenceTexts: { ...(prev.sentenceTexts ?? {}), 'a2\0s1': 'Beta one' },
    }
    const delta = diffVocabLibraries(prev, next)
    expect(delta?.sentenceTexts).toBeUndefined()
    expect(delta?.removeSentenceTexts).toBeUndefined()
    const withNew: VocabLibrary = {
      ...prev,
      sentenceTexts: { ...(prev.sentenceTexts ?? {}), 'a9\0s1': 'New' },
    }
    const d2 = diffVocabLibraries(prev, withNew)
    const applied = applyVocabDelta(prev, d2 as NonNullable<typeof d2>)
    expect(applied).toEqual(withNew)
    expect(prev.sentenceTexts).toEqual({ 'a1\0s1': 'Alpha one', 'a2\0s1': 'Beta one' })
  })
})
