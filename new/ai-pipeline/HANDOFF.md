# 接管 handoff（阅读管线 / The Outline of History）

> 生成时间：2027-01-01 15:08（Asia/Shanghai）· 给下一个 agent（opencode）
> 工作目录：`I:\Examples\Stutterer`。命令一律用 Git Bash 跑：
> `& "D:\Program Files\Git\bin\bash.exe" -lc "cd /i/Examples/Stutterer && <命令>"`
> （PowerShell 5.1 中文输出/引号会坏；不要在 PS 里嵌复杂 `node -e`，把诊断写成脚本文件。）

## 1. 现状（截至 handoff）

- 书单：198 本 EPUB；已导入 3 本：`elements-of-style`（27/27）、`autobiography-of-charles-darwin`（8/8）、`the-outline-of-history`（我在做的这本）；其余 195 本待导入。
- `the-outline-of-history`：332 篇，**已处理 155 篇 = 141 篇 AI 完成 + 14 篇非正文自动跳过**；`dictDone=332`；**还剩 177 篇 / 13,201 句**（`node new/ai-pipeline/rem-sentences.mjs` 输出）。
- 今日（2027-01-01）配额 **2,635 句已达成**（实际 2,649；加上昨夜 00:01 完成的 006 共 2,567+82 句口径说明见 `today-summary.mjs`）。`daily --quota=2635` 现在会提示“今日配额已满”直接退出；要继续就传更大的 `--quota`。
- 当前没有待写的 raw：`node new/ai-pipeline/nextart.mjs the-outline-of-history` → `done=155 dictDone=332 ready=177`，下一篇从 008 开始。
- 数据库：`data/xueba.db`（SQLite），词库 items ≈ 25,670、articleEntries ≈ 29,752（以 API 实时为准）。
- 本地 5173 API 必须在线（`http://127.0.0.1:5173/api/store/*`，健康检查 `/health`）。脚本里 `lib.ts` 会 patch 全局 fetch 读 `public/ecdict*.tsv` 等离线词典。

## 2. Git 状态

- 已完成并 **push** 到 `origin/main`（`git@github.com:liulaoliu/Human-nature.git`）：最新 `1005e24`（含 `6c90720`、`cf13c5e`、`d7069c8`、`4a49cd8`、`d05fffb`、`62bacb0`、`18f12c4`、`1005e24`）。
- 注意 `.gitignore` 忽略 `new/` 整个目录；`new/ai-pipeline` 里已被跟踪的文件靠 `git add -f` 维护。
- **未提交的工作区改动（P9 优化半成品，见 §4）**：
  - 已跟踪且被修改：`new/ai-pipeline/daily.mjs`、`new/ai-pipeline/stage-jobs.ts`、`new/ai-pipeline/stage-apply.ts`、`new/ai-pipeline/dist/stage-advance.mjs`、`new/ai-pipeline/dist/stage-dict-batch.mjs`
  - 新增且未跟踪（因 `new/` 被忽略，需 `git add -f`）：`new/ai-pipeline/pure.mjs`、`new/ai-pipeline/prefetch-next.mjs`、`new/ai-pipeline/finalize.mjs`、`new/ai-pipeline/pipeline.test.mjs`、本文件 `HANDOFF.md`
- 这些改动下文的验证状态（2027-01-01 15:4x 由 opencode 补完）：
  - `npm run gates:static` 通过；`node --test new/ai-pipeline/pipeline.test.mjs` 9/9 通过。
  - **A/C/D 实跑通过**：`daily --quota=2700 --batch=2` 一次为 133/218 两篇各生成 3 个 job（34 句只有 1 个 48 句块）；写齐 raw 后一次 apply：`APPLIED round=1 ok=3 fail=0 save=delta translated=34`、`round=2 total=0 done=true`、`✗` 无。今日进度 2717/2700。
  - **B**：`isHeadingOnly` 对 332 篇备份 doc 扫描命中 26 篇（均已完成）；单测覆盖 8–12 / 20–30 两档 prompt。
  - **F 已修并实测**：原脚本导入后读旧队列导致拿不到 key，且 `stage-dict-batch.ts` 在 state 目录不存在（新导入书）时直接 `nothing to do`；两处均已修复。重跑 `prefetch-next.mjs the-outline-of-history`：导入 `the-story-of-mankind`（66 篇）并完成全部 dict（`ok=2 fail=0 save=delta`）。
  - **G** 已实测通过。已更新 DAILY.md / RUNBOOK.md 的 P9 说明。

