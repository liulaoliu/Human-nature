# 阅读材料流水线 Runbook（给接手继续跑的人 / 子代理）

目标：对已导入的文章逐篇做「一键处理 → 生词本 → D指导指导指导」，**全部复用项目自己的纯函数与 HTTP 接口，不改 `src/` / `server/` 代码，不调用项目配置的任何 AI API**。这里的「D指导」由执行者（AI agent）本人阅读 `prompt.md` 后作答。

> **每日固定用法（一天一本书）**：用户只需说「按 `new/ai-pipeline/DAILY.md` 做完今天这本书：《书名》」。入口是 `node new/ai-pipeline/daily.mjs <book-key> [--full] [--status]`，它会自动补 dict、对写齐的轮次做 results+apply、生成下一轮 jobs 并提示还缺哪些 raw；细节见 `DAILY.md`。下面是底层机制。


## 目录

- `new/ai-pipeline/lib.ts`：公共库（API / 词库读写 / 状态 / 内存 localStorage）
- `stage-dict.ts`：离线一键处理（挑词→词典补齐→例句→原形校正→混淆词→入生词本），**每篇只跑一次**
- `stage-jobs.ts`：用项目 `buildAiJobs` 生成下一轮工作包（`round-N/<jobId>.md` + `round-N.jobs.json`）
- `stage-apply.ts`：用项目 `createApplyTaskResult` 把 `round-N.results.json` 应用到库（带跨篇文件锁）
- `make-results.mjs`：把 `round-N/raw/<jobId>.txt` 打包成 `round-N.results.json`
- `progress.mjs`：重新生成 `new/reading-progress/pipeline-progress.md`
- `state/<book>/<NNN>.json`：每篇进度（`stages.rounds`、`autoVocabDone`、`listeningQuiz`、`done`）
- `backup/`：每篇处理前词库与文档快照
- `work/<book>/<NNN>/round-N/`：prompts 与 raw 答案；同目录上一层有 jobs/results/apply 结果

## 前置

- 项目服务在 `http://127.0.0.1:5173`（API 前缀 `/api/store`；可用环境变量 `APP_API` 覆盖）。
- 命中 409 不要硬覆盖：等别的 apply 结束后重试；`stage-apply.ts` 已用 `new/ai-pipeline/work/.apply-lock` 串行化整个 apply 阶段，多个子代理可并行生成答案，不必自己加锁。
- 跑脚本统一用 `vite-node`（不要用 `npm run dev`）：

```powershell
$env:BOOK='elements-of-style'; $env:IDX='2'; $env:ROUND='1'
node node_modules\vite-node\vite-node.mjs new/ai-pipeline/stage-dict.ts 2>&1 | Out-File -Encoding utf8 new/ai-pipeline/work/<book>/<NNN>/dict.log.txt
```

> 注意：`vite-node` 会打印无害的 onnxruntime 警告与 `[tts] Kokoro 使用 DirectML 加速`，且被 `2>&1 | Out-File` 管道接住时退出码可能是 1；**以输出末尾的 `APPLY`/`JOBS` JSON 与 state/work 文件为准**。不要把警告当失败。不要在 PowerShell 里用 `Get-Content -Raw | ConvertFrom-Json` 读中文 UTF-8（会乱码）；用 `read` 工具或 node `JSON.parse(fs.readFileSync(p,'utf8'))`。

## 单篇流程

1. **离线一键处理**（只跑一次；state 里已有 `stages.dict` 就跳过）：
   `stage-dict.ts`，检查 stdout 里 `提交进生词本: committed=N` 以及 state `stages.dict`。
