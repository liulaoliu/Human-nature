# 2027-01-02 待解决：非正文文章被跳过，但离线 dict 已把生词加入生词本

> **已解决（2027-01-02 14:26）**：A/B/C 全部实施并验收，见文末「六、修复完成记录」。
> 以下一至五节保留为根因分析与历史验收标准。

## 一、用户反馈

用户发现 `the-outline-of-history` 里**有些文章没有翻译，但生词已经被选出来并加入生词本**；怀疑是「跳过某些目录的策略」导致的。
**已确认不是猜测，根因就是非正文跳过策略与 dict 阶段顺序不一致**；而且不只这本书/未来书有风险，当前真实库已经存在 390 条受污染条目。

## 二、已确认的根因（本机真实数据核对过）

1. **跳过规则**在 `new/ai-pipeline/daily.mjs`：
   - 约 130 行 `DEFERRED_RE` / `isDeferred(a)` 按标题匹配
     `footnotes? / chronological table / time charts? / ^index\b / index of / appendix / bibliograph* / glossary / transcriber's note / 脚注 / 索引 / 附录 / 年表 / 图表 / 版权 / 致谢`。
   - 约 307 行 `markSkippedNonBody(articles)` 把这些篇写成 `stages.done = { skipped: true, reason: 'non-body' }`；它们不会进入 round/翻译。
2. **dict 阶段先跑了，而且它自己不知道非正文规则**：
   - `stage-dict-batch.ts` 的 `main()`（约 265–299 行）只检查 `stages.dict` / `stages.done`，不按标题跳过非正文；
   - `dictOne` 用 `pickAboveLevelWords(dict, articleText, 'cet6', Number.POSITIVE_INFINITY)` 把整篇 CET-6 以上词全部 `markWord(...)` 进词库，`origin: 'auto', via: 'dict'`，`articleId` 写标题、`fileName` 写 `saved:book:<book>:<NNN>`；
   - `the-outline-of-history` 的 `stages.dict` 是在 **2026-12-31T17:08–17:13Z** 跑的（当时 `dictDone=332`，覆盖了所有篇目），`markSkippedNonBody` 到 **2027-01-01T05:37Z** 才把这 14 篇标成 skipped；顺序反了，所以词已经入生词本。
3. **未来书还会复现**：
   - `prefetch-next.mjs`（约 91–106 行）会在下一本书导入后**直接 spawn `stage-dict-batch`**，此时 daily 还没跑过、更没 mark skipped；书单还有 194 本待导入，下一次预取/推进前必须先修；
   - `the-story-of-mankind`（#2）已被预取并 `dictDone=66`、`done=0`、`skipped=0`：当前标题恰好没有命中 `DEFERRED_RE`，所以暂时没有 skipped 污染，但同样是在 daily 跳过策略之前就 dict 了；后续若调整分类规则或其它书出现 `INDEX`/`FOOTNOTES` 等标题，会立即复现。
   - 其它已导入书：`elements-of-style` 27 篇全 done/skip 0，`autobiography-of-charles-darwin` 8 篇全 done/skip 0；不需要按本问题清理。

## 三、当前污染范围（`the-outline-of-history`，2027-01-01 读库核对）

14 篇被 `done.skipped` 且有 `stages.dict`：

| idx | 标题 | sentences | dict fresh/committed |
|---|---|---|---|
| 319 | CHRONOLOGICAL TABLE | 22 | 1 |
| 320 | INDEX | 9 | 15 |
| 321 | TIME CHARTS AND CHRONOLOGICAL TABLE | 22 | 16 |
| 322 | TIME CHARTS AND CHRONOLOGICAL TABLE | 35 | 18 |
| 323 | TIME CHARTS AND CHRONOLOGICAL TABLE | 27 | 8 |
| 324 | TIME CHARTS AND CHRONOLOGICAL TABLE | 26 | 6 |
| 325 | TIME CHARTS AND CHRONOLOGICAL TABLE | 51 | 13 |
| 326 | TIME CHARTS AND CHRONOLOGICAL TABLE | 25 | 15 |
| 327 | TIME CHARTS AND CHRONOLOGICAL TABLE | 27 | 18 |
| 328 | TIME CHARTS AND CHRONOLOGICAL TABLE | 48 | 18 |
| 329 | TIME CHARTS AND CHRONOLOGICAL TABLE | 26 | 10 |
| 330 | TIME CHARTS AND CHRONOLOGICAL TABLE | 26 | 8 |
| 331 | FOOTNOTES: | 1884 | 243 |
| 332 | FOOTNOTES: | 1 | 1 |

