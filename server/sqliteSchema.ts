/**
 * SQLite schema 定义与版本号。
 *
 * 事实来源仍然是 JSON payload；这里只放表结构，避免 store 的读写逻辑被 DDL 淹没。
 * 旧库打开时由 sqliteStore 自动迁移：v2 派生表 + articles 查询列，v3 学习记录，
 * v4 旧词条文章 id，v7 答题事件与聚合基线，v8 回译存档；
 * v5（学习记录快照）/ v6（文章上一版）已退役，只保留版本号；
 * v12 重新引入**节流版**学习记录快照（见 `SCHEMA_V12`）；v13 加奶牛工棚目标块进度；
 * v14 补答题事件去重索引（老库从没建过，导致每次整份同步都重复追加）；
 * v15 给目录分页 / 标题搜索建索引；v16 把它补成真正的覆盖索引（v15 漏了建立/更新时间列）；
 * v17 给语言点投影的句子查询建复合索引。
 * v18 词库主存从单行大 JSON 拆成按 item / 篇条目 / 句子 / 墓碑的规范化表 + delta。
 */

export const SCHEMA_VERSION = 18

export const SCHEMA_V1 = `
CREATE TABLE IF NOT EXISTS vocab (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  payload TEXT NOT NULL,
  item_count INTEGER NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS vocab_snapshots (
  at TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  item_count INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS articles (
  id TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_articles_updated ON articles(updated_at DESC);
`