2. 循环 `round = 1..8`（正常 1–4 轮即收敛，`total=0` 即停）：
   1. `stage-jobs.ts`（env `ROUND=round`），输出末尾 `JOBS {"total":N,...}`。`total=0` 时脚本会把 `stages.done` 写进 state，本篇结束。
   2. 读 `work/<book>/<NNN>/round-N/manifest.json`，逐个 `read` 对应的 `round-N/<jobId>.md`，**严格按 prompt 要求的格式**作答。
   3. 用 `write` 工具把每条答案写到 `round-N/raw/<jobId>.txt`（纯文本，不要代码围栏、不要编号、不要解释；JSON 任务就是完整 JSON；表格任务就是每词一行；`translate` 是每行 `sNNN | 中文`）。
      - 质量要求：忠实原文、语境义准确；翻译自然中文；语言点写清 structure / grammar / idioms / phrases / usage；金句 `targets[].en` 用原文逐字片段；听力题答案可在文中找到依据；每题答案别写在选项外。
      - 原文如有 OCR 断句（如 `F.` `T.` `L.` 残片），不要把残片硬凑成完整句；按残片语义作答，且**不要改正文**。
   4. `node new/ai-pipeline/make-results.mjs new/ai-pipeline/work/<book>/<NNN>/round-N`（应为 `written==expected`、`missing:[]`）。
   5. `stage-apply.ts`（env `ROUND=round`），读 `work/<book>/<NNN>/round-N.apply.json`：`failCount` 必须为 0。若失败，按 `lines` 定位，改 raw 后重跑 4、5。
   6. 若某词 lemma 反复被重排（如 `unstudied`/`Moses` 这类启发式还原偏差）：对含该 lemma 结果的轮次**再跑一次 stage-apply**，`apply.json` 的 `lemmaFix` 会把 lemma 设为 `normalizeWord(word)` 并同步 `articleEntries`；随后下一轮 `stage-jobs` 应为 `total=0`。
3. 全部完成后：`node new/ai-pipeline/progress.mjs`。

## 状态字段含义

- `stages.dict`：离线阶段结果（picked/fresh/committed/enriched/tatoebaRows/lemmaPairs/confusables/saved/vocabItems）
- `stages.autoVocabDone`：AI 自动标词已应用（之后 `buildAiJobs` 不再出 auto_vocab）
- `stages.listenQuiz`：听力题（项目里存浏览器 localStorage，这里落在 state 文件；`buildAiJobs` 的 `hasListenQuiz` 读它）
- `stages.rounds[]`：每轮 ok/fail/报告
- `stages.done`：`stage-jobs` 在 total=0 时写入（完成标记）

## 范围与硬约束

- 只新增/修改 `new/ai-pipeline/**` 与 `new/reading-progress/**`；不要改 `src/`、`server/`、`tools/`。
- 生词本与文章都走现有 HTTP API（`/api/store/vocab`、`/api/store/articles/:id`），不要直接改数据库文件。
- 不调用任何 LLM API / `npm run ai:agent` / `npm run ai:pack`；答案由当前 AI agent 直接写。
- 生词本 PUT 必须带 `X-Vocab-Base`；`stage-apply` 已处理串行与 409 报错。

## 2027-01-01 优化（P1–P5，只动 new/ai-pipeline，不改 src/server）

