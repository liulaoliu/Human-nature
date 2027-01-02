# 交接记录

最近一次：**2027-01-01** · 上一次：**2026-12-25**

> ⚠️ **2027-01-02 优先待办**：`the-outline-of-history` 有 14 篇非正文被 `done.skipped` 跳过，但离线 `dict`
> 已提前把 390 个生词加入生词本（374 条只属于这些篇目、16 条与正文共享）；`prefetch-next` 还在 daily 跳过前
> 给下一本跑 dict，会继续复现。接手先看 **`docs/HANDOFF-2027-01-02-nonbody-vocab.md`** 修复并清理，
> 修好前不要继续跑 `daily.mjs` / `prefetch-next.mjs`。
> 2027-01-02 14:13 复核：HEAD `bedbf82` 仅写入交接文档，修复尚未实施；词库实测 items=28119 / entries=32699 /
> skipped 14 篇 390 条，无后台预取在跑。

## 2027-01-01（管线写库/读库/快照优化 1–5）

> 状态：**代码、测试、文档已提交**；已跑全量 `npm run gates`（397 files / 3426 passed / 5 skipped，静态门禁全绿）。
> 管线细节见 `new/ai-pipeline/HANDOFF.md` 与 `RUNBOOK.md` 同名章节；数据存储口径已同步 `docs/STORAGE.md`。

- 提交（按主题）：
  - `879897e` 优化词库增量 diff 与管线保存开销：`src/core/vocab/delta.ts` 改 JSON 语义深比较 + hydrated 引用变化提示，
    管线去掉每轮 `structuredClone`、复用 compact 基线；隔离 DB 副本实测 `mode=delta`、`deltaChanges=13`、无回退。
  - `7f862eb` 词库 delta 快照放宽到 30 分钟并改为 PATCH 返回后后台执行；调度抽到 `server/vocabSnapshot.ts`。
  - `50cc14f` dict 批处理整批复用词库/基线，仅 409 重载重试；`enrichWithDict`/`dictLemmaPairs`/`dictConfusables`
    只扫新增或缺口词条（`needsDictEnrich` + `WeakSet`）。
  - `80f7d6e` 管线进程内缓存词库（`/vocab/meta` 的 `updatedAt` 校验；保存后更新、409 清空）；`stage-advance` 支持
    `IDX=a,b,c` 多篇复用，`daily` 合批并把中断回退单篇重试；`parseAdvanceBlocks` 有单测。
  - `d38319b` 只读告警：`lib.ts` 输出 `WARN saveMode=put`；`daily` 输出 `[vocab] 保存统计` 与 PUT 回退告警；
    `pure.mjs` 新增 `saveModeOfLine`/`tallySaveModes` 测试。
- 未实施（用户确认跳过/后续）：单篇 `PUT /articles/:id` 局部更新接口、词典加载优化，以及应用本体四项
  （IndexedDB op log 压缩、digest 分页、覆盖导入前快照、异盘备份）。
- 测试：`node --test new/ai-pipeline/pipeline.test.mjs` 11 项通过；`server/vocabDelta.test.ts` 7 项通过；
  `docs/TESTING.md` §三 补第 46 条管线缓存/保存回退踩坑。

## 2026-12-25（T6 根治：服务端 v18 + 客户端 delta/op log + R-8）

> 状态：**代码、测试、文档已提交，真实 `data/xueba.db` 已迁移到 v18 并重启 5173 验证通过**。
> 迁移前自动备份：`data/backups/xueba-v17-2026-12-25T11-47-07-203Z.db`（已验证）；
> 迁移把 15,936 items / 19,488 articleEntries / 5,033 sentenceTexts / 25 tombstones / 5 snapshots
> 迁入规范化表，`updatedAt` 保留为 `2026-12-25T10:35:15.496Z`，旧 `vocab` 行仍留作排错。
> 真实库词感数据随后已按用户确认清理（先备份 `data/backups/xueba-before-vocab-fix-2026-12-25T19-50.db`，
> quick_check ok）：`audit-vocab.mjs --fix` 回改 `poor-me`→`poor-me's`、对齐 `thrill` 词性/释义、
> 补 10 条词性；`check_vocab_sense` 已通过（①/② 均 0，剩 13 条 soft placeholder-pos 警告和 54 张
> 词典无唯一义项的空卡，不阻塞门禁）。旧 `docs/reviews/2026-12-25-vocab-persist.md` 的 R-1～R-8
> 代码项全部落地（逐条见该报告 §六）。

### 已完成主题（按提交顺序）

- `b2231a8` R-4：句内共享压缩规则复用 + 同步/异步差分测试。
- `851ae37` R-2 / R-3 / R-5(客户端) / R-6：镜像格式标记、快照 10 分钟节流、
  镜像写入串行 + 代号防竞态、生产 `saveSerialized` 路径测试。
- `8c031de` R-7：本机镜像读取接 `guardVocabLibrary`，损坏提示并回退服务端。
- `179f302` 服务端 T6：schema v18 `vocab_items` / `vocab_article_entries` /
  `vocab_sentence_texts` / `vocab_tombstones` / `vocab_meta`；`PATCH /vocab/delta` + 409/400；
  `GET /vocab/meta`、整库 `GET /vocab` ETag/304 + 版本缓存；整库 PUT 内容哈希相同快路径；
  delta 自动快照 10 分钟节流；工具脚本优先读规范化表、无表回退旧 `vocab`。
- 客户端 T6（`15665fd`）：`src/core/vocab/delta.ts`（diff/apply/阈值/协议契约）；
  IndexedDB v4 新增 `oplog` + `vocab:server-rev`；`HybridVocabRepo` 常规保存走 PATCH delta +
  本地追加 op，409 复用整库合并、离线/镜像失败本地兜底；R-8 本机干净且 revision 一致时只查
  `/vocab/meta` 跳过整库 GET；`vocabRepo.ts` 的 Idb/Memory 实现拆到 `vocabRepoIdb.ts` 保持门禁线下。
- `9860bb1` 滚动发布兼容：PATCH 遇到有 HTTP status 的错误（旧服务端 404/405 等）回退整库 PUT，
  不误判离线；`StoreUnavailableError` 增可选 `status`。
- `5a8b684` 迁移修复：真实 v17 的 `vocab.payload` 是 gzip BLOB，`migrateLegacyVocabToNormalized`
  第一版按明文解析导致 `openStore` 失败；改为 TEXT / `Uint8Array` 分支解压，迁移测试也改用
  `gzipSync` 写入真实形态。

### 验证

- 全量测试（迁移修复前）：393 个文件 / 3394 passed / 5 skipped；迁移修复后 `gates:server`
  **25 个文件 / 215 passed**（含 `vocabDelta.test.ts` 7 条 gzip BLOB 迁移用例）。
- 静态：`tsc -b`、`tsc -p tsconfig.server.json`、上帝文件 / hook / 架构 R1–R10、ESLint 通过。
- 生产验证（2026-12-25 19:47）：`GET /api/store/health` → `version:18`；
  `GET /vocab/meta` → `updatedAt=2026-12-25T10:35:15.496Z, count=15936`；
  `GET /vocab` 200（25.4MB）/ ETag `"vocab-2026-12-25T10:35:15.496Z-15936"` / 条件请求 304；
  `/api/store/books`、`/articles/meta` 200；`/reader` 引用 `assets/index-USDN2qJW.js`。
- 数据清理后（19:52）：5173 已重启运行中，`/health` v18，`/vocab/meta`
  `updatedAt=2026-12-25T11:52:04.531Z, count=15936`；`npm run gates:static` 全绿
  （`check_vocab_sense` 通过，仅剩 13 条 soft placeholder-pos 警告；54 张离线词典无法补全的空卡保留）。
- **未完成**：真实浏览器交互验证（评分请求体 KB 级、离线恢复、CDP 连打）待用户实际点验；
  全量测试在迁移修复前已跑过 393 文件 / 3394 passed / 5 skipped，迁移修复后 `gates:server` 215 passed。

## 2026-12-25（背单词拼写输入卡顿：止血 + 根治方案交接，历史记录）

> 用户报：组末拼写（1）/ 重学补考（3）刚进入时快速打字，会「按了好几个键输入框不动」，
> 删除也不线性；**超时锤炼（2）不卡**；等 1 秒再打基本不出现；同一个词删光重打也不再卡。
> 用户明确说「晚上回家再说」，本轮先完成可验证的止血、复盘、提交推送，**增量保存根治留到下次开工**。

### 一、完整分析（为什么是 1/3 卡、2 不卡）

- 真实库：**16,713 条 / 26.7MB JSON**（compact 后仍是这个量级）。
- 评分后 `vocabSaver.persist` 等待 `PERSIST_DELAY_MS = 300ms` 才 `flush`：
  1. `HybridVocabRepo.save` → `compactSentenceTexts`（CPU profile **242ms** self）
     + `JSON.stringify`（**322–463ms**）+ 字符串体 `fetch`（同步编码 **140ms**）；
  2. 服务端写成功后本机 IndexedDB 镜像又 `structuredClone` 整库对象（**901–1011ms**）。
  整段都在主线程；打字恰好落在 300ms 定时器附近就被堵住。
- 对号入座：
  - **组末拼写（1）**：进入前最后一张学习卡刚评分 → 300ms 后落盘撞上第一下打字；
  - **重学补考（3）**：答错/继续/评分同样立即 `persist`；拼错后重打还会再触发一次；
  - **超时锤炼（2）**：只是计时器状态切到锤炼，进入时没有新的评分落盘，所以不卡；
  - 等 1 秒 / 删光重打：落盘已经跑完，定时器不会重复触发。
- **为什么之前没早发现**（已写进 `docs/PERF-NOTES.md` §27）：
  1. #13（按键重绘整页）、#26（秒表每秒重绘）都只盯「按键 → render」路径，没把延迟落盘
     纳入输入热路径；#26 甚至写错了「延迟大头在输入本身」的结论；
  2. 单测词库只有几条~几百条，全量保存不到 1ms；没有大词库/评分后立刻打字的时序测试；
  3. 之前 CDP 只看平均 `ScriptDuration` / 总延迟，没看**逐键间隔尾部**，采样窗口没覆盖 300ms 落盘。

### 二、CDP 实测（口径可复现）

隔离环境：另起 `5190` 端口 + `data/xueba.db` 副本（`/tmp/opencode/xueba-test.db`）+ 临时 Chrome
profile；不碰 5173 和用户数据。步骤：打开文章 → 背单词 → 答 `bar` → 下一词 → 答 `subversive`
→ 下一词进入组末拼写 → 立刻以 **10ms 间隔连打 50 个键**（`Input.dispatchKeyEvent`）。