export const SCHEMA_V2 = `
CREATE TABLE IF NOT EXISTS words (
  id TEXT PRIMARY KEY,
  word TEXT NOT NULL,
  lemma TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'word',
  lang_point_id TEXT,
  phonetic TEXT,
  part_of_speech TEXT,
  meaning TEXT,
  definition TEXT,
  status TEXT NOT NULL DEFAULT 'unqueried',
  note TEXT NOT NULL DEFAULT '',
  source_article_id TEXT,
  source_file_name TEXT,
  source_sentence_id TEXT,
  source_sentence_text TEXT,
  review_ease REAL NOT NULL DEFAULT 2.5,
  review_due TEXT,
  review_interval INTEGER NOT NULL DEFAULT 0,
  review_repetitions INTEGER NOT NULL DEFAULT 0,
  review_lapses INTEGER NOT NULL DEFAULT 0,
  last_printed_at TEXT,
  priority_until TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_words_word ON words(word);
CREATE INDEX IF NOT EXISTS idx_words_lemma ON words(lemma);
CREATE INDEX IF NOT EXISTS idx_words_kind ON words(kind);
CREATE INDEX IF NOT EXISTS idx_words_status ON words(status);
CREATE INDEX IF NOT EXISTS idx_words_updated ON words(updated_at DESC);

CREATE TABLE IF NOT EXISTS word_usage (
  word_id TEXT NOT NULL,
  ordinal INTEGER NOT NULL,
  text TEXT NOT NULL,
  PRIMARY KEY (word_id, ordinal)
);
CREATE TABLE IF NOT EXISTS word_phrases (
  word_id TEXT NOT NULL,
  ordinal INTEGER NOT NULL,
  text TEXT NOT NULL,
  PRIMARY KEY (word_id, ordinal)
);
CREATE TABLE IF NOT EXISTS word_idioms (
  word_id TEXT NOT NULL,
  ordinal INTEGER NOT NULL,
  text TEXT NOT NULL,
  PRIMARY KEY (word_id, ordinal)
);
CREATE TABLE IF NOT EXISTS word_tags (
  word_id TEXT NOT NULL,
  ordinal INTEGER NOT NULL,
  text TEXT NOT NULL,
  PRIMARY KEY (word_id, ordinal)
);
CREATE TABLE IF NOT EXISTS word_grammar_marks (
  word_id TEXT NOT NULL,
  ordinal INTEGER NOT NULL,
  text TEXT NOT NULL,
  PRIMARY KEY (word_id, ordinal)
);
CREATE TABLE IF NOT EXISTS word_examples (
  word_id TEXT NOT NULL,
  ordinal INTEGER NOT NULL,
  text TEXT NOT NULL,
  translation TEXT,
  article_id TEXT,
  file_name TEXT,
  sentence_id TEXT,
  origin TEXT,
  PRIMARY KEY (word_id, ordinal)
);
CREATE INDEX IF NOT EXISTS idx_word_examples_word ON word_examples(word_id);
CREATE TABLE IF NOT EXISTS word_contexts (
  word_id TEXT NOT NULL,
  ordinal INTEGER NOT NULL,
  article_id TEXT NOT NULL,
  file_name TEXT,
  sentence_id TEXT,
  sentence_text TEXT NOT NULL,
  meaning TEXT,
  at TEXT NOT NULL,
  PRIMARY KEY (word_id, ordinal)
);
CREATE INDEX IF NOT EXISTS idx_word_contexts_word ON word_contexts(word_id);
CREATE INDEX IF NOT EXISTS idx_word_contexts_article ON word_contexts(article_id);
CREATE TABLE IF NOT EXISTS word_confusables (
  word_id TEXT NOT NULL,
  ordinal INTEGER NOT NULL,
  word TEXT NOT NULL,
  meaning TEXT,
  PRIMARY KEY (word_id, ordinal)
);

CREATE TABLE IF NOT EXISTS article_sentences (
  article_id TEXT NOT NULL,
  id TEXT NOT NULL,
  para_id TEXT NOT NULL,
  ordinal INTEGER NOT NULL,
  text TEXT NOT NULL,
  audio_start REAL,
  audio_end REAL,
  translation TEXT,
  grammar_note TEXT,
  review_ease REAL NOT NULL DEFAULT 2.5,
  review_due TEXT,
  review_interval INTEGER NOT NULL DEFAULT 0,
  review_repetitions INTEGER NOT NULL DEFAULT 0,
  review_lapses INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (article_id, id)
);
CREATE INDEX IF NOT EXISTS idx_article_sentences_article ON article_sentences(article_id, ordinal);

CREATE TABLE IF NOT EXISTS article_collocations (
  article_id TEXT NOT NULL,
  sentence_id TEXT NOT NULL,
  ordinal INTEGER NOT NULL,
  text TEXT NOT NULL,
  PRIMARY KEY (article_id, sentence_id, ordinal)
);
CREATE TABLE IF NOT EXISTS article_sentence_vocab (
  article_id TEXT NOT NULL,
  sentence_id TEXT NOT NULL,
  ordinal INTEGER NOT NULL,
  word TEXT NOT NULL,
  PRIMARY KEY (article_id, sentence_id, ordinal)
);
CREATE TABLE IF NOT EXISTS article_sentence_tags (
  article_id TEXT NOT NULL,
  sentence_id TEXT NOT NULL,
  ordinal INTEGER NOT NULL,
  text TEXT NOT NULL,
  PRIMARY KEY (article_id, sentence_id, ordinal)
);
CREATE INDEX IF NOT EXISTS idx_article_sentence_vocab_word ON article_sentence_vocab(word);

CREATE TABLE IF NOT EXISTS article_paragraphs (
  article_id TEXT NOT NULL,
  id TEXT NOT NULL,
  ordinal INTEGER NOT NULL,
  PRIMARY KEY (article_id, id)
);
CREATE TABLE IF NOT EXISTS article_paragraph_sentences (
  article_id TEXT NOT NULL,
  paragraph_id TEXT NOT NULL,
  sentence_id TEXT NOT NULL,
  ordinal INTEGER NOT NULL,
  PRIMARY KEY (article_id, paragraph_id, sentence_id)
);

CREATE TABLE IF NOT EXISTS lang_points (
  id TEXT PRIMARY KEY,
  article_id TEXT NOT NULL,
  sentence_id TEXT NOT NULL,
  ordinal INTEGER NOT NULL,
  source TEXT,
  structure TEXT,
  grammar TEXT,
  at TEXT
);
CREATE INDEX IF NOT EXISTS idx_lang_points_article ON lang_points(article_id);
CREATE INDEX IF NOT EXISTS idx_lang_points_sentence ON lang_points(sentence_id);

CREATE TABLE IF NOT EXISTS lang_point_terms (
  lang_point_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  ordinal INTEGER NOT NULL,
  text TEXT NOT NULL,
  PRIMARY KEY (lang_point_id, kind, ordinal)
);
CREATE INDEX IF NOT EXISTS idx_lang_point_terms_text ON lang_point_terms(text);
`

