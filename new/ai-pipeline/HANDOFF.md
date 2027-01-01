# 接管 handoff（阅读管线 / The Outline of History）· 给 opencode v2

> 更新：2027-01-01 16:00（Asia/Shanghai）· 工作目录：`I:\Examples\Stutterer`
> 命令一律用 Git Bash 跑。若通过工具调用，直接在工作目录执行 bash 即可；PowerShell 5.1 中文/引号会坏，别用。
> 长命令（dict / import / prefetch）很慢，放后台跑，别误判“卡住”（见 §7）。

## 1. 现状（截至 2027-01-01 16:00）

- 书单：198 本 EPUB；已完成 2 本；**当前 `the-outline-of-history`（#1）**；`#2 the-story-of-mankind` 已预取（见下）；其余 194 本待导入。
- `the-outline-of-history`：332 篇，**已处理 159 篇 = 145 篇 AI 完成 + 14 篇非正文自动跳过**；`dictDone=332`；**还剩 173 篇 / 13,064 句**（`node new/ai-pipeline/rem-sentences.mjs`）。
  - 今日（2027-01-01）配额口径（daily 的 `todayProgress`）**2786/2900 句**；`today-summary.mjs` 旧口径显示 `todayDone 139 / sentences 2704`（差异正常，见旧记录）。`daily.mjs` 默认 `--quota` 是 300；今天已超额，继续跑需传更大的 `--quota`（如 `--quota=3100`），或等次日（本地日期 0 点）配额重置。
  - 今天由 opencode 做完：133、218、267、114（共 +4 篇 / +138 句）。
- **已预生成、待写 raw 的篇目**（`daily.mjs` 会自动重新提示）：
  - `132`（§ 5，35 句）round-1：`auto_vocab-wwrkbo`、`translate-eelioz`、`language-eelioz`
  - `150`（§ 2，36 句）round-1：`auto_vocab-12z7gkc`、`translate-q1qdiz`、`language-q1qdiz`
  - 路径：`new/ai-pipeline/work/the-outline-of-history/<idx>/round-1/`（prompt 是 `<jobId>.md`，答案写 `raw/<jobId>.txt`）。
  - 008 曾有一份旧格式（12 句块 + lookup）的未写 raw 的 round-1 manifest，已删除，下次 daily 会按新参数重新生成。
- 下一篇排序由 `daily.mjs` 决定（正文优先、句子少的先做；非正文后置/跳过）；`nextart.mjs` 的 `next ready: 8,9,14,26,…` 只是按篇号列。
- 数据库：`data/xueba.db`（SQLite），词库 items ≈ 25,700+、articleEntries ≈ 29,800+（以 API 实时为准）。
- 本地 5173 API 必须在线：健康检查 `curl -s http://127.0.0.1:5173/api/store/health`（不是 `/health`，那个会回落 index.html）。
- `#2 the-story-of-mankind`：已由 `prefetch-next.mjs` 导入（66 篇）并完成全部 dict（写进了词库）。因 dict 生成了 state 文件，`book-queue` 把它显示为「处理中」；`daily.mjs --next` 仍会优先 #1（按序号），不影响当前书。

## 2. Git 状态

- 最新提交并已 push 到 `origin/main`（`git@github.com:liulaoliu/Human-nature.git`）：**`e302ebc`** `perf: 管线 P9 优化（批量预取/标题篇减词/48句块/120句上限/下一本预取/finalize/测试）`；工作区干净（tracked 文件无改动；`new/` 运行数据被忽略）。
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

## 4. P9 优化（已全部验证并提交 `e302ebc`）

- **A 批量预取**：`DEFAULT_BATCH=4`（`pure.mjs`），`daily.mjs` 默认 `BATCH=4`。
- **B 纯标题篇减词**：`isHeadingOnly(sentences)`（`§ N.` 单独成句 ≥20%，或 ≤12 句且平均 ≤5 词）→ `auto_vocab` 要 8–12 词；正文 20–30 词；写入 `state.stages.headingOnly`。
- **C 合并块 24→48 句**：`MERGED_CHUNK=48`；**D 单轮上限 240→120 句**：`DEFAULT_ROUND_SENTENCE_LIMIT=120`（`ROUND_SENTENCE_LIMIT` 可覆盖）。
- **F 下一本预取**：`prefetch-next.mjs`（日志 `work/prefetch-next.log`，PID 锁 `work/prefetch-next.lock`）。已修两个 bug：① 导入后要重新 `book-queue.mjs` 刷新才能拿到新书 `key`；② `stage-dict-batch.ts` 在新导入书没有 state 目录时会 `nothing to do`，现在会从 `reading-progress/<book>.json` 取篇目。`pickNextQueueEntry` 抽到 `pure.mjs`。
- **G 收尾脚本**：`finalize.mjs <book>`（已实测 7 步 exit 0）。
- **H 测试**：`node --test new/ai-pipeline/pipeline.test.mjs`（9 项）；`npm run gates:static` 通过（EXIT=0）。
- 实测记录：133、218、267、114 四篇全部单轮完成（各 3 jobs、`save=delta`、`round=2 total=0`）；F 预取 `the-story-of-mankind` 66 篇导入 + dict 全部完成。