- **P1 增量保存**：`lib.ts` 的 `saveLibrarySmart(prev, next, base, { prevCompact })` 复用 `loadLibrary()` 返回的服务端 compact 基线当 `prevCompact`（省掉二次压缩 prev），用 `diffVocabLibraries` 求差、`shouldSendVocabDelta(delta, prevCompact.items.length)` 判定，走 `PATCH /api/store/vocab/delta`（带 `X-Vocab-Base` 与 `baseUpdatedAt`）；409 抛冲突，其余非 2xx 回退整库 `PUT`。日志 `save=delta|put`，`deltaChanges` 可在 stderr/log 看到。`stage-dict.ts`、`stage-dict-batch.ts`、`stage-apply.ts` 都已接入；core 应用器不可变，调用方直接以 `loaded.lib` 当 `prevLib`（去掉每轮 `structuredClone`），diff 走 JSON 语义深比较 + hydrated 引用变化提示（只深比较变更 key）。
- **P2 备份**：`backupVocab(lib, book)` 改为每书一份 gzip 基线 `backup/vocab-baseline-<book>.json.gz`（`gzipSync(JSON.stringify(lib), {level:6})`，存在即跳过）；旧的每篇整库快照 `vocab-<book>-<NNN>.json` 用 `node new/ai-pipeline/cleanup-backups.mjs --dry` 预览、去掉 `--dry` 执行：每书取最早一份转成基线后删除其余（本次 3 书 367 份 → 3 个 gzip，释放 17.94GB，backup 目录 18GB → 23MB；`doc-*.before-pipeline.json` 每篇原文备份保留不动）。`backup/` 下的 gzip 基线是「处理前」词库快照；如需恢复，解压后即 hydrated VocabLibrary JSON（46–58MB 原样内容，只是压缩存储）。
- **P3 单进程推进**：`stage-advance.ts`（新增，导出逻辑）在**一个** vite-node 进程里循环：读 state → 若 done 退出 → 若 applied 最新 round failCount>0 退出码 2 → 生成下一轮 jobs（`buildJobsRound` from `stage-jobs.ts`）→ 若 raw 不全打印 `PENDING round=N total=X pending=Y` 退出 → 否则把 raw 组装 results、调用 `applyRound`（`stage-apply.ts`）→ 继续下一轮。`daily.mjs` 已改为对每篇调用 `stage-advance.ts`（不再分别 spawn stage-jobs/stage-apply/make-results）。`stage-jobs.ts` / `stage-apply.ts` 的 main 只在直接运行时执行，可安全 import。
- **P4**：`stage-jobs.ts` 的 `mergeSentenceJobs` 把连续的 translate / language 6 句小块合并为 12 句块（id 取首块 id，多块加 `-p1`、`-p2`…，label 用 doc.sentences 的 1-based 起止 `翻译（第 a-b 句）`）；round-2 语境 lookup 保留；language 仍覆盖全部句子；`daily.mjs` 排序 `orderArticles`：非正文（`FOOTNOTES` / `INDEX` / `CHRONOLOGICAL TABLE` / `TIME CHARTS` / `APPENDIX` / `BIBLIOGRAPH*` / `GLOSSARY` / `TRANSCRIBER'S NOTE` / 脚注/索引/附录/年表/图表/版权/致谢）后置，其余按句数升序（短篇先做）。
- **P5 句数配额（部分进度口径）**：`stage-apply.ts` 每轮写 `state.stages.progress = {day: sv-SE 本地日期, base, translated, at}`；`translated = doc.sentences.filter(s=>s.translation).length`；若 `prevProgress.day === today` 则 `base = prevProgress.base`，否则 `base = prevProgress.translated`（昨日累计）；`daily.mjs` 的 `todayProgress()` 统计今日新增 = `max(0, translated - base)`，旧数据无 progress 时兼容 done.at 当天按 manifest 句数。`daily.mjs` 每篇开始前检查，达到配额（默认 300，`--quota=N`）即停；大篇跨日：次日 base 自动接续昨日 translated。配额统计跨书（扫全部 state），当前书全完且配额未满会自动下一本。
- 新增脚本：`stage-advance.ts`、`stage-dict-batch.ts`（单进程 dict，词典/Tatoeba 只加载一次，兼容 saveLibrarySmart）、`export-pack.mjs`、`cleanup-backups.mjs`。其中后四个新的管线脚本用 `git add -f` 加入跟踪（`new/` 仍整目录忽略，运行数据 work/state/backup/reading-progress/reading-packs 不入库）。
- 实测（2027-01-01 本机）：076《§ 2C》3 句 round-1 apply ok=4 fail=0 `save=delta`；round-2 lookup ok=1 fail=0 → done；单次 advance 启动约 10–12s（vite-node 导入开销），apply 增量保存 1.6s；076 全程 ~21.6s+24.7s（含下一篇 249 jobs 生成与 PENDING）。`stage-advance.ts` 单独测 008 生成 10 个 jobs（此前 6 句块约 18 个）。

## 2027-01-01 再优化（P7：自动标词+释义合并，lite 单轮完成）