合计：`stages.dict.committed = 390`，全部进了生词本。

用只读 SQLite 核对 `vocab_article_entries` / `vocab_items`（当前库 `items=28119`，`entries=32699`）：

- 14 个 `fileName` = `saved:book:the-outline-of-history:319..332` 下的 `vocab_article_entries` 共 **390 条 / 390 个唯一 lemma**（没有重复 lemma）。
- 这 390 个 lemma 对应的词条中：
  - **374 条是「只属于 skipped 文章」**：没有其它正文篇的 `source` / `contexts` / `examples` / `articleEntries`；当前全部 `status='queried'`，`reviewState` 无复习进度，`note` 为空，`fieldSources.meaning` 不是 manual（删除前仍建议备份并确认）。
  - **16 条是共享词条**：正文篇也收录了（例如 `aryan`、`assyria`、`brittany`、`isthmus`、`eocene`、`ivan`、`jacobin`、`khan`、`caliph`、`assyrian` 等）。**不能删这些词条本身**，只能去掉 skipped 文章的 `articleEntries` / 归属引用。
- 374 条「只属于 skipped 文章」的词条**全部带有 examples**；其中 **184 条带 Tatoeba 例句**（例句本身没有 `fileName`/`articleId`），另 190 条只有 skipped 文章的 article 例句。
- **清理时的大坑**：已有的纯函数 `stripArticleFromLibrary()`（`src/core/articleReset.ts:73`）在清理某篇时，如果词条只剩 Tatoeba 例句且没有 source/contexts，会保留该词条（因为 `nextExamples.length > 0`）。若按 skipped 文章逐篇调用它，预计会有约 184 条本应清除的「只由 skipped 文章带进来的 Tatoeba 词」残留。需要先明确产品口径：**建议按「只由 skipped 文章引入」整条清除（包括只剩 Tatoeba 例句的 184 条）**，或至少对这批词做单独处理；不要默认 `stripArticleFromLibrary` 就完成清理。

## 四、建议的修复顺序（先防新增，再清历史，再做测试/文档）

### A. 统一非正文分类（防未来继续污染）

1. 把 `daily.mjs` 里的 `DEFERRED_RE` / `isDeferred(a)` 抽到 `new/ai-pipeline/pure.mjs`，例如 `isDeferredArticle(a)` / `DEFERRED_TITLE_RE`，`daily.mjs`、`stage-dict-batch.ts`、`stage-dict.ts`（若单独运行）统一使用，避免规则漂移。
2. `stage-dict-batch.ts` 在无 `IDX` 遍历时按 manifest 的标题**排除非正文**（最好连显式 `IDX` 也保护，除非加 `ALLOW_NONBODY=1` 调试开关）；输出类似 `[dict-batch] skip non-body 319 ...`。
   - `prefetch-next.mjs` 的 `stage-dict-batch` 调用因此会自然跳过非正文；也可以让它显式写日志提示。
   - `daily.mjs` 目前先 `markSkippedNonBody` 再筛 `!done && !dict`，本身顺序是对的，保留；但要确认它和 `pure.mjs` 共用同一份测试过的规则。
3. 改 `stage-dict-batch.ts` / `pure.mjs` 后一定跑 `node new/ai-pipeline/build-bundles.mjs` 重建 `dist/stage-dict-batch.mjs`。
4. 在下一轮 `daily.mjs` / `prefetch-next` 前，先检查是否已有后台预取在跑：`new/ai-pipeline/work/prefetch-next.lock` / `work/prefetch-next.log`；如正在跑先等它结束或按用户确认处理，避免边修边污染。

