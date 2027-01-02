# 接管 handoff（阅读管线 / The Outline of History）· 给下一位接手 agent

> ⚠️ **2027-01-02 优先任务（接手先看）**：非正文文章被 `done.skipped` 跳过，但离线 dict
> 已把生词加入生词本（`the-outline-of-history` 14 篇 / 390 条；`prefetch-next` 还会继续在跳过前 dict）。
> **先读并解决 `docs/HANDOFF-2027-01-02-nonbody-vocab.md`，再继续跑 daily / prefetch**，避免污染后续 194 本书。
> 截至 2027-01-02 14:13 该问题**尚未修复**（HEAD `bedbf82` 只写入了交接文档，未改代码）；
> `work/prefetch-next.lock` 不存在、无后台预取在跑，可安全开工。
>
> 更新：2027-01-02 14:13（Asia/Shanghai，已核对 git / API / 只读 SQLite）· 工作目录：`I:\Examples\Stutterer`
> 命令一律用 Git Bash 跑。若通过工具调用，直接在工作目录执行 bash 即可；PowerShell 5.1 中文/引号会坏，别用。
> 长命令（dict / import / prefetch）很慢，放后台跑，别误判“卡住”（见 §8）。

## 1. 现状（截至 2027-01-02 14:13）

- 书单：198 本 EPUB；已完成 2 本；**当前 `the-outline-of-history`（#1）**；`#2 the-story-of-mankind` 已预取（见下）；其余 194 本待导入。
- `the-outline-of-history`：332 篇，**已处理 159 篇 = 145 篇 AI 完成 + 14 篇非正文自动跳过**；`dictDone=332`；**还剩 173 篇 / 13,064 句**（`node new/ai-pipeline/rem-sentences.mjs`）。
  - **2027-01-01 收官**：daily `todayProgress` 口径 **2786/2900 句**；`today-summary.mjs` 旧口径显示 `todayDone 139 / sentences 2704`（差异正常，见旧记录）；当天由 opencode 做完 133、218、267、114（共 +4 篇 / +138 句）。
  - **2027-01-02 当前**：`daily.mjs` 按本地日期重置配额，今日已完成 **0 句**，默认 `--quota=300`；继续跑可传更大值（如 `--quota=3100`），但须先完成上方的非正文污染修复。
- **已预生成、待写 raw 的篇目**（`daily.mjs` 会自动重新提示）：
  - `132`（§ 5，35 句）round-1：`auto_vocab-wwrkbo`、`translate-eelioz`、`language-eelioz`
  - `150`（§ 2，36 句）round-1：`auto_vocab-12z7gkc`、`translate-q1qdiz`、`language-q1qdiz`
  - 路径：`new/ai-pipeline/work/the-outline-of-history/<idx>/round-1/`（prompt 是 `<jobId>.md`，答案写 `raw/<jobId>.txt`；这两篇的 `raw/` 子目录**尚未创建**，写答案时新建即可）。
  - 008 曾有一份旧格式（12 句块 + lookup）的未写 raw 的 round-1 manifest，已删除，下次 daily 会按新参数重新生成。
- 下一篇排序由 `daily.mjs` 决定（正文优先、句子少的先做；非正文后置/跳过）；`nextart.mjs` 的 `next ready: 8,9,14,26,…` 只是按篇号列。
- 数据库：`data/xueba.db`（SQLite），2027-01-02 14:13 实测 **items=28,119**（`GET /api/store/vocab/meta`）、**articleEntries=32,699**（只读 SQLite），与 `docs/HANDOFF-2027-01-02-nonbody-vocab.md` 一致；其中 skipped 14 篇 / 390 条待清理（374 条只属 skipped + 16 条共享）。
- 本地 5173 API 必须在线：健康检查 `curl -s http://127.0.0.1:5173/api/store/health`（不是 `/health`，那个会回落 index.html）。
- `#2 the-story-of-mankind`：已由 `prefetch-next.mjs` 导入（66 篇）并完成全部 dict（写进了词库）。因 dict 生成了 state 文件，`book-queue` 把它显示为「处理中」；`daily.mjs --next` 仍会优先 #1（按序号），不影响当前书。

## 2. Git 状态

- P9 基线提交：**`e302ebc`** `perf: 管线 P9 优化（批量预取/标题篇减词/48句块/120句上限/下一本预取/finalize/测试）`。
- 2027-01-01 写库/读库/快照优化（第 1–5 项）已按主题提交：
  - `879897e` `perf: 优化词库增量 diff 与管线保存开销`（第 1 项）
  - `7f862eb` `perf: 词库增量快照放宽间隔并改为后台执行`（第 4 项）
  - `50cc14f` `perf: dict 批处理复用词库并只扫描新增/缺失词条`（第 2 项）
  - `80f7d6e` `perf: 管线进程内缓存词库并批量复用 stage-advance`（第 3 项）
  - `d38319b` `perf: 统计并告警词库整库 PUT 回退`（第 5 项）