- 动机：lite 模式下每篇都要走 round-1（auto_vocab + translate + language）→ apply → round-2（1–2 个 lookup）→ apply，多一轮就是多一次 daily 调用 + 一次模型回合。改为 **auto_vocab 直接产出 lookup 表**，round-2 不再出现。
- `stage-jobs.ts`：lite 模式 `allJobs.filter((j) => LITE_TASKS.has(j.task) && j.task !== 'lookup')` 过滤掉 lookup；`auto_vocab` 任务 prompt 改为「自动标词+释义（cet6）」：从文章挑 20–40 个 CET-6 以上生词，每行 7 列 `word | /IPA/ | pos | Chinese meaning | 原文语境 — 中文 | 英文例句 — 中文翻译 | English definition`。
- `stage-apply.ts`：`resultsFile.results` 里 task 为 `auto_vocab` 且 raw 含 `|` 时，抽取每行第一列拼成纯单词列表喂给 app 的 `auto_vocab` handler（经 `applyAutoVocab` → `commitBatchItems` → `markWord` 直接入生词本；离线词典仍参与 CET-6 以内过滤），同时把整表 raw 交给 app 的 `lookup` handler 逐条填 IPA/词性/中文/语境/例句/释义；报告行以 `[auto_vocab→lookup]` 前缀追加。若 raw 不含 `|` 走原逻辑（兼容旧 raw / full 模式）。
- 打包：`node new/ai-pipeline/build-bundles.mjs`（esbuild → `dist/stage-advance.mjs`、`dist/stage-dict-batch.mjs`）；`daily.mjs` 发现源文件较新会自动重建。新增管线源文件若未跟踪需 `git add -f`（`dist/` 是否跟踪以 git status 为准）。
- 实测（2027-01-01）：164/226/011/023/049/108/299/316/043/077/184/251/069/057/074/235/284 等 22–26 句篇目全部**单轮**完成（ok=5~7 fail=0，save=delta 或 put），每篇 1–1.5 分钟（含翻译+语言点+自动标词+释义入生词本），整体约 15 句/分钟（合并前约 6 句/分钟）。今日 1608/1600 句配额满。
- 注意：`translate` 的 chunk 要按 manifest 的 job 边界写（`translate-<id>-p1/p2/p3`），曾把 p3 的两句误并入 p2 导致缺 `translate-*-p3.txt` 而 daily 报 PENDING 1；看 `peekraw.mjs <book> <idx> <round>` 或 `ls raw` 核对。

## 2027-01-01 再优化（P8：ABCDEF，只动 new/ai-pipeline，不改 src/server）