/**
 * v3：学习记录（durable learning records）。
 *
 * 只收“丢了会影响日志/统计/换浏览器”的记录：练习成绩、错题、读完/精读进度、
 * 写作、复述、活动统计、背词/选词记录。
 * 偏好/会话状态（主题、字号、面板开关、上次文章、草稿、会话快照）仍留在 localStorage，
 * 不要为了“全都进 SQLite”把它们塞进来。
 */
export const SCHEMA_V3 = `
CREATE TABLE IF NOT EXISTS practice_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  kind TEXT NOT NULL,
  total INTEGER NOT NULL DEFAULT 0,
  correct INTEGER NOT NULL DEFAULT 0,
  seconds REAL,
  article_id TEXT
);
CREATE INDEX IF NOT EXISTS idx_practice_records_at ON practice_records(at);

CREATE TABLE IF NOT EXISTS mistake_records (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  at TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 1,
  label TEXT NOT NULL DEFAULT '',
  item_id TEXT,
  question_json TEXT,
  article_id TEXT,
  text TEXT
);
CREATE INDEX IF NOT EXISTS idx_mistake_records_kind_at ON mistake_records(kind, at DESC);

CREATE TABLE IF NOT EXISTS reading_progress (
  article_id TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reading_progress_day ON reading_progress(day);

CREATE TABLE IF NOT EXISTS writing_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  article_id TEXT NOT NULL DEFAULT '',
  article_title TEXT,
  model TEXT NOT NULL DEFAULT '',
  text TEXT NOT NULL DEFAULT '',
  feedback_json TEXT NOT NULL,
  task_json TEXT
);
CREATE INDEX IF NOT EXISTS idx_writing_records_at ON writing_records(at DESC);

CREATE TABLE IF NOT EXISTS retell_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  article_id TEXT NOT NULL,
  text TEXT NOT NULL DEFAULT '',
  words INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_retell_records_at ON retell_records(at DESC);

CREATE TABLE IF NOT EXISTS activity_days (
  day TEXT NOT NULL,
  cat TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, cat)
);

CREATE TABLE IF NOT EXISTS study_days (
  day TEXT PRIMARY KEY,
  seconds INTEGER NOT NULL DEFAULT 0,
  cards INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS pick_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  seconds INTEGER NOT NULL DEFAULT 0,
  picked INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_pick_sessions_at ON pick_sessions(at);

CREATE TABLE IF NOT EXISTS study_word_days (
  day TEXT NOT NULL,
  word_id TEXT NOT NULL,
  ordinal INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, word_id)
);
CREATE INDEX IF NOT EXISTS idx_study_word_days_day ON study_word_days(day);

CREATE TABLE IF NOT EXISTS skimmed_articles (
  article_id TEXT PRIMARY KEY
);

CREATE TABLE IF NOT EXISTS kind_stats (
  article_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  total INTEGER NOT NULL DEFAULT 0,
  correct INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (article_id, kind)
);
`

/**
 * v5（已退役）：原「学习记录快照」表。
 *
 * 这个功能没有前端入口、恢复只能靠 curl，已按产品决定删除：每次写学习记录前
 * 不再整份存快照。老库里的 `learning_snapshots` 表不删不读，可自行 `DROP`。
 * 常量保留为空串只为记住版本号归谁，迁移时直接升版本号、不建表。
 */
export const SCHEMA_V5 = ''

/**
 * v6（已退役）：原「文章上一版」表。
 *
 * 文章覆盖/删除前不再留上一版；回滚粒度改为 `data/backups/` 的每日整库备份。
 * 老库里的 `article_prev` 表不删不读，可自行 `DROP`。
 */