## 3. 继续推进每日阅读任务的流程（最重要）

1. 看进度：`node new/ai-pipeline/nextart.mjs the-outline-of-history` 或 `node new/ai-pipeline/daily.mjs --status`。
2. 开跑（自动 dict→jobs→等待 raw）：`node new/ai-pipeline/daily.mjs the-outline-of-history --quota=<N> --batch=4`
   - 它会在 `PENDING` 里列出 `new/ai-pipeline/work/the-outline-of-history/<idx>/round-<r>/raw/<jobId>.txt` 待写文件，并打印提示。
   - 写 raw 的格式：
     - `auto_vocab-*.txt`（lite 合并模式）：**7 列 lookup 表**，每行 `word | /IPA/ | pos | 中文 | 原文语境 — 中文 | 英文例句 — 中文翻译 | 英文定义`；正文篇 20–30 词、纯标题篇（新 P9-B）8–12 词。第 1 列用文中词形（或词典 lemma）。中英文用 ` — ` 分隔。
     - `translate-*.txt`：每行 `sNNN | 中文翻译`（chunk 现为 24 句/文件，P9-C 后可能 48 句，具体看文件）。
     - `language-*.txt`：单行 JSON `{"sentences":[{"id":"sNNN","structure":"...","grammar":"...","idioms":[],"phrases":["..."],"usage":["..."]}]}`，覆盖该 chunk 全部句子；可含中文说明。
   - 写完 raw 再跑一次 daily（同参数），自动 results → apply → 下一轮 jobs → done；`APPLIED round=… ok=N fail=0 save=delta translated=N` 为成功。
3. 查看某篇提示词：`node new/ai-pipeline/show.mjs the-outline-of-history <idx> <round>`（不带前导 0）；查状态 `node new/ai-pipeline/stat.mjs the-outline-of-history <idx>`；单轮 peek `node new/ai-pipeline/peekraw.mjs the-outline-of-history <idx> <round>`。
4. 每天/每批收尾：`node new/ai-pipeline/finalize.mjs the-outline-of-history`（P9-G：progress / qa / epub-progress / export-pack / today-summary / rem-sentences / book-queue 一次跑完）。
5. 整本完成后 daily 会自动刷新；之后书单下一本可用 `book-queue.mjs --next` 查看。P9-F 会在当前书剩余 ≤30 篇时由 daily 自动后台预取下一本。

## 4. P9 优化（用户指令 “ABCDFGH”，全部已改完代码但未全测/未提交）