- **A 增量保存直通**：`lib.ts` 的 `saveLibrarySmart` 改为只要 `diffVocabLibraries(prevCompact, nextCompact)` 返回非空 delta 就直接 `PATCH /api/store/vocab/delta`（带 `X-Vocab-Base` 与 `baseUpdatedAt`），不再套 `shouldSendVocabDelta` 客户端阈值（实测每轮 30–60 个词条常超阈值而回退 full PUT，284 篇 full PUT 15.3s）。仅当 diff 为 null（结构不兼容/未知字段等）或 PATCH 非 2xx 时回退整库 PUT；409 仍抛冲突由外层重试。注意：服务端 `PATCH /vocab/delta` 会校验 delta 结构并按 upserts/removes/articleEntries/sentenceTexts 应用，没有客户端阈值限制。
- **B 大篇分轮**：`stage-jobs.ts` 新增 `ROUND_SENTENCE_LIMIT`（环境变量，默认 240 句/任务/轮）；`mergeSentenceJobs(jobs, sentences, sentenceLimit)` 对 translate 与 language 各自只取前 limit 个 askedIds 再按 24 句分块。大篇（331 FOOTNOTES 1884 句等）每轮最多约 20 个 job，分多轮/跨日推进；`state.stages.progress` 已按累计 translated 计配额，跨日无需改动。
- **C 多篇一批**：`daily.mjs --batch=N`（默认 1）。遇到 `waiting`（raw 未写齐）后不再立即停止，而是在 `todayProgress().sentences + plannedSentences < QUOTA` 且 `waitingCount < BATCH` 时继续为下一篇预生成 round-1 jobs 并打印 PENDING；AI 一回合写多篇 raw，下次运行按顺序连续 apply（已预生成且 raw 齐的篇目会直接 apply）。
- **D 合并块 12→24**：`MERGED_CHUNK = 24`（translate/language 每块 24 句，id 命名不变 `<首块id>-pN`）。
- **E 标词收敛 20–30**：lite 合并 prompt 改为 pick 20-30；`stage-apply.ts` 对合并 auto_vocab 表格截取前 `MAX_AUTO_WORDS = 30` 行后再同时喂给 auto_vocab（第一列）与 lookup（整表）。
- **F 非正文跳过**：`daily.mjs` 的 `markSkippedNonBody(articles)` 在启动时把 `DEFERRED_RE` 命中的非正文（footnotes/index/chronological table/time charts/appendix/bibliograph*/glossary/transcriber's note/脚注/索引/附录/年表/图表/版权/致谢）且未 done 的文章写 `state.stages.done = {at, round:0, skipped:true, reason:'non-body'}`，不再做 dict/AI；`todayProgress()` 跳过 `done.skipped`（不计配额）；`--status` 显示 `⏭跳过`；`qa.mjs` 状态 `skipped` 且不检查缺项；`progress.mjs` 显示 `跳过（非正文）` 并计入完成数；`today-summary.mjs` 排除 skipped。仅对 state 中尚无 done 的非正文生效，已有 AI 成果的篇目不受影响。
- 测试与实测（2027-01-01 13:44）：`ROUND_SENTENCE_LIMIT=12 node new/ai-pipeline/daily.mjs the-outline-of-history --quota=1700 --batch=2`：非正文跳过 14 篇（319–332）；036 生成 3 jobs（每任务 12 句上限生效）、088 预生成 3 jobs（batch 生效）。首次 apply 036 round-1 仍 `save=put`：查明 `const prevLib = loaded.lib` 与 `holder.lib` 同引用，部分应用器原地改库导致 `diffVocabLibraries(prev, next)` 恒为空；改为 `const prevLib = structuredClone(loaded.lib)`（`stage-apply.ts`、`stage-dict.ts`、`stage-dict-batch.ts` 三处），重建 dist。036 round-2 重测：`APPLIED round=2 ok=2 fail=0 save=delta translated=27`，日志 `[vocab] delta saved changes=0 items+0/-0 1053ms`（10–15s → ~1s），036 DONE；088/131 round-1 已预生成待写（各 3 jobs）。
- 2027-01-01 14:00 追加：quick clone 后 088/131/264 首轮仍偶发 `save=put`。诊断（`lib.ts` 的 `[vocab] delta null` 日志 + 对 `diffVocabLibraries` 的复核）：并非阈值，而是应用器会把旧的「语言点」词条（如 `vocab:capacity` kind=usage）原位升级/改 id/改 lemma，或新旧条目顺序不满足 diff 的「保留项保持 prev 顺序 + 新项追加末尾」规则，`diffOrdered` 返回 null。修复：`lib.ts` 新增 `canonicalizeForDelta(prev, next)`——compact 后按 prev 顺序重排 next 的 items / articleEntries / tombstones（prev 中已有的保持 prev 相对顺序，新条目按 next 顺序追加到末尾；重复 key 保留首次出现），再 diff；只重排数组、不增删字段。`stage-apply.ts` 另把合并 auto_vocab 表格第 1 列先归一成词典 lemma（`resolveWord`），避免 markWord 与 lookup 得到两个 id。实测 109《§ 7》28 句：`APPLIED round=1 ok=5 fail=0 save=delta translated=28`，日志 `[vocab] delta saved changes=58 items+34/-0 1187ms`（此前 10–11s full PUT）。

## 2027-01-01 再优化（P9：ABCDFGH）

