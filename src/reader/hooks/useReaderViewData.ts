import { useMemo } from 'react'
import { buildReadiness } from '../../core/readiness'
import { buildArticleQuestions } from '../../core/articleQuiz'
import type { ArticleQuizKind } from '../../core/quiz'
import { buildJournalDay, journalDays, journalSummary } from '../../core/journal'
import { buildHeatmap, dayTotal, type DayActivity } from '../../core/activity'
import { hasOwnExamples, isDue, isFresh, lemmaOf } from '../../core/vocab'
import { hasSentenceLanguage } from '../../core/language'
import { wordSpans } from '../../core/wordSelect'
import { toJournalArticles, type ArticleDigestRow } from '../../core/articleDigest'
import type { ArticleMeta } from '../../core/ports'
import type { ListeningQuiz } from '../../core/listening'
import type { PracticeRecord } from '../../core/practice'
import type { StudiedDay } from '../../core/learning'
import type { Sentence, VocabItem } from '../../types/document'

export interface UseReaderViewDataParams {
  doc: { sentences: Sentence[] } | null
  libraryItems: VocabItem[]
  batchCount: number
  confusableTodoCount: number
  lemmaCandidatesCount: number
  writingHistoryCount: number
  listenQuiz: ListeningQuiz | null
  quizArticleKinds: ArticleQuizKind[]
  studiedDays: StudiedDay[]
  /** 已加载的那几页文章（目录已分页，只有当前书的前几页） */
  saved: { id: string; title: string; sourceKey?: string | null; sentences: Sentence[] }[]
  /**
   * 全库**语言点投影**（`GET /articles/digest`）：日志要扫全库，但只读「哪句、原文、语言点」。
   *
   * `undefined` = 不用（老调用方 / 单测）；`null` = 还在拉，先按 `saved` 出个大概；
   * 数组（含空数组）= 已拉全，**以它为准** —— 空数组就是「全库真的没有语言点」，
   * 这时不能再回退 `saved`，否则日志里会冒出别处没有的那几篇。
   */
  digest?: ArticleDigestRow[] | null
  /**
   * 全库**轻量目录**（分页目录拉全）：打印面板「按文章」只需要 id / 标题 / 别名。
   *
   * `undefined` / `null` = 还没拉全，回退 `saved`（只有当前页）；数组以它为准。
   */
  catalog?: ArticleMeta[] | null
  activity: DayActivity[]
  practice: PracticeRecord[]
  /** 学习日志当前选中的日期 */
  journalDay: string
  /** 面板是否真的打开：没打开就不扫全库文章 / 正文。默认 true，保持纯派生接口可单测。 */
  journalOpen?: boolean
  exportOpen?: boolean
  browseOpen?: boolean
}

/**
 * 侧栏 / 面板用的「视图派生」：就绪清单、学习日志、打印文章索引、文章测验可出题数。
 *
 * 都是「拿现有状态算一眼」的纯派生，不需要副作用；集中在这里后
 * `ReaderApp` 只负责把 hook 结果塞给宿主。
 *
 * ⚠️ 日志与打印索引都**不再需要整份正文**：日志吃语言点投影，打印索引吃轻量目录
 * （按篇条目在词库自带的 `articleEntries` 里）。整份正文只有「导出备份 / 导出文章包」要。
 */