- 其它已提交：`e436ba1`（vitest 排除 `new/` 下 `node:test`）、`832fd06`（修大词库离线例句补全主线程卡死）、`f0d49ff`（更新本 handoff 到 opencode v2 快照）、`dd1883a`（同步管线写库读库与快照优化记录）、`bedbf82`（写入非正文跳过与生词本污染交接）。
- **HEAD = `bedbf82`，与 `origin/main` 一致，工作区干净**（`new/` 运行数据仍被忽略）；截至 2027-01-02 14:13 未改服务器进程/数据库内容。
- `.gitignore` 仍忽略整个 `new/`；管线源码靠 `git add -f <文件>` 维护，`git add` 不加 `-f` 会被拒（`The following paths are ignored ... new`）。已跟踪的关键文件：`new/ai-pipeline/{DAILY.md,RUNBOOK.md,HANDOFF.md,daily.mjs,pure.mjs,prefetch-next.mjs,finalize.mjs,pipeline.test.mjs,lib.ts,lock.ts,stage-*.ts,dist/stage-*.mjs,...}`。
- **运行数据不要提交**：`new/ai-pipeline/work/`、`state/`、`backup/`、`cache/`、`new/reading-progress/`、`new/reading-packs/`。

## 3. 继续推进每日阅读任务的流程（最重要）

1. 看进度：`node new/ai-pipeline/nextart.mjs the-outline-of-history` 或 `node new/ai-pipeline/rem-sentences.mjs`；`node new/ai-pipeline/daily.mjs --status` 只刷新书单。
2. 开跑（自动 dict→jobs→等待 raw）：
   `node new/ai-pipeline/daily.mjs the-outline-of-history --quota=<N> --batch=4`
   - 默认 `batch=4`：一次回合会为最多 4 篇预生成 round-1 jobs，然后打印 `>>> 请按上面 PENDING 清单写 raw …`。
   - **写 raw 的格式**（每个 job 一个文件，纯文本，无代码围栏/编号/解释）：
     - `auto_vocab-*.txt`：**7 列 lookup 表**，每行
       `word | /IPA/ | pos | 中文释义 | 原文语境 — 中文 | 英文例句 — 中文翻译 | 英文释义`
       正文篇 20–30 词；纯标题/目录篇（`state.stages.headingOnly=true`）8–12 词。apply 端最多取 30 行。
     - `translate-*.txt`：每行 `sNNN | 中文翻译`（覆盖该 job 的全部句号，默认 48 句一块）。
     - `language-*.txt`：单行完整 JSON `{"sentences":[{"id":"sNNN","structure":"...","grammar":"...","idioms":[],"phrases":["...","英文 — 中文"],"usage":["..."]}]}`，覆盖该 job 全部句子，可含中文说明。
   - 写完 raw 重跑 daily（同参数）：自动 results → apply → 下一轮 jobs → done；成功标志：
     `RESULTS round=1 written=3/3` → `APPLIED round=1 ok=3 fail=0 save=delta translated=N` → `JOBS round=2 total=0 done=true` → `DONE`。
   - 若 `apply` 有失败：看 `work/<book>/<idx>/advance.log.txt` 或 `round-N.apply.json` 的 lines，改 raw 后重跑。
3. 查看某篇提示词 / 状态：
   - `node new/ai-pipeline/show.mjs the-outline-of-history <idx> <round>`（不带前导 0）
   - `node new/ai-pipeline/stat.mjs the-outline-of-history <idx>`
   - `node new/ai-pipeline/peekraw.mjs the-outline-of-history <idx> <round> [full]`
4. 收尾（随时可跑）：`node new/ai-pipeline/finalize.mjs the-outline-of-history`（一次刷新 progress / qa / epub-progress / export-pack / today-summary / rem-sentences / book-queue）。
5. 整本完成后 daily 会自动刷新；之后书单下一本用 `node new/ai-pipeline/book-queue.mjs --next` 查看。#2 已导入并 dict 完，可直接 `daily.mjs --quota=N --batch=4`（不带书名会自动取 #2）。
6. 剩余 ≤30 篇时 daily 会自动后台启动 `prefetch-next.mjs`（预取下一本 → 导入 → dict）；无需手动干预。

## 4. 2027-01-01 写库/读库/快照优化（第 1–5 项，已提交）