### B. 清理 `the-outline-of-history` 已污染数据

1. **先备份**：`data/xueba.db` 一致快照（按仓库约定停写或用 SQLite `VACUUM INTO`/备份接口生成 `data/backups/` 下的副本），并记录当前 `updatedAt` / `items=28119` / 390 entries；建议先在临时 DB 副本演练。
2. 推荐写一个可 dry-run 的管线清理脚本（例如 `new/ai-pipeline/cleanup-nonbody-vocab.mjs`，默认只打印、加 `--apply` 才写；走应用 API / `saveLibrarySmart` PATCH，不要直接改 SQLite 文件）：
   - 目标文章：state 里 `stages.done.skipped === true && reason === 'non-body'` 且 `stages.dict` 存在的篇目（当前 14 篇；逻辑要可复用到其它书；不要按 `title` 全局匹配，因为 331/332 都叫 `FOOTNOTES:`，要用 `fileName` / `saved:book:<book>:<NNN>` 精确归属）。
   - 归属键注意：`articleEntries.articleId` = `fileName`（`saved:book:...`），但 `item.source/articleId` 和 `contexts.articleId` 写的是文章标题（如 `FOOTNOTES:`），同时可能匹配 `articlePackageAliases`；清理时要同时看 `fileName` 和 `articleId`/别名。
   - 用 `stripArticleFromLibrary()` 清理 14 篇的 `articleEntries`、`source/contexts/examples` 归属，并写入 `addTombstone`（防止旧备份/合并把条目复活）；对「清理后无任何非 skipped source/contexts/entries」的 374 条词条整条删除（包括只剩 Tatoeba 例句的 184 条——需确认/在脚本中注明决定，避免 `stripArticleFromLibrary` 漏掉它们）；保留 16 条共享词条，只移除 skipped 归属。
   - 清理后核对：`vocab_article_entries` 应少 390 条；`vocab_items` 应少 374 条（`28119 → 27745`，以实际为准）；正文词条/学习进度不动；`GET /api/store/vocab/meta` count 相应下降；`/vocab` 正常。
   - 同时考虑是否清理这 14 篇的 `state.stages.dict`（当前保留会让 `progress/qa` 仍显示 dictDone=332；建议至少加注释或在进度里排除 skipped，或者删掉 skipped 的 `stages.dict` 并确认 `daily` 不会因此重跑 dict）。
3. 清理后再把 `dist/` 重建并复跑相关测试；不要直接 `DELETE` SQLite 表绕过 delta/墓碑/备份逻辑。

### C. 测试与验收

- `pipeline.test.mjs`：新增 `isDeferredArticle` 正反例（`INDEX`、`FOOTNOTES:`、`CHRONOLOGICAL TABLE`、`TIME CHARTS...`、`APPENDIX`、普通标题 `THE GREEK CITIES...` 不命中；正文 `AN HISTORICAL READING LIST...` 当前策略不命中，是否要加规则请和用户确认）；若抽了「批量过滤非正文候选」纯函数也补测试。
- `stage-dict-batch` 跳过非正文的回归测试/手工验证：用临时 DB 副本 + 新建 state 确认 `done.skipped` 文章不会被 `dict` 加词、不会产生 `vocab_article_entries`。
- 清理脚本的纯函数测试：14 篇样例里 374 only-skip 全删（含 Tatoeba-only）、16 shared 保留且去归属、墓碑写入、幂等；清理前后正文词条不变。
- 跑 `npm run gates`、`npm run typecheck:server`（若动 server）、`node --test new/ai-pipeline/pipeline.test.mjs`。

## 五、相关文件与历史提交