- **修前**：输入事件时间戳相对进入拼写出现 **294–761ms 空洞**，30+ 个键挤在几十毫秒内一次冒出；
  16ms 采样定时器出现 430ms 空洞；CPU profile 命中 `compactSentenceTexts` / `HybridVocabRepo.save`。
- **修后**（同机同流程）：50 键 8→495ms 全部落进输入框，**最大间隔 17ms、>50ms 间隔 0 个**，
  打字期间无长任务；自动保存串行成功（`PUT /api/store/vocab` 200，28.3MB Blob），无 409。
- 排查中踩到并记录的两个坑：
  - `new Response(stream).blob()` 的 `ReadableStream.pull` 在微任务里连续跑，会把 `TextEncoder.encode`
    连成 ~500ms 主线程阻塞 —— 改为分片 `encode` + `new Blob(parts)`（15ms）；
  - `MessageChannel` 连续 post 会饿死定时器（采样出现 693ms 空洞）—— 改用
    `scheduler.yield()` / `scheduler.postTask('background')`，兜底 `setTimeout(0)`。

### 三、本轮已改 / 提交（全部已 push 到 `origin/main`）

- `36404fa fix: 多文件导入文章共用同一时间戳，目录排序稳定`
  - 修门禁里一个不相关的毫秒跨帧 flake（`useArticleImport` 批内每篇各取 `new Date()`）。
- `e6b12a6 perf: 词库整库落盘分片异步化，修拼写输入卡顿`
  - `src/core/vocab/sentenceTexts.ts`：新增 `compactSentenceTextsAsync`（结果与同步版逐例相等，
    4ms 预算分片让出主线程）；
  - `src/adapters/vocabPayload.ts`（新增）：分片 JSON 序列化 + 64KB 分片 UTF-8 编码 + `Blob`；
  - `src/adapters/vocabRepo.ts` / `src/core/ports.ts`：
    - `PUT /vocab` 改传 Blob（fetch 同步开销 140ms → 1–2ms）；
    - `IdbVocabRepo.saveSerialized(blob, { count })` 直接把整库 JSON Blob 存 IndexedDB，
      快照格式 `{ value, count }`（兼容旧对象格式和旧快照）；
    - `HybridVocabRepo.load` 先 `isDirty()` 再决定是否解析本地 Blob，在线加载不白读 26MB；
  - 测试：`sentenceTexts.test.ts` 新增异步一致性/让出用例、`vocabPayload.test.ts` 新增、
    `vocabRepo.idb.test.ts` 新增 Blob 读写/快照用例、`vocabRepo.hybrid.test.ts` 适配 Blob body；
  - 文档：`docs/PERF-NOTES.md` §27、`docs/STORAGE.md`、`docs/TESTING.md` #92。
- `8d3f257 docs: 补充拼写卡顿复盘与词库增量落盘根治方案`
  - 在 §27 里补充「为什么没早发现」与 5 条后续方案（增量保存、按 item 缓存、Worker 前提、
    输入期间延后落盘只能当保险丝、压缩/流式上传的局限）。

### 四、验证与服务状态（交接时）

- `npm run gates`：**390 个测试文件通过，3355 passed / 5 skipped**；tsc、server typecheck、
  上帝文件/hook/架构 R1–R10、vocab-sense、ESLint 全绿。
- 最新构建：`dist/index.html` 引用 `assets/index-Br3r3hzv.js`。
- 5173 已用新生产代码重启（交接时 PID `155807`），`GET /api/store/status` 正常，
  `GET /reader` 返回同一 `assets/index-Br3r3hzv.js`；用户需要刷新旧标签页。
  - 注意：停止脚本检查时发现服务当时已不在运行，随后重新 `./启动服务.sh` 拉起。
- 隔离测试用的 5190 服务与临时 Chrome 已停掉；`/tmp/opencode/*.mjs` 是临时 CDP 脚本，不在仓库。
- **回滚注意**：SQLite schema 本轮未变（仍 v17）；但新版写出的 IndexedDB 词库记录是 **Blob**，
  旧前端代码只认对象格式，降级前若要保留离线兜底需注意兼容（正常走 SQLite 不受影响）。

### 五、这轮只是止血：真正的根治方案（下次优先）

当前方案保留了原有整库协议，只是把主线程同步全量序列化拆成异步分片；**每次评分仍上传 28MB、
服务端仍要解析/写入约 1.4–1.9 秒**。下次建议按下面顺序推进：

1. **首选根治：增量保存 + 服务端规范化/按 item 存储（推荐先做）**
   - 协议：新增 `PATCH /api/store/vocab/delta`（或 `POST /vocab/patch`）：
     请求带 `baseUpdatedAt`（或 `X-Vocab-Base`）+ 变更条目，例如
     `{ upserts: VocabItem[], removes: string[], articleEntries?: ... }`；
     如果一次操作改了多种字段（导入/自动补全/批量编辑），继续走现有整库 PUT，不强行拆分。
   - 服务端（关键：不能只在客户端省流量，否则服务端仍 parse/stringify 26MB）：
     - 现状 `server/sqliteStore.ts` 的 `vocab` 表是单行 `payload TEXT`（压缩存），
       `saveVocab` 里 `JSON.stringify(lib)` + `rebuildVocabProjection`；派生表 `words` 等已存在。
     - 推荐把词库主存拆成 `vocab_items(id PK, payload TEXT, updated_at)` +
       `vocab_article_entries` / `vocab_sentence_texts` / `vocab_tombstones` / `vocab_meta`
       （或至少把 items 按 id 存储），`GET /vocab` 仍组装完整 `VocabLibrary` 返回；
       单条 delta 只 UPDATE 一行 + 增量 `rebuildVocabProjection`（已有增量参数 `prevLib`，
       可进一步改成按单个 item 更新，避免每次把 `prevLib/nextLib` 全量 `JSON.stringify` 比较）。
     - schema 升到 v18（迁移前自动备份，参考 `docs/STORAGE.md` / `sqliteMigrations.ts`）；
       `GET /api/store/db`、`/export`、`vocab_snapshots`、手机同步/备份仍要工作：
       快照可改为「周期性整库快照 + 增量 op 日志」或只在显式导出/定时拍整库。
     - 冲突：`baseUpdatedAt` 不匹配返回 409；客户端 `mergeLibrariesForSync` 合并后重新提交
       delta 或退回整库 PUT；学习评分连续操作已有串行队列，delta 天然按序。
   - 客户端：
     - `VocabRepoPort` 增加可选 `saveDelta?(delta)`（或让 `save` 接受变更集）；
       `vocabSaver`/`useStudyGrading` 从当前“传整库”改为传 `{ items: [changedItem] }`；
       `recordUnknown`/`recordLearnPass`/拼写 miss 等目前大多只改一个 item；
     - 本地 IndexedDB 镜像改成按 item 写（`library` 不再每次全量 Blob 写），快照按周期；
       离线时仍落 delta/整库兜底；
     - 保留本轮的 `serializeVocabPayload` 给整库 PUT（导入/备份/迁移/冲突合并用）。
   - 验收：单次评分请求体 KB 级、主线程无 26MB 序列化/structuredClone、IndexedDB 只写一条；
     delta 与整库 PUT 结果一致（契约测试）、409 合并、离线转在线、导出/备份/快照恢复、
     手机同步与 schema v18 迁移全部有测试；CDP 复跑「评分后立刻连打 50 键」。
2. **中期低风险方案：按 item 缓存序列化片段（不改协议）**
   - 评分只新增/改一个 item，其他 item 引用不变；用 `WeakMap` 按 item 缓存 compact 后的 JSON /
     UTF-8 片段，保存只重编码变化项；`new Blob(parts)` 拼装（Blob 构造 ~15ms）。
   - 仍需服务端接收整库（上传/落库耗时保留），但客户端 CPU 可从 ~700ms 降到几十 ms。
3. **Worker 方案的前置条件**
   - 不要把 26MB 对象直接 `postMessage` 给 Worker：实测 `structuredClone` 946ms 主线程，
     反而更卡；要配合增量 patch 或转移紧凑字节（Uint8Array/Blob）才有意义。
4. **只做输入期间延后 flush 不建议当主方案**
   - 可做保险丝（输入聚焦/最近按键期间推迟，blur/退出/空闲再写），但进程崩溃/强杀有丢失风险，
     不能替代增量保存。
5. **压缩/流式上传只是辅助**
   - gzip/br 减小网络体，服务端仍要解压/解析；增量保存后更不必优先做。

### 六、下次开工建议顺序

1. `git pull`（已含本轮 3 个 commit，最新 handoff 文档也在此提交中）。
2. 先读：`docs/PERF-NOTES.md` §27、`docs/TESTING.md` #92、`docs/STORAGE.md` 新镜像说明、
   本文件。
3. 若要根治：先定 delta 协议 + schema v18 方案（建议先写一份短设计/迁移清单再动代码），
   先做服务端表/契约测试，再接客户端 `saveDelta` 与 IndexedDB 按 item 镜像，最后删整库自动保存路径
   （保留导入/备份整库入口）。每一步单独 commit + `npm run gates`。
4. 回归验证：重跑 CDP「进入组末拼写立刻 50 键」，并观察 PUT 体大小/服务端耗时是否降到 KB 级；
   再用真实 5173 刷新验证（开发用 5174）。
5. 如暂不做增量，至少把本轮异步整库保存保留，并考虑加一条大词库保存预算测试；不要再把全量
   `compactSentenceTexts` / `JSON.stringify` 放回主线程同步路径。

---

## 2026-12-04（第三轮：两条索引都补齐成「不回表」）

> 起因是用户说「债还剩两条」：① 选择器虚拟滚动 ② `title` 没索引、没 FTS5。
> 结果两条都没照原样做 —— ② 上一轮已经把索引建了但**建得不完整**，① 量下来**还没到阈值**。
> **这一轮没有改一行 SQL**，全部收益来自索引列。

### 结论先说

| 原来的判断 | 实际情况 |
|---|---|
| `title` 没索引（第二轮已建 v15） | 建了，但**漏了要返回的 `created_at` / `updated_at`** → 每行回表，17.7ms 而不是 0.11ms |
| 「17ms 已经是索引的极限」 | 不是。补成覆盖索引后 **0.11ms（160 倍）**，只多 0.05MB |
| 选择器要虚拟滚动 | 1,033 篇实测不卡（首屏只加载当前这本 66 篇）。**没到阈值，记进 `TODO.md` T1** |
| 日志打开 120ms 是传输问题 | 不是。响应体 **2.1MB**，gzip 之后才 642KB；**80ms 是 SQL + 映射** |
| 投影只有 0.44MB | **错，实测 2.1MB**。只算了「有 `at` 的文本」，漏了整句 text、全部 14,407 条词条、JSON 开销 |

