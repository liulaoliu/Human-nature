# 每天 N 句 · 固定作业书（给 AI agent 的标准指令，默认 300 句/天）

用户每天只需要一句话（不用说书名）：

> **按 `new/ai-pipeline/DAILY.md` 做今天的书**

AI agent 照下面执行。书名、是否做完、下一本是哪本，全部看**书单队列**：
`new/reading-progress/book-queue.md`（人读）/ `book-queue.json`（机器读）。

## 硬约束

- 不改 `src/`、`server/`、`tools/`；不调用项目配置的任何 AI API；不用 `npm run ai:agent` / `ai:pack`。
- 所有读写只走本机 `http://127.0.0.1:5173` 的 `/api/store/*`（用 `new/ai-pipeline/*` 里的脚本）。
- **按日句子配额推进（默认 300 句/天，可用 `--quota=N` 调整）**：按“正文优先 → 短篇先做（按句数升序）→ 非正文跳过”的顺序做；**非正文（脚注/索引/年表/图表/附录/版权/参考书目/术语表/校勘记）自动标记 `done.skipped=true`，不做 AI 翻译**（P8-F）；当天新增译文句数（`state.stages.progress`：`translated - base`，逐轮累计）达到配额后不再开新篇/新一轮，**大篇可跨日续跑**（次日 `stage-apply` 会把昨日的 `translated` 记为新的 `base`，只算今天新增；`stage-jobs` 每轮每任务最多 `ROUND_SENTENCE_LIMIT` 句，**默认 120**（P9-D，原 240），可环境变量覆盖）；配额在本地日期 0 点重置，书做完了若还有配额，自动接着做下一本。
- **只做三类 AI 内容（默认 lite 模式）**：① 生词：离线「一键处理（自动挑词）→ 加入生词本」(`dict` 阶段) + `auto_vocab`（2027-01-01 起合并为「自动标词+释义」7 列表格：AI 从文章挑 **20–30** 个 CET-6 以上生词（apply 时最多取 30 行；**纯标题/目录篇只挑 8–12 个**，P9-B），同时给出音标/词性/中文/原文语境/例句英中/英文释义；apply 时第一列直接入生词本，整表回填 lookup 词条，lite 下不再有 round-2 `lookup`）；② `translate` 翻译；③ `language` 语言点。其余（`golden` 金句课、`listening` 听力、`phrase`、`confusable`、`grammar_mark`、`example`、`lemma`、`pos` 等）一律略过，不要生成。
- 原文断句有 OCR 残片时按残片语义作答，**不改正文**；答案必须忠实原文、语境义准确。
- 书单已存在时，**默认不扫描目录**（不把用户新放的书插进来），只做书单里既定的任务；只有用户说“有新书导入 / 有新书”时才运行 `--scan` 追加。

## 固定步骤

