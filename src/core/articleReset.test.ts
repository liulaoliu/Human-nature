import { describe, expect, it } from 'vitest'
import { defaultReviewState, type SavedArticle, type VocabLibrary } from '../types/document'
import { emptyLearning, type LearningData } from './learning'
import { sentenceFixture, vocabItem } from './testFixtures'
import {
  stripArticleFromLearning,
  stripArticleFromLibrary,
  stripArticleToBody,
} from './articleReset'

const NOW = '2026-12-29T05:00:00.000Z'

const article = (over: Partial<SavedArticle> = {}): SavedArticle => ({
  id: 'saved:A',
  title: 'A 篇',
  book: 'economist20261212',
  sourceKey: null,
  origin: 'epub',
  text: 'Hello run. Run there.',
  paragraphs: [{ id: 'p01', sentenceIds: ['s001', 's002'] }],
  sentences: [
    sentenceFixture('s001', 'Hello run.', {
      translation: '你好 run。',
      grammarNote: '语法',
      collocations: ['run out'],
      vocab: ['run'],
      tags: ['long_sentence'],
      languages: [{ structure: '主干', grammar: '定语从句', phrases: ['run out'], source: 'ai' }],
      reviewState: { ease: 2.1, due: '2026-12-30T00:00:00.000Z', interval: 4, repetitions: 2 },
    }),
    sentenceFixture('s002', 'Run there.', { audio: { start: 1, end: 2 } }),
  ],
  golden: {
    version: 1,
    source: 'ai',
    outline: [],
    sentences: [],
    selected: ['s001'],
  },
  createdAt: '2026-12-16T12:00:00.000Z',
  updatedAt: '2026-12-29T02:00:00.000Z',
  ...over,
})

describe('stripArticleToBody：只保留正文', () => {
  it('清掉翻译 / 语法 / 语言点 / 搭配 / 标签 / 金句，句子复习状态归零', () => {
    const out = stripArticleToBody(article(), NOW)
    expect(out).toMatchObject({
      id: 'saved:A',
      title: 'A 篇',
      book: 'economist20261212',
      sourceKey: null,
      origin: 'epub',
      text: 'Hello run. Run there.',
      paragraphs: [{ id: 'p01', sentenceIds: ['s001', 's002'] }],
      createdAt: '2026-12-16T12:00:00.000Z',
      updatedAt: NOW,
    })
    expect(out.golden).toBeUndefined()
    expect(out.sentences[0]).toEqual({
      id: 's001',
      paraId: 'p01',
      text: 'Hello run.',
      audio: null,
      translation: null,
      grammarNote: null,
      collocations: [],
      vocab: [],
      tags: [],
      reviewState: defaultReviewState(),
    })
    expect(out.sentences[1]?.audio).toEqual({ start: 1, end: 2 })
    expect(out.sentences[0]).not.toHaveProperty('languages')
    expect(out.sentences[0]).not.toHaveProperty('language')
  })

  it('无 createdAt / origin 时不补造字段', () => {
    const base = article({ createdAt: undefined, origin: undefined })
    const out = stripArticleToBody(base, NOW)
    expect(out).not.toHaveProperty('createdAt')
    expect(out).not.toHaveProperty('origin')
  })
})