export const SCHEMA_V6 = ''

/**
 * v7：答题事件（append-only）。
 *
 * activity_days / kind_stats 只有聚合值，丢了/算错就无法对账。
 * 新事件逐题落库；迁移时的历史聚合另存为 baseline，以后用
 * 「baseline + events」就能重建派生统计，且不假装历史能量化到题。
 */
export const SCHEMA_V7 = `
CREATE TABLE IF NOT EXISTS answer_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  day TEXT NOT NULL DEFAULT '',
  article_id TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL,
  kind TEXT NOT NULL,
  cat TEXT NOT NULL,
  correct INTEGER NOT NULL DEFAULT 0,
  question_id TEXT
);
CREATE INDEX IF NOT EXISTS idx_answer_events_at ON answer_events(at);
CREATE INDEX IF NOT EXISTS idx_answer_events_article_kind ON answer_events(article_id, kind);
-- append-only：同一题重复同步时按内容去重（question_id 可能为 NULL，统一成空串）
CREATE UNIQUE INDEX IF NOT EXISTS idx_answer_events_key ON answer_events(
  at, article_id, source, kind, cat, correct, COALESCE(question_id, '')
);

CREATE TABLE IF NOT EXISTS learning_derived_baseline (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  payload TEXT NOT NULL,
  at TEXT NOT NULL
);
`

/**
 * v8：回译训练存档。
 *
 * 记录自包含（中文题干 + 答案 + 原句 + 批改），文章删了也能回看；
 * 按 id 去重，长期保留，不做「只留最近 N 条」的截断。
 */
export const SCHEMA_V9 = `
CREATE TABLE IF NOT EXISTS golden_drill_records (
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  article_id TEXT NOT NULL DEFAULT '',
  article_title TEXT,
  sentence_id TEXT NOT NULL DEFAULT '',
  drill_key TEXT NOT NULL,
  fill_first INTEGER NOT NULL DEFAULT 0,
  assemble_first INTEGER NOT NULL DEFAULT 0,
  recall_first INTEGER NOT NULL DEFAULT 0,
  fill_tries INTEGER NOT NULL DEFAULT 0,
  assemble_tries INTEGER NOT NULL DEFAULT 0,
  recall_tries INTEGER NOT NULL DEFAULT 0,
  summary_seen INTEGER NOT NULL DEFAULT 0,
  mastered INTEGER NOT NULL DEFAULT 0,
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_golden_drill_records_article ON golden_drill_records(article_id, at DESC);
`

/**
 * v10：仿写记录补上「来源」。
 *
 * `writing_records` 原来只存作答和批改，不存 `source`（普通仿写 / 金句课单句 / 整课考试），
 * 重新加载后三个人为区分不开 —— 金句课的「学习历史」和考试记录会凭空消失
 * （2026-10-29 实测：本科 3 条金句课批改 reload 后全变成普通仿写）。
 * 补 `source` / `sentence_id` / `exam_id` 三列；老记录 source 为空 = 普通仿写。
 *
 * 实际补列在 `sqliteMigrations.ts` 里用 `addWritingColumns` 做（放在 v7 baseline 之前：
 * 迁移过程中就会读 `writing_records`，不能等到 v10 才补）。
 */

export const SCHEMA_V8 = `
CREATE TABLE IF NOT EXISTS back_translation_records (
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  article_id TEXT NOT NULL DEFAULT '',
  article_title TEXT,
  sentence_id TEXT NOT NULL DEFAULT '',
  source_zh TEXT NOT NULL DEFAULT '',
  context_zh TEXT,
  answer TEXT NOT NULL DEFAULT '',
  reference TEXT NOT NULL DEFAULT '',
  feedback_json TEXT NOT NULL DEFAULT '{}',
  exact INTEGER NOT NULL DEFAULT 0,
  ratio REAL NOT NULL DEFAULT 0,
  graded_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_back_translation_records_at ON back_translation_records(at DESC);
CREATE INDEX IF NOT EXISTS idx_back_translation_records_article ON back_translation_records(article_id, at DESC);
`