export function useReaderViewData({
  doc,
  libraryItems,
  batchCount,
  confusableTodoCount,
  lemmaCandidatesCount,
  writingHistoryCount,
  listenQuiz,
  quizArticleKinds,
  studiedDays,
  saved,
  digest,
  catalog,
  activity,
  practice,
  journalDay,
  journalOpen = true,
  exportOpen = true,
  browseOpen = true,
}: UseReaderViewDataParams) {
  /** 仪表盘：各能力当前可用性 */
  const readyRows = useMemo(
    () =>
      buildReadiness({
        hasDoc: !!doc,
        sentences: doc?.sentences.length ?? 0,
        translated: doc?.sentences.filter((s) => s.translation).length ?? 0,
        language: doc?.sentences.filter((s) => hasSentenceLanguage(s)).length ?? 0,
        listenQuiz: listenQuiz?.questions.length ?? 0,
        vocab: libraryItems.length,
        batch: batchCount,
        unqueried: libraryItems.filter((it) => it.status === 'unqueried').length,
        noMeaning: libraryItems.filter((it) => !it.meaning).length,
        noExampleUsage: libraryItems.filter(
          (it) => !hasOwnExamples(it) || (it.usage.length === 0 && !it.phrases?.length),
        ).length,
        noPhonetic: libraryItems.filter((it) => !it.phonetic).length,
        confusableMissing: confusableTodoCount,
        lemmaCandidates: lemmaCandidatesCount,
        due: libraryItems.filter((it) => isDue(it)).length,
        newWords: libraryItems.filter(isFresh).length,
        writingHistory: writingHistoryCount,
      }),
    [
      doc,
      listenQuiz,
      libraryItems,
      batchCount,
      confusableTodoCount,
      lemmaCandidatesCount,
      writingHistoryCount,
    ],
  )

  /** 日志要的文章：投影拉全了就用投影，没拉全先按已加载的那几页出个大概。 */
  const journalArticles = useMemo(
    () => (digest ? toJournalArticles(digest) : saved.map((a) => ({ id: a.id, title: a.title, sentences: a.sentences }))),
    [digest, saved],
  )

  /** 学习日志：按天回顾。 */
  const journalInput = useMemo(
    () => ({
      studied: studiedDays,
      items: libraryItems,
      articles: journalArticles,
      activity,
      practice,
    }),
    [studiedDays, libraryItems, journalArticles, activity, practice],
  )
  const journalAllDays = useMemo(() => (journalOpen ? journalDays(journalInput) : []), [journalOpen, journalInput])
  const journalData = useMemo(
    () =>
      journalOpen
        ? buildJournalDay(journalInput, journalDay)
        : { day: journalDay, studied: [], addedWords: [], addedLanguages: [], activity: {}, practice: [] },
    [journalOpen, journalInput, journalDay],
  )
  const journalSummaryRows = useMemo(
    () => (journalOpen ? journalSummary(journalInput) : []),
    [journalOpen, journalInput],
  )
  const journalHeat = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const a of activity) counts[a.day] = dayTotal(a)
    return buildHeatmap(counts, 13)
  }, [activity])

  /**
   * 打印面板：已保存文章 + 每篇别名。
   *
   * 目录拉全了就用目录（**不抽正文 lemma**：按篇条目在词库 `articleEntries` 里，
   * 那是唯一的归属事实来源，`lemmas` 只是老数据兜底）；没拉全才回退当前页 + 抽 lemma。
   */
  const exportArticles = useMemo(() => {
    if (!exportOpen && !browseOpen) return []
    if (catalog) {
      return catalog.map((m) => {
        const aliases = [m.sourceKey, m.title].filter((x): x is string => !!x && x !== m.id)
        return { id: m.id, title: m.title, aliases, lemmas: new Set<string>() }
      })
    }
    return saved.map((a) => {
      const lemmas = new Set<string>()
      for (const s of a.sentences) for (const w of wordSpans(s.text)) lemmas.add(lemmaOf(w.text))
      const aliases = [a.sourceKey, a.title].filter((x): x is string => !!x && x !== a.id)
      return { id: a.id, title: a.title, aliases, lemmas }
    })
  }, [exportOpen, browseOpen, catalog, saved])

  /** 文章测验可出题数（设置面板提示用）。 */
  const articleQuizCount = useMemo(
    () => buildArticleQuestions(doc?.sentences ?? [], { kinds: quizArticleKinds }).length,
    [doc, quizArticleKinds],
  )

  return {
    readyRows,
    journalInput,
    journalAllDays,
    journalData,
    journalSummaryRows,
    journalHeat,
    exportArticles,
    articleQuizCount,
  }
}
