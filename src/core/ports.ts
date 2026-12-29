/** Model 层的边界。框架无关，测试时全部注入假实现。 */

import type { LearningData } from './learning'
import type { ArticleDigestPage, ArticleDigestQuery } from './articleDigest'
import type { VocabDelta } from './vocab/delta'
import type { SavedArticle, VocabLibrary } from '../types/document'

export type { ArticleDigestPage, ArticleDigestQuery } from './articleDigest'

export type { SavedArticle } from '../types/document'

export interface RecorderPort {
  start(): Promise<void>
  /**
   * 停录。实现方最好顺手标出「真正在说话的区间」——
   * 录音器手里才有解码能力，复读的 hook 没有 AudioContext。
   * 标不出来就省略这两个字段，回放退回整段。
   */
  stop(): Promise<{
    blob: Blob
    mimeType: string
    durationSec: number
    speechFrom?: number
    speechTo?: number
  }>
  /** 0..1，输入电平 */
  onLevel(cb: (v: number) => void): void
  /**
   * 采集参数：选哪个设备、要不要浏览器那套降噪。
   * 可选 —— 单测里的假录音器不实现也能跑，真实录音器在 start 前会读它。
   */
  configure?(opts: MicOptions): void
  release(): void
}

/** 麦克风采集参数 */
export interface MicOptions {
  /**
   * 原声优先：关掉浏览器的降噪 / 回声消除 / 自动增益。
   * Chrome 的降噪很激进，人声会被削得发闷（像隔着一层）；练发音听的就是音色，
   * 所以默认走原声。嘈杂环境可以退回降噪那一档。
   */
  raw?: boolean
  /** 选定的输入设备。不填用系统默认 */
  deviceId?: string
}

/** 一版词库快照的元信息（正文不在这里，取的时候再读） */
export interface VocabSnapshot {
  /** 落盘时刻（ISO），也当主键 */
  at: string
  /** 这一版有多少条 */
  count: number
}

/** 已保存文章仓储。实现可以是 IndexedDB、HTTP/SQLite，或测试里的内存假实现。 */
export interface ArticleMeta {
  id: string
  title: string
  book?: string
  sourceKey?: string | null
  createdAt?: string
  updatedAt: string
}

/** 一页目录。`nextCursor` 为 `null` 表示到头了（`hasMore` 一定也是 false）。 */
export interface ArticleMetaPage {
  articles: ArticleMeta[]
  nextCursor: string | null
  hasMore: boolean
}

/** 书目录的一项：`book: null` = 没归到书的（客户端显示成「单篇」）。 */
export interface BookSummary {
  book: string | null
  count: number
}

/**
 * 目录分页的参数。`book` 三态：
 *   · 不传 → 所有书；· `''` → 没归到书的（「单篇」）；· 有值 → 那一本。
 * `cursor` 是上一页返回的 `nextCursor`（`null` / 不传 = 第一页）。
 * `q` 是标题搜索词（空 / 不传 = 不搜）。**搜索也在服务端做**：
 * 只加载了几页的时候，在客户端过滤等于「只在已加载的几十篇里搜」。
 */
export interface ArticleMetaQuery {
  book?: string
  cursor?: string | null
  limit: number
  q?: string
}

export interface ArticleRepoPort {
  list(): Promise<SavedArticle[]>
  /** 轻量目录：不取正文，文章很多时首屏只拿这个。 */
  listMeta?(): Promise<ArticleMeta[]>
  /**
   * 按书 + 游标取**一页**目录（首屏只拉当前书，其余按需）。
   * 不支持分页的实现可以不写，调用方回退到 `listMeta()`。
   */
  listMetaPage?(query: ArticleMetaQuery): Promise<ArticleMetaPage>
  /** 书目录 + 每本文章数（`/books`）。不支持时调用方回退到 `listMeta()` 自己数。 */
  listBooks?(): Promise<BookSummary[]>
  /**
   * 一页**语言点投影**（只有带语言点的句子，没有整份正文）。
   *
   * 日志 / 打印索引 / 全库浏览 / 跨文章语言点自动补全要「扫全库」，但只读「哪句、原文、
   * 语言点」。整份 `list()` 是 23.7MB，这份是 2.1MB。**别为了日志调 `list()`。**
   *
   * 不支持时调用方回退到 `list()` 自己抽。
   */
  listDigestPage?(query: ArticleDigestQuery): Promise<ArticleDigestPage>
  get(id: string): Promise<SavedArticle | null>
  save(article: SavedArticle): Promise<void>
  remove(id: string): Promise<void>
  /** 启动时把本地兜底数据补进主存（读接口自身不做写入）。 */
  reconcile?(): Promise<void>
}