describe('stripArticleFromLibrary：清掉词库里关于这一篇的数据', () => {
  const run = vocabItem({
    id: 'vocab:run',
    word: 'run',
    lemma: 'run',
    source: { articleId: 'A 篇', fileName: 'saved:A', sentenceId: 's001', sentenceText: '' },
    contexts: [
      { articleId: 'A 篇', fileName: 'saved:A', sentenceId: 's001', sentenceText: '', at: '2026-12-29T02:00:00.000Z' },
      { articleId: 'B 篇', fileName: 'saved:B', sentenceId: 's009', sentenceText: '', at: '2026-11-01T00:00:00.000Z' },
    ],
    examples: [
      { text: 'Hello run.', articleId: 'A 篇', fileName: 'saved:A', sentenceId: 's001', origin: 'article' },
      { text: 'Run there.', articleId: 'B 篇', fileName: 'saved:B', sentenceId: 's009', origin: 'article' },
    ],
  })
  const onlyA = vocabItem({
    id: 'vocab:only-a',
    word: 'only-a',
    lemma: 'only-a',
    source: { articleId: 'A 篇', fileName: 'saved:A', sentenceId: 's002', sentenceText: '' },
    contexts: [
      { articleId: 'A 篇', fileName: 'saved:A', sentenceId: 's002', sentenceText: '', at: '2026-12-29T02:00:00.000Z' },
    ],
    examples: [{ text: 'Run there.', articleId: 'A 篇', fileName: 'saved:A', sentenceId: 's002', origin: 'article' }],
  })
  const other = vocabItem({
    id: 'vocab:other',
    word: 'other',
    lemma: 'other',
    source: { articleId: 'B 篇', fileName: 'saved:B', sentenceId: 's009', sentenceText: '' },
  })
  const manualOnlyEntry = vocabItem({
    id: 'vocab:manual',
    word: 'manual',
    lemma: 'manual',
    source: null,
  })
  const library: VocabLibrary = {
    schemaVersion: 1,
    items: [run, onlyA, other, manualOnlyEntry],
    articleEntries: [
      { articleId: 'saved:A', lemma: 'run', origin: 'auto', addedAt: '2026-12-29T02:00:00.000Z' },
      { articleId: 'saved:A', lemma: 'only-a', origin: 'auto', addedAt: '2026-12-29T02:00:00.000Z' },
      { articleId: 'saved:A', lemma: 'manual', origin: 'manual', addedAt: '2026-12-29T02:00:00.000Z' },
      { articleId: 'saved:B', lemma: 'other', origin: 'auto', addedAt: '2026-11-01T00:00:00.000Z' },
    ],
    sentenceTexts: {
      'A 篇\u0000s001': 'Hello run.',
      'A 篇\u0000s002': 'Run there.',
      'saved:A\u0000s002': 'Run there.',
      'B 篇\u0000s009': 'Run there.',
    },
  }

  it('删按篇收录 / 引用 / 仅属于本篇的词条 / 句子原文，共享词条只去掉这一篇', () => {
    const res = stripArticleFromLibrary(library, article(), NOW)
    expect(res.removedItemIds).toEqual(['vocab:only-a'])
    expect(res.removedEntryCount).toBe(3)
    expect(res.removedSentenceTextCount).toBe(3)

    expect(res.library.articleEntries?.map((e) => `${e.articleId}:${e.lemma}`)).toEqual(['saved:B:other'])
    expect(res.library.items.map((it) => it.id)).toEqual(['vocab:run', 'vocab:other', 'vocab:manual'])

    const shared = res.library.items.find((it) => it.id === 'vocab:run')!
    expect(shared.source).toEqual({
      articleId: 'B 篇',
      fileName: 'saved:B',
      sentenceId: 's009',
      sentenceText: '',
    })
    expect(shared.contexts?.map((c) => c.fileName)).toEqual(['saved:B'])
    expect(shared.examples?.map((e) => e.fileName)).toEqual(['saved:B'])
    expect(shared.updatedAt).toBe(NOW)

    // 只有按篇收录、没有来源引用的全库词条保留
    expect(res.library.items.find((it) => it.id === 'vocab:manual')).toEqual(manualOnlyEntry)
    // 别的篇原样保留
    expect(res.library.items.find((it) => it.id === 'vocab:other')).toEqual(other)
    expect(res.library.sentenceTexts).toEqual({ 'B 篇\u0000s009': 'Run there.' })
  })

  it('写入墓碑，旧备份 / 旧镜像合并不会复活', () => {
    const res = stripArticleFromLibrary(library, article(), NOW)
    const keys = (res.library.tombstones ?? []).map((t) => t.key)
    expect(keys).toContain('article:saved:A\u0000run')
    expect(keys).toContain('article:saved:A\u0000only-a')
    expect(keys).toContain('article:saved:A\u0000manual')
    expect(keys).toContain('item:vocab:only-a')
  })

  it('不修改入参；幂等（再清一次没有新变化）', () => {
    const before = JSON.stringify(library)
    const first = stripArticleFromLibrary(library, article(), NOW)
    expect(JSON.stringify(library)).toBe(before)

    const second = stripArticleFromLibrary(first.library, article(), NOW)
    expect(second.removedItemIds).toEqual([])
    expect(second.removedEntryCount).toBe(0)
    expect(second.removedSentenceTextCount).toBe(0)
    expect(second.library).toEqual(first.library)
  })
})