### schema v15 → v17

- **`SCHEMA_V16`**：`DROP` + `CREATE` 重建 `idx_articles_catalog`，把 `created_at` / `updated_at`
  追加进索引。**为什么必须新开版本而不是改进 v15**：`CREATE INDEX` 遇到同名索引会静默跳过、
  不会改列，已经跑过 v15 的库永远拿不到新列。
- **`SCHEMA_V17`**：新建 `idx_lang_points_article_sentence(article_id, sentence_id, ordinal, id,
  source, structure, grammar, at)`。病根是 `EXISTS (lang_points WHERE article_id = s.article_id
  AND sentence_id = s.id)` 只有两个**单列**索引，SQLite 只能挑一个用、回来再核对另一列。
  **`article_id` 必须在前** —— 换成 `(sentence_id, article_id)` 等于没建。

### 实测（真实库 `data/xueba.db` 副本，1,033 篇）

| 查询 | 无索引 | v15 | v16 / v17 |
|---|---|---|---|
| 目录第一页 | 92.1ms | 17.5ms | **0.11ms** |
| 目录第 2 页（keyset） | 91.7ms | 17.8ms | **0.13ms** |
| 标题搜索 `%econom%` | 90.2ms | 0.4ms | **0.30ms** |
| 语言点投影的句子查询 | 38.5ms | 38.5ms | **14.4ms** |
| 语言点投影（SQL + 映射） | — | 120.6ms | **81.2ms** |

迁移 130ms，索引合计 8,756KB → 9,988KB（+1.2MB），库 94.5MB。
迁移已在用户库上跑过（重启 5173 时自动执行，备份 `data/backups/xueba-v15-*.db`），
重启后 `PRAGMA user_version = 17`、两条索引都在、句子查询计划已变成
`SEARCH lp EXISTS USING COVERING INDEX idx_lang_points_article_sentence (article_id=? AND sentence_id=?)`。

### 服务端接口实测（重启后，`/api/store/*`）

`/health` 200（`version: 17`）、`/books` 200（14 本 / 1033 篇）、目录第一页 200（100 条
`hasMore=true`）、`"单篇"` 第 2 页正常收尾、搜索 `q=econom` 200（23 篇）、
`/articles/digest?limit=200` 200（63 篇）。`limit=500` 翻 3 页去重 **1,033 篇，不漏不重**。

稳态耗时（含 JSON + gzip + 传输，连打 6–8 次取 min / 中位）：

| 接口 | min | 中位 | 响应体 |
|---|---|---|---|
| `/health` | 3.6ms | 15.2ms | 极小 |
| `/books` | 4.3ms | 15.3ms | 1KB |
| `/articles/meta?limit=100` | 3.6ms | 14.4ms | 21KB |
| `/articles/meta?q=econom` | 1.9ms | 12.9ms | 5KB |
| `/articles/digest?limit=200` | 132ms | 137ms | 2159KB（gzip 642KB） |

**digest 那 132ms 没降到「80ms 量级」，得说清楚**：v17 只治了句子段（38.5 → 14.4ms），
剩下的账是 —— 篇目录 0.2ms + 句子 15.0ms + 语言点 8.6ms + **词条 32.5ms** + JSON 7.5ms
≈ 64ms 的 SQL/序列化。直接调 `store.listArticleDigestPage()` 绕开 HTTP 实测 **81.2ms**
（差的十几毫秒是行映射），再加 HTTP 与传输约 50ms 就是 132ms。
另外**首次**请求还要叠一次 gzip 66ms（连打 8 次：180 → 144 → 138 → 143 → 133 → 121 → 146 → 131，
缓存在工作，body 稳定 sha1 一致）。词条段那 32.5ms 是 `lang_point_terms` **整表**
（14,407 行恰好等于全表），试过五种替代方案都更差或只赚 12ms —— 判断为**不做**，
记进 `TODO.md` T5。

### 这轮的测试

- `server/sqliteStore.digestIndex.test.ts`（**新增，4 条**）：v17 索引列顺序、句子查询
  `USING COVERING INDEX`、语言点段免回表、从 v16 升级到 v17 的迁移。
- `server/sqliteStore.catalogIndex.test.ts`（5 → **6 条**）：三处断言从 `USING INDEX` 改成
  **`USING COVERING INDEX`**（`USING INDEX` 正是 v15 的病），新增 v15→v16 迁移用例。
- 两份都**只盯查询计划，不盯毫秒** —— 毫秒随机器/页缓存抖，计划不抖。

### 刻意没做的

- **选择器虚拟滚动**：`TODO.md` T1，触发条件「单次渲染 > 2,000 节点」。到时候用
  `IntersectionObserver` 做**组级懒渲染**，**别引 `react-virtual`**（折叠/搜索/当前项高亮三套交互，
  套库反而写更多适配），并注意 `revealCurrent()` 要改成「先跳组、再组内定位」。
- **FTS5**：`TODO.md` T2，触发条件「> 2 万篇」或要做正文搜索。
- **词条段那 46ms**：`TODO.md` T5。`lang_point_terms` 要按 `lang_point_id IN (3,293 个 id)` 取
  14,407 行 —— **恰好是整张表**，seek 基本白做。试过五种方案（前缀范围扫 59ms / 临时表 JOIN
  118ms / `group_concat` 46ms / 去掉 `ORDER BY` 16ms），唯一治本的「加 `article_id` 冗余列」
  是 21.8ms，**只赚 12ms**，不划算。

### 给下一个 agent 的两句话

1. **看到「已有索引还慢」，第一件事是 `EXPLAIN QUERY PLAN` 看有没有 `COVERING`。**
   这一轮两个病都是「索引在，但查询没能在索引里完成」—— 一次漏返回列，一次谓词列顺序反了。
   都是 20–40 倍差距，都不改 SQL。
2. **写性能断言别写 `USING INDEX`，要写 `USING COVERING INDEX`。** 前者会把回表状态也放过，
   v15 就是这么混过去一整轮的。

## 2026-12-04（还债：分页之后的四处全量读取）

> 给下一个接手的 agent：先读根目录 `AGENTS.md`（新增了「读写只碰需要的那一块」一节）、
> `docs/ARCHITECTURE.md` **§三·十二**、`docs/PERF-NOTES.md §20–§25`。
> 2026-12-03 那轮把目录/正文分层 + 按书分页做完了，但分页只治了「首屏和目录」——
> 这一轮把剩下的四处「规模不随分页走」按顺序清掉了。

### 当前状态

- 分支 `main`，HEAD 见 `git log -1`；本轮工作树见 `git status`。
- **schema 现在是 v17**（第一轮无变化；第二轮 v15、第三轮 v16 + v17，见上）。
- 服务：5173 是常驻 prod；开发用 `dev.cmd` / `npm run dev:5174`。
  **5173 上若还是旧进程，`/api/store/books`、`/api/store/articles/digest` 会 404**，
  要用新接口得重启服务（`node server/stop.ts` → `node server/silent-start.ts`）。

### 这轮清的债（对应 12-03 交接的「建议顺序」第 5–7 条）

| # | 债 | 做法 | 提交 |
|---|---|---|---|
| 7 | 保存 / 导入后 `repo.list()` 回读整库 | `core/savedList.ts` 的 `applySavedPatch` + `SavedListUpdate`，单篇写只并那一条 | `a6e08a3` + `ab2f60a` |
| 5a | 标题搜索留在客户端（分页后静默搜不到） | 搜索挪服务端 `?q=` + `likePattern` 转义；去抖 250ms；游标按「范围+搜索词」分开（`catalogKey`） | `42a0df8` + `bd7f0ff` |
| 6 | 日志 / 打印 / 浏览 / 自动补全拉 23.7MB 整库正文 | 新增 `GET /articles/digest` 语言点投影（实测 2.1MB）+ `useArticleProjection`；只剩导出拉全量 | 见下 |

### 这轮新增的关键文件

- `server/articleDigest.ts` + `server/sqliteStore.digest.test.ts`（11 条）
- `src/core/articleDigest.ts` + `.test.ts`（15 条）+ `.contract.test.ts`（5 条，钉两端口径）
- `src/reader/hooks/useArticleDigest.ts`（拉投影，`rows: null` = 没拉到）
- `src/reader/hooks/useArticleCatalog.ts`（拉全库轻量目录，打印索引 / 词库浏览用）
- `src/reader/hooks/useArticleProjection.ts`（把上面两个 + `fullEnabled` 打包成一个出口）
- `src/core/savedList.ts`（`applySavedPatch` / `orderSavedArticles`）

### 这轮立的规矩（**这才是重点，别只当修法看**）

这次连着四次踩到同一个形状：**数据长大了，读取形状没变**，而且它**不报错**。
所以规矩不能只写在交接文档里，已经落到三处可执行的地方：

1. **`docs/ARCHITECTURE.md` §三·十二**：「读写都要只碰需要的那一块」——
   目录/内容分开、要扫全库就加投影、搜索跟着数据走、写只碰动过的那几条、
   `null` ≠ 空数组、全量入口唯一；后面附**落地顺序**（服务端纯函数 → 契约测试 →
   adapter 可选方法 + 离线兜底 → 视图层一次删净旧调用点）和「顺序错了会返工」。
2. **`AGENTS.md`**：「读写只碰需要的那一块（硬规则）」——开工前四问 + R10 + `null` 语义。
3. **架构门禁 R10**（`tool/check_architecture.mjs`）：`src/reader/` 下出现
   `ensureSavedFull(` 或 `.list()` 直接失败，白名单只有 `useArticleBootstrap` /
   `exportFiles` / `backupIO`。**已实测能拦**（临时造一个违规文件即报错，随后删掉）。
4. **`docs/TESTING.md` §3 踩坑 82 / 83**：82 = 性能债不会自己报错，只有量才拦得住；
   83 = hook 测试里 `renderHook` 回调内新建 ref = 永远拉不到数据（这轮撞了两次，
   失败长相极误导：`expected undefined to deeply equal [...]`）。

### 仍然没做的

> 2026-12-04 第二轮已处理掉原第 2 条（标题搜索没索引）：见 `docs/STORAGE.md` 的 **v15 / v16 索引**。
> 剩下的四条**都写进 `TODO.md` 的「潜在技术债」**，每条带量级阈值 —— 没到阈值别提前优化。

1. **文章选择器虚拟滚动**（`TODO.md` T1）：上限还是「一页 100 条 + 手动加载更多」。
   实测 1,033 篇不卡；单次渲染 **> 2,000 个节点** 再动。
