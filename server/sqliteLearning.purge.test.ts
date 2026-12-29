import { createRequire } from 'node:module'
import type { DatabaseSync as SqliteDatabase } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { loadLearning, writeLearning } from './sqliteLearning.ts'
import { purgeArticleLearning } from './sqliteLearningPurge.ts'
import { ensureSchema } from './sqliteStore.ts'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as {
  DatabaseSync: new (path: string) => SqliteDatabase
}

function freshDb(): SqliteDatabase {
  const db = new DatabaseSync(':memory:')
  ensureSchema(db)
  return db
}

const data = {
  practice: [
    { at: '2026-12-29T03:00:00.000Z', kind: 'quiz', total: 5, correct: 4, articleId: 'saved:A' },
    { at: '2026-12-28T03:00:00.000Z', kind: 'quiz', total: 5, correct: 3, articleId: 'saved:B' },
  ],
  mistakes: [
    { id: 'listen:a', kind: 'listen', at: '2026-12-29T03:00:00.000Z', count: 1, label: 'a', articleId: 'saved:A' },
    { id: 'vocab:only-a', kind: 'vocab', at: '2026-12-29T03:00:00.000Z', count: 1, label: 'only-a', itemId: 'vocab:only-a' },
    { id: 'listen:b', kind: 'listen', at: '2026-12-28T03:00:00.000Z', count: 1, label: 'b', articleId: 'saved:B' },
  ],
  readDone: [
    { articleId: 'saved:A', day: '2026-12-29', title: 'A', at: '2026-12-29T04:00:00.000Z' },
    { articleId: 'saved:B', day: '2026-12-28', title: 'B', at: '2026-12-28T04:00:00.000Z' },
  ],
  writingHistory: [
    { at: '2026-12-29T03:00:00.000Z', articleId: 'saved:A', model: 'm', text: 'a', feedback: {} },
    { at: '2026-12-28T03:00:00.000Z', articleId: 'saved:B', model: 'm', text: 'b', feedback: {} },
  ],
  backTranslations: [
    {
      id: 'bt-a', at: '2026-12-29T03:00:00.000Z', articleId: 'saved:A', sentenceId: 's001',
      sourceZh: 'a', answer: 'a', reference: 'a', feedback: {}, closeness: { exact: true, ratio: 1 },
    },
    {
      id: 'bt-b', at: '2026-12-28T03:00:00.000Z', articleId: 'saved:B', sentenceId: 's001',
      sourceZh: 'b', answer: 'b', reference: 'b', feedback: {}, closeness: { exact: true, ratio: 1 },
    },
  ],
  retells: [
    { at: '2026-12-29T03:00:00.000Z', articleId: 'saved:A', text: 'a', words: 1 },
    { at: '2026-12-28T03:00:00.000Z', articleId: 'saved:B', text: 'b', words: 1 },
  ],
  studiedDays: [
    { day: '2026-12-29', ids: ['vocab:only-a', 'vocab:run'] },
    { day: '2026-12-28', ids: ['vocab:only-b'] },
  ],
  skimmed: ['saved:A', 'saved:B'],
  kindStats: {
    'saved:A': { cloze: { total: 5, correct: 4 } },
    'saved:B': { cloze: { total: 5, correct: 3 } },
  },
  answerEvents: [
    { at: '2026-12-29T03:00:00.000Z', day: '2026-12-29', articleId: 'saved:A', source: 'quiz', kind: 'cloze', cat: 'vocab', correct: true },
    { at: '2026-12-28T03:00:00.000Z', day: '2026-12-28', articleId: 'saved:B', source: 'quiz', kind: 'cloze', cat: 'vocab', correct: false },
  ],
  goldenDrills: [
    { id: 'saved:A|s001|k', articleId: 'saved:A', sentenceId: 's001', drillKey: 'k', at: '2026-12-29T03:00:00.000Z', mastered: false },
    { id: 'saved:B|s001|k', articleId: 'saved:B', sentenceId: 's001', drillKey: 'k', at: '2026-12-28T03:00:00.000Z', mastered: false },
  ],
  writingErrorProgress: [
    {
      id: 'errfix:a', rule: 'grammar-other', key: 'a', articleId: 'saved:A', original: 'a', suggestion: 'b',
      status: 'active', streak: 0, reviews: 0, createdAt: '2026-12-29T03:00:00.000Z', updatedAt: '2026-12-29T03:00:00.000Z',
    },
    {
      id: 'errfix:b', rule: 'grammar-other', key: 'b', articleId: 'saved:B', original: 'a', suggestion: 'b',
      status: 'active', streak: 0, reviews: 0, createdAt: '2026-12-28T03:00:00.000Z', updatedAt: '2026-12-28T03:00:00.000Z',
    },
  ],
  productionProgress: [
    {
      key: 'k-a', itemId: 'vocab:only-a', kind: 'word', text: 'only-a', meaning: 'x', attempts: 1, hits: 0, misses: 1,
      streak: 0, lastAt: '2026-12-29T03:00:00.000Z', dueAt: '2026-12-30T03:00:00.000Z',
    },
    {
      key: 'k-run', itemId: 'vocab:run', kind: 'word', text: 'run', meaning: 'x', attempts: 1, hits: 1, misses: 0,
      streak: 1, lastAt: '2026-12-29T03:00:00.000Z', dueAt: '2026-12-30T03:00:00.000Z',
    },
  ],
}