describe('stripArticleFromLearning：清掉这一篇的学习记录', () => {
  const data: LearningData = {
    ...emptyLearning(),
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
      { articleId: 'saved:A', day: '2026-12-29', title: 'A 篇', at: '2026-12-29T04:00:00.000Z' },
      { articleId: 'saved:B', day: '2026-12-28', title: 'B 篇', at: '2026-12-28T04:00:00.000Z' },
    ],
    writingHistory: [
      { at: '2026-12-29T03:00:00.000Z', articleId: 'saved:A', model: 'm', text: 'a', feedback: {} as never },
      { at: '2026-12-28T03:00:00.000Z', articleId: 'saved:B', model: 'm', text: 'b', feedback: {} as never },
    ],
    backTranslations: [
      {
        id: 'bt-a', at: '2026-12-29T03:00:00.000Z', articleId: 'saved:A', sentenceId: 's001',
        sourceZh: 'a', answer: 'a', reference: 'a', feedback: {} as never, closeness: { exact: true, ratio: 1 },
      },
      {
        id: 'bt-b', at: '2026-12-28T03:00:00.000Z', articleId: 'saved:B', sentenceId: 's001',
        sourceZh: 'b', answer: 'b', reference: 'b', feedback: {} as never, closeness: { exact: true, ratio: 1 },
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
        streak: 1, lastAt: '2026-12-29T03:00:00.000Z', dueAt: '2026-12-30T03:00:00.000Z', lastArticleId: 'saved:A',
      },
    ],
  }

  it('按篇归属删掉练习 / 错题 / 读完 / 写作 / 回译 / 复述 / 略读 / 题型 / 答题 / 金句 / 错因；别的篇保留', () => {
    const out = stripArticleFromLearning(data, article(), { removedItemIds: ['vocab:only-a'] })
    expect(out.practice.map((r) => r.articleId)).toEqual(['saved:B'])
    expect(out.mistakes.map((m) => m.id)).toEqual(['listen:b'])
    expect(out.readDone.map((r) => r.articleId)).toEqual(['saved:B'])
    expect(out.writingHistory.map((r) => r.articleId)).toEqual(['saved:B'])
    expect(out.backTranslations.map((r) => r.id)).toEqual(['bt-b'])
    expect(out.retells.map((r) => r.articleId)).toEqual(['saved:B'])
    expect(out.skimmed).toEqual(['saved:B'])
    expect(Object.keys(out.kindStats)).toEqual(['saved:B'])
    expect(out.answerEvents.map((e) => e.articleId)).toEqual(['saved:B'])
    expect(out.goldenDrills.map((r) => r.articleId)).toEqual(['saved:B'])
    expect(out.writingErrorProgress.map((r) => r.articleId)).toEqual(['saved:B'])
  })

  it('每日学词去掉被删除的词条；全删空的那天整条去掉；别的词和天保留', () => {
    const out = stripArticleFromLearning(data, article(), { removedItemIds: ['vocab:only-a'] })
    expect(out.studiedDays).toEqual([
      { day: '2026-12-29', ids: ['vocab:run'] },
      { day: '2026-12-28', ids: ['vocab:only-b'] },
    ])
    const empty = stripArticleFromLearning(data, article(), { removedItemIds: ['vocab:only-a', 'vocab:run'] })
    expect(empty.studiedDays).toEqual([{ day: '2026-12-28', ids: ['vocab:only-b'] }])
  })

  it('被删词条对应的奶牛工棚目标块进度也清掉；共享词条进度保留', () => {
    const out = stripArticleFromLearning(data, article(), { removedItemIds: ['vocab:only-a'] })
    expect(out.productionProgress.map((r) => r.key)).toEqual(['k-run'])
  })

  it('全局统计与无关 section 保持原引用，不制造假变更', () => {
    const out = stripArticleFromLearning(data, article(), { removedItemIds: [] })
    expect(out.activity).toBe(data.activity)
    expect(out.studyDays).toBe(data.studyDays)
    expect(out.sessions).toBe(data.sessions)
  })
})
