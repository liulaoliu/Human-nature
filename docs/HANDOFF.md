# 交接记录

最近一次：**2026-12-01** · 上一次：**2026-11-01**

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
- 不要再引入 espeak；TTS 链是 Edge → Piper → 浏览器 `speechSynthesis`。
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