1. **开始/续跑**（在仓库根目录，用 bash 或 PowerShell 都可以）：

   ```bash
   node new/ai-pipeline/daily.mjs            # 不带书名：自动取书 → 缺则自动导入 → 推进到下一个“待作答”轮次或今日配额用满（默认 300 句）
   node new/ai-pipeline/daily.mjs --quota=300 # 显式指定今日句子配额
   node new/ai-pipeline/daily.mjs --quota=300 --batch=3  # 一次预生成 3 篇的 round-1 jobs（默认 batch=4；AI 一回合写完多篇 raw，再跑一次连续 apply）
   node new/ai-pipeline/daily.mjs --full     # 同上的完整模式（含金句课/听力等）
   node new/ai-pipeline/daily.mjs --status   # 只看进度表（不含书单队列；不带书名时显示书单队列）
   ```

   - `daily.mjs` 取书顺序：**处理中 → 已导入待处理 → 待导入（自动导入后再做）**，同一档按书单序号。
   - `daily.mjs` 会自动：给缺 `dict` 的文章补离线一键处理（挑词→补齐→入生词本，单进程批量）→ 对每篇调用 `stage-advance.ts`（**一个进程**里完成 results → apply → 下一轮 jobs → done 判定）→ 直到遇到「待作答」的轮次、今日配额满或整本完成。会打印 `[quota] 今日（YYYY-MM-DD）已完成 X/300 句`。
   - 进度、保存与流程均已优化（只改 `new/ai-pipeline/`，不改 `src/`、`server/`）：
     - **P1 增量保存**：`lib.ts` 的 `saveLibrarySmart` 用项目现成的 `diffVocabLibraries + shouldSendVocabDelta` 走 `PATCH /api/store/vocab/delta`（只发 upserts/removes/articleEntries/sentenceTexts 等），不满足条件自动回退整库 `PUT`；日志 `save=delta|put`。
     - **P2 备份**：每书一份 gzip 基线 `backup/vocab-baseline-<book>.json.gz`（取最早的旧快照压缩生成；`cleanup-backups.mjs` 负责收敛并删除重复整库快照；每篇原文 `doc-*.before-pipeline.json` 保留）。`backup/` 已从 18GB 降到 23MB。
     - **P3 单进程**：`stage-advance.ts` 串起 results/apply/下一轮 jobs；`stage-jobs.ts` 导出 `buildJobsRound`；`stage-apply.ts` 导出 `applyRound`。
     - **P4**：translate/language 每块从 6 句合并为 **48 句**（P9-C 起 `MERGED_CHUNK=48`，原 24；`mergeSentenceJobs`，id 形如 `<首块id>-p1/p2`）；非正文跳过；`language` 仍覆盖全部句子。
     - **P8 再优化**（2027-01-01，用户拍板 ABCDEF）：
       - **A 增量保存直通**：`saveLibrarySmart` 只要 `diffVocabLibraries` 返回非空 delta 就直接 `PATCH /vocab/delta`（不再受 `shouldSendVocabDelta` 客户端阈值限制——此前 30–60 词条/轮常超阈值回退 full PUT，实测 15.3s/篇），仅 diff 为空或 PATCH 非 2xx 才回退 PUT；日志 `save=delta|put`。
       - **B 大篇分轮**：`stage-jobs.ts` 每轮 translate/language 各最多 `ROUND_SENTENCE_LIMIT` 句（默认 240，环境变量可覆盖）；大篇（如 331 FOOTNOTES 1884 句）分多轮、可跨日推进，`state.progress` 已按句累计。
       - **C 多篇一批**：`daily.mjs --batch=N`（默认 1）遇到待作答后继续为接下来的 N-1 篇（配额范围内）预生成 round-1 jobs，AI 一个回合可写完多篇 raw，下次运行连续 apply。
       - **D 合并块 12→24 句**；**E 自动标词收敛 20–30 条/篇**（apply 端 `MAX_AUTO_WORDS=30` 截断）；**F 非正文跳过**（`DEFERRED_RE` 命中即 `done.skipped=true`，`todayProgress`/QA/进度表均排除或单列，不计配额）。
     - **P6 预打包直跑**（2027-01-01）：`build-bundles.mjs` 用 esbuild 把 `stage-advance.ts`、`stage-dict-batch.ts` 打成 `dist/*.mjs` 单文件，`daily.mjs` 改由 `node` 直接跑（源文件更新时自动重建，失败回退 vite-node）；vite-node 启动开销 ~10s → ~0.14s（daily 一次 pending 检查 2.3s，一轮 apply+下一轮 jobs 7.7s）。
     - **P7 自动标词+释义合并（lite 单轮完成）**（2027-01-01）：lite 模式不再生成 round-2 的 `lookup` 任务；`auto_vocab` 任务改为让 AI 从文章挑 20–40 个 CET-6 以上生词并按 7 列 pipe 表格输出（`word | /IPA/ | pos | 中文 | 原文语境 — 中文 | 例句英 — 中 | 英文释义`）。`stage-apply.ts` 检测到 `auto_vocab` raw 含 `|` 时，把第一列抽成纯单词列表交给 app 的 `auto_vocab` handler 直接入生词本（经离线词典过滤 CET-6 以内），再把整张表交给 app 的 `lookup` handler 填入 IPA/释义/例句，报告行前缀 `[auto_vocab→lookup]`。每篇只跑 round-1 一轮（约 5–7 个 job：auto_vocab 1 + translate/language 各 2–3），不再有 round-2。实测 22–26 句/篇从 2–3 分钟降到约 1–1.5 分钟，整体约 15 句/分钟（合并前约 6 句/分钟）。
     - **P9 优化**（2027-01-01，用户拍板 ABCDFGH；纯函数抽到 `pure.mjs`，单测 `node --test new/ai-pipeline/pipeline.test.mjs`）：
       - **A 批量预取**：`DEFAULT_BATCH=4`，一回合可写多篇 raw，下次 daily 连续 apply。
       - **B 纯标题篇减词量**：`isHeadingOnly(sentences)` 命中（`§ N.` 单独成句占比 ≥20%，或 ≤12 句且平均 ≤5 词）时 `auto_vocab` prompt 改为 **8–12** 词，写进 `state.stages.headingOnly`；正文篇仍 20–30 词。
       - **C 合并块 24→48 句**：`MERGED_CHUNK=48`。
       - **D 单轮上限 240→120 句**：`DEFAULT_ROUND_SENTENCE_LIMIT=120`（`ROUND_SENTENCE_LIMIT` 仍可覆盖）。
       - **F 下一本预取**：当前书剩余 ≤30 篇时 `daily.mjs` 末尾后台启动 `prefetch-next.mjs`（日志 `work/prefetch-next.log`，锁 `work/prefetch-next.lock`）：刷新书单 → 取下一本 → 未导入则 `tools/import-reading-epub.mjs` 导入 → 重新刷新书单取 key → 用 `dist/stage-dict-batch.mjs`（`BOOK=<key>`）预跑离线挑词。失败只写日志，不影响当前书。
       - **G 收尾脚本**：`node new/ai-pipeline/finalize.mjs <book>` 一次刷新 progress / qa / epub-progress / export-pack / today-summary / rem-sentences / book-queue。
       - **H 测试**：`pure.mjs` 纯函数（`roundSentenceLimit` / `isHeadingOnly` / `autoPickRange` / `buildAutoVocabPrompt` / `extractAutoVocabTable` / `pickNextQueueEntry`）+ `pipeline.test.mjs` 9 项通过；`stage-apply.ts` 复用 `extractAutoVocabTable`。
     - **P10 写库/读库/快照优化**（2027-01-01，第 1–5 项）：
       - 管线增量 diff 改 JSON 语义深比较 + hydrated 引用变化提示，去掉每轮 `structuredClone`；dict 批处理整批复用词库/基线，仅 409 重载重试，`enrichWithDict`/`dictLemmaPairs`/`dictConfusables` 只扫新增或缺口条目。
       - `lib.ts` 进程内缓存词库并按 `GET /vocab/meta` 的 `updatedAt` 校验；`daily.mjs` 会把配额/批次内的多篇合并给同一个 `stage-advance` 进程（`IDX=a,b,c`）复用缓存，避免每篇重拉整库；单篇/崩溃仍保留原重试路径。
       - 词库 delta 快照改为 30 分钟节流 + PATCH 返回后后台执行；`daily.mjs` 末尾新增 `[vocab] 保存统计：delta=… put=… none=…`，出现 `saveMode=put` 会立即和末尾告警（查 `[vocab] delta null` / `delta rejected`）。
       - 字典细节/测试见 `RUNBOOK.md` 同名章节；`pipeline.test.mjs` 现 11 项（新增多篇输出解析、saveMode 统计）。
    - 也可指定某一本：`node new/ai-pipeline/daily.mjs <book-key>`。