- 第 1 项：`src/core/vocab/delta.ts` 语义深比较 + `VocabDiffHints`；`lib.ts` 复用 compact 基线；管线三处去掉 `structuredClone`；隔离 DB 副本实测 `deltaChanges=13`、`mode=delta`、无回退。
- 第 2 项：`stage-dict-batch.ts` 整批复用 `LoadedLibrary`，仅 409 重载重试；`enrichWithDict` 只喂缺口条目（新增 `needsDictEnrich`），`dictLemmaPairs` / `dictConfusables` 只扫本批新引用。
- 第 3 项：`lib.ts` 模块词库缓存用 `/vocab/meta` 校验 `updatedAt`；`stage-advance.ts` 支持 `IDX=a,b,c` 多篇同进程，`daily.mjs` 按配额/批次合批复用并保留单篇重试；`parseAdvanceBlocks` 有单测。
- 第 4 项：`server/vocabSnapshot.ts` 后台快照调度，间隔 30 分钟，PATCH 返回后 `setImmediate` + 异步 gzip；`docs/STORAGE.md` 已同步。
- 第 5 项：`lib.ts` 输出 `WARN saveMode=put`；`daily.mjs` 汇总 `保存统计` 并告警整库 PUT 回退；`pure.mjs` 新增 `saveModeOfLine` / `tallySaveModes` 测试。
- 测试：`node --test new/ai-pipeline/pipeline.test.mjs` 11 项通过；`npm run gates` 全绿（397 files / 3426 passed / 5 skipped）。详见 `RUNBOOK.md` 同名章节。

## 5. P9 优化（已全部验证并提交 `e302ebc`）

- **A 批量预取**：`DEFAULT_BATCH=4`（`pure.mjs`），`daily.mjs` 默认 `BATCH=4`。
- **B 纯标题篇减词**：`isHeadingOnly(sentences)`（`§ N.` 单独成句 ≥20%，或 ≤12 句且平均 ≤5 词）→ `auto_vocab` 要 8–12 词；正文 20–30 词；写入 `state.stages.headingOnly`。
- **C 合并块 24→48 句**：`MERGED_CHUNK=48`；**D 单轮上限 240→120 句**：`DEFAULT_ROUND_SENTENCE_LIMIT=120`（`ROUND_SENTENCE_LIMIT` 可覆盖）。
- **F 下一本预取**：`prefetch-next.mjs`（日志 `work/prefetch-next.log`，PID 锁 `work/prefetch-next.lock`）。已修两个 bug：① 导入后要重新 `book-queue.mjs` 刷新才能拿到新书 `key`；② `stage-dict-batch.ts` 在新导入书没有 state 目录时会 `nothing to do`，现在会从 `reading-progress/<book>.json` 取篇目。`pickNextQueueEntry` 抽到 `pure.mjs`。
- **G 收尾脚本**：`finalize.mjs <book>`（已实测 7 步 exit 0）。
- **H 测试**：`node --test new/ai-pipeline/pipeline.test.mjs`（P9 当时 9 项，后续加至 **11 项**，见 §4）；`npm run gates:static` 通过（EXIT=0）。
- 实测记录：133、218、267、114 四篇全部单轮完成（各 3 jobs、`save=delta`、`round=2 total=0`）；F 预取 `the-story-of-mankind` 66 篇导入 + dict 全部完成。

## 6. 接下来要做的（按优先级）

0. ~~**优先解决非正文跳过但仍入生词本的问题**~~ **已于 2027-01-02 14:26 完成**：规则统一 `pure.mjs:isDeferredArticle`，dict 两道拦截；`cleanup-nonbody-vocab.ts`（默认 dry-run，`--apply` 备份+写库）清理 390 entries / 374 items；详见 `docs/HANDOFF-2027-01-02-nonbody-vocab.md` §六。
1. **写 raw / 继续阅读任务**：先处理 §1 里的 `132`、`150`，再按 §3 循环：`daily --quota=<更大值> --batch=4` → 写 PENDING raw → 重跑 daily → 循环 → 定期 `finalize.mjs`。
   - 注意当日配额：2027-01-02 已重置为 0（默认 300）；若本日要继续推进可指定更大值（先完成第 0 条）。
2. 需要时可继续优化管线：保持“只动 `new/ai-pipeline/`、不改 `src/`、`server/`、`tools/`”的原则；纯判断/解析先抽 `pure.mjs` 并补 `pipeline.test.mjs`；改 `stage-*.ts` 后 `node new/ai-pipeline/build-bundles.mjs` 重建 dist（daily 也会在源文件较新时自动重建）。
3. 不要创建自动化定时任务（用户明确不要）。

## 7. 关键文件地图（全部在 `new/ai-pipeline/`）