- 跳过规则/流程：`new/ai-pipeline/daily.mjs:130`（`DEFERRED_RE`/`isDeferred`）、`daily.mjs:307`（`markSkippedNonBody`）、`daily.mjs:327`（dict 缺失筛选排除 done）。
- dict：`new/ai-pipeline/stage-dict-batch.ts`（`main` 选篇约 265–299 行；`dictOne` 里 `markWord` 约 210–250 行）、`new/ai-pipeline/stage-dict.ts:154`、`new/ai-pipeline/prefetch-next.mjs:91`。
- 清理可复用：`src/core/articleReset.ts:73`（`stripArticleFromLibrary`，注意 Tatoeba 残留坑）、`src/core/articleVocab.ts:166`（`removeArticleEntry`）、`src/core/vocab/tombstones.ts`、`src/core/articlePackage.ts`（别名）。
- 2027-01-01 刚完成的写库优化提交（不要回退）：`879897e`（delta diff）、`7f862eb`（30min 后台快照）、`50cc14f`（dict 批处理复用/只扫新增）、`80f7d6e`（进程缓存 + 多篇复用）、`d38319b`（PUT 回退告警）、`dd1883a`（文档）。
- 现状交接：`new/ai-pipeline/HANDOFF.md`、`docs/HANDOFF.md`；测试/门禁规则：`docs/TESTING.md`。

## 六、修复完成记录（2027-01-02 14:26）

### A 防新增（已实施）
- `pure.mjs` 新增 `DEFERRED_TITLE_RE` / `isDeferredArticle(a)` / `splitDeferredArticles(articles)`；`daily.mjs` 删除本地 `DEFERRED_RE`/`isDeferred` 并改用共享规则。
- `stage-dict-batch.ts` 在 main 选篇与 `dictOne` 内两道拦截非正文（支持显式 `IDX`，调试可用 `ALLOW_NONBODY=1`）；`stage-dict.ts` 用 manifest/state 标题同样拦截；`prefetch-next.mjs` 日志提示。已 `build-bundles.mjs` 重建 `dist/`。
- 回归：`BOOK=the-outline-of-history IDX=319 node new/ai-pipeline/dist/stage-dict-batch.mjs` → `[dict-batch] skip non-body 319: CHRONOLOGICAL TABLE`、`nothing to do`。

### B 清历史（已实施，先备份后写库）
- 备份：`data/backups/xueba-before-nonbody-cleanup-2027-01-02.db`（251MB 一致性副本，wal=0）与 `new/ai-pipeline/backup/vocab-baseline-before-nonbody-cleanup-2027-01-02.json.gz`。
- 纯函数 `pure.mjs` 新增 `cleanupNonBodyVocab(library, targets, opts)`：按 `saved:book:<book>:<NNN>` 精确归属清 `articleEntries` / `source` / `contexts` / `examples` / `sentenceTexts`；只由 skipped 引入的词条整条删除（含 184 条 Tatoeba-only 残留），共享词条只去归属；写 `item:` / `article:` 墓碑与 `src/core/vocab/tombstones.ts` 同口径；`userTouched`（笔记 / manual / 复习进度）与 `excludeTitles` 保护。
- 脚本 `new/ai-pipeline/cleanup-nonbody-vocab.ts`（默认 dry-run，`--apply` 才备份+写库，写后在每个目标 state 记 `stages.nonBodyCleanup`；不清 `stages.dict` 以保留历史，`daily` 不会重跑已 done 篇目）。
- 实测 dry-run / apply 一致：`removedEntries=390`、`removedItems=374`（其中 Tatoeba-only=184）、`sentenceTexts -534`、`tombstones +764`；`saveLibrarySmart` 以 `mode=delta`（2089 changes）保存。
- 写后核对：`vocab_items 28119→27745`、`vocab_article_entries 32699→32309`、skipped 319–332 entries=0、`/api/store/vocab/meta` count=27745；共享词 `aryan` 等仅剩正文归属（如 059/063/066/074/078/091），16 条共享词条全部保留。

### C 测试（已实施）
- `new/ai-pipeline/pipeline.test.mjs` 新增 `isDeferredArticle` 正反例、split 与 `cleanupNonBodyVocab` 三项测试（only-skip 整删+墓碑+幂等、shared 保留正文归属、userTouched/excludeTitles 保护）；`node --test` 15/15 通过。