2. **看它打印的 `>>> 需要 AI 作答`**（或 `--status`）：

   ```bash
   node new/ai-pipeline/peekraw.mjs <book-key> <idx> <round>       # 列出待写的 raw 与词表
   node new/ai-pipeline/peekraw.mjs <book-key> <idx> <round> full  # 看完整 prompt
   ```

   然后**逐条读** `new/ai-pipeline/work/<book-key>/<idx>/round-<round>/<jobId>.md`，按 prompt 要求的格式生成答案，用 `write` 工具写到
   `new/ai-pipeline/work/<book-key>/<idx>/round-<round>/raw/<jobId>.txt`（纯文本，无代码围栏/编号/解释）。
   - 大批量 chunk（translate / language）可参考同目录的 `raw-writer.mjs` + `gen*.mjs` 写法批量写。
   - `translate` / `language` 必须覆盖 manifest 里该 job 的全部句号；`language` 是**完整 JSON** `{"sentences":[{id,structure,grammar,idioms:[],phrases:[],usage:[]}]}`（不要 JSONL）。
   - `auto_vocab` 在 lite 合并模式下按 prompt 输出 7 列 `单词 | 音标 | 词性 | 中文 | 原文语境 — 中文 | 例句英 — 中 | 英文释义`（每行一个词；第一列只写单词，供 app 自动入生词本并回填释义）；非合并/完整模式下 `auto_vocab` 只输出单词每行一个。`lookup` 每行同样 7 列 `单词 | 音标 | 词性 | 中文 | 用法/搭配 | 例句英 — 中 | 英文释义`，单词列用 prompt 给的词形（动词可用原形）。

