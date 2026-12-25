import type { Store } from './sqliteStore.ts'

/**
 * 把电脑端 SQLite 里的数据组装成「手机 / 浏览器备份」JSON。
 *
 * 形状必须与 `src/reader/hooks/exportFiles.ts` 的 exportAll 以及 App 的
 * `lib/data/db/backup_export.dart` 一致 —— 手机端拿到这份 JSON 直接走现有的
 * `BackupService.merge`（运行时守卫 + 幂等合并），不另造一套同步协议。
 *
 * 为什么不用 `store.exportAll()`：那是 `xueba-sqlite-export` 格式（含词库快照、
 * 字段名是 `vocab`），只有 Web 内部迁移工具认；手机认的是 `library` / `articles` /
 * 学习记录顶层键这套备份格式。
 *
 * 浏览器 localStorage 里的 `readGoal` / `goalMemo` / `productionDraft` 不在 SQLite，
 * 这里不写（缺省键对手机导入是合法的，不会报坏数据）；手机端目前也没有每日目标
 * 设置位，生产草稿倒是手机本机各存各的。
 */
export interface PhoneBackup {
  version: 1
  exportedAt: string
  /** 与 `migrateLibrary` 同形状；空库为 null。 */
  library: unknown
  /** 完整文章 payload（含 paragraphs / sentences / golden 等）。 */
  articles: unknown[]
  // 学习记录沿用备份的历史键名：studyDays -> studyStats，sessions -> stats。
  stats: unknown[]
  studyStats: unknown[]
  activity: unknown[]
  writingHistory: unknown[]
  backTranslations: unknown[]
  practice: unknown[]
  mistakes: unknown[]
  retells: unknown[]
  studiedDays: unknown[]
  skimmed: unknown[]
  kindStats: unknown
  answerEvents: unknown[]
  goldenDrills: unknown[]
  writingErrorProgress: unknown[]
  productionProgress: unknown[]
  readDone: unknown[]
}

export function buildPhoneBackup(store: Store, exportedAt: string): PhoneBackup {
  const learning = store.loadLearning()
  return {
    version: 1,
    exportedAt,
    library: store.loadVocab(),
    articles: store.listArticles(),
    stats: learning.sessions,
    studyStats: learning.studyDays,
    activity: learning.activity,
    writingHistory: learning.writingHistory,
    backTranslations: learning.backTranslations,
    practice: learning.practice,
    mistakes: learning.mistakes,
    retells: learning.retells,
    studiedDays: learning.studiedDays,
    skimmed: learning.skimmed,
    kindStats: learning.kindStats,
    answerEvents: learning.answerEvents,
    goldenDrills: learning.goldenDrills,
    writingErrorProgress: learning.writingErrorProgress,
    productionProgress: learning.productionProgress,
    readDone: learning.readDone,
  }
}
