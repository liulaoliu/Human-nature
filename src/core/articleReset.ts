/**
 * 「删除本篇文章数据」：只保留正文，清掉这一篇的 AI 结果、词库归属与学习记录。
 *
 * 纯函数，不碰存储；SQLite / IndexedDB 的落盘由 hooks 调各自仓储完成。
 * 归属键沿用 `articlePackageAliases`（saved.id / sourceKey / 无 sourceKey 时的标题），
 * 句子引用同时看 `articleId` 与 `fileName`，两端一致才不会漏掉旧数据。
 */
import type { SavedArticle, VocabItem, VocabLibrary } from '../types/document'
import { defaultReviewState, type Sentence } from '../types/document'
import { articlePackageAliases } from './articlePackage'
import type { LearningData } from './learning'
import { addTombstone, articleTombstoneKey, itemTombstoneKey } from './vocab/tombstones'

export interface StripLibraryResult {
  library: VocabLibrary
  /** 只属于这一篇而被整条删除的词条 id（用于同步清理每日学词 / 词条错题 / 目标块进度） */
  removedItemIds: string[]
  removedEntryCount: number
  removedSentenceTextCount: number
}

export interface StripLearningOptions {
  removedItemIds?: Iterable<string>
}

function aliasesOf(article: Pick<SavedArticle, 'id' | 'title' | 'sourceKey'>): Set<string> {
  return new Set(articlePackageAliases(article as SavedArticle))
}

function refBelongs(
  ref: { articleId?: string | null; fileName?: string | null } | null | undefined,
  keys: Set<string>,
): boolean {
  if (!ref) return false
  return (!!ref.articleId && keys.has(ref.articleId)) || (!!ref.fileName && keys.has(ref.fileName))
}

/** 文章 → 只有正文（句子默认态与刚导入时一致），去掉翻译 / 语法 / 语言点 / 金句 / 复习进度。 */
export function stripArticleToBody(article: SavedArticle, now = new Date().toISOString()): SavedArticle {
  const sentences: Sentence[] = article.sentences.map((s) => ({
    id: s.id,
    paraId: s.paraId,
    text: s.text,
    audio: s.audio ?? null,
    translation: null,
    grammarNote: null,
    collocations: [],
    vocab: [],
    tags: [],
    reviewState: defaultReviewState(),
  }))
  return {
    id: article.id,
    title: article.title,
    ...(article.book !== undefined ? { book: article.book } : {}),
    sourceKey: article.sourceKey,
    ...(article.origin !== undefined ? { origin: article.origin } : {}),
    text: article.text,
    paragraphs: article.paragraphs,
    sentences,
    ...(article.createdAt !== undefined ? { createdAt: article.createdAt } : {}),
    updatedAt: now,
  }
}

/**
 * 从词库清掉关于这一篇的数据：
 *   - `articleEntries` 里属于这一篇的收录；
 *   - 词条里指向这一篇的 `source`（回退到剩余语境）/ `contexts` / `examples`；
 *   - 去掉这一篇引用后什么都不剩的词条整条删除，并写墓碑防止旧备份复活；
 *   - 共享的 `sentenceTexts`（这一篇的句子原文）。
 */