describe('purgeArticleLearning：真正删库里的这一篇学习记录', () => {
  it('append-only 表（答题事件 / 回译 / 金句进度 / 错因）也能按篇删掉，别的篇不动', () => {
    const db = freshDb()
    writeLearning(db, data)

    const removed = purgeArticleLearning(db, {
      articleIds: ['saved:A', 'A 篇'],
      itemIds: ['vocab:only-a'],
    })
    expect(removed).toBeGreaterThan(0)

    const out = loadLearning(db)
    expect(out.practice.map((r) => r.articleId)).toEqual(['saved:B'])
    expect(out.mistakes.map((r) => r.id)).toEqual(['listen:b'])
    expect(out.readDone.map((r) => r.articleId)).toEqual(['saved:B'])
    expect(out.writingHistory.map((r) => r.articleId)).toEqual(['saved:B'])
    expect(out.backTranslations.map((r) => r.id)).toEqual(['bt-b'])
    expect(out.retells.map((r) => r.articleId)).toEqual(['saved:B'])
    expect(out.skimmed).toEqual(['saved:B'])
    expect(Object.keys(out.kindStats)).toEqual(['saved:B'])
    expect(out.answerEvents.map((e) => e.articleId)).toEqual(['saved:B'])
    expect(out.goldenDrills.map((r) => r.articleId)).toEqual(['saved:B'])
    expect(out.writingErrorProgress.map((r) => r.articleId)).toEqual(['saved:B'])
    expect(out.productionProgress.map((r) => r.key)).toEqual(['k-run'])
  })

  it('每日学词按词条 id 删，只删指定 id，不删别的词', () => {
    const db = freshDb()
    writeLearning(db, data)
    purgeArticleLearning(db, { articleIds: [], itemIds: ['vocab:only-a'] })
    const out = loadLearning(db)
    expect(out.studiedDays).toEqual([
      { day: '2026-12-28', ids: ['vocab:only-b'] },
      { day: '2026-12-29', ids: ['vocab:run'] },
    ])
  })

  it('空 / 非法参数不误删，缺 id 时报错', () => {
    const db = freshDb()
    writeLearning(db, data)
    expect(purgeArticleLearning(db, { articleIds: [], itemIds: [] })).toBe(0)
    expect(loadLearning(db).practice).toHaveLength(2)
    expect(() => purgeArticleLearning(db, { articleIds: 'saved:A' })).toThrow(/数组/)
    db.close()
  })
})
