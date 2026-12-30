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
