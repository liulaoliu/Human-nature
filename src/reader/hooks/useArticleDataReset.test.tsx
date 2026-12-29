// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { LearningData } from '../../core/learning'
import type { ArticleRepoPort, SavedArticle } from '../../core/ports'
import type { VocabLibrary } from '../../types/document'
import { sentenceFixture, vocabItem } from '../../core/testFixtures'
import { installFakeStorage } from '../testStorage'
import { useArticleDataReset, type UseArticleDataResetParams } from './useArticleDataReset'

const NOW = new Date('2026-12-29T05:00:00.000Z')

function article(over: Partial<SavedArticle> = {}): SavedArticle {
  return {
    id: 'saved:A',
    title: 'A 篇',
    sourceKey: null,
    text: 'Hello run.',
    paragraphs: [{ id: 'p01', sentenceIds: ['s001'] }],
    sentences: [
      sentenceFixture('s001', 'Hello run.', {
        translation: '你好',
        languages: [{ grammar: '语法', source: 'ai' }],
      }),
    ],
    golden: { version: 1, source: 'ai', outline: [], sentences: [], selected: ['s001'] },
    createdAt: '2026-12-16T12:00:00.000Z',
    updatedAt: '2026-12-29T02:00:00.000Z',
    ...over,
  }
}

function setup(over: Partial<UseArticleDataResetParams> = {}) {
  const repo = {
    save: vi.fn().mockResolvedValue(undefined),
    list: vi.fn(),
    get: vi.fn(),
    remove: vi.fn(),
  } as unknown as ArticleRepoPort
  const persistNow = vi.fn().mockResolvedValue(undefined)
  const purgeArticle = vi.fn().mockResolvedValue(undefined)
  const flash = vi.fn()
  const setDoc = vi.fn()
  const setSaved = vi.fn()
  const markPersisted = vi.fn()
  const setBatch = vi.fn()
  const setPendingSave = vi.fn()
  const setWritingHistory = vi.fn()
  const learning = {
    practice: [
      { at: '2026-12-29T03:00:00.000Z', kind: 'quiz' as const, total: 5, correct: 4, articleId: 'saved:A' },
      { at: '2026-12-28T03:00:00.000Z', kind: 'quiz' as const, total: 5, correct: 3, articleId: 'saved:B' },
    ],
    mistakes: [],
    readDone: [],
    writingHistory: [
      { at: '2026-12-29T03:00:00.000Z', articleId: 'saved:A', model: 'm', text: 'a', feedback: {} as never },
      { at: '2026-12-28T03:00:00.000Z', articleId: 'saved:B', model: 'm', text: 'b', feedback: {} as never },
    ],
    backTranslations: [],
    retells: [],
    activity: [],
    studyDays: [],
    sessions: [],
    studiedDays: [{ day: '2026-12-29', ids: ['vocab:only', 'vocab:run'] }],
    skimmed: [],
    kindStats: {},
    answerEvents: [],
    goldenDrills: [],
    writingErrorProgress: [],
    productionProgress: [],
  } satisfies LearningData
  const learningSetters = {
    setPractice: vi.fn(),
    setMistakes: vi.fn(),
    setActivity: vi.fn(),
    setStudyDays: vi.fn(),
    setSessions: vi.fn(),
    setStudiedDays: vi.fn(),
    setSkimmed: vi.fn(),
    setKindStats: vi.fn(),
    setAnswerEvents: vi.fn(),
    setGoldenDrills: vi.fn(),
    setWritingErrorProgress: vi.fn(),
    setProductionProgress: vi.fn(),
    setBackTranslations: vi.fn(),
    setRetells: vi.fn(),
    setReadDone: vi.fn(),
    setReadGoal: vi.fn(),
    setGoalMemo: vi.fn(),
  }
  const library: VocabLibrary = {
    schemaVersion: 1,
    items: [
      vocabItem({
        id: 'vocab:run',
        word: 'run',
        lemma: 'run',
        source: { articleId: 'A 篇', fileName: 'saved:A', sentenceId: 's001', sentenceText: '' },
        contexts: [
          { articleId: 'A 篇', fileName: 'saved:A', sentenceId: 's001', sentenceText: '', at: '2026-12-29T02:00:00.000Z' },
          { articleId: 'B 篇', fileName: 'saved:B', sentenceId: 's009', sentenceText: '', at: '2026-11-01T00:00:00.000Z' },
        ],
      }),
      vocabItem({
        id: 'vocab:only',
        word: 'only',
        lemma: 'only',
        source: { articleId: 'A 篇', fileName: 'saved:A', sentenceId: 's001', sentenceText: '' },
        contexts: [
          { articleId: 'A 篇', fileName: 'saved:A', sentenceId: 's001', sentenceText: '', at: '2026-12-29T02:00:00.000Z' },
        ],
      }),
    ],
    articleEntries: [
      { articleId: 'saved:A', lemma: 'run', origin: 'auto', addedAt: '2026-12-29T02:00:00.000Z' },
      { articleId: 'saved:A', lemma: 'only', origin: 'auto', addedAt: '2026-12-29T02:00:00.000Z' },
    ],
  }
  const params: UseArticleDataResetParams = {
    articles: { current: repo },
    doc: { paragraphs: article().paragraphs, sentences: article().sentences, golden: article().golden },
    setDoc,
    savedId: 'saved:A',
    articleKey: null,
    articleTitle: 'A 篇',
    articleBook: 'economist20261212',
    articleOrigin: 'epub',
    sourceText: 'Hello run.',
    saved: [article()],
    markPersisted,
    setPendingSave,
    setBatch,
    library,
    persistNow,
    learningData: learning,
    learningSetters,
    writingHistory: learning.writingHistory,
    setWritingHistory,
    learningRepoImpl: { purgeArticle },
    flash,
    now: () => NOW,
    ...over,
  }
  const hook = renderHook(() => useArticleDataReset(params))
  return {
    ...hook,
    params,
    repo,
    persistNow,
    purgeArticle,
    flash,
    setDoc,
    setSaved,
    markPersisted,
    setBatch,
    setPendingSave,
    setWritingHistory,
    learningSetters,
    library,
  }
}