2. ~~**`title` 上没索引、没有 FTS5**~~ → **索引已做**（v15 建、v16 补齐成覆盖，搜索 90ms → 0.3ms）；
   **FTS5 仍未做**（`TODO.md` T2）：`LIKE '%词%'` 的前缀通配符用不上 B 树，
   十万级 / 正文搜索要靠 FTS5，触发条件是 **> 2 万篇**。
3. **启动对账仍延后**（`TODO.md` T3）：现在只有打开**导出面板**才触发
   `ensureSavedFull()` → `reconcile()`；纯阅读不导出的用户，离线改动可能迟迟不同步。
4. **`HybridArticleRepo.list()` 仍是全量兜底路径**（`TODO.md` T4，老服务端 / 离线），
   这是有意保留的退路，不是漏改。
5. **语言点投影的词条段 46ms 没优化**（`TODO.md` T5）：`lang_point_terms` 有 14,407 行、
   取它就是全表扫，试过五种更差的方案，唯一治本的加冗余列只赚 12ms。整份投影 87.5ms 够用，
   触发条件是词条 **> 5 万条** 或投影 **> 200ms**。

## 2026-12-04（第二轮：目录查询的覆盖索引）

> 这一轮只做一件事，但推翻了我上一轮写在交接里的判断，所以单独记。

**上一轮留下的判断是错的**：我写的是「`title` 上没索引，十万级要靠 FTS5」。
实测下来，**1,033 篇时目录翻页和标题搜索各要 90ms，而根因不是 `LIKE`**。

**根因**：`articles` 是一行装着整份 payload 的宽表（实测 25.0MB / 6306 页）。
目录查询要读 `title` / `book` / `source_key` / `created_at`，这些列**都不在主键索引里**，
SQLite 只能 `SCAN articles` + `USE TEMP B-TREE FOR ORDER BY` —— 整表扫完再排序。

关键对照（同一张库，只改 SELECT 的列）：

| 语句 | 耗时 | 计划 |
|---|---|---|
| `SELECT id FROM articles` | 0.45ms | `SCAN articles USING COVERING INDEX sqlite_autoindex_articles_1` |
| `SELECT title FROM articles` | **92.2ms** | `SCAN articles` |
| `SELECT id, title FROM articles` | **92.3ms** | `SCAN articles` |
| `... WHERE title LIKE '%zzz%'`（0 命中） | **91.8ms** | `SCAN articles` |
| `... WHERE LENGTH(title) > 0`（不 LIKE） | **90.7ms** | `SCAN articles` |

→ **只要有 `title`，90ms 就到手了，跟搜不搜、排不排序无关。** 因为 `articles` 主键是
`id`（非覆盖的普通行存），要拿任何非索引列都得回表读 payload 所在的页。

**修法**：`SCHEMA_V15` 建表达式覆盖索引

```sql
CREATE INDEX IF NOT EXISTS idx_articles_catalog ON articles(
  COALESCE(created_at, updated_at), title, id, book, source_key
);
```

效果（真实库 `data/xueba.db` 副本上跑 v15 迁移实测）：

| 查询 | 迁移前 | v15 | v16（覆盖，最终） |
|---|---|---|---|
| 目录第一页 | 92.1ms | **17.5ms** | **0.11ms** |
| 目录第 2 页（keyset） | 91.7ms | **17.8ms** | **0.13ms** |
| 标题搜索 `%econom%` | 90.2ms | **0.4ms** | **0.30ms** |

迁移耗时 1.6s（99MB 库），库体积 94.4 → **94.5MB**（索引 0.13 → 0.18MB）。

**17.5ms 不是终点，v16 才是 —— 这是本轮最值钱的一课。** 上面那次「加索引后还有 17ms」
其实是**回表**的价钱：v15 的索引带了 `book` / `source_key`，却漏了目录行**要返回的**
`created_at` / `updated_at`，于是每命中一行都得回数据页取这两列。计划当时是
`SCAN articles USING INDEX`（有索引、但没覆盖），不是 `USING COVERING INDEX`。
v16 先 `DROP` 再重建同名索引补齐这两列，17.7ms → **0.11ms（160 倍）**，多花 0.05MB。

**三条必须记住的约束**（已写进 `docs/STORAGE.md`）：
1. 索引第一列是**表达式** `COALESCE(created_at, updated_at)`，必须与
   `server/articlePaging.ts` 的 `META_ORDER_KEY` **逐字一致**，否则 SQLite 认不出来、
   照样 temp b-tree 排序 —— 也就是说**以后改排序键，必须同时改索引**。
2. **索引必须把 SELECT 要返回的列全带上**。少一列就整体作废，从 `COVERING` 退回回表 ——
   「差不多」在这里不存在。v15 漏两列 = 慢 160 倍。
3. 搜索仍是 `title LIKE '%词%'`，**前缀通配符用不上 B 树**。它快是因为只扫 0.18MB
   索引页而不是 25MB 数据页，**不等于有了全文索引**。十万级 / 正文搜索仍要 FTS5。

**回归测试盯查询计划，不盯毫秒**：`server/sqliteStore.catalogIndex.test.ts`（6 条）断言
计划里出现 **`USING COVERING INDEX idx_articles_catalog`** 且**没有** `TEMP B-TREE`。
注意断言里必须有 `COVERING` —— 只写 `USING INDEX` 的话，v15 那种回表状态也会通过
（我们就是这么放过它一整轮的）。毫秒数随机器/缓存波动，计划不会。

**遗留的债**：`TODO.md` 新开了「潜在技术债」一节（T1 虚拟滚动 / T2 FTS5 / T3 启动对账 /
T4 全量兜底 / T5 词条段 46ms），每条都写了**量级阈值**和「到时候怎么改」。没到阈值就别提前优化。

## 2026-12-03（文章库扩容 / 首屏性能）

> 给下一个接手的 agent：先读根目录 `AGENTS.md`、`docs/ARCHITECTURE.md`、`docs/TESTING.md`，
> 再看本条和 `docs/PERF-NOTES.md §19 / §20`。**目录/正文分层 + 按书游标分页都已完成**；
> 剩下的债是「日志 / 打印 / 全库浏览 / 导出仍拉全量正文」和「选择器虚拟滚动 / 标题搜索」。

### 当前状态

- 分支 `main`，**HEAD `818a27c` + 本轮两个提交，尚未 push**（起始点 `1eb68ca` 时领先 20 个）。
- 无 schema 变化；没有新增 HTML 入口 / 路由。
- 实时数据：**1,182 篇已保存文章 / 16 本书**（15 期 The Economist EPUB + 原来的 2016-09-10 期）。
  2026-12-16 补导 `2026-12-05`（75 篇）与 `2026-12-12`（73 篇），命令
  `npx vite-node tools/import-te-epub.mjs --issue=YYYY-MM-DD`（服务端 5173 需在跑）。
- 服务：5173 是常驻 prod（`mode: "static"`，服务 `dist/`）；开发用 `dev.cmd` / `dev.sh` /
  `npm run dev:5174`（或 `dev:all`），不要把 dev 起在 5173。
- 门禁：`npm run gates` 全绿 —— **374 个测试文件 / 3212 passed / 5 skipped**，
  tsc + server typecheck + 上帝文件 + hook 体量 + 架构 R1–R9 + vocab-sense + ESLint 全过。

### 用户这轮的目标

1. 导入 13 期 The Economist（EPUB）后，文章库从 66 篇涨到 1,033 篇，首屏明显变慢。
2. 文章选择器要能一直按「某一期 / 某一本书」筛选，例如 `20160910`、`20260905`；
   **不希望所有文章一起加载、一起被 React 绘制**。
3. 长期目标：书到 1,000,000 本时，不能靠 gzip 硬扛；目录要分页、正文要懒加载。
4. PDF 导入保留；MOBI 暂缓；EPUB 导入可用。

### 这轮已经做完

#### 1. EPUB 批量导入与清洗

- 下载了 13 期 TE EPUB，放在外部目录 `I:\TE\TE-YYYY-MM-DD\TE-YYYY-MM-DD.epub`；
  下载器 `I:\TE\_tools\te-sync.mjs` 已加 `epub`（项目外文件，不进 git）。
- 项目内导入脚本：`tools/import-te-epub.mjs`。
- EPUB 解析修了两件事：
  - 合并 Calibre 的 `_split_000` / `_split_001`；
  - 用 `te_article_title`，去掉栏目标题、日期、下载页脚。
- 文章 id 是确定性的：`saved:te:YYYY-MM-DD:NNN`。重复导入会更新同一 id，并清掉该期旧 id。
- 现在共 14 本书：2016-09-10 原 66 篇 + 2026-09-05 到 2026-11-28 的 13 期。

#### 2. 首屏不再拉整库正文（核心提交 `1eb68ca`）

- 新增 `GET /api/store/articles/meta`：
  - 只查 `id / title / book / source_key / created_at / updated_at`；
  - 不读文章 payload 正文；
  - 走 gzip。
- 启动流程 `useArticleBootstrap` 现在是：
  1. 拉目录元数据；
  2. 只拉 `reader:last` 那一篇的完整正文（`GET /articles/:id`）；
  3. 其余文章先用「元数据占位」渲染目录。
- 占位对象 `SavedArticle` 的 `text / paragraphs / sentences` 都是空的；
  真正打开哪篇，才通过 `loadSavedById(id)` 拉哪篇。
- `useArticleOpen.ts` 已改成 async：
  - 恢复上次文章：如果有全文直接用，否则 `loadSavedById`；
  - 选择器点已保存文章：有全文直接用，否则按 id 拉；
  - 从内置原文打开：保存过但只有元数据时，按 id 拉全文。
- 全量正文只在需要时通过 `ensureSavedFull()` 懒加载：
  - 学习日志；
  - 打印 / 全库浏览；
  - 导出备份 / 导出文章包。
- `createExportFiles` 的 `exportAll` / `doExportArticlePackage` 已改成 async，
  导出前先 `ensureSavedFull()`，避免把占位对象当成空文章导出。
- 启动时的对账 `reconcile()` 不再自动跑；只有 `ensureSavedFull()` 真正拉全量时才顺手跑。

#### 3. 按书筛选

- 顶栏已有持久下拉：`reader:savedBook`，值可以是 `全部` / `单篇` / 书名。
- ~~当前实现仍然是从「全量元数据」里分组，再只显示选中的书；
  **它减少的是绘制 / 显示范围，还没有减少 `/articles/meta` 的请求体积。**~~
  同日第二轮已改成真正的服务端分页，见下节 4。

#### 4. 按书 + 游标分页（同日第二轮）

**服务端**

