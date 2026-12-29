import { useCallback, useEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from 'react'
import type { ArticleOrigin, VocabLibrary } from '../../types/document'
import type { ArticleRepoPort, LearningRepoPort, SavedArticle } from '../../core/ports'
import type { LearningData } from '../../core/learning'
import type { WritingRecord } from '../../core/writing'
import { stripArticleFromLearning, stripArticleFromLibrary, stripArticleToBody } from '../../core/articleReset'
import { articlePackageAliases } from '../../core/articlePackage'
import { learningRepo } from '../../adapters/learningRepo'
import type { BatchItemLike } from '../batchItem'
import type { ReaderDoc } from './useReaderDoc'
import type { LearningSetters } from './learningDataTypes'

type LearningResetInput = Omit<LearningData, 'writingHistory'> & {
  writingHistory?: LearningData['writingHistory']
}

export interface UseArticleDataResetParams {
  articles: RefObject<ArticleRepoPort | null>
  doc: ReaderDoc | null
  setDoc: Dispatch<SetStateAction<ReaderDoc | null>>
  savedId: string | null
  articleKey: string | null
  articleTitle: string
  articleBook: string
  articleOrigin: ArticleOrigin | undefined
  sourceText: string
  saved: SavedArticle[]
  markPersisted: (article: SavedArticle) => void
  setPendingSave?: (v: boolean) => void
  setBatch: Dispatch<SetStateAction<BatchItemLike[]>>
  library: VocabLibrary
  persistNow: (lib: VocabLibrary) => Promise<void>
  learningData: LearningResetInput
  learningSetters: LearningSetters
  writingHistory: WritingRecord[]
  setWritingHistory: Dispatch<SetStateAction<WritingRecord[]>>
  /** 测试注入；默认全局 SQLite 仓储。 */
  learningRepoImpl?: Pick<LearningRepoPort, 'purgeArticle'>
  flash: (message: string) => void
  now?: () => Date
}

/**
 * 「删除本篇文章数据」：文章只留正文，同时清掉这一篇的 AI 结果、词库归属、
 * 待选清单与学习记录（本地缓存 + SQLite，含 append-only 表）。
 *
 * 两步确认（3 秒内再点才真执行）和删除保存一致；写入顺序：先保存纯正文，
 * 失败就整体中止；词库 / 服务端学习记录失败不静默，提示没完全落盘。
 */
export function useArticleDataReset({
  articles,
  doc,
  setDoc,
  savedId,
  articleKey,
  articleTitle,
  articleBook,
  articleOrigin,
  sourceText,
  saved,
  markPersisted,
  setPendingSave,
  setBatch,
  library,
  persistNow,
  learningData,
  learningSetters,
  writingHistory,
  setWritingHistory,
  learningRepoImpl,
  flash,
  now,
}: UseArticleDataResetParams) {
  const [confirmDeleteData, setConfirmDeleteData] = useState(false)
  const timerRef = useRef<number | null>(null)

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    },
    [],
  )

  const resetArticleData = useCallback(async () => {
    if (!savedId || !doc) return
    const at = (now ? now() : new Date()).toISOString()
    const existing = saved.find((a) => a.id === savedId)
    const current: SavedArticle = {
      id: savedId,
      title: articleTitle || '未命名',
      ...(articleBook ? { book: articleBook } : {}),
      sourceKey: articleKey,
      ...(articleOrigin !== undefined ? { origin: articleOrigin } : {}),
      text: sourceText,
      paragraphs: doc.paragraphs,
      sentences: doc.sentences,
      ...(doc.golden ? { golden: doc.golden } : {}),
      ...(existing?.createdAt ? { createdAt: existing.createdAt } : {}),
      updatedAt: at,
    }
    const body = stripArticleToBody(current, at)
    const libResult = stripArticleFromLibrary(library, body, at)
    const learningInput: LearningData = { ...learningData, writingHistory }
    const nextLearning = stripArticleFromLearning(learningInput, body, {
      removedItemIds: libResult.removedItemIds,
    })

    try {
      await articles.current?.save(body)
    } catch (e) {
      console.warn('[文章] 保存纯正文失败', e)
      flash('删除本篇文章数据失败：文章保存失败，请稍后重试')
      return
    }

    const warnings: string[] = []
    try {
      await persistNow(libResult.library)
    } catch (e) {
      console.warn('[文章] 清理词库数据失败', e)
      warnings.push('词库保存失败')
    }
    try {
      await (learningRepoImpl ?? learningRepo).purgeArticle?.({
        articleIds: articlePackageAliases(body),
        itemIds: libResult.removedItemIds,
      })
    } catch (e) {
      console.warn('[文章] 服务端学习记录清理失败', e)
      warnings.push('服务端学习记录未删除')
    }

    if (nextLearning.practice !== learningInput.practice) learningSetters.setPractice(nextLearning.practice)
    if (nextLearning.mistakes !== learningInput.mistakes) learningSetters.setMistakes(nextLearning.mistakes)
    if (nextLearning.readDone !== learningInput.readDone) learningSetters.setReadDone(nextLearning.readDone)
    if (nextLearning.backTranslations !== learningInput.backTranslations)
      learningSetters.setBackTranslations(nextLearning.backTranslations)
    if (nextLearning.retells !== learningInput.retells) learningSetters.setRetells(nextLearning.retells)
    if (nextLearning.studiedDays !== learningInput.studiedDays) learningSetters.setStudiedDays(nextLearning.studiedDays)
    if (nextLearning.skimmed !== learningInput.skimmed) learningSetters.setSkimmed(nextLearning.skimmed)
    if (nextLearning.kindStats !== learningInput.kindStats) learningSetters.setKindStats(nextLearning.kindStats)
    if (nextLearning.answerEvents !== learningInput.answerEvents)
      learningSetters.setAnswerEvents(nextLearning.answerEvents)
    if (nextLearning.goldenDrills !== learningInput.goldenDrills) learningSetters.setGoldenDrills(nextLearning.goldenDrills)
    if (nextLearning.writingErrorProgress !== learningInput.writingErrorProgress)
      learningSetters.setWritingErrorProgress(nextLearning.writingErrorProgress)
    if (nextLearning.productionProgress !== learningInput.productionProgress)
      learningSetters.setProductionProgress(nextLearning.productionProgress)
    if (nextLearning.writingHistory !== writingHistory) setWritingHistory(nextLearning.writingHistory)

    setDoc({ paragraphs: body.paragraphs, sentences: body.sentences })
    markPersisted(body)
    setPendingSave?.(false)
    setBatch([])
    if (warnings.length > 0) {
      flash(`已清理本篇文章数据，但${warnings.join('、')}，请稍后重试`)
    } else {
      flash('已删除本篇文章数据（只保留正文）')
    }
  }, [
    savedId,
    doc,
    saved,
    articleTitle,
    articleBook,
    articleKey,
    articleOrigin,
    sourceText,
    library,
    learningData,
    writingHistory,
    articles,
    persistNow,
    learningRepoImpl,
    learningSetters,
    setWritingHistory,
    setDoc,
    markPersisted,
    setPendingSave,
    setBatch,
    flash,
    now,
  ])

  const askDeleteArticleData = useCallback(() => {
    if (!savedId || !doc) {
      flash('先打开一篇已保存的文章')
      return
    }
    if (confirmDeleteData) {
      setConfirmDeleteData(false)
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
      timerRef.current = null
      void resetArticleData()
      return
    }
    setConfirmDeleteData(true)
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      setConfirmDeleteData(false)
    }, 3000)
  }, [savedId, doc, confirmDeleteData, flash, resetArticleData])

  return { confirmDeleteData, askDeleteArticleData, resetArticleData }
}