3. **写齐后重跑第 1 步命令**：自动 results → apply → 生成下一轮；直到打印
   `🎉 BOOK DONE：<book-key> 全 N 篇完成`（同时自动刷新书单队列 / 进度表 / QA / EPUB 进度）。
   - 若出现 `apply 有 N 条失败`：看 `work/<book>/<idx>/advance.log.txt`（或 `round-<round>.apply.json`）的 lines 定位哪条 raw 格式/匹配不对，改 raw 后重跑命令即可（`stage-advance` 遇到失败会以退出码 2 停下，不推进下一轮）。
   - 若某词 lemma 反复被重排（如 `unstudied`/`Moses`）：`daily.mjs` 的 apply 会自动做 lemmaFix，不用手工处理。

4. **用户说“有新书导入 / 有新书”时**：

   ```bash
   node new/ai-pipeline/book-queue.mjs --scan
   ```

   扫描 `assets/英语书/一些阅读材料`，把尚未入列的 EPUB **追加到书单末尾**（状态 ⬜ 待导入）。已有条目的序号、完成标记、进度完全不变。
   如果用户是先在应用界面导入的，先查 `/api/store/books` 是否已有同一本书，有则把该书的 key 填回 `book-queue.json` 对应条目（`key` 字段）再刷新，避免重复导入。
   然后按第 1 步继续（`daily.mjs` 无书名会自动取下一本）。

5. **收尾**：`node new/ai-pipeline/finalize.mjs <book-key>`（P9-G，一次跑完进度表 / QA / EPUB 进度 / 阅读包 / 今日摘要 / 剩余句数 / 书单队列；整本完成时 daily 也会自动刷新）。
   **收尾汇报**：给用户报：书单总数 / 已完成数、今日配额进度（X/300 句）与今天做完的篇目（篇数 / 句数 / 翻译+语言点覆盖）/ 生词本词条数 / 新增词 / QA 有无缺项（lite 下不检查 golden/听力）/ 进度表位置；同时说明便携阅读包已增量导出到 `new/reading-packs/<book>.pack.json`。并说明下一次从哪本哪篇继续。

6. **便携阅读包（可选）**：每本书到达 `BOOK DONE` 时 `daily.mjs` 会自动运行 `node new/ai-pipeline/export-pack.mjs <book>`，把原文 ↔ 翻译 ↔ 语言点（逐句对应、内容哈希键）导出到 `new/reading-packs/<book>.pack.json`；未完成时也可手工运行导出当时已完成篇目。格式说明见 `new/reading-packs/README.md`。

## 关键文件

- `new/reading-progress/book-queue.md`：**书单队列**（总数、完成标记、下一本；每天完成后自动更新）
- `new/reading-progress/book-queue.json`：书单队列数据（`book-queue.mjs` 生成，勿手工重排）
- `new/ai-pipeline/book-queue.mjs`：书单刷新 / `--scan` 追加新书 / `--next` 输出下一本
- `new/ai-pipeline/daily.mjs`：自动推进器（本固定流程的入口，不带书名自动取下一本）
- `new/ai-pipeline/RUNBOOK.md`：详细机制、排错、原理
- `new/reading-progress/pipeline-progress.md`：总进度表（每本书 / 每篇文章 / 句数 / 翻译 / 语言点 / 词条）
- `new/reading-progress/<book-key>.qa.md`：本书 QA
- `new/reading-progress/epub-import-progress.md`：全部 EPUB 导入进度
- `new/reading-packs/<book>.pack.json`：便携阅读包（原文+翻译+语言点逐句对应，内容哈希对齐，与 DB 解耦）；`new/reading-packs/README.md` 为格式与对齐规则
- `new/ai-pipeline/state/<book>/<NNN>.json`：每篇状态
- `new/ai-pipeline/backup/`：处理前备份（每书一份 gzip 词库基线 + 每篇原文 `.before-pipeline.json`）

## Git 跟踪约定（new/ 目录）

- `.gitignore` 仍然整目录忽略 `new/`；**已被跟踪的 17 个管线文件**（`DAILY.md`、`RUNBOOK.md`、`daily.mjs`、`lib.ts`、`stage-*.ts` 等）不受忽略影响，继续照常 `git add` / `git commit`，无需移动目录。
- 新增的管线代码文件（如 `stage-advance.ts`、`stage-dict-batch.ts`、`cleanup-backups.mjs`、`export-pack.mjs`、`run.sh` 等）需要 `git add -f <file>` 强制加入跟踪一次，之后与普通文件一样。
- **运行数据继续忽略、不要提交**：`new/ai-pipeline/work/`、`state/`、`backup/`、`cache/`、`new/reading-progress/`、`new/reading-packs/`（可随时重新生成或属于用户数据）。