- 新 `server/articlePaging.ts`：游标 `{ at, title, id }` 的 base64url 编解码、
  `META_ORDER_KEY = 'COALESCE(created_at, updated_at)'`、
  `META_BOOK_KEY = "NULLIF(TRIM(COALESCE(book, '')), '')"`、
  `META_PAGE_LIMIT_DEFAULT = 100` / `META_PAGE_LIMIT_MAX = 500`、
  `parseBook`（三态：不带 = 全部、`book=` = 单篇、有值 = 那本）、`parseLimit`。
- `Store` 加 `listArticleMetaPage({ book?, cursor, limit })`（keyset：`LIMIT limit+1` 判 `hasMore`）
  与 `listArticleBooks()`（`GROUP BY book`）。
- `GET /books` → `{ ok, books, total }`；`GET /articles/meta` 读 `book` / `cursor` / `limit`，
  **坏游标回 400**（不是静默当第一页）。
- `listArticleMeta()` 的排序也统一成 `COALESCE(created_at, updated_at), title, id`
  （原来是 `updated_at` 倒序，读一篇就把它顶到最前，上一篇/下一篇会跟着换对象）。

**前端**

- `core/articleMetaPaging.ts`（纯函数）：`pageMeta` / `allMetaPages` / `summarizeBooks` /
  `encodeMetaCursor` / `decodeMetaCursor`（坏游标回 `null` 当第一页，**不白屏**，
  与服务端回 400 是有意的差异）。
- `ArticleRepoPort` 加可选 `listMetaPage?(query)` / `listBooks?()`；
  `HybridArticleRepo` 在线走接口，离线用 `pageMeta` / `summarizeBooks` 算同一页。
- `useArticleBootstrap` 重写：状态里多了 `savedBook`（决定拉哪一本）、
  `cursors`（范围 → 下一页游标）、`inflight`；返回 `savedHasMore` / `savedLoadingMore` / `loadMoreSaved`。
  首屏只拉「当前选中书的第一页」；老服务端没有分页接口时**退回全量 `list()`**（不会空目录）。
- `ReaderScreen` → `ReaderToolbarZone` → `ReaderToolbarHost` → `ReaderToolbar` 一路透传
  `savedPaging`；`ArticlePicker` 底部加「加载更多 ↓」（`.picker-more`，虚线框，
  拉的时候禁用并显示「正在加载…」）。
- 存下来的书如果已经不存在了（删了 / 换机器），自动回落 `全部`，不会停在空目录。

### 实测结果

在 1,033 篇、prod 5173 下：

- `GET /api/store/articles`：**24.9MB 明文 / 4.15MB gzip**（现在启动不再请求它）。
- `GET /api/store/articles/meta`：**约 222KB 明文 / 40KB gzip**（全量；分页后单页更小）。
- 首屏正文：**约 1433ms → 492–633ms**。
- 启动网络只剩：
  - `/api/store/health`
  - `/api/store/learning`
  - `/api/store/books`（分页后的新接口）
  - `/api/store/articles/meta?book=&cursor=&limit=100`（一页，不再全量）
  - `/api/store/vocab`
  - 当前这一篇 `/api/store/articles/:id`（约 24KB）
- 不再出现启动时拉 `/api/store/articles` 的请求（除非服务端是老版本、没有分页接口）。

### 关键文件

- `src/reader/hooks/useArticleBootstrap.ts`
  - 元数据占位、`ensureSavedFull()`、`loadSavedById()`；
  - 分页：`savedBook` / `cursors` / `inflight` / `savedHasMore` / `savedLoadingMore` / `loadMoreSaved`。
- `src/reader/hooks/useArticleOpen.ts`
  - 恢复 / 选择文章时按 id 拉正文（**跨页的文章也靠这条链**）。
- `src/reader/hooks/useReaderDoc.ts` / `useArticleWorkspace.ts`
  - 已把 `loadSavedById` 传进文章打开链。
- `src/reader/ReaderApp.tsx`
  - 面板打开时触发 `ensureSavedFull()`；导出也接了这个函数。
  - 目录那组视图模型从 `savedCatalogModel.ts` 拼（上帝文件已贴上限，别再往这里塞字段）。
- `src/core/ports.ts`
  - `ArticleMeta` / `ArticleMetaPage` / `BookSummary` / `ArticleMetaQuery`；
    可选 `ArticleRepoPort.listMeta?()` / `listMetaPage?()` / `listBooks?()`。
- `src/core/articleMetaPaging.ts` / `server/articlePaging.ts`
  - 两端各一份游标与排序口径，契约测试钉死。
- `src/adapters/articleRepo.ts`
  - `HybridArticleRepo.listMetaPage()` / `listBooks()`；服务端不可用时用 `pageMeta` 在本地算同一页。
- `server/sqliteStore.ts`
  - `listArticleMeta()` / `listArticleMetaPage()` / `listArticleBooks()`。
- `server/storeApi.ts`
  - `GET /articles/meta`（分页）、`GET /books`，都 gzip。
- `src/reader/ArticlePicker.tsx`
  - 底部「加载更多 ↓」（`.picker-more`），`hasMore` / `loadingMore` / `onLoadMore` 三个可选 props。
- `src/reader/hooks/exportFiles.ts` / `exportTypes.ts`
  - 导出前懒加载全量正文。
- `src/reader/hooks/useArticleBootstrap.test.tsx`
  - 已覆盖「元数据占位 + 单篇正文 + ensureSavedFull」+「首屏第一页 / 游标翻页 / 切书 / 老服务端回退」。

### 已知限制 / 下一轮必须接着做

1. **~~`/articles/meta` 仍然一次返回全量 1,033 条。~~ 已做（2026-12-03 同日第二轮，见下节）。**
   已落地：`GET /books`（书目录 + 每本文章数，SQL `GROUP BY book`）、
   `GET /articles/meta?book=&cursor=&limit=`（按书 + 游标 keyset 分页）、
   首屏只拉当前选中书的第一页、选择器底部「加载更多 ↓」按游标往后翻。
   **仍未做**：文章选择器虚拟滚动 / 服务端标题搜索；SQLite FTS5 正文搜索。
   另外「全部」这个范围仍是「不带 `book` 参数」，从所有书里按
   `COALESCE(created_at, updated_at)` → title → id 的顺序翻页（不按书分组）。
2. **~~学习日志 / 打印 / 全库浏览 / 导出仍然会 `ensureSavedFull()` 拉全量正文。~~ 已做（2026-12-04）。**
   现在只有「导出备份 / 导出文章包」还调 `ensureSavedFull()`（它本来就需要整份正文）。
   其他面板改吃两种瘦身投影：
   - `GET /articles/digest`（`server/articleDigest.ts` + `core/articleDigest.ts`）→ 只有
     「带语言点的句子 + 语言点七字段」，**实测 2.1MB**（整库 payload 23.7MB，小 11.3 倍）。
     日志、全库浏览、跨文章语言点自动补全用它。
     ⚠️ 我一开始在文档里写的 0.44MB 是错的 —— 那个数只算了「有 `at` 的文本」，漏了整句 text、
     全部 14,407 条词条和 JSON 结构开销；第三轮实测纠正（见 `docs/PERF-NOTES.md §23`）。
   - `GET /books` + 分页目录 → 打印索引 / 词库浏览只要 `id` + 标题 + 别名（222KB 明文），
     按篇归属在词库自带的 `articleEntries` 里，正文一条都不读。
   接线全在 `src/reader/hooks/useArticleProjection.ts`（`digest` / `catalog` / `fullEnabled`），
   由 URL 面板状态开关，拉过不重拉。**门禁 R10 会拦**：`src/reader/` 下出现
   `ensureSavedFull(` 或 `.list()` 直接失败（白名单只有 `useArticleBootstrap` / `exportFiles` / `backupIO`）。
3. **~~跨文章语言点自动补全依赖全量正文。~~ 已做（2026-12-04）。**
   `useLibraryAutoFill` 现在吃 `useArticleProjection` 的 `articlesForAutofill`：
   投影拉到了就用投影（全库），没拉到才回退当前页。`null` 与空数组严格区分 ——
   `null` = 没拉到（回退），空数组 = 全库真没有（不能回退，否则冒出别处没有的篇）。
4. **启动对账仍延后（未变）。**
   离线新建 / 待上传的文章，要等 `ensureSavedFull()` 被**导出面板**触发时才 `reconcile()`。
   如果用户一直只阅读、不导出，离线改动可能迟迟不同步。这条没动过，仍是已知取舍。
5. **~~保存 / 导入后仍会 `repo.list()` 拉全量。~~ 已做（2026-12-04）。**
   单篇写路径（`useArticleSave` 的存 / 删 / 改名，`useArticleImport` 的新建 / 多文件 / EPUB）
   改成 `setSaved((prev) => applySavedPatch(prev, { upsert / remove }))`，
   只把动过的那几条并进目录，不再回读整库。口径收在 `src/core/savedList.ts`（见 ARCHITECTURE）。
   **例外（有意保留）**：`backupIO` 的覆盖导入 / 合并导入是整库级操作、且会跨页跨书，
   仍用全量刷新；那两处别改。
6. **元数据占位没有 `origin`。**
   文章选择器里的来源小标签要等 `loadSavedById` 拉到全文后才出现；不影响打开文章。

### 环境 / 命令备忘

- Windows + Git Bash；PowerShell 5.1 不要用 `&&` / 三元 / heredoc。
- 跑命令：
  ```bash
  & "D:\Program Files\Git\bin\bash.exe" -lc "cd /i/Examples/Stutterer && npm run gates"
  ```
- 服务：
  ```bash
  node server/stop.ts
  node server/silent-start.ts
  ```
- 健康检查：
  ```bash
  curl http://127.0.0.1:5173/api/store/health
  curl http://127.0.0.1:5173/api/store/articles/meta
  ```
- 性能探针在外部：`I:/.cache/temp/opencode/perf-probe.mjs`；不是项目文件，不要提交。
- 全量测试固定 `--pool=forks --maxWorkers=4 --minWorkers=1`。
- 机器只有 16GB 物理内存；不要开满并发。

### 回滚点