let restore: () => void = () => {}
beforeEach(() => {
  restore = installFakeStorage()
})
afterEach(() => {
  restore()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('useArticleDataReset：两步确认与完整清理', () => {
  it('第一次点只进入确认态，不写任何东西', () => {
    const { result, repo, persistNow, purgeArticle } = setup()
    act(() => result.current.askDeleteArticleData())
    expect(result.current.confirmDeleteData).toBe(true)
    expect(repo.save).not.toHaveBeenCalled()
    expect(persistNow).not.toHaveBeenCalled()
    expect(purgeArticle).not.toHaveBeenCalled()
  })

  it('没打开 / 未保存的文章只提示，不进确认态', () => {
    const { result, flash } = setup({ doc: null, savedId: null })
    act(() => result.current.askDeleteArticleData())
    expect(result.current.confirmDeleteData).toBe(false)
    expect(flash).toHaveBeenCalledWith('先打开一篇已保存的文章')
  })

  it('确认后：保存纯正文、清词库、删库学习记录、写回本地状态，只保留正文', async () => {
    const {
      result, repo, persistNow, purgeArticle, flash, setDoc, markPersisted, setBatch,
      setPendingSave, setWritingHistory, learningSetters, library,
    } = setup()
    act(() => result.current.askDeleteArticleData())
    await act(async () => result.current.askDeleteArticleData())
    expect(result.current.confirmDeleteData).toBe(false)

    // 1) 文章只存正文
    expect(repo.save).toHaveBeenCalledTimes(1)
    const saved = vi.mocked(repo.save).mock.calls[0][0]
    expect(saved).toEqual({
      id: 'saved:A',
      title: 'A 篇',
      book: 'economist20261212',
      sourceKey: null,
      origin: 'epub',
      text: 'Hello run.',
      paragraphs: [{ id: 'p01', sentenceIds: ['s001'] }],
      sentences: [
        {
          id: 's001',
          paraId: 'p01',
          text: 'Hello run.',
          audio: null,
          translation: null,
          grammarNote: null,
          collocations: [],
          vocab: [],
          tags: [],
          reviewState: { ease: 2.5, due: null, interval: 0, repetitions: 0 },
        },
      ],
      createdAt: '2026-12-16T12:00:00.000Z',
      updatedAt: NOW.toISOString(),
    })
    expect(saved).not.toHaveProperty('golden')

    // 2) 词库只清这一篇的引用 / 收录 / 独有词条
    expect(persistNow).toHaveBeenCalledTimes(1)
    const nextLib = vi.mocked(persistNow).mock.calls[0]?.[0] as VocabLibrary
    expect(nextLib.items.map((it) => it.id)).toEqual(['vocab:run'])
    expect(nextLib.articleEntries).toEqual([])
    expect(nextLib.items[0]?.contexts?.map((c) => c.fileName)).toEqual(['saved:B'])

    // 3) 服务端学习记录真正删除（含 append-only）
    expect(purgeArticle).toHaveBeenCalledWith({
      articleIds: ['saved:A', 'A 篇'],
      itemIds: ['vocab:only'],
    })

    // 4) 本地学习记录同步过滤；只对有变化的 section 调 setter
    expect(learningSetters.setPractice).toHaveBeenCalledWith([
      { at: '2026-12-28T03:00:00.000Z', kind: 'quiz', total: 5, correct: 3, articleId: 'saved:B' },
    ])
    expect(learningSetters.setStudiedDays).toHaveBeenCalledWith([
      { day: '2026-12-29', ids: ['vocab:run'] },
    ])
    expect(learningSetters.setActivity).not.toHaveBeenCalled()
    expect(setWritingHistory).toHaveBeenCalledWith([
      { at: '2026-12-28T03:00:00.000Z', articleId: 'saved:B', model: 'm', text: 'b', feedback: {} },
    ])

    // 5) 当前界面立即变成纯正文，并把已落盘指纹/目录同步好，清掉待选
    expect(setDoc).toHaveBeenCalledWith({
      paragraphs: saved.paragraphs,
      sentences: saved.sentences,
    })
    expect(markPersisted).toHaveBeenCalledWith(saved)
    expect(setPendingSave).toHaveBeenCalledWith(false)
    expect(setBatch).toHaveBeenCalledWith([])
    expect(flash).toHaveBeenCalledWith('已删除本篇文章数据（只保留正文）')
    // 原始词库没有被就地改动
    expect(library.items).toHaveLength(2)
  })

  it('文章保存失败：不继续清词库 / 学习记录，提示失败', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { result, repo, persistNow, purgeArticle, flash, setDoc, learningSetters } = setup()
    vi.mocked(repo.save).mockRejectedValueOnce(new Error('quota'))
    act(() => result.current.askDeleteArticleData())
    await act(async () => result.current.askDeleteArticleData())
    expect(persistNow).not.toHaveBeenCalled()
    expect(purgeArticle).not.toHaveBeenCalled()
    expect(setDoc).not.toHaveBeenCalled()
    expect(learningSetters.setPractice).not.toHaveBeenCalled()
    expect(flash).toHaveBeenCalledWith('删除本篇文章数据失败：文章保存失败，请稍后重试')
  })

  it('词库 / 服务端学习记录清理失败时仍更新本地界面，但提示未完全落盘', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { result, persistNow, purgeArticle, flash, setDoc, markPersisted } = setup()
    vi.mocked(persistNow).mockRejectedValueOnce(new Error('conflict'))
    vi.mocked(purgeArticle).mockRejectedValueOnce(new Error('offline'))
    act(() => result.current.askDeleteArticleData())
    await act(async () => result.current.askDeleteArticleData())
    expect(setDoc).toHaveBeenCalled()
    expect(markPersisted).toHaveBeenCalled()
    expect(flash.mock.calls[0]?.[0]).toContain('已清理本篇文章数据')
    expect(flash.mock.calls[0]?.[0]).toContain('词库保存失败')
    expect(flash.mock.calls[0]?.[0]).toContain('服务端学习记录未删除')
  })

  it('确认态 3 秒后自动消失', () => {
    vi.useFakeTimers()
    const { result } = setup()
    act(() => result.current.askDeleteArticleData())
    expect(result.current.confirmDeleteData).toBe(true)
    act(() => vi.advanceTimersByTime(3000))
    expect(result.current.confirmDeleteData).toBe(false)
  })
})