/**
 * 学习记录仓储（练习、错题、读完/精读、写作、复述、活动统计…）。
 *
 * 不是“偏好”：这些数据丢了，学习日志和统计就不可信，所以主存 SQLite；
 * localStorage 只作为同步缓存 / 无服务时的兜底。
 */
export interface LearningRepoPort {
  load(): Promise<LearningData | null>
  save(data: LearningData): Promise<void>
  /** 只提交变化的 section（按表删/插）；服务端不支持时也应实现成整份 save。 */
  savePartial(data: Partial<LearningData>): Promise<void>
  /** 首次迁移：只往空库写，避免两个标签页/两台机器互相覆盖。 */
  migrate(data: LearningData): Promise<{ migrated: boolean; value: LearningData } | null>
  /**
   * 用答题事件重建派生聚合（活动 / 题型统计），返回重建后的整份记录。
   * 服务端不支持时可以不实现（调用方按「做不到」处理，不报错）。
   */
  rebuildDerived?(): Promise<LearningData | null>
  /**
   * 按文章归属键（saved id / sourceKey / 标题）与被整条删除的词条 id，真正删掉
   * SQLite 里的学习记录（含 append-only 的答题事件 / 回译 / 金句进度 / 错因状态）。
   * 服务端不支持时可以不实现；离线下调用方仍会清本地缓存。
   */
  purgeArticle?(input: { articleIds: string[]; itemIds?: string[] }): Promise<void>
}

export interface VocabRepoPort {
  load(): Promise<VocabLibrary>
  save(library: VocabLibrary): Promise<void>
  /**
   * 写入已序列化好的整库 Blob，避免大词库每次落盘都在主线程压缩 / JSON.stringify。
   * 不实现时由调用方回退到 `save(library)`（小数据 / 假仓储）。
   */
  saveSerialized?(payload: Blob, meta: { count: number; serverRevision?: string | null }): Promise<void>
  /**
   * 把一条增量追加到本机镜像（IndexedDB op log）。支持时评分保存只写一条小记录，
   * 不再整库序列化/落盘。`serverRevision` 为 `null` 表示本地脏（未同步）。
   */
  appendLocalDelta?(delta: VocabDelta, meta: { count: number; serverRevision?: string | null }): Promise<void>
  clear(): Promise<void>
  /** 历史快照（新的在前）：每次覆盖都会留一份，误操作可回退多步 */
  listSnapshots?(): Promise<VocabSnapshot[]>
  /** 按时刻取回某一版快照 */
  loadSnapshot?(at: string): Promise<VocabLibrary | null>
  /**
   * 本机是否有**未同步到服务端**的改动。
   *
   * 不能拿「本机写入时间 > 服务端 updatedAt」代替：每次服务端保存成功也会写本机镜像，
   * 镜像时间经常比服务端晚几毫秒，结果把别处的新词库当成旧版。只有服务端写失败/离线
   * 落盘时才置脏，读的时候才允许本机优先。
   */
  markDirty?(): Promise<void>
  isDirty?(): Promise<boolean>
  clearDirty?(): Promise<void>
  /** 上次与服务端对齐的 `updatedAt`（用于 R-8 启动只查 /vocab/meta，版本相同直接用本机）。 */
  getServerRevision?(): Promise<string | null>
  setServerRevision?(revision: string | null): Promise<void>
  /**
   * 取一条“这次加载需要让用户知道”的提示（取完即清，避免每次渲染重复弹）。
   * `needsSave` 表示合并结果需要回写一次服务端。
   */
  takeNotice?(): { message: string; needsSave?: boolean } | null
}