## 5. 接下来要做的（按优先级）

1. **写 raw / 继续阅读任务**：先处理 §1 里的 `132`、`150`，再按 §3 循环：`daily --quota=<更大值> --batch=4` → 写 PENDING raw → 重跑 daily → 循环 → 定期 `finalize.mjs`。
   - 注意当日配额：2027-01-01 已 2786/2900；次日（2027-01-02）重置为 0，可用默认 300 或指定更大值。
2. 需要时可继续优化管线：保持“只动 `new/ai-pipeline/`、不改 `src/`、`server/`、`tools/`”的原则；纯判断/解析先抽 `pure.mjs` 并补 `pipeline.test.mjs`；改 `stage-*.ts` 后 `node new/ai-pipeline/build-bundles.mjs` 重建 dist（daily 也会在源文件较新时自动重建）。
3. 不要创建自动化定时任务（用户明确不要）。

## 6. 关键文件地图（全部在 `new/ai-pipeline/`）

- `pure.mjs`：无 I/O 纯函数（`MERGED_CHUNK`、`DEFAULT_ROUND_SENTENCE_LIMIT`、`DEFAULT_BATCH`、`MAX_AUTO_WORDS`、`roundSentenceLimit`、`isHeadingOnly`、`autoPickRange`、`buildAutoVocabPrompt`、`extractAutoVocabTable`、`pickNextQueueEntry`）。
- `pipeline.test.mjs`：`node --test` 单测（9 项）。
- `lib.ts`：加载/保存（`saveLibrarySmart` 增量 PATCH `/vocab/delta`，失败回退整库 PUT；备份；doc 备份；fetch patch 读离线词典）。
- `lock.ts`：PID 存活文件锁。
- `stage-jobs.ts` → `buildJobsRound`（lite 只保留 auto_vocab/translate/language，合并 lookup 进 7 列表格；48 句块；120 句上限；headingOnly）。
- `stage-apply.ts` → `applyRound`（调 app 的 `createApplyTaskResult`；combined auto_vocab→lookup；lemmaFix；写 state）。
- `stage-advance.ts`：单进程链（results→apply→下轮 jobs→done）。
- `stage-dict-batch.ts` / `stage-dict.ts`：离线一键挑词。
- `daily.mjs`：每日入口（配额、batch、非正文跳过、advance、收尾、F 预取）。
- `build-bundles.mjs`：esbuild → `dist/stage-advance.mjs`、`dist/stage-dict-batch.mjs`。
- `prefetch-next.mjs`：下一本预取；`finalize.mjs`：一键收尾。
- `book-queue.mjs` / `progress.mjs` / `qa.mjs` / `epub-progress.mjs` / `export-pack.mjs` / `today-summary.mjs` / `rem-sentences.mjs` / `nextart.mjs` / `stat.mjs` / `show.mjs` / `peekraw.mjs` / `make-results.mjs`。
- 状态/产物：`state/<book>/<NNN>.json`；`work/<book>/<NNN>/round-N/{raw/, manifest.json, *.md, round-N.results.json, apply.json, advance.log.txt}`；`work/<book>/dict-batch.log.txt`；`new/reading-progress/pipeline-progress.md`、`<book>.qa.md`、`epub-import-progress.md`；`new/reading-packs/<book>.pack.json`。
- 文档：`DAILY.md`（每天固定流程）、`RUNBOOK.md`（机制/排错/历次优化 P1–P9）。

## 7. 坑 / 注意事项

- **“卡住”多半是 dict/import 在跑**：`prefetch-next.mjs` 要导入 EPUB 并给下一本全部文章跑离线挑词，几分钟很正常；用后台启动（如 `nohup node … &`）或等它跑完，别以为死锁。它带 `prefetch-next.lock`（PID），重复启动会直接跳过。
- 本机通过 `http://127.0.0.1:5173/api/store` 访问真实库；不要绕开应用直接改 SQLite。保存日志看 `save=delta|put`；长期回退 PUT 查 `[vocab] delta null`。
- 旧 round-1 manifest 的 chunk id 会随 `MERGED_CHUNK`/`ROUND_SENTENCE_LIMIT` 变化：**已有旧 manifest 且 raw 未写齐的，先删掉该 `round-1/` 重新生成**（008 已这样清理）。
- 写完 raw 后确认 job 文件名与 manifest 的 `jobs[].id` 完全一致（`ls raw/` 对照）；`translate`/`language` 必须覆盖 job 的全部 `askedIds`。
- `language` 文件必须是**完整单行 JSON**（`{"sentences":[...]}`），括号配平；写完可用 `node -e "JSON.parse(require('fs').readFileSync(p,'utf8'))"` 校验。
- 直接内联 `node -e` 含引号/中文容易在 PowerShell 坏；统一 Git Bash，复杂诊断写成脚本文件或 `node -e "..."`（bash 单引号内）。
- 词典/API 没启动时脚本会 409/连接失败：先 `curl -s http://127.0.0.1:5173/api/store/health`。
- 当日配额满时 daily 早退；继续任务需传更大的 `--quota`（会推进今日配额计数）。
- 机器 16GB 物理内存，别开满并发；全量测试固定 `--pool=forks --maxWorkers=4 --minWorkers=1`。