/**
 * v11：错因复习的耐久状态。
 *
 * `answer_events` 是 append-only 审计，前端还有 5000 条上限；复习卡的
 * 到期 / 暂停 / 已掌握必须有自己的行，才能跨设备、跨刷新保持一致。
 * 卡片内容也存一份：旧批改归档后仍能复习。
 */
export const SCHEMA_V11 = `
CREATE TABLE IF NOT EXISTS writing_error_progress (
  id TEXT PRIMARY KEY,
  rule TEXT NOT NULL,
  key TEXT NOT NULL,
  article_id TEXT NOT NULL DEFAULT '',
  sentence_id TEXT,
  exam_id TEXT,
  focus TEXT,
  original TEXT NOT NULL DEFAULT '',
  suggestion TEXT NOT NULL DEFAULT '',
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  streak INTEGER NOT NULL DEFAULT 0,
  reviews INTEGER NOT NULL DEFAULT 0,
  last_at TEXT,
  last_correct INTEGER,
  due_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_writing_error_progress_due
  ON writing_error_progress(status, due_at);
CREATE INDEX IF NOT EXISTS idx_writing_error_progress_article
  ON writing_error_progress(article_id, updated_at DESC);
`

/**
 * v12：学习记录的版本快照。
 *
 * v5 曾有过 `learning_snapshots`，后来因为「每次保存都整份 load + 写」把写路径拖慢而退役。
 * 这次恢复成**节流版**：正常保存最多 10 分钟拍一张，整份覆盖 / 重建派生 / 恢复快照前
 * 额外拍一张；payload gzip，只留最近 12 版。
 *
 * 它解决的是**逻辑回滚**（误导入、误覆盖、重建算错），不是异盘备份：
 * 磁盘坏了仍然靠「导出全部」/「下载整库」和 `data/backups/`。
 */
export const SCHEMA_V12 = `
CREATE TABLE IF NOT EXISTS learning_snapshots (
  at TEXT PRIMARY KEY,
  reason TEXT NOT NULL DEFAULT '',
  payload BLOB NOT NULL,
  bytes INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_learning_snapshots_at ON learning_snapshots(at DESC);
`

/**
 * v13：奶牛工棚目标块进度。
 *
 * attempts 仍以写作记录为事实；这张表是从 attempts 归并出来的可跨设备进度，
 * 供到期 / 薄弱 / 新目标筛选和启动加速。`key` = `<kind>:<normalized text>`。
 */
export const SCHEMA_V13 = `
CREATE TABLE IF NOT EXISTS production_progress (
  key TEXT PRIMARY KEY,
  item_id TEXT,
  kind TEXT NOT NULL,
  text TEXT NOT NULL,
  meaning TEXT NOT NULL DEFAULT '',
  attempts INTEGER NOT NULL DEFAULT 0,
  hits INTEGER NOT NULL DEFAULT 0,
  misses INTEGER NOT NULL DEFAULT 0,
  streak INTEGER NOT NULL DEFAULT 0,
  last_at TEXT NOT NULL,
  due_at TEXT NOT NULL,
  last_article_id TEXT,
  last_mode TEXT,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_production_progress_due
  ON production_progress(due_at);
CREATE INDEX IF NOT EXISTS idx_production_progress_updated
  ON production_progress(updated_at DESC);
`

/**
 * v14：答题事件的唯一键。
 *
 * 症状：`GET /api/store/learning` 一次返回 48 万条答题事件（约 69MB JSON），
 * 首屏要等十几秒；库文件涨到 135MB，启动检查/备份也跟着变慢。
 * 根因：`answer_events` 设计成 append-only（`INSERT OR IGNORE` + 从不清表），
 * 但 v7 建唯一索引的语句**只对新建库生效**——老库 `user_version` 早已越过 7，
 * 于是唯一索引一直不存在，`OR IGNORE` 每次同步都真的插一遍（实测 1209 条真事件被写成 484895 条）。
 *
 * 先去重（同一内容只留最早一条 id），再补唯一索引；顺序不能反，否则建索引会失败。
 * `question_id` 可空，SQLite 的唯一索引不认为两个 NULL 相等，所以统一按空串比。
 */