- `pure.mjs`：无 I/O 纯函数（`MERGED_CHUNK`、`DEFAULT_ROUND_SENTENCE_LIMIT`、`DEFAULT_BATCH`、`MAX_AUTO_WORDS`、`roundSentenceLimit`、`isHeadingOnly`、`autoPickRange`、`buildAutoVocabPrompt`、`extractAutoVocabTable`、`pickNextQueueEntry`、`parseAdvanceBlocks`、`saveModeOfLine`、`tallySaveModes`、`isDeferredArticle`、`splitDeferredArticles`、`cleanupNonBodyVocab`）。
- `pipeline.test.mjs`：`node --test` 单测（15 项）。
- `cleanup-nonbody-vocab.ts`：非正文历史污染清理（dry-run / `--apply`，先备份 SQLite+词库再 delta 写库）。
- `lib.ts`：加载/保存（`saveLibrarySmart` 增量 PATCH `/vocab/delta`，失败回退整库 PUT；备份；doc 备份；fetch patch 读离线词典）。
- `lock.ts`：PID 存活文件锁。
- `stage-jobs.ts` → `buildJobsRound`（lite 只保留 auto_vocab/translate/language，合并 lookup 进 7 列表格；48 句块；120 句上限；headingOnly）。
- `stage-apply.ts` → `applyRound`（调 app 的 `createApplyTaskResult`；combined auto_vocab→lookup；lemmaFix；写 state）。
- `stage-advance.ts`：单进程链（results→apply→下轮 jobs→done）；支持 `IDX=a,b,c` 多篇复用进程内词库缓存。
- `stage-dict-batch.ts` / `stage-dict.ts`：离线一键挑词。
- `daily.mjs`：每日入口（配额、batch、非正文跳过、advance、收尾、F 预取）。
- `build-bundles.mjs`：esbuild → `dist/stage-advance.mjs`、`dist/stage-dict-batch.mjs`。
- `prefetch-next.mjs`：下一本预取；`finalize.mjs`：一键收尾。
- `book-queue.mjs` / `progress.mjs` / `qa.mjs` / `epub-progress.mjs` / `export-pack.mjs` / `today-summary.mjs` / `rem-sentences.mjs` / `nextart.mjs` / `stat.mjs` / `show.mjs` / `peekraw.mjs` / `make-results.mjs`。
- 状态/产物：`state/<book>/<NNN>.json`；`work/<book>/<NNN>/round-N/{raw/, manifest.json, *.md, round-N.results.json, apply.json, advance.log.txt}`；`work/<book>/dict-batch.log.txt`；`new/reading-progress/pipeline-progress.md`、`<book>.qa.md`、`epub-import-progress.md`；`new/reading-packs/<book>.pack.json`。
- 文档：`DAILY.md`（每天固定流程）、`RUNBOOK.md`（机制/排错/历次优化 P1–P9）。
- 污染交接：`docs/HANDOFF-2027-01-02-nonbody-vocab.md`（根因、390 条污染明细、374/16 拆解、Tatoeba 残留坑、修复顺序）；总交接 `docs/HANDOFF.md`。

## 8. 坑 / 注意事项

- **“卡住”多半是 dict/import 在跑**：`prefetch-next.mjs` 要导入 EPUB 并给下一本全部文章跑离线挑词，几分钟很正常；用后台启动（如 `nohup node … &`）或等它跑完，别以为死锁。它带 `prefetch-next.lock`（PID），重复启动会直接跳过。
- 本机通过 `http://127.0.0.1:5173/api/store` 访问真实库；不要绕开应用直接改 SQLite。保存日志看 `save=delta|put`；长期回退 PUT 查 `[vocab] delta null`。
- 旧 round-1 manifest 的 chunk id 会随 `MERGED_CHUNK`/`ROUND_SENTENCE_LIMIT` 变化：**已有旧 manifest 且 raw 未写齐的，先删掉该 `round-1/` 重新生成**（008 已这样清理）。
- 写完 raw 后确认 job 文件名与 manifest 的 `jobs[].id` 完全一致（`ls raw/` 对照）；`translate`/`language` 必须覆盖 job 的全部 `askedIds`。
- `language` 文件必须是**完整单行 JSON**（`{"sentences":[...]}`），括号配平；写完可用 `node -e "JSON.parse(require('fs').readFileSync(p,'utf8'))"` 校验。
- 直接内联 `node -e` 含引号/中文容易在 PowerShell 坏；统一 Git Bash，复杂诊断写成脚本文件或 `node -e "..."`（bash 单引号内）。
- 词典/API 没启动时脚本会 409/连接失败：先 `curl -s http://127.0.0.1:5173/api/store/health`。
- 当日配额满时 daily 早退；继续任务需传更大的 `--quota`（会推进今日配额计数）。
- 机器 16GB 物理内存，别开满并发；全量测试固定 `--pool=forks --maxWorkers=4 --minWorkers=1`。