- **A 批量预取**：`DEFAULT_BATCH = 4`（`pure.mjs`），`daily.mjs` 的 `BATCH` 默认值改为 4；一次 daily 遇到待作答后会继续为后续篇预生成 round-1 jobs，一次回合可写多篇 raw。
- **B 纯标题篇减词量**：`pure.mjs` 的 `isHeadingOnly` + `buildAutoVocabPrompt`：标题式文章要 8–12 词，正文 20–30 词。`stage-jobs.ts` 在 lite 模式下用 `isHeadingOnly(doc.sentences)` 并写入 `state.stages.headingOnly`。`stage-apply.ts` 仍把 `auto_vocab` 表格限 30 行。
- **C 合并块 24→48 句**：`MERGED_CHUNK = 48`（`pure.mjs`），`stage-jobs.ts` 引用。
- **D 单轮上限 240→120 句**：`DEFAULT_ROUND_SENTENCE_LIMIT = 120`，`stage-jobs.ts` 用 `roundSentenceLimit(process.env)`（`ROUND_SENTENCE_LIMIT` 仍可覆盖）。
- **E 未做**（用户只点 ABCDFGH，E 省 lookup 列不做）。
- **F 下一本预取**：新增 `new/ai-pipeline/prefetch-next.mjs`（日志 `new/ai-pipeline/work/prefetch-next.log`，锁 `prefetch-next.lock`）；`daily.mjs` 末尾若当前书剩余未完成 ≤30 且未全部完成，spawn detached 子进程。子进程逻辑：读 `new/reading-progress/book-queue.json` 取当前书之后第一本未完成书 → 若未导入则用 `node_modules/vite-node/vite-node.mjs tools/import-reading-epub.mjs --file=<abs> --key=<suggestedKey>` 导入 → 用 `dist/stage-dict-batch.mjs`（BOOK=key）预跑离线挑词。**尚未端到端测试**；可手动 `node new/ai-pipeline/prefetch-next.mjs the-outline-of-history` 验证（会导入下一本并跑 dict，日志看上面路径）。
- **G 收尾脚本**：新增 `finalize.mjs <book>`（已实测 exit 0，7 步都成功）。
- **H 测试**：`pure.mjs` 抽取纯函数（`roundSentenceLimit`、`isHeadingOnly`、`autoPickRange`、`buildAutoVocabPrompt`、`extractAutoVocabTable`）+ `pipeline.test.mjs`（node:test，8 项通过）。`stage-apply.ts` 的 combined auto_vocab 表解析改为调用 `extractAutoVocabTable`。
- `daily.mjs` 的 `ensureBundles()` 列表已加 `pure.mjs`（改 pure 会自动触发 esbuild 重建）。

## 5. 接下来要做的（按优先级）

1. **验证 P9 改动**：
   - `npm run gates:static`（或 `npm run gates`），确认绿。
   - 用真实流程跑一小篇验证 A/B/C/D：`node new/ai-pipeline/daily.mjs the-outline-of-history --quota=2635 --batch=2`（配额已满会直接退出 —— 想实跑需临时调高 `--quota`，例如 2660；注意这会推进今日配额计数）。确认 auto_vocab prompt 是 8–12 词/20–30 词、translate/language chunk 尺寸、`save=delta` 正常、stage-apply 的 `[auto_vocab→lookup]` 仍工作。
   - 验证 F：见 §4-F；观察 `prefetch-next.log`，确认导入+dict 成功，且不影响当前书。
   - 验证 G 已通过（可重复跑）。
2. **提交并推送**（用户已要求 commit+push）：
   ```bash
   git add -f new/ai-pipeline/pure.mjs new/ai-pipeline/prefetch-next.mjs new/ai-pipeline/finalize.mjs new/ai-pipeline/pipeline.test.mjs new/ai-pipeline/HANDOFF.md
   git add -f new/ai-pipeline/daily.mjs new/ai-pipeline/stage-jobs.ts new/ai-pipeline/stage-apply.ts new/ai-pipeline/dist/stage-advance.mjs new/ai-pipeline/dist/stage-dict-batch.mjs
   git -c core.quotepath=false commit -F <写好的中文commit说明文件>
   git push origin main
   ```
   （之前 commit message 风格：`perf: 管线 P9 优化（批量预取/标题篇减词/48句块/120句上限/下一本预取/finalize/测试）`）
3. **同步文档**：`new/ai-pipeline/DAILY.md` 与 `RUNBOOK.md` 补 P9 说明（`--batch=4` 默认、8–12/20–30 词、48 句/120 句上限、`finalize.mjs`、F 预取、测试命令）。
4. **继续阅读任务**：运行 `node new/ai-pipeline/daily.mjs the-outline-of-history --quota=<更大值> --batch=4` → 写 PENDING raw（下一篇 008，共 177 篇 / 13,201 句）→ 重跑 daily → 循环 → 收尾 `finalize.mjs`。