- 元数据/正文分层之前：`f506c3b`（首屏只取上次文章单篇）。
- 按书分页之前（全量 `/articles/meta`）：`6fcd7f1`。
- 本轮两个提交：`6fe3ef8`（服务端 API）、`818a27c`（仓储/客户端分页层）+ 首屏接线与文档。
- 再之前：`80ebe47`（按书筛选）、`b1f1571` / `3446f3d`（EPUB 导入修正）。
- 数据备份在 `data/backups/`；`data/`、`public/articles.json` 不进 git，换机器要单独带。
- 外部 TE 原件：`I:\TE\`；导入脚本：`tools/import-te-epub.mjs`。

### 给下一个 agent 的建议顺序

1. 先跑 `npm run gates` 确认起点是绿的。
2. ~~做 `/books` + `/articles/meta?book=&cursor=&limit=`~~ **已做**（commit `6fe3ef8`）。
3. ~~再把 `useArticleBootstrap` 改成「书目录 + 当前书元数据」~~ **已做**（首屏只拉当前书第一页）。
4. ~~文章选择器按当前书渲染；需要「全部」时用分页/搜索~~ **已做**（选择器底部「加载更多 ↓」）。
5. ~~**接着做**：文章选择器虚拟滚动 / 服务端标题搜索（1,033 篇现在还行，上万条会卡渲染）。~~
   **服务端标题搜索已做**（2026-12-04，`?q=` + `likePattern` + `useArticleBootstrap` 的去抖与
   `catalogKey`）。**虚拟滚动仍未做**：选择器上限还是「一页 100 条 + 手动加载更多」，
   上千条命中时渲染会慢。`title` 上还没索引，十万级要靠 FTS5（见第 8 条）。
6. ~~**接着做**：日志 / 打印 / 全库浏览 / 导出 / 跨文章语言点自动补全仍 `ensureSavedFull()` 拉全量正文。~~
   **已做**（2026-12-04）：加了 `GET /articles/digest` 语言点投影（实测 2.1MB，替代 23.7MB 整库）
   与 `useArticleProjection`（`digest` / `catalog` / `fullEnabled` 三条开关）。
   现在只有导出备份 / 导出文章包还拉全量 —— 那是它本来就需要的东西。
   **设计规矩已落成三处**（别只当这次的修法看）：`docs/ARCHITECTURE.md` §三·十二、
   `AGENTS.md` 的「读写只碰需要的那一块」、**门禁 R10**（`tool/check_architecture.mjs`）。
7. ~~**接着做**：`useArticleSave` / `useArticleImport` / `backupIO` 保存或导入后仍 `repo.list()` 拉全量。~~
   **已做**（2026-12-04，`src/core/savedList.ts` + `applySavedPatch`）：单篇存/删/改名与新建/多文件/EPUB 导入
   都只把动过的那几条并进目录；`backupIO` 的覆盖/合并导入是有意保留的全量刷新。
8. **可选**：给 `words` / `article_sentences` 上 SQLite FTS5 做正文搜索。
9. 每完成一个主题单独 commit，提交前跑门禁。

---

## 2026-12-01

### 当前状态

- 分支 `main`；无 schema 变化（纯前端 UI + 一个 core 纯函数）
- 提交：`d025854` `feat: 背单词重学重练显示第几个与剩余数量`（工作树干净）
- 同日后两件收尾：`7f42a24` `docs: 记录重学补考不加步骤进度的决定`、
  `9d19fbb` `feat: 普通复习队列提示本轮有几个重学词`
- 门禁：`npm run gates` —— 结果见本条末尾「验证」
- 本轮只做一件事：背单词「重学 / 重练」队列在卡片上方显示「第 X / Y 个 · 还剩 N 个」

### 用户原话 / 需求

> 在背单词重学重联中，能否也加上进度显示？（还剩多少个）

理解为：从考试「从头重学」或本轮小结「重练忘记的」进入的**重学 / 重练队列**，
卡片上方要像组末拼写一样显示「第几个 / 共几个 / 还剩几个」。
（「重联」按「重练」理解；如果用户其实指「重学补考」锤炼里的步骤进度，见下方「没做 / 待确认」。）

### 这轮做了什么

1. **进度口径收口**：新增 `src/core/vocab/progress.ts` 的 `roundProgress(index, total)`，
   返回 `{ position, total, remaining }`；position 从 1 起、越界夹到 total、remaining 不含当前词。
   由 `src/core/vocab.ts` 统一导出。组末拼写与重学重练共用这一份，不再各写 `Math.min` / `Math.max`。
2. **新组件**：`src/reader/panels/StudyRetryProgress.tsx`（+ `.test.tsx`）。
   卡片上方一条冷色进度：`♻️ 重学重练 · 第 X / Y 个 · 还剩 N 个` + 细进度条。
   `total` 用**实时 `queueLength`**，不是冻结的 `roundTotal`：
   重练里再评「忘记了」会把卡追加到队尾，若按冻结分母会显示「还剩 0」但下面还有卡。
3. **接线**：
   - `useStudySession` 返回 `retrying`（`startRelearn` / `retryForgot` 都走 `load(..., { retrying: true })`）。
   - `studyPanelModel.ts` 的 `StudyRoundView` 加 `retrying`；`StudyPanelFromModel` 映射。
   - `StudyPanel` 只在 `retrying && card` 的卡片分支渲染这条；`roundTest`（组末拼写）和
     `spellMiss`（判错确认页）分支不渲染，避免和它们自己的进度/判定界面叠一起。
   - `StudySpellingRound` 改用 `roundProgress`，行为不变。
4. **样式**：`src/reader/styles/04-study.css` 新增 `.study-retry` / `.study-retry-head` /
   `.study-retry-count` / `.study-retry-bar`（冷蓝，和「重学补考」的 `drill-relearn` 同色系）。
5. **测试**：
   - `src/core/vocab/progress.test.ts`（4 条：正常 / 最后一个 / 越界 / 空队列与 NaN）。
   - `src/reader/panels/StudyRetryProgress.test.tsx`（3 条：数字 + 进度条 / 最后一词 / 加练卡按实时队列算）。
   - `StudyPanel.test.tsx` 补 2 条：重学队列显示进度、普通一轮不显示。
   - `StudyPanelFromModel.test.tsx` 补 `round.retrying` 断言。
   - `useStudySession.nav.test.tsx` / `useStudySession.review.test.tsx` 各补一条
     `startRelearn` / `retryForgot` 后 `api.retrying === true`。
6. **文档**：
   - `docs/ARCHITECTURE.md`：SSOT 表新增「序列进度」一行；§三·二补一条来源说明。
   - `docs/TESTING.md` §4：新增人工用例「背单词 · 重学重练进度」。
7. **普通复习队列的重学提示**（同日后半段，见下方「没做 / 待确认」第 2 条）：
   - `src/core/vocab/studyView.ts` 新增 `relearnProgress(queue, index, items)`
     → `{ total, remaining }`（+ `.test.ts` 5 条）。
   - **每次渲染实时算**（用词库最新状态、按 id 去重、remaining 不含当前卡），
     不冻结、不在 hook 里存状态——用户 2026-12-01 要求「动态」。
   - 新组件 `src/reader/panels/StudyRelearnHint.tsx`（+ `.test.tsx` 6 条）。
   - `StudyRoundView.relearnTotal / relearnRemaining` → `StudyPanelFromModel` → `StudyPanel`：
     `retrying ? <StudyRetryProgress/> : <StudyRelearnHint/>`。
   - 样式 `.study-relearn-hint` 在 `src/reader/styles/04-study.css`（左侧一道冷蓝竖线，无进度条）。

### 没做 / 待确认

- ~~**如果用户说的「重学重练」其实是「重学补考」锤炼的步骤进度**~~ → **已确认不做（2026-12-01 用户拍板）**：
  用户原话「不需要，单个单词没必要有提醒」。`StudyDrill` 保持只显示
  `{step + 1}/{total} · 拼写/选词义/写搭配`，**不加「还剩 N 步」和进度条**。
  重学补考是**单卡评分门禁**（拼写 → 选词义 → 写搭配，三步按卡上数据动态取舍），
  不是一批词连考，所以没有「整批进度」可报；以后别再把它当漏做补上。
- **普通复习队列里的重学词**（`ReviewState.relearn > 0` 但整轮不是 `retrying`）→ **已做（2026-12-01 第二件事）**：
  用户原话「倒不如你直接做了，我看你的想法很好」，当时采纳保守形态（只报总数、开轮冻结）。
  同日用户看到效果后要求「变化为动态队列」（m00360），于是改成**实时重算 + 报剩余**：
  卡片上方一句 `♻️ 本轮有 N 个词在重学 · 还剩 M 个 · 答对两次才退出重学`。
  - **实时，不冻结**：`relearnProgress` 每次渲染按词库最新状态算；答对两次退出重学后
    N 和 M 会跟着变小。这是用户明确要的，**别再改回冻结**。
  - **仍然没有进度条**：实时口径下已退出重学的词直接从分母消失，
    `total - remaining` 不是「做完了几个」，拿它画条会说谎。
  - `remaining` 不含当前卡；加练让同一个词多次出场时按 id 去重。
  - 和 `retrying` 整轮队列互斥：那种队列有真分母，显示 `StudyRetryProgress`（带「还剩」），
    不再叠这句。
- 没有新增路由 / 没有改存储 / 没有 schema 变化。

### 验证

- 定向测试（7 个文件 / 58 passed）：
  `npx vitest run src/core/vocab/progress.test.ts src/reader/panels/StudyRetryProgress.test.tsx src/reader/panels/StudyPanel.test.tsx src/reader/panels/StudyPanelFromModel.test.tsx src/reader/panels/StudySpellingRound.test.tsx src/reader/hooks/useStudySession.review.test.tsx src/reader/hooks/useStudySession.nav.test.tsx --pool=forks --maxWorkers=4 --minWorkers=1`
- `npx tsc -b --pretty false`：通过（无输出）。
- `npm run gates`（第 1 次）：`tsc` / 静态门禁通过；测试 **3065 passed / 3 failed**。
  3 条都在 `server/storeApi.test.ts`（`GET /vocab` gzip / identity、学习快照 API），
  报 `TypeError: fetch failed → bad port`，与本次纯前端改动无关；
  同一文件单跑（`--pool=forks --maxWorkers=4`）**5 passed**。
- `npm run gates`（第 2 次，重跑）：**全绿** —— 364 文件 / **3068 passed / 5 skipped**；
  `tsc -b` + `typecheck:server` + 上帝文件 / hook 体量 / 架构 R1–R9 / vocab-sense / ESLint 全通过。
  第 1 次的 3 条是并发下的环境抖动，不是代码回归。

### 交接人下一步

1. 本轮已提交：`d025854`（工作树干净）。要改就在它上面继续；看 diff 用 `git show d025854`。
   提交里已包含代码、测试、ARCHITECTURE / TESTING / HANDOFF。
2. 若 `npm run gates` 有红，先看对应门禁：架构 R7（新 core 模块必须有同名测试，已加）、
   hook 体量、上帝文件、ESLint。
3. 按 `docs/TESTING.md` §4 的人工用例点一遍：
   复习点两个「忘记了」→「重练忘记的 N 个」看卡片上方；考试拼错 →「从头重学」看 1/1。
4. ~~和用户确认「重学补考步骤进度」是否也要~~ → 已确认**不做**（见上「没做 / 待确认」第 1 条），
   别再补。「普通复习队列里的重学词」已做完并改成**实时 + 报剩余**（第 2 条，提交 `9d19fbb` + 后续动态化），
   现在显示「本轮有 N 个 · 还剩 M 个」；**仍然别加进度条**（理由见上）。
5. 用户 2026-12-01 还勾选了「队列顺序也动态重排」（本轮中途变重学的词立刻插到当前卡后面），
   这一项**尚未实现**——它要改 `useStudySequence.advanceFrom` 的组末切组口径，风险比前两项大，
   单独做、单独跑门禁。

---

## 2026-11-01

### 当前状态

- 分支 `main`；schema **v12**（重新引入节流版 `learning_snapshots`）
- 门禁：`npm run gates` 全绿（340 文件 / 2980 passed / 1 skipped）；补 v12 迁移用例后
  `server/sqliteStore.test.js` 27 passed、`gates:static` 复跑绿

### 这轮做了什么

1. **背单词会话拆分**：`useStudySession` 498 → 445 行；卡面重置 / 导航与拼错锁 / 当前卡派生
   分别到 `useStudyCardReset` / `useStudyNavigation` / `core/vocab/studyView`，
   `changeSpelling` 并入 `useStudySpelling`。
2. **`src/ui` 测试补齐**：2 → 8 个测试文件，覆盖 `/` 主路由装配、横幅、块列表、播放条、
   循环行、录音面板；新增用例 mock `SessionStore` / `browserAudio` / `FishLayer`。
3. **hook 依赖豁免清理**：`react-hooks/exhaustive-deps` 21 → 1。setter / ref /
   内部账本动作（`bumpIfFirstNew` / `tally` / `noteForgot` / `requeue`）改 `useCallback`；
   唯一保留的是 `useApplyTaskResult` 的手写 `ApplyTaskParams` 字段表（类型加字段必须同步加）。
4. **首屏资源**：两张立绘 PNG 2.41 MB → 384px WebP 58 KB；PDF / EPUB 解析（JSZip）改按需
   `import()`，`ReaderRoot` 805.9 → 655.7 KB（gzip 257.7 → 226.1 KB）。500 KB 警告仍在：
   剩余是阅读页应用代码；把金句模块拆 manualChunk 会撞 `golden ↔ writingErrorReview`
   的真实循环依赖（Rollup `Circular chunk`），所以没硬拆。
5. **学习记录版本快照（v12）**：正常保存 10 分钟节流 + gzip + 最近 12 版；整份覆盖 / 重建派生 /
   恢复前额外拍；恢复时答题事件按 append-only 取并集。API：
   `GET/POST /api/store/learning/snapshots`、`POST /api/store/learning/snapshots/restore`。
   侧栏「导出全部（备份）」下方新增 `LearningSnapshots`（默认折叠，展开才拉列表）和
   `BackupHealth`（上次导出 >7 天变警示色 + 「下载整库」）。它只做逻辑回滚，异盘备份仍靠手动导出。
6. **修 AI 结果切篇串写**：Passé 的 s001/s002 被 Myanmar 篇的译文/语言点覆盖（旧 apply
   只按 `s001` 这类篇内 id 匹配）；现在 `createApplyTaskResult` 统一校验复制提示词时的
   `articleKey`，切篇直接拒绝。误写数据已清掉（s001/s002 的 `translation` / `languages` 置空），
   修前备份 `data/backups/xueba-before-passe-repair-2026-11-01T08-05-39-478Z.db`。

### 下一轮优先

1. 用真实 AI 批改 JSON 做一轮回归样本（重点看 `original` 近似改写会不会被严格解析误丢）。
2. `A long road` 两篇重复（`saved:1791421783707` / `saved:1791119917875`）：正文 94% 重合但分句不同，
   按句 id 合并会指错句，用户决定**先不管**。
3. 若还要继续压 `ReaderRoot`：把金句面板做成真正的动态 `import`（不是 manualChunk），
   先拆 `golden ↔ writingErrorReview` 的循环依赖。

### 回滚点

- `data/backups/` 下的每日整库备份；schema v12 升级前会自动 `VACUUM INTO` 一份
- 学习记录：侧栏「学习记录快照」默认保留最近 12 版（服务端 `learning_snapshots`）

---

## 2026-10-31

### 当前状态

- 分支 `main`；批改契约 **v2**（`rule` / `key` / `severity` + `recommendations[]`），schema 升到 **v11**（新增 `writing_error_progress`）
- 实时库 29 条金句课批改已一次性回填：67 条 issue → 26 个 rule，45 张 must-fix 复习卡；
  回填备份 `data/backups/xueba-before-writing-v2-20261031-012945.db`，重复跑会跳过 v2
- 门禁：`npm run gates` 全绿（328 文件 / 2926 passed / 1 skipped + tsc + 静态门禁 + ESLint 0 warning）

### 这轮做了什么

1. **错因契约**：`core/writingErrorRules.ts` 闭集标签 + 稳定 key；`core/writing.ts` 只解析 v2，
   `original` 给了学生原文就校验逐字出现；被丢弃 / 自动归类的条数会进 apply 报告和 flash。
2. **错因复盘**：`core/writingErrors.ts` 汇总本篇 / 全库的规则、类型、句子、趋势与 AI 推荐；
   `GoldenErrorsView` 从课程页进入，可切 7/30 天，推荐语言点可「加入本课」。
3. **复习**：v11 `writing_error_progress` 存每张卡的 `active / paused / mastered`、连续次数与 `due_at`；
   1/3/7/14/30/60 天队列，`GoldenErrorReview` 现场考；长答案先看答案再自评，不逼整段输入；
   旧版只有 `answerEvents` 时按 `errfix:<rule>|<key>` 首次迁进状态表。
4. **加入本课**：`GoldenLesson.extraPoints` 只影响语言点造句选项，不改 `targets` / `goldenDrillKey`；
   可在复盘里移除，改正文时随 `pruneGoldenLesson` 清理。
5. **回填工具**：`npm run backfill:writing`（先 `VACUUM INTO` 备份，再单事务更新）。
6. **第二稿**：批改提示词带上一轮 `issues`，要求逐条检查「改了没」；仍是同一套批改/存记录。
7. **推荐分组**：推荐按 `kind + point + articleId + sentenceId + focus` 拆组，跨篇「加入本课」不会指错篇。
8. **错因 → 历史**：错因行/历史行共用自定义悬浮卡；点「看批改」开 `GoldenFeedback` 抽屉，
   点「历史 ↗」走 `/p/golden?gv=history&gr=<recordKey>&gs=…&from=errors`，浏览器返回回错因复盘。
   悬浮卡改成 `position: fixed` 并按视口空间上/下翻转，不再撑大列表滚动区（最后几条不再跳动/闪烁）。
9. **错因 → 去练**：`useGoldenStartSentence` 按 `sentenceId` 找当前课；未选题自动加入
   `GoldenLesson.selected` 后进入本句 **fill**；非当前文章句子返回 false 并 flash。练习进度仍只写
   `goldenDrills`（SQLite `golden_drill_records`），不写错因卡 SRS。
10. **错因复习体验**：入口分「到期 / 随机（最多 20 张）/ 全部（不看 due，仍跳过 paused）」，
    数据源都跟随复盘页的「本篇/全库 + 时间范围」；判完焦点落到结果块，**Enter 直接下一个**；
    「练过的不练」按 v11 的 `writing_error_progress.reviews / lastAt` 过滤，「对的不练」按
    `lastCorrect / streak` 过滤（上次答错的仍保留；进入本轮时给进度拍快照，避免刚答完的卡当场消失）；
    本地检查后可点 **AI 批改**，复用 `useGoldenImitation`，记录写
    `WritingRecord.source='goldenError'` 并进学习历史；这类记录不反哺错因汇总，避免「改错生新卡」。
11. **输入焦点**：句子填空进入/切下一组/检查出错时自动聚焦第一个需要填或第一个错的空；错因复习
    下一张卡也把焦点送回输入框。用 `useLayoutEffect`/ref 而不是只靠 `autoFocus`，因为输入框会被 React 复用。

### 下一轮优先

1. 用真实 AI 批改 JSON 做一轮回归样本（重点看 `original` 近似改写会不会被严格解析误丢）。
2. `A long road` 两篇重复（`saved:1791421783707` / `saved:1791119917875`）：正文 94% 重合但分句不同，
   按句 id 合并会指错句，用户决定**先不管**。
3. ✅ 学习记录版本快照（2026-11-01 补 v12：正常保存 10 分钟节流 + gzip + 最近 12 版；
   整份覆盖 / 重建 / 恢复前额外拍；恢复保留当前新增答题事件）。异盘备份仍是手动：
   侧栏显示「上次导出多久了」并在超过 7 天时变警示色，旁边有「下载整库」。

### 回滚点

- `data/backups/xueba-before-writing-v2-20261031-012945.db`（回填 v2 前，29 条批改）
- `data/backups/xueba-before-book-2026-10-29.db`（改 book 前，44 篇）
- `data/backups/xueba-before-merge-2026-10-29.db`（合并重复篇前，45 篇）
- `data/backups/xueba-before-cleanup-2026-10-29.db`（删垃圾词条前）

---

## 2026-10-29

### 当前状态

- 分支 `main`，工作树干净，已 push
- schema：`PRAGMA user_version = 10`（v10 = `writing_records` 补 `source/sentence_id/exam_id`）
- 门禁：`npm run gates` 全绿（316 文件 / 2803 passed / 1 skipped + tsc + 三道静态门禁 + ESLint 0 error）
- 实时库：44 篇（book 全是 `economist20160910`）· 词条 9625 · 按篇条目 12108 · 金句批改 3 条

### 这轮做了什么

1. **数据**：文章包「Still ringing bells」合并导入；45 篇 book 统一；「Profits overboard」重复篇合并并删除；
   3 条中文「习语」垃圾词条清掉；旧 3 条金句课批改回填 `source/sentence_id`。
2. **修掉的坑**（详见 `docs/TESTING.md` §3 #55–#57）：
   合并导入覆盖本机句子原文；删保存后文章身份掉回标题；词库 409 冲突后自动保存覆盖服务端新版。
3. **新功能**：金句课学习历史（本篇/全部/按语言点筛、A4 打印、悬浮摘要、详情翻页）；
   每句「语言点造句」（多选、默认全选、可再写一稿、批改翻页）；顶栏「上一句/下一句」回看；
   `GoldenPasteBox` 默认展开；批改历史不截断（>5000 条只提示导出）。
4. **收口**：打印窗口统一 `hooks/printWindow.openPrintWindow`；写作记录标签统一 `writingRecordLabel`。

### 下一轮优先

1. 第二稿把上一轮 `feedback.issues` 喂给批改提示词（专查「上轮问题改了没」）。
2. `A long road` 两篇重复（`saved:1791421783707` / `saved:1791119917875`）：正文 94% 重合但分句不同，
   按句 id 合并会指错句，用户决定**先不管**。
3. 学习记录没有版本快照（`learning_snapshots` 已退役），备份与主库同盘 → 提醒把 `data/xueba.db`
   或导出 JSON 拷一份到别处。

### 回滚点

- `data/backups/xueba-before-book-2026-10-29.db`（改 book 前，44 篇）
- `data/backups/xueba-before-merge-2026-10-29.db`（合并重复篇前，45 篇）
- `data/backups/xueba-before-cleanup-2026-10-29.db`（删垃圾词条前）

---

## 2026-10-20（历史）

给明天 / 换电脑继续用。**多标签页冲突仍然明确不做**，用户只开一个标签页。

### 当前状态

- 分支：`main`
- 本轮最后提交：`6a13c8d fix: 答题事件同步保持 append-only（去重且不删除）`
- 工作树：干净，已 push 到 `origin/main`
- schema：`PRAGMA user_version = 7`
- 门禁：`npm run gates` 全绿（173 个测试文件，**1555 passed / 5 skipped** + tsc + 上帝文件 + 架构 R1–R7）
- 实时库：`data/xueba.db`（本地，不进 git）

### 这轮补了什么

1. **词库逻辑拆分**：`core/vocab.ts` 1122 行 → 20 行 facade，实现拆到
   `core/vocab/{word,merge,analysis,library,review}.ts`；102 条原测试按子模块搬走，基线销账。
2. **大文件继续拆分**：`useSpeaking` → `useTtsPlayback` + `useTtsPrefetch`；
   `SidePick` → 三个子面板；速读拆 `useSpeedReadWords` / `useSpeedReadSession`；
   背单词拆 `useStudyPool` / `useStudyTimers` / `useStudyCardEdit` + 三个子组件。
3. **答题事件表（schema v7，P1 架构债已完成）**
   - 新增 append-only `answer_events`：考试 / 听写 / 听力每题记
     `at / day / articleId / source / kind / cat / correct / questionId`。
   - 前端 `useLearningData.recordAnswer` 统一追加；备份导出 / 覆盖导入 / 合并导入都包含事件。
   - v7 迁移把历史 `activity` / `kindStats` 存进 `learning_derived_baseline`；
     `POST /api/store/learning/rebuild-derived` 按「baseline + events」重建派生统计。
   - 同步是 `INSERT OR IGNORE` + 唯一索引：重复同步不翻倍，整份保存 / 旧快照恢复也不删事件。
4. **文档同步**：`docs/ARCHITECTURE.md`、`docs/TESTING.md`、`docs/STORAGE.md`、
   `docs/reviews/2026-10-20-all.md`、`TODO.md` 已更新到当前状态。

### 下次优先做

1. **答题事件收尾（P1 可选）**
   - 统计 / 设置面板加「重建并核对」按钮，调用 `POST /api/store/learning/rebuild-derived`；
     目前 API 已可用，只差 UI 入口。
   - 如需要，再加一个「最近答题事件」只读列表，方便排查统计差异。
2. **无障碍收尾（审查 #9，低风险）**
   - `src/reader/panels/*` 里仍有纯文本按钮没有 `aria-label`；补齐后跑组件测试。
   - 键盘用户目前主要依赖全局快捷键，优先级低于数据类工作。
3. **真机验证（用户自己做）**
   - 听写 diff、理解题判分、仿写两轮闭环、语言点显示、写作历史。
   - 真实 TTS 发音 / 逐词高亮（离线音色无逐词时间戳时工具栏会提示「无逐词高亮」）。
4. **存量上帝文件（已清空）**
   - `state/session.ts` 1185 → 732、`ui/App.tsx` 1191 → 624、`reader/ReaderApp.tsx` 1036 → 781、
     `state/session.test.ts` 1057 → 拆成 4 个按主题的测试文件（共用 `sessionDoubles`）。
   - `tool/check_god_file.mjs` 的 `BASELINE` 现在是空的：新文件超 800 行一律拆，别再登记。
   - 第二批（2026-10-20）把三个「AI / 考试」hook 也拆了：`useAiPack` 587 → **505**
     （HTTP 与轮询搬去 `adapters/aiRun`）、`useQuizSession` 535 → **437**
     （设置搬去 `hooks/useQuizSettings`、候选池与出题集搬去 `core/quizPool`）、
     `useApplyTaskResult` 508 → **410**（表格型任务规则搬去 `core/aiApply`）。
   - 大文件清零了，剩下的都是 500 行上下的正常规模；想再动先看 `npm run gates` 里的「存量豁免」。
5. **记录分页（P2，暂不做，触发条件在 `TODO.md` 第 4 条）**
   - 渲染层没有全量列表（统计页只取最近 8 条、日志按天、错题本只算计数），所以 200 条也不卡。
   - 要做的前提是「数据层不再截断」：`core/mergeBackup` 现在 练习 500 / 错题 300 / 写作 200 /
     复述 200 / 会话 500，恢复备份时更早的记录本来就没了，先分页也翻不出东西。
   - 到了再做：服务端 `limit/offset` + 按 `at` 倒序的游标分页，别在全量数组上 `slice`。
6. **顶栏按钮区宽度（2026-10-20）**
   - `core/toolbarWidth` 出档位与 style：`auto` = `fit-content` + 800 下限 + 视窗上限，
     也就是「按钮多宽就多宽」——窗口从 1080 拉到 2560，这一块位置不动（不要再写死 1800 那样的固定容器，
     按钮会全挤在左边）。固定档（窄 1000 / 宽 1400 / 铺满）留给用户自己选。
   - 顶栏是「背景条铺满 + 内部 `.tb-inner` 有宽度」：负 margin 仍撑满，sticky 时正文不会从两侧露出。
   - 档位存 `reader:toolbarWidth`（`useReaderPrefs`），脏值回自适应。
6b. **顶栏行数可调（2026-10-20）**
   - `core/toolbarRows` 把四组控件（文章 / 视图 / 动作 / 统计）分成 4 / 3 / 2 行：从尾部并，
     `统计`（最矮）跟 `动作` 并；`ReaderToolbar` 里四组写成 `groups` 表，只按 plan 铺行、不改顺序。
   - 合并行插一条 `.tb-sep` 竖线隔开原来的两组；「显示 ⚙」后面的「选中朗读」是最后一项。
   - 档位存 `reader:toolbarRows`（`useReaderPrefs`），脏值回 4 行。
   - 注意：行数少一行，那行就变宽。实测 1080 视窗三档高度都在 190 上下（被 `max-width` 压住会折行），
     3 行档 1366 起有效（198 → 155），2 行档要 1920 + `auto` 宽度才真两行（108）。别为了「行数」去改行内定宽。
7. **阅读页滚动进度与速读游标（2026-10-20）**
   - 滚动位置按文章存在 `reader:scroll:<文章标识>`（`core/scrollProgress` + `state/scrollPrefs` +
     `hooks/useReadingScroll`），存比例不存像素；会话内走内存缓存，重开才读 localStorage。
   - 速读游标键 = 文章标识 + 正文签名（`core/speedRead.speedCursorKey`）：同标识的不同文章不再串进度；
     停在/读完最后一句再退出会清零，读到中间退出仍保留。

### 换电脑怎么把数据带走

`data/`、`public/articles.json` 都被 gitignore，**不会随 git 过去**。

- **最稳（整库）**：先停服务，把整个 `data/`（至少 `data/xueba.db`）拷到新机器同路径。
  首次打开会自动迁移到 schema v7 并生成当天备份。
- **只带学习记录 / 文章 / 词库**：应用里「导出全部（备份）」下载 JSON，新机器「导入备份」。
  文章、词库、学习记录（含答题事件）都会恢复。
- **只带 SQLite 单文件**：浏览器打开 `http://localhost:5173/api/store/db` 下载一致性快照。
- **代码**：`git clone` 后 `npm install`；开发用 `npm run dev`（精读页 `/reader`），
  生产用 `npm run build && npm run serve`。

不要同时保留旧机器的服务在跑同一个 `data/`（本项目不做多标签 / 多进程冲突处理）。

### 实时检查

```bash
curl http://127.0.0.1:5173/api/store/health
curl http://127.0.0.1:5173/api/store/learning
```

### 别再踩的约束

- 学习记录写库只有 `src/reader/hooks/useLearningSync.ts` 一个入口；不要新增第二个写 `LearningData` 的 effect。
- 每次学习记录写入前必须先快照；恢复前也快照；答题事件是 append-only，恢复旧快照时保留当前事件。
- 词库自动补全只走 `core/libraryAutoFill.ts`，React 里只有一个 effect 调它，依赖不放 `library`。
- 日期键只认 `core/activity.ts` 的 `dayKeyLocal` / `calendarDayKey`；事件里已落 `day`，服务端不另算日期。
- 不要再引入 espeak；TTS 链是 Edge → Kokoro → Piper → 浏览器 `speechSynthesis`。
- Kokoro 在 Windows 默认尝试 DirectML（`tools/kokoro-dml.mjs` 改写缓存到 `.kokoro/dml-model`，失败自动回退 CPU；`KOKORO_DEVICE=cpu` 强制 CPU）；服务启动后的 `warmKokoro()` 预热别删，否则首次朗读会等模型加载 + DirectML 内核编译。
- 新 schema 迁移前自动整库备份；`sqliteStore.js` 698 行、`sqliteLearning.js` 626 行，
  接近 800 行门禁，新增存储逻辑优先拆 `server/sqlite*.js`。
- 提交前跑 `npm run gates`；上帝文件基线只准往下调。

### 最近提交

```text
6a13c8d fix: 答题事件同步保持 append-only（去重且不删除）
c454849 feat: 答题事件 append-only 落库（schema v7）并可重建聚合
ed4aa4e refactor: 词库逻辑拆成 vocab 五个子模块，facade 只做出口
9f7c821 refactor: 背单词拆出设置/计时/卡内编辑与三个子组件
4fc4299 refactor: 速读会话状态机抽到 useSpeedReadSession
aab60a7 refactor: 速读选词/本页清单抽到 useSpeedReadWords
3b07900 refactor: SidePick 拆成待选/词典工具/AI 工作包子面板
8496121 test: 补 browserAudio 播放/录音回放接线测试
ec65223 refactor: useSpeaking 拆成播放/预热两层，facade 只做接线
```