- 纯函数抽到 `new/ai-pipeline/pure.mjs`（无 I/O）：`MERGED_CHUNK=48`、`DEFAULT_ROUND_SENTENCE_LIMIT=120`、`DEFAULT_BATCH=4`、`MAX_AUTO_WORDS=30`、`isHeadingOnly`、`autoPickRange`、`buildAutoVocabPrompt`、`extractAutoVocabTable`、`roundSentenceLimit`、`pickNextQueueEntry`；单测 `node --test new/ai-pipeline/pipeline.test.mjs`（9 项）。
- **A**：`daily.mjs` 默认 `BATCH=4`（一次回合可为 4 篇预生成 round-1 jobs）。
- **B**：`stage-jobs.ts` lite 模式用 `isHeadingOnly(doc.sentences)` 判纯标题/目录篇，`auto_vocab` prompt 只要 8–12 词（正文 20–30），写 `state.stages.headingOnly`；`stage-apply.ts` 仍最多 30 行。
- **C**：`MERGED_CHUNK=48`（translate/language 每块 48 句）。
- **D**：`ROUND_SENTENCE_LIMIT` 默认 120（原 240；环境变量仍可覆盖）。
- **F**：`prefetch-next.mjs` 当前书剩余 ≤30 篇时由 `daily.mjs` 末尾 detached 启动：`book-queue.mjs` 刷新 → `pickNextQueueEntry` 取下一本 → 未导入则 `vite-node tools/import-reading-epub.mjs --file=… --key=…` → 再次刷新书单拿到 `key` → `dist/stage-dict-batch.mjs`（`BOOK=<key>`）预跑 dict；日志 `work/prefetch-next.log`，PID 锁 `work/prefetch-next.lock`。`stage-dict-batch.ts` 已修：新导入书没有 state 目录时也会从 `new/reading-progress/<book>.json` 取篇目（之前输出 `nothing to do`）。
- **G**：`finalize.mjs <book>` 一次跑完 progress / qa / epub-progress / export-pack / today-summary / rem-sentences / book-queue。
- **H**：`stage-apply.ts` 的合并表解析改用 `extractAutoVocabTable`；`daily.mjs` 的 `ensureBundles()` 监控列表加入 `pure.mjs`。
- 实测（2027-01-01）：133、218 各 34 句，各生成 3 个 job（translate/language 各 1 个 48 句块），`--batch=2` 一次预生成 2 篇；写齐 raw 后一次 apply：`APPLIED round=1 ok=3 fail=0 save=delta translated=34`，`round=2 total=0 done=true`；F 预取 `the-story-of-mankind`（66 篇）导入成功并完成全部 dict。

## 2027-01-01 写库/读库/快照优化（第 1–5 项，已提交 `879897e` / `50cc14f` / `80f7d6e` / `d38319b` / `7f862eb`）

> 本轮范围例外：除 `new/ai-pipeline/` 外，同步改了两个 core 纯函数和快照实现：
> `src/core/vocab/delta.ts` + `delta.test.ts`、`src/core/dictEnrich.ts` + `dictEnrich.test.ts`、
> `server/sqliteStore.ts` + 新增 `server/vocabSnapshot.ts` + `server/vocabDelta.test.ts`、`docs/STORAGE.md`。
>
> **修正历史记录**：P8 里「部分应用器原地改库，所以必须 `structuredClone(loaded.lib)`」的判断不成立——
> 各应用器均不可变返回新对象/数组；本轮已移除每轮 clone，改用 hydrated 引用变化提示 + JSON 语义深比较。

- **第 1 项 增量 diff 提速**：`src/core/vocab/delta.ts` 的 `sameJson` 改为真正 JSON 语义深比较
  `jsonEqual`（忽略 undefined 键，不依赖对象键顺序），新增 `VocabDiffHints` / `diffHintsFromHydrated(prev, next)`；
  `lib.ts` 直接复用 `GET /vocab` 的 compact 基线作 `prevCompact`，`saveLibrarySmart` 返回更新后的 `compact`；
  `stage-apply.ts` / `stage-dict.ts` / `stage-dict-batch.ts` 去掉每轮 `structuredClone`；hints 只对新增/变更 key
  深比较，未动条目按引用快速跳过。实测本机 28k 词库 `jsonEqual` 路径约 153ms（vs stringify 对比约 281ms）。
  隔离 DB 副本（5197）真实 `loadLibrary + markWord + saveLibrarySmart` 验证：`mode=delta`、
  `deltaChanges=13`（items+1/-0）、`prevUnchanged=true`、无 `saveMode=put` 回退；`tLoad≈6.2s`、`tSave≈0.74s`。