## 6. 关键文件地图（全部在 `new/ai-pipeline/`）

- `lib.ts`：加载/保存（`saveLibrarySmart` 增量 PATCH `/vocab/delta`、失败回退整库 PUT；备份 `backup/vocab-baseline-<book>.json.gz`；doc 备份 `backup/doc-*.before-pipeline.json`）；`fetch` patch 供离线词典读取。
- `lock.ts`：PID 存活文件锁。
- `stage-jobs.ts` → `buildJobsRound`：生成一轮任务与提示词（lite 模式只保留 auto_vocab/translate/language，合并 lookup 进 auto_vocab 表格）。
- `stage-apply.ts` → `applyRound`：调 app 的 `createApplyTaskResult` 应用 results；combined auto_vocab→lookup；lemmaFix；写 state（rounds / progress / done / autoVocabDone）。
- `stage-advance.ts`：单进程链（results→apply→下轮 jobs→done）。
- `stage-dict-batch.ts` / `stage-dict.ts`：离线一键挑词。
- `daily.mjs`：每日入口（配额、batch、非正文跳过、advance、收尾、预取）。
- `build-bundles.mjs`：esbuild 打 `dist/stage-advance.mjs`、`dist/stage-dict-batch.mjs`（源码比 bundle 新时 daily 自动重建）。
- `book-queue.mjs`：书单队列（`new/reading-progress/book-queue.json/.md`）；`--scan` 入列新 EPUB；`--next` 打印下一本。
- `progress.mjs` / `qa.mjs <book>` / `epub-progress.mjs` / `export-pack.mjs <book>` / `today-summary.mjs` / `rem-sentences.mjs`：见 §3-4。
- `nextart.mjs <book>` / `stat.mjs` / `show.mjs` / `peekraw.mjs` / `make-results.mjs`：辅助查询与手工补 results。
- 状态/产物：`new/ai-pipeline/state/<book>/<NNN>.json`；`new/ai-pipeline/work/<book>/<NNN>/round-N/{raw/, manifest.json, *.md, round-N.results.json, apply.json, apply.log.txt, advance.log.txt}`；`new/ai-pipeline/work/<book>/dict-batch.log.txt`、`_daily.log`；`new/reading-progress/pipeline-progress.md`、`<book>.qa.md`、`epub-import-progress.md`；`new/reading-packs/<book>.pack.json`。
- 备份：`data/backups/xueba-before-2026-12-30-reading-materials.db`、`vocab-before-...json`、`books-before-...json`；`new/ai-pipeline/backup/`（3 个 gz 词库基线 + 367 篇 doc 备份，≈23MB）。

## 7. 坑 / 注意事项

- 本机通过 `http://127.0.0.1:5173/api/store` 访问真实库；不要绕开应用直接改 SQLite。增量保存失败会自动回退整库 PUT（日志 `[vocab] full PUT saved …ms`），若长期回退检查 `[vocab] delta null: …` 日志。
- `new/` 被 `.gitignore` 忽略；新脚本要 `git add -f` 才进入 git。
- `MERGED_CHUNK` 改动后旧 manifest 里的 chunk id 会变：若某篇已有旧 round-1 manifest 且 raw 未齐，改参数前先删掉该 `round-1/` 重新生成（`buildJobsRound` 逻辑）。
- 直接用 PowerShell 内联 `node -e` 含引号/中文容易坏（曾有命令被 PS 解析失败），统一用 Git Bash + 落盘脚本。
- 词典/API 没启动时脚本会 409/连接失败：先 `curl -s http://127.0.0.1:5173/health`。
- 当日配额满时 daily 早退，不会再生成新 jobs（今日配额已是 2,649 > 2,635）。继续任务请提高 `--quota`。
- 不要创建自动化定时任务（用户已明确不要）。
- `gates:static` 检查包括 vocab-sense（词卡体检）；本次 P9 只动 `new/`，理论上不影响 `src`/`server`，但提交前仍应跑一次。
