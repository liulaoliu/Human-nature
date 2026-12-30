# 每天一本书 · 固定作业书（给 AI agent 的标准指令）

用户每天只需要一句话（不用说书名）：

> **按 `new/ai-pipeline/DAILY.md` 做今天的书**

AI agent 照下面执行。书名、是否做完、下一本是哪本，全部看**书单队列**：
`new/reading-progress/book-queue.md`（人读）/ `book-queue.json`（机器读）。

## 硬约束

- 不改 `src/`、`server/`、`tools/`；不调用项目配置的任何 AI API；不用 `npm run ai:agent` / `ai:pack`。
- 所有读写只走本机 `http://127.0.0.1:5173` 的 `/api/store/*`（用 `new/ai-pipeline/*` 里的脚本）。
- 一天只做一本：今天这本完成（全部篇目 `✔完成`）就停，不开下一本。
- 默认 **lite 模式**：`auto_vocab`（自动标词入生词本）+ `lookup`（按本篇语境重查）+ `translate`（翻译）+ `language`（语言点）。不含 golden / listening（要完整模式给命令加 `--full`）。
- 原文断句有 OCR 残片时按残片语义作答，**不改正文**；答案必须忠实原文、语境义准确。
- 书单已存在时，**默认不扫描目录**（不把用户新放的书插进来），只做书单里既定的任务；只有用户说“有新书导入 / 有新书”时才运行 `--scan` 追加。

## 固定步骤

1. **开始/续跑**（在仓库根目录，用 bash 或 PowerShell 都可以）：

   ```bash
   node new/ai-pipeline/daily.mjs            # 不带书名：自动取书单下一本 → 缺则自动导入 → 推进到下一个“待作答”轮次
   node new/ai-pipeline/daily.mjs --full     # 同上的完整模式（含金句课/听力等）
   node new/ai-pipeline/daily.mjs --status   # 只看书单队列：总数 / 已完成 / 下一本
   ```

   - `daily.mjs` 取书顺序：**处理中 → 已导入待处理 → 待导入（自动导入后再做）**，同一档按书单序号。
   - `daily.mjs` 会自动：给缺 `dict` 的文章补离线一键处理（挑词→补齐→入生词本）→ 对 raw 已写齐的轮次做 results + apply → 生成下一轮 jobs → 直到遇到「待作答」的轮次或整本完成。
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
   - `auto_vocab` 只输出单词，每行一个；`lookup` 每行 7 列 `单词 | 音标 | 词性 | 中文 | 用法/搭配 | 例句英 — 中 | 英文释义`，单词列用 prompt 给的词形（动词可用原形）。

3. **写齐后重跑第 1 步命令**：自动 results → apply → 生成下一轮；直到打印
   `🎉 BOOK DONE：<book-key> 全 N 篇完成`（同时自动刷新书单队列 / 进度表 / QA / EPUB 进度）。
   - 若出现 `apply 有 N 条失败`：看 `work/<book>/<idx>/apply-<round>.log.txt` 的 lines 定位哪条 raw 格式/匹配不对，改 raw 后重跑命令即可。
   - 若某词 lemma 反复被重排（如 `unstudied`/`Moses`）：`daily.mjs` 的 apply 会自动做 lemmaFix，不用手工处理。

4. **用户说“有新书导入 / 有新书”时**：

   ```bash
   node new/ai-pipeline/book-queue.mjs --scan
   ```

   扫描 `assets/英语书/一些阅读材料`，把尚未入列的 EPUB **追加到书单末尾**（状态 ⬜ 待导入）。已有条目的序号、完成标记、进度完全不变。
   如果用户是先在应用界面导入的，先查 `/api/store/books` 是否已有同一本书，有则把该书的 key 填回 `book-queue.json` 对应条目（`key` 字段）再刷新，避免重复导入。
   然后按第 1 步继续（`daily.mjs` 无书名会自动取下一本）。

5. **收尾汇报**：给用户报：书单总数 / 已完成数、今天完成的书（篇数 / 总句数 / 翻译+语言点覆盖）/ 生词本词条数 / 新增词 / QA 有无缺项 / 书单与进度表位置。并说明下一本是谁（不要开始做）。

## 关键文件

- `new/reading-progress/book-queue.md`：**书单队列**（总数、完成标记、下一本；每天完成后自动更新）
- `new/reading-progress/book-queue.json`：书单队列数据（`book-queue.mjs` 生成，勿手工重排）
- `new/ai-pipeline/book-queue.mjs`：书单刷新 / `--scan` 追加新书 / `--next` 输出下一本
- `new/ai-pipeline/daily.mjs`：自动推进器（本固定流程的入口，不带书名自动取下一本）
- `new/ai-pipeline/RUNBOOK.md`：详细机制、排错、原理
- `new/reading-progress/pipeline-progress.md`：总进度表（每本书 / 每篇文章 / 句数 / 翻译 / 语言点 / 词条）
- `new/reading-progress/<book-key>.qa.md`：本书 QA
- `new/reading-progress/epub-import-progress.md`：全部 EPUB 导入进度
- `new/ai-pipeline/state/<book>/<NNN>.json`：每篇状态
- `new/ai-pipeline/backup/`：处理前备份