export function stripArticleFromLibrary(
  library: VocabLibrary,
  article: Pick<SavedArticle, 'id' | 'title' | 'sourceKey'>,
  now = new Date().toISOString(),
): StripLibraryResult {
  const keys = aliasesOf(article)
  const entries = library.articleEntries ?? []
  const targetEntries = entries.filter((e) => keys.has(e.articleId))
  const entryLemmas = new Set(targetEntries.map((e) => e.lemma))

  const removedItems: VocabItem[] = []
  const items: VocabItem[] = []
  let modified = false

  for (const item of library.items) {
    const sourceHit = refBelongs(item.source, keys)
    const contexts = item.contexts ?? []
    const examples = item.examples ?? []
    const contextsHit = contexts.some((c) => refBelongs(c, keys))
    const examplesHit = examples.some((e) => refBelongs(e, keys))
    const linked = entryLemmas.has(item.lemma) || sourceHit || contextsHit || examplesHit
    if (!linked) {
      items.push(item)
      continue
    }

    const nextContexts = contextsHit ? contexts.filter((c) => !refBelongs(c, keys)) : contexts
    const nextExamples = examplesHit ? examples.filter((e) => !refBelongs(e, keys)) : examples
    let nextSource = item.source
    if (sourceHit) {
      const fallback = nextContexts[0]
      nextSource = fallback
        ? {
            articleId: fallback.articleId,
            fileName: fallback.fileName ?? null,
            sentenceId: fallback.sentenceId ?? null,
            sentenceText: fallback.sentenceText ?? '',
          }
        : null
    }

    const hadArticleData = sourceHit || contextsHit || examplesHit
    if (hadArticleData && !nextSource && nextContexts.length === 0 && nextExamples.length === 0) {
      removedItems.push(item)
      continue
    }
    if (sourceHit || contextsHit || examplesHit) {
      modified = true
      items.push({
        ...item,
        contexts: nextContexts,
        examples: nextExamples,
        source: nextSource,
        updatedAt: now,
      })
    } else {
      items.push(item)
    }
  }

  const nextEntries = entries.filter((e) => !keys.has(e.articleId))
  let sentenceTexts = library.sentenceTexts
  let removedSentenceTextCount = 0
  if (sentenceTexts) {
    const kept: Record<string, string> = {}
    for (const [key, value] of Object.entries(sentenceTexts)) {
      if (keys.has(key.split('\u0000')[0] ?? '')) {
        removedSentenceTextCount++
        continue
      }
      kept[key] = value
    }
    if (removedSentenceTextCount) sentenceTexts = kept
  }

  const itemsChanged = modified || removedItems.length > 0
  const entriesChanged = targetEntries.length > 0
  const textsChanged = removedSentenceTextCount > 0
  if (!itemsChanged && !entriesChanged && !textsChanged) {
    return {
      library,
      removedItemIds: [],
      removedEntryCount: 0,
      removedSentenceTextCount: 0,
    }
  }

  let next: VocabLibrary = { ...library, items }
  if (library.articleEntries !== undefined) next.articleEntries = nextEntries
  if (textsChanged) {
    if (sentenceTexts && Object.keys(sentenceTexts).length > 0) next.sentenceTexts = sentenceTexts
    else delete next.sentenceTexts
  }

  for (const e of targetEntries) {
    next = addTombstone(next, {
      kind: 'article',
      key: articleTombstoneKey(e.articleId, e.lemma),
      at: now,
      lemma: e.lemma,
    })
  }
  for (const it of removedItems) {
    next = addTombstone(next, {
      kind: 'item',
      key: itemTombstoneKey(it.id),
      at: now,
      lemma: it.lemma,
    })
  }

  return {
    library: next,
    removedItemIds: removedItems.map((it) => it.id),
    removedEntryCount: targetEntries.length,
    removedSentenceTextCount,
  }
}

function changedList<T>(before: T[], after: T[]): T[] {
  return after.length === before.length ? before : after
}

/**
 * 从一份学习记录里删掉能归属到这一篇的记录。
 * 活动 / 学习时长 / 选词会话是按天的全局统计，不属于单篇，保持不动；
 * 被整条删掉的词条同时从「每日学过的词」与奶牛工棚目标块进度里清掉。
 */
export function stripArticleFromLearning(
  data: LearningData,
  article: Pick<SavedArticle, 'id' | 'title' | 'sourceKey'>,
  opts: StripLearningOptions = {},
): LearningData {
  const keys = aliasesOf(article)
  const removedItemIds = new Set(opts.removedItemIds ?? [])
  const belongs = (id: string | null | undefined) => !!id && keys.has(id)
  const keepArticle = <T extends { articleId?: string | null }>(list: T[]): T[] =>
    changedList(
      list,
      list.filter((r) => !belongs(r.articleId)),
    )

  const practice = keepArticle(data.practice)
  const mistakes = changedList(
    data.mistakes,
    data.mistakes.filter((m) => !belongs(m.articleId) && !(m.itemId && removedItemIds.has(m.itemId))),
  )
  const readDone = keepArticle(data.readDone)
  const writingHistory = keepArticle(data.writingHistory)
  const backTranslations = keepArticle(data.backTranslations)
  const retells = keepArticle(data.retells)
  const answerEvents = keepArticle(data.answerEvents)
  const goldenDrills = keepArticle(data.goldenDrills)
  const writingErrorProgress = keepArticle(data.writingErrorProgress)
  const productionProgress = changedList(
    data.productionProgress,
    data.productionProgress.filter((r) => !(r.itemId && removedItemIds.has(r.itemId))),
  )

  const skimmed = changedList(
    data.skimmed,
    data.skimmed.filter((id) => !keys.has(id)),
  )

  let kindStats = data.kindStats
  const keptKindKeys = Object.keys(data.kindStats).filter((id) => !keys.has(id))
  if (keptKindKeys.length !== Object.keys(data.kindStats).length) {
    kindStats = Object.fromEntries(keptKindKeys.map((id) => [id, data.kindStats[id]!]))
  }

  let studiedDays = data.studiedDays
  if (removedItemIds.size > 0 && data.studiedDays.some((d) => d.ids.some((id) => removedItemIds.has(id)))) {
    studiedDays = data.studiedDays.flatMap((d) => {
      if (!d.ids.some((id) => removedItemIds.has(id))) return [d]
      const ids = d.ids.filter((id) => !removedItemIds.has(id))
      return ids.length > 0 ? [{ ...d, ids }] : []
    })
  }

  return {
    practice,
    mistakes,
    readDone,
    writingHistory,
    backTranslations,
    retells,
    activity: data.activity,
    studyDays: data.studyDays,
    sessions: data.sessions,
    studiedDays,
    skimmed,
    kindStats,
    answerEvents,
    goldenDrills,
    writingErrorProgress,
    productionProgress,
  }
}