export const SCHEMA_V14 = `
DELETE FROM answer_events
WHERE id NOT IN (
  SELECT MIN(id) FROM answer_events
  GROUP BY at, article_id, source, kind, cat, correct, COALESCE(question_id, '')
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_answer_events_key ON answer_events(
  at, article_id, source, kind, cat, correct, COALESCE(question_id, '')
);
`

/**
 * v15：目录分页 / 标题搜索的第一版索引（**不完整，被 v16 替换**）。
 *
 * 症状：目录翻页和标题搜索在 1,033 篇上都要 **90ms**（本该是零点几毫秒）。
 * 根因：`articles` 是一行装着整份 payload 的宽表（25MB / 6306 页）。目录查询要读
 * `title`、`book`、`source_key`、`created_at` 这些**都不在主键索引里**的列，
 * SQLite 只能 `SCAN articles` —— 整表 6306 页全读，哪怕最后只返回 101 行。
 *
 * 实测（1,033 篇 / 94MB 库）：
 *
 *   目录第一页          无索引 93.0ms → 加本索引后 17.3ms
 *   目录第 2 页(keyset) 无索引 91.3ms → 加本索引后 17.2ms
 *   标题搜索 %econom%   无索引 90.2ms → 加本索引后  0.3ms
 *   索引体积 0.13MB
 *
 * **本版漏了 `created_at` / `updated_at`**：目录行要返回这两列，不在索引里就得逐行回表，
 * 所以目录翻页只到 17ms 而不是 0.1ms（计划是 `USING INDEX`，不是 `USING COVERING INDEX`）。
 * 已经在 v15 上跑过的库由 v16 重建。
 *
 * 为什么是表达式索引：分页稳定排序用的是 `COALESCE(created_at, updated_at)` → title → id
 * （见 `server/articlePaging.ts` 的 `META_ORDER_KEY`），**表达式必须逐字一致**，
 * 否则 SQLite 认不出来、还是会 temp b-tree 排序。
 *
 * 注意：搜索仍是 `title LIKE '%词%'`，**前缀通配符用不上 B 树**；这里快是因为只扫
 * 0.13MB 索引页而不是 25MB 数据页，不是索引直接等于了 LIKE。十万级 / 正文搜索仍要 FTS5。
 */
export const SCHEMA_V15 = `
CREATE INDEX IF NOT EXISTS idx_articles_catalog ON articles(
  COALESCE(created_at, updated_at), title, id, book, source_key
);
`

/**
 * v16：把 v15 的索引补成**真正的覆盖索引**（`USING COVERING INDEX`，不回表）。
 *
 * v15 只带了 `book` / `source_key`，漏了目录行还要返回的 `created_at` / `updated_at`，
 * 于是每行都得回表取 —— 计划是 `USING INDEX` 而非 `USING COVERING INDEX`，目录翻页卡在 17.7ms。
 * 补齐后 0.11ms，索引 0.13MB → 0.18MB。
 *
 * 先 DROP 再建（不是 `IF NOT EXISTS` 新建）：同名索引已存在时 `CREATE` 不会改列，
 * 必须显式重建。**少了 `created_at` / `updated_at` 中任何一列，都会悄悄退回回表** ——
 * `server/sqliteStore.catalogIndex.test.ts` 断言计划里必须有 `COVERING`，盯的就是这个。
 */
export const SCHEMA_V16 = `
DROP INDEX IF EXISTS idx_articles_catalog;
CREATE INDEX idx_articles_catalog ON articles(
  COALESCE(created_at, updated_at), title, id, book, source_key, created_at, updated_at
);
`