- **第 2 项 dict 批处理**：`stage-dict-batch.ts` 整批共用一份 `LoadedLibrary`（首次 `loadLibrary`，之后直接复用
  `lib` + `compact` + `base`），仅当保存 409 时清缓存、重新 `loadLibrary` 并重试当前篇（最多 2 次）。
  `enrichWithDict` 新增 `needsDictEnrich`（只喂还有可补字段的未扫描条目，按原索引合并回库）；
  `dictLemmaPairs` / `dictConfusables` 只处理本批新出现/变更的条目引用（`WeakSet`），不反复扫整库；
  `state.stages.dict` 字段和日志格式保持不变。
- **第 3 项 进程内词库缓存 + 多篇复用**：`lib.ts` 增加模块级 `libraryCache`，`loadLibrary()` 命中缓存时先查
  `GET /vocab/meta` 比对 `updatedAt`，不一致才回退全量 `GET /vocab`；`saveLibrarySmart` 保存成功后更新缓存，
  409/异常清缓存；`clearLibraryCache()` 可手工清。`stage-advance.ts` 支持 `IDX=a,b,c` 多篇同进程顺序执行
  （输出 `@@ADVANCE_BEGIN <idx>` / `@@ADVANCE_END <idx> <outcome>`，遇到 failed 停）；`daily.mjs` 在配额与
  `--batch` 限制内把多篇合批给同一个 `stage-advance` 进程，使进程内缓存跨篇复用；中断的 block 回退原有
  单篇 `runAdvance`（保留 5 次重试）；纯解析 `parseAdvanceBlocks` 抽到 `pure.mjs` 并补测试。
- **第 4 项 delta 快照后台化**：`server/sqliteStore.ts` 的 `saveVocabDelta` 不再 await 快照；快照调度抽到
  `server/vocabSnapshot.ts`：间隔从 10 分钟放宽到 **30 分钟**（首版必留），`PATCH` 返回后 `setImmediate`
  后台读取 + 异步 gzip 写入，同时间只运行一个任务；写前复查 store 未关闭且最新快照时间未变化，避免并发重复；
  `stage-advance`/`stage-apply` 的保存路径不受 PATCH 返回时机影响。`sqliteStore.ts` 重新导出
  `VOCAB_DELTA_SNAPSHOT_MIN_INTERVAL_MS` 保持兼容；`docs/STORAGE.md` 已同步。
- **第 5 项 整库 PUT 回退观测**：`lib.ts` 回退 PUT 时 stderr 输出
  `[vocab] WARN saveMode=put 整库 PUT 回退 ...`（并保留 `delta null` / `delta rejected` 诊断）；
  `daily.mjs` 累计本轮 `save=delta|put|none`，每个 `put` 立即告警，末尾打印
  `[vocab] 保存统计：delta=N put=M none=K`；`put>0` 再输出整库 PUT 回退告警和涉及篇目。
  `pure.mjs` 新增 `saveModeOfLine` / `tallySaveModes`（避免把 `save=delta-not` 误判），`pipeline.test.mjs`
  补回归测试。
- **测试**：`node --test new/ai-pipeline/pipeline.test.mjs` 11 项通过；`npm run gates` 全绿
  （397 test files / 3426 passed / 5 skipped；架构 R1–R10、上帝文件、hook 体量、ESLint、vocab-sense 均通过）。
  改 `stage-*.ts`/`lib.ts` 后记得 `node new/ai-pipeline/build-bundles.mjs` 重建 `dist/`。