/**
 * v17：语言点投影（`GET /articles/digest`）的覆盖索引。
 *
 * 症状：1,033 篇 / 63 篇有语言点时，日志打开要 **120ms**（响应体 1.6MB，gzip 不是瓶颈）。
 * 分段实测后 46ms 全花在**句子**那一段：
 *
 *   `SELECT ... FROM article_sentences s WHERE s.article_id IN (...)`
 *     `AND EXISTS (SELECT 1 FROM lang_points lp WHERE lp.article_id = s.article_id AND lp.sentence_id = s.id)`
 *
 * 原来只有 `idx_lang_points_sentence(sentence_id)`，`EXISTS` 每次只能按 `sentence_id` 单向查、
 * 还得再核对 `article_id`，计划是 `USING INDEX`（回表）。补一个
 * `(article_id, sentence_id, ordinal, id, ...)` 的复合索引后计划变 `USING COVERING INDEX`，
 * 这一段 46ms → 15ms，整份投影 **120.6 → 87.5ms**。
 *
 * 为什么把 `source` / `structure` / `grammar` / `at` 也带上：投影紧接着就要查这几个字段
 * （同一批 article_id），带上它们后那一段也能免回表（11.6 → 9.9ms）。
 *
 * 代价：索引 1.15MB（全库 94.5 → 95.6MB），建索引 17ms。
 *
 * **剩余 34ms 在词条（`lang_point_terms`）那一段，本次没动**：实测 `IN (3293 个 id)` 要做
 * 3293 次索引 seek，而结果恰好是整张表（14407/14407 行）。试过全表扫（26ms，无 ORDER BY 16ms）、
 * 按 `article_id` 前缀范围扫（59ms，反而更慢 —— 优化器放弃索引改成 `SCAN`）、临时表 JOIN
 * （118ms，更差）、`group_concat` 预聚合（46ms，没省）。**要根治得给 `lang_point_terms`
 * 加 `article_id` 冗余列**（回填 54ms、索引 +1.8MB、21.8ms），收益只有 12ms，不划算，暂不做 ——
 * 记在 `TODO.md` 里，等词条规模再涨一个量级再说。
 */
export const SCHEMA_V17 = `
CREATE INDEX IF NOT EXISTS idx_lang_points_article_sentence ON lang_points(
  article_id, sentence_id, ordinal, id, source, structure, grammar, at
);
`

/**
 * v18：词库主存规范化（按 item 存，不再每次评分把 24MB JSON 整库解压/解析/重压）。
 *
 * - `vocab` 旧表保留作 v17 之前迁移来源 / 排错，v18 起写入只走下面这些表；
 * - `vocab_meta` 存顶层额外字段（`schemaVersion` 等）和三个可选区块是否存在，
 *   组装 `GET /vocab` 时按原形状还原；
 * - 各表 `ordinal` 保留数组顺序，delta 新条目追加到末尾（顺序变化走整库 PUT）；
 * - `vocab_snapshots` 仍是完整 JSON 压缩快照，只按周期/整库 PUT / 迁移触发。
 */
export const SCHEMA_V18 = `
CREATE TABLE IF NOT EXISTS vocab_meta (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  updated_at TEXT NOT NULL,
  item_count INTEGER NOT NULL,
  top_payload TEXT NOT NULL DEFAULT '{}',
  content_hash TEXT NOT NULL DEFAULT '',
  has_article_entries INTEGER NOT NULL DEFAULT 0,
  has_sentence_texts INTEGER NOT NULL DEFAULT 0,
  has_tombstones INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS vocab_items (
  id TEXT PRIMARY KEY,
  ordinal INTEGER NOT NULL,
  payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_vocab_items_ordinal ON vocab_items(ordinal);
CREATE TABLE IF NOT EXISTS vocab_article_entries (
  entry_key TEXT PRIMARY KEY,
  article_id TEXT NOT NULL DEFAULT '',
  lemma TEXT NOT NULL DEFAULT '',
  ordinal INTEGER NOT NULL,
  payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_vocab_article_entries_ordinal ON vocab_article_entries(ordinal);
CREATE TABLE IF NOT EXISTS vocab_sentence_texts (
  key TEXT PRIMARY KEY,
  text TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS vocab_tombstones (
  key TEXT PRIMARY KEY,
  ordinal INTEGER NOT NULL,
  payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_vocab_tombstones_ordinal ON vocab_tombstones(ordinal);
`
