# TODO

## 待评估：两台电脑增量同步（2026-12-17 讨论，先想清楚再动手）

> 状态：**用户先想想，未开工**。下面是已对齐的约束和方案草稿。

- **背景**：A（单位）/ B（家）两台中总是手动导出、导入文件；目前两边各有更新。
  决定**放弃旧分叉**：以 A 机现有内容为唯一初始基准，B 重新拉一次 A 的整库；
  以后 **C（如坚果云 WebDAV）是唯一事实源**，本机 SQLite 只是缓存 + 本地备份。
- **关键前提**：A、B **不会同时操作**，不是真分布式，是单写者顺序接力。
  因此不需要自动合并 / LWW / CRDT；修改和删除按顺序传播即可。
- **同步模型**（C 上线性版本链）：
  - `base/<rev>.db.gz`（偶发全量，~41MB）+ `packs/<rev>.jsonl.gz`（每次增量）+ 本地 cursor。
  - 打开应用自动 pull 到最新；改动后自动（防抖）/手动 push 下一个 `rev`。
  - 上传前检查云端 head 是否等于本地 cursor；不等说明另一台先改过，必须先拉（本机改动另存一份）或明确选「以本机为准」，**不直接覆盖**。
- **修改 / 删除怎么处理**：
  - 修改：按实体记录增量（文章整篇含子表 / 学习记录行 / 词库整体），只有变化才传；
  - 删除：必须写 **tombstone**（`{table, id, deletedAt}`），否则删不掉别机的数据；
  - 批量操作（覆盖导入 / 恢复快照 / 清空 / 批量删）：不展开成几千条 op，直接生成新 `base`；
  - 派生表（`activity_days` / `study_days` / `kind_stats` 等）不同步，应用后本地重算；
  - pull 后要清/重载 localStorage 学习缓存、`reader:learningDirty`、IndexedDB 镜像，避免旧缓存回写。
- **C 选型（坚果云 WebDAV）**：免费版约 1GB 上传 / 3GB 下载每月，增量后足够；
  首次 base 上传 + B 下载 ~41MB 没问题。包别拆太碎（WebDAV 怕大量小文件），定期把旧包压进新 base；
  只走 WebDAV 一条路，不同时开坚果云客户端同步同一目录。
  备选：Cloudflare R2（免费 10GB、需绑卡）、Syncthing（只同步快照文件）、Tailscale 单主机（零同步、主机需常开）；
  GitHub 私有仓库用户不考虑。
- **改动范围**：写/删入口统一记录变更 + 同步模块（pack/apply/游标/派生重建/缓存失效）
  + WebDAV 适配 + 启动同步与同步状态/提示 UI + 一次性 A→B 迁移；
  不重写业务和 UI。**先做本地导出/增量包 + 导入验证幂等/删除，再接网络**。
- **动手前要定**：同步表范围（哪些表同步、哪些派生不同步）、冲突提示文案、
  坚果云账号/应用密码放 `config.local.json`（不进仓库）、测试补哪些门禁。

## 潜在技术债（已知、暂不修，写清触发条件再动手）

> 这里只放「现在能跑、也知道怎么改，但改了不划算或时机没到」的条目。
> 每条都写**量级阈值**，到了再动手；没到就忍着，别提前优化。

### T1. 文章选择器没有虚拟滚动

- **现状**：`ArticlePicker` 一次把当前页（最多 100 条）的所有分组项都渲染成 DOM。
  1,033 篇时首屏只加载一本（`20160910` 那本 66 篇），实测不卡；「全部」+ 滚动加载十几页
  之后会到 1,000+ 个按钮节点。
- **触发条件**：单次渲染节点 **> 2,000 个**，或用户反馈「打开选择器要等一下」。
  按现在的量级（1,033 篇 / 14 本）**还没到**。
- **到时候怎么改**（别重新设计）：分组是天然的行边界，直接用
  `IntersectionObserver` 做「组级懒渲染」比引 `react-window` 便宜得多 ——
  折叠着的组本来就不渲染（`expanded(gkey)` 已经控制），只要把「展开的组」再切成
  可视窗口内的前 N 项 + 哨兵即可。**别引第三方虚拟列表库**：这个列表有折叠、搜索、
  当前项高亮三套交互，套库反而要写更多适配。
- **别忘**：`revealCurrent()`（打开时展开当前文章所在组并 `scrollIntoView`）在虚拟化后
  要改成「先跳到那一组、再组内定位」，否则当前项可能根本没渲染出来。

### T2. 标题搜索是 `LIKE '%词%'`，十万级要靠 FTS5

- **现状**：`title LIKE ? ESCAPE '\'`，前缀通配符用不上 B 树。1,033 篇上已经够快
  （v16 覆盖索引建好后 **0.30ms**，见 `docs/STORAGE.md`），因为只扫 0.18MB 索引页。
- **触发条件**：文章数 **> 2 万** 且搜索仍要 `< 50ms`；或者要做**正文**搜索
  （`article_sentences.text`，52,385 句 / 5.5MB，这个 `LIKE` 一定撑不住）。
- **到时候怎么改**：`words` / `article_sentences` 上建 FTS5 虚表 + 触发器同步
  （`server/sqliteProjection.ts` 的 `rebuildArticleProjection` 已经是唯一写入方，
  在那儿加同步最省事）。中文分词要考虑 —— SQLite 自带 `unicode61` 对中文只能按字切，
  可接受（搜索框本来就短），别为这个引入 jieba 之类的大依赖。
- **注意**：FTS5 是**可选模块**，Node 内置的 `node:sqlite` 要确认编进去了；
  没有的话 `CREATE VIRTUAL TABLE ... USING fts5` 会直接报错，得留降级到 `LIKE` 的路。

### T5. 语言点投影的词条段（46ms → 21.8ms，不划算）

- **现状**：`GET /articles/digest` 现在 **87.5ms**（1,033 篇 / 63 篇有语言点）。
  其中 **46.5ms** 花在取 `lang_point_terms`：`lang_point_id IN (3,293 个 id)` 返回
  14,407 行 —— **恰好是整张表**，也就是说这 3,293 次索引 seek 基本白做。
- **触发条件**：词条总量 **> 5 万条**，或投影耗时 **> 200ms**（用户能感觉到日志打开变慢）。
- **已验证的更差方案**（别重复试）：按 `article_id` 前缀范围扫 59ms（优化器放弃索引退成
  `SCAN`）、临时表 JOIN 118ms、`group_concat` 按 `(lp, kind)` 预聚合 46ms（行数减半但没省时间）、
  去掉 `ORDER BY` 全表扫 16ms（但顺序不保证，JS 侧还得重排）。
- **唯一治本方案**：给 `lang_point_terms` 加 `article_id` 冗余列 + `(article_id, kind, ordinal)` 索引，
  实测 **21.8ms**。代价：回填 54ms、索引 +1.8MB，并且要同步改
  `server/sqliteProjection.ts` 的写入、`src/core/articleDigest.ts` 的离线兜底。
  **只赚 12ms，所以现在不做。**

### T3. 启动对账延后（收窄 `ensureSavedFull()` 的副作用）

- **现状**：`reconcile()` 现在只由 `useArticleProjection` 的 `fullEnabled` 触发，
  而 `fullEnabled` 只跟**导出面板**绑定。所以：
  - 用户纯阅读、从不导出 → 离线新建/改过的文章**一直不上传**；
  - 删除失败的墓碑也不会重试。
- **为什么现在能忍**：离线新建本身要经过保存动作，保存成功就已经写服务端了；
  `pendingUpload` 只在服务端不可用时才留，而那种情况下用户通常也会看到提示。
- **触发条件**：出现「换机器后少了几篇文章」这类投诉，或者加多端同步。
- **到时候怎么改**（低成本方案）：启动后 **idle 回调**里跑一次 `reconcile()`，
  不等任何面板。`reconcile()` 自己会复用 `serverList` 缓存（TTL 10s），
  但它需要整库列表 —— 所以真正的成本是那一次 `GET /articles`。
  更省的方案：给 `/articles` 加一个 `?ids=` 或 `?since=` 的轻量对账接口，
  只回 `{id, updatedAt}`，`reconcile` 用它比对，别拉正文。

### T4. `HybridArticleRepo.list()` 仍是全量兜底

- **现状**：老服务端（没有 `/articles/meta` 分页接口）或离线时，`useArticleBootstrap`
  会退回 `ar.list()` 拉整库。这是**有意保留的退路**，不是漏改。
- **触发条件**：不需要动。只有在真的放弃老服务端兼容时才删。

### T6. 词库每次评分都整库落盘（26.7MB；2026-12-25 已触发，代码已落地）

> 状态：**已完成（2026-12-25）** —— 服务端 v18 规范化 + delta（`179f302`）、客户端 delta/op log/R-8
> （`15665fd`）、滚动兼容（`9860bb1`）、真实 gzip payload 迁移修复（`5a8b684`）；
> 真实 `data/xueba.db` 已迁移到 v18（15,936 items，迁移前备份在 `data/backups/`），
> 5173 已重启并验证 health v18 / meta / ETag 304。真实库词感数据也已备份后清理：
> `poor-me` 词形回改、`thrill` 词性/释义对齐、`check_vocab_sense` 通过；仅剩人工浏览器验证。
> 下方为原始问题记录。

- **现状**：评分/编辑走 `vocabSaver.persist` → `HybridVocabRepo.save` → 整库
  `compactSentenceTexts` + JSON 序列化 + `PUT /api/store/vocab`，服务端
  `vocab.payload` 是单行 TEXT（压缩存），每次 `saveVocab` 还要整库 `JSON.stringify` /
  gzip / 写 `vocab_snapshots` / 全量比较 `rebuildVocabProjection`。
  2026-12-25 已把客户端主线程序列化分片异步化（止血，见 `docs/PERF-NOTES.md` §27 /
  `docs/HANDOFF.md` 2026-12-25），但一次评分仍上传 **28.3MB**、服务端落库 ~1.4–1.9s。
- **触发条件**：**已触发**（用户明确认为异步分片只是扬汤止沸，要求下一轮根治）。
- **根治方向**：增量 delta + 服务端规范化/按 item 存储（`PATCH /api/store/vocab/delta`
  + schema v18 的 `vocab_items` 等），客户端只提交变更条目、IndexedDB 按 item 镜像；
  导入/备份/迁移仍保留整库 PUT。完整拆解、回滚注意与验收清单见
  `docs/HANDOFF.md` 的 2026-12-25 交接。**不要只做客户端省流量**——服务端单行
  `vocab.payload` 的 parse/stringify 仍会堵服务端，必须一起拆。
- **中期备选**：不改协议时，按 item 用 `WeakMap` 缓存 compact JSON/UTF-8 片段，
  保存只重编码变化项（客户端 CPU ~700ms → 几十 ms，但网络/服务端仍是整库）。

---

> **2026-11-06 奶牛工棚复审：已修 6 个 commit，剩下留给下一棒**
>
> 复审对象：2026-11-06 拉下来的 157 文件 / +11133 行（奶牛工棚产出训练整套）。
> 门禁实跑（复审时）：**360 测试文件 / 3123 passed / 5 skipped**（无 `public/articles.json` 的机器；
> 有原文库时是 3127 passed / 1 skipped）。第二棒补 13 条测试后：**362 文件 / 3140 passed / 1 skipped**，
> `npm run gates` exit 0。
>
> **已修（别重复做）**
> 1. `139e16b` **子视图 query 收进 `route.ts`**：新增 `parseProductionQuery` /
>    `productionPanelPath` / `ProductionRouteState`，`?ph/pm/pa/pt/ptk` 的解析和构造只有一份；
>    主面板与历史子视图不再各自 `useSearchParams`（原来各拿各的快照整份重建，会互相抹掉）。
>    接线在 `ReaderApp` 的 `productionActions`（和 `goldenActions` 同一套），
>    语义：开子视图 push、页面内返回 / 改筛选 replace。
> 2. `4c6e6ef` **面板拆分**：`ProductionPanel` 776 → **75 行**（壳：标题栏 + 子视图路由 + 阶段切换），
>    新增 `ProductionSetupView`（588，选草料）/ `ProductionRunView`（180，挤奶）/
>    `ProductionDoneView`（23，收工）。界面对外不变；面板测试由 9 条调到 10 条
>    （改写历史深链 1 条、新增「点历史按钮 push」1 条）。
> 3. `a244a6e` 文档：ARCHITECTURE 补三屏与三个 hook 的体量理由；TESTING §3-67 记「同一 panel
>    两个视图各拼 query 会互相覆盖」。
>
> **本轮已完成（2026-11-06 第二棒，逐条单独 commit）**
> - [x] **P1 `useProductionPacks.start` 三段分支外移**：`useProductionPacks` 296 → **162 行**；
>       酸奶 / 脱脂奶 / 全脂三段落成 `hooks/productionPackRuns.ts` 的 `runYogurtStart` /
>       `runTopicStart` / `runTargetStart`（246 → 428 行），hook 只留
>       `generating / packError / pasteKind / pendingPacket` 四个状态和分支选择；
>       `callAi` / `flash` / `onStart` 仍从参数传入。
> - [x] **P2 `useProductionAttempt` 直接测试**：新增 `useProductionAttempt.test.tsx` 4 条，
>       钉住 `grade` 失败不清答案、`applyFeedbackPaste` 坏 JSON 不落库、`rewrite → round 2`、
>       `skip` 只留档不记学习活动。
> - [x] **P2 `productionPackRuns` 直接测试**：新增 `productionPackRuns.test.ts` 9 条，
>       覆盖到期每日上限、候选不足的 `shortNotice`、主题包截断 / 重试、目标包数量与 schema
>       重试 / 放弃、`requireModel`。
>
> **还没做（按价值排）**
> - [ ] **P3 其余新增叶子模块无同名测试**（`useDrillWarmup` / `useProductionSettings` /
>       `useQuizRoundHistory` / `ProductionHint` / `RoundStartPrompt` / `VoiceInputButton` …）。
>       门禁 R7 只管 `core/`，这不是违规，是覆盖缺口；按「哪天改到它就先补」处理，别为凑数写空测试。
> - [x] **P3 README 大改需确认没丢运维信息**：原「704 → 370 行，-517/+187」与仓库历史不符
>       （当前 269 行，历史最高 599），本条作废；两个提醒已确认还在：`README.md:252`
>       （仓库不含杂志正文 / 音频 / 词典原始数据）、`docs/PIPELINE-PDF.md`「换一期：先核对字体」
>       （README 第 266 行有链接）。
> - [ ] **P3 两个 200–300 行 hook 的余地**：`useProductionSession` 295 /
>       `useProductionAttempt` 292。理由已写进 ARCHITECTURE。
>
> **给下一棒的三句话**
> 1. 工棚的 **URL 只有 `route.ts` 一个写入方**，加子视图 / 筛选项先改 `parseProductionQuery` +
>    `productionPanelPath` + 往返测试，别在面板里 `useSearchParams`。
> 2. 工棚的**事实源**不变：作答/批改写 `writing_records(source='production')`，
>    目标块进度是**派生表**（attempts 归并 → `production_progress`），别把进度当事实源反写历史。
> 3. 每改一屏先看它归哪个 View：`Setup`（表单）/ `Run`（作答批改）/ `Done`（结算）；
>    新状态放对应那一屏，别回灌到 `ProductionPanel` 壳里。

> **2026-10-30 统计面板升级（方案 B，已过门禁）**
>
> 1. **汇总表**：本周 / 本月 / 累计 × 背词 / 写作 / 复述 / 读完 / 金句 / 练习六类；**整行可点**（标签带 `›`，
>    数字格也算热区），跳到对应面板（背词 → 生词本、写作 → 仿写、复述 → 精读、读完 → 目标、金句 → 金句课）；
>    没打开文章时写作 / 复述 / 金句置灰并提示，不做假按钮。
>    规则收在 `core/statsSummary.ts`：区间判定与「点开某天」共用一套，逻辑日 04:00 结算。
> 2. **热力图可点**：换成 `panels/DayHeatmap`（13 / 26 / 52 周），点格子就地展开当天明细
>    （五类活动 + 背词张数时长 + 写作 / 复述 / 读完 / 金句 / 练习）；格子补了 Tab 聚焦、
>    回车 / 空格、`aria-label`，生词浏览与导出面板同时受益。
>    格子按容器均分、间距随周数收缩（52 周 1px），不再用 `minWidth` 撑到 780px ——
>    之前最近几周会被挤出侧栏、只剩最早那一段。
> 3. **口径修正**：练习正确率分项原来漏了「D老师小课堂」（`golden` 计入总数却不显示），
>    改为按 `PRACTICE_LABEL` 全量列；正确率三档直接用汇总结果，不再另算一份。
> 4. **仍不显示（知道就够）**：`practice.seconds`（用时）全库没有任何写入点；`activity` 只留 400 天、
>    `practice` 只留 500 条，所以「累计」不等于全部历史。

> **2026-10-30 审查修复（8 个 commit，均已过门禁）**
>
> 1. **NUL 字节**：`useGoldenImitation` 拼去重键写了字面量 NUL，git 把整个文件当二进制、diff 全失效 →
>    改用 `'\u0000'`，并加 `tool/check_text_files.mjs`（已进 `gates:static`，踩坑记在 TESTING §3-58）。
> 2. **语言点造句框翻不了页**：没把 `writingHistory` 传给批改实例，`attempts` 恒空 → 补传 + 接线测试。
> 3. **打印三份实现**：转义 + `@page`/字体外壳收口到 `core/printHtml.ts`（各导出器只留布局样式）。
> 4. **`core/writing.ts` 混版面**：A4 / Markdown 导出拆到 `core/writingExport.ts`（425 → 329 行）。
> 5. **历史列表全量渲染**：改成「存不截断、只分页看」——`historyPage`（一页 100 条）+「显示更多」。
> 6. **来源白名单两侧不一致**：客户端 `normalizeLearning` 补 `normalizeWritingRecord`，与服务端同口径。
> 7. 格式化：4 处「函数头与首行挤在一行」+ 1 处注释缩进改回正常。
>
> **留着没修（知道就够，别当已解决）**：
> - ~~金句课子视图（`bank` / `plan` / `history` …）仍只在 `goldenSession` + localStorage，**不进 URL**~~；
>   **2026-11-06 已修**：`plan/drill/recall/summary/bank/exam/errors/history` 全部写 `?gv=…`，
>   刷新 / 分享 / 浏览器返回都能回到原视图；打开 push、页内回课程页 replace。
> - 三个导出器仍各写自己的布局 CSS（分栏/条目间距），公共外壳已收口，版面差异是刻意的。
> - ~~`data/xueba.db` 2 条词卡自相矛盾~~ **2026-10-30 复测已清零**：`check_vocab_sense` ① 词性释义打架 **0**、
>   ② 词被污染 **0**，只剩 13 条「词典里有多词性、占位可能选错义项」的提示（不拦 gates，卡里重查一次就消）。
>   门禁实跑：`node tool/check_vocab_sense.mjs` → `[vocab-sense] 通过`，exit 0。

## 真机验证待办（2026-10-30 汇总，**只有人能验**）

> 自动化的边界：321 个测试文件 / 2824 条用例能钉住逻辑与接线，但**麦克风、浏览器渲染、打印对话框、
> 真实音频**验不了。下面 7 组是当前全部待验项，步骤与通过标准登记在
> [`docs/TESTING.md` §4](docs/TESTING.md)（搜「2026-10-30 新增」）。验完在那张表里勾掉即可。
>
> 1. 背单词 · 两列布局与编辑表单（768 / 900 高各看一眼）
> 2. 背单词 · 判完停卡三屏（锤炼不抢卡 / R 朗读）
> 3. 背单词 · 组末拼写（拼错显示原文、重打不改判定）
> 4. 跟读页 · 手动撕块（拖刀口 / 试听 / 刷新后刀口还在）
> 5. 跟读页 · 录音音色与连续跟读（原声/降噪、慢读不被掐断、回放响度）
> 6. 跟读页 · 选字定块（跨段拖选 / 双击选词 / 绿线观感）
> 7. 听说写 · 一轮闭环（听写 diff → 理解题 → 仿写两轮 → 语言点 → 写作历史）

> **2026-10-29 金句课一轮（已上线）**
>
> 1. **下一轮优先**：第二稿把上一轮 `feedback.issues` 喂给批改提示词（专查「上轮问题改了没」）。
> 2. **数据债**：`A long road` 两篇 94% 重合但分句不同（`saved:1791421783707` / `saved:1791119917875`），
>    按句 id 合并会指错句，先不管；真要合并按 lemma 并条目、句子 id 留空再删。
> 3. **安全债**：学习记录无版本快照（`learning_snapshots` 已退役）、备份与主库同盘 →
>    定期把 `data/xueba.db` 或导出 JSON 拷到别处。


> **2026-10-22 两个报障修完（锤炼退不出去 / 词性释义错位）**
>
> 1. **锤炼做完退不出去**：重学卡摊开释义后 `relearnRevealed` 一直是真，过完面板原地重开。
>    `shouldDrill` 加 `cleared`（本卡本轮已锤炼完），`useStudySession` 传 `drillCleared`。
>    超时那条原本就有 `!drillCleared` 兜着，只有重学这条漏了。测试：drill 1 + `useStudySession.drill` 1 +
>    `StudyDrill` 2（写搭配答对只回调一次 `onDone`）。
> 2. **词性 / 释义张冠李戴**（`dwarf` / `consort` / `challenge` / `articulate`）。两条根因：
>    - `-ing/-ed 辨析` 与「原形校正」直接拿 AI 给的「原形」改词条 `word`，而 AI 会把
>      **加前缀造出来的另一个词**当词形变化（`unchallenged → challenge`、`unarticulated → articulate`）。
>      改名不动释义 → `challenge` 卡上挂 `a. 未引起争论的`。
>      **修**：`core/vocab/word.ts` 的 `canRewriteTo` 只认屈折（含双写尾辅音、去 e、y→ies、-ses→-sis、不规则表），
>      派生词一律拒绝；`applyPosAnalysis` 拒绝改名时在 `note` 里记一句；`aiApply` 回执里点名拒绝了几条；
>      两个提示词加「加前缀/后缀是另一个词，原样返回」的反例。
>    - 词性来自词典/M-W 的**词头首义**，释义来自 AI 的**语境义** → 「n. 交往；厮混」。
>      **修**：`applyWordAnalysis` 释义换来源时词性必须跟着换（AI 没给就清掉）；`dictEnrich` 只在同批补释义时才补词性；
>      `ecdict.glossForPos` 按词性挑释义行（`vow` 不再拿名词那条）；卡内编辑只提交**改过的**字段，
>      不再一次保存就把整条卡锁成 `manual`。
> 3. **存量体检**：`tool/audit-vocab.mjs`（默认只读；`--fix` 才写，走 `openStore` 同一事务路径）。
>    本机实测 8302 条 → A 类（词形被改成派生词）4、B 类（词性与释义首标打架）7、C 类（英英是动词义却标名/形）5；
>    已全部修完（回改 4 + 拆分 4 + 对齐 12），复检 A/B/C 全 0，词条 8302 → 8306（拆回来的词各自独立）。
>    少数只能人工看一眼：`taxpayer-funded` 的中文释义仍是 fund 的（ECDICT 没收录这个词），
>    `self-described` 的英英被清空（同上），在卡里重查一次即可。
>
> 全量：**240 文件 / 2260 通过 / 1 skipped**，`tsc -b` 与两项门禁全绿。

> **2026-10-22 优化完成（原目标：>600 行的文件都拆）**
>
> 9 个文件拆完，每块单独 commit；全量 **239 文件 / 2231 通过 / 1 skipped**，两项门禁全绿。
>
> | 文件 | 前 | 后 | 做法 |
> |---|---:|---:|---|
> | `core/analyzer.ts` | 673 | 18 | 共享底座 / 提示词 / 解析三层 |
> | `core/aiPackage.ts` | 605 | 270 | 类型 / 包 IO / 待办筛选 / 网页包四层；`buildAiJobs` 与 `countAiJobs` 不再各写一遍筛选 |
> | `state/session.ts` | 760 | 559 | 录音 / 块编辑 / 播放三个控制器 |
> | `server/sqliteStore.js` | 698 | 532 | 派生投影 `sqliteProjection.js` |
> | `tools/tts-core.mjs` | 647 | 421 | 本机引擎（SAPI / Piper）`tts-local.mjs` |
> | `server/sqliteLearning.js` | 615 | 415 | 读 / 写分家，表名单独一个模块解循环依赖 |
> | `ui/App.tsx` | 624 | 408 | 六个区块组件（列表 / 提示条 / 连续跟读 / 播放控制 / 对齐 / 录制） |
> | `reader/hooks/useStudySession.ts` | 769 | 699 | 判分账本 `useStudyGrading`（原来四处各抄一遍） |
> | `reader/ReaderApp.tsx` | 796 | 732 | `prefs` / `articleVocab` 整包传，不再平铺 51 个字段 |
>
> **剩下这 2 个（699 / 732）不打算再切**，它们都在门禁线（800）内，且是纯装配/编排层：
> `ReaderApp` 是 20 个 hook 的接线 + `ReaderScreen` 的 props（zone 的约定就是「props → host」映射）；
> `useStudySession` 是 9 个子 hook 的门面 + 70 个返回字段。再往下切只能把 `revealed` / `checked`
> 这类被 4 个子 hook 共用的状态搬来搬去，要靠更多 ref 桥接，反而更难读 —— 见 `docs/ARCHITECTURE.md` 四。
>
> 上一批（同一天早先）：`reader/reader.css` 2229 → 入口 + 8 个功能分片（拼接逐字节相同）；
> `core/quiz.ts` 706 → 516（答案归一化 / 挖空 / 干扰项 / 语法标记 / 洗牌 → `core/quizParts.ts`）。
>
> 硬约束（照旧）：`core/` 新模块必须配同名 `.test.ts`（门禁 R7）；每拆一个主题单独 commit，
> 提交前 `tsc -b` + 定向测试 + 架构门禁。跑全量测试：`TEMP/TMP` 指到工作区内 + `--cache=false`。

> **2026-10-21 最新交接（换电脑先看这段）**
>
> - 分支 `main`，最后提交见 `git log -1`；工作树干净。
> - schema **v7**；`npm run gates` 全绿：**216 个测试文件，2020 passed / 1 skipped**（2026-10-21 Windows 本机实测，约 100 秒）。
>   （本机 `TEMP` 已在 I 盘；并行 worker 往工作区外的临时目录写 vitest 转换缓存会被沙箱拦
>   （`EPERM`，会静默掉一个 worker、少跑一个文件）。跑门禁加 `--cache=false`，并把
>   `TEMP/TMP` 指到工作区内的 `node_modules/.tmp-vitest`，跑完即可）
> - 数据不在 git 里：换电脑先看 [`docs/HANDOFF.md`](docs/HANDOFF.md) 的「换电脑怎么把数据带走」。
> - **2026-10-21 来源标记进展**：本篇生词 `via`、易混项 `confusablesSource`、词条字段 `fieldSources`、
>   本篇语境释义 `meaningSource`、已保存文章 `origin` 已落地；合法值/标签分别在 `core/vocabVia.ts` /
>   `core/vocabConfusables.ts` / `core/vocabFields.ts` / `core/articleMeaning.ts` / `core/articleOrigin.ts`，
>   旧数据没有记录就不猜。
> - **背单词复习门禁**：标过「不认识」的词，复习/加练时先选中文释义；规则在
>   `core/vocab/review.ts`（`needsMeaningCheck` + `canQuizMeaning`），词库不够出题时退回普通卡片。
> - **待做（2026-10-21 讨论）**：
>   1. [x] **忘记一直重排，直到认识 / 模糊（P1，2026-10-21 改版）**：每张卡评「忘记了」就追加到
>      队尾，**不设次数上限**（旧规则「最多 3 次」会把一直记不住的词放过，等于替用户决定「可以了」）；
>      「模糊 / 认识」都是收尾，不再追加；「重练忘记的」每轮只发起一次。
>      复习侧靠 `ReviewState.relearn` 把词排进下次复习队列最前。
>      **不自动把模糊/忘记改成认识，不篡改用户评分。**
>      **2026-10-21 完成**：账本在 `core/vocab/extra`（`planExtra` / `planRetryForgot`，7 条测试），
>      `useStudySession` 只在开新一轮时重置；小结页重练过就不再给按钮（`canRetryForgot`）。
>   2. [x] **编辑时暂停计时（P1）**：`useStudyTimers` 增加 `paused`，`useStudySession` 传
>      `editOpen`；单卡计时与本轮总时长都暂停，恢复不归零；暂停期间不推进锤炼阈值、不计学习时长。
>      验收：编辑 10 秒计时不变，保存/取消后继续。**2026-10-21 完成**（5 + 1 条测试；
>      归零与跑表拆成两个 effect，暂停前补记未落盘秒数）。
>   3. [x] **刚过释义关点「忘记」先确认（P1）**：`needsForgotConfirm` 只在「本卡刚证明认识词义
>      （释义关 / 锤炼选义）+ 评忘记」时为真；确认条给「确实忘了 → again」「其实记得 → hard」
>      「返回重评」，确认前不写 SRS、评分快捷键停用。**仍不篡改用户评分**（不静默降级）。
>      **2026-10-21 完成**（core 1 + hook 4 + 面板 1 条测试）。
>   4. [x] **「记住过又忘」的重学闭环（P1）**：`ReviewState.relearn` 显式标记重学；
>      again 时 +1（上限 3），答对走 1 天 → 3 天阶梯、连续两次答对才清零；
>      队列改用 `isFresh` / `hasReviewHistory` 分类，答错的词留在复习队列最前，
>      不再掉回「新学习」、不重复占新词配额；重学卡从「看词」开始，揭示后强制锤炼。
>      **2026-10-21 完成**（`core/vocab/review` 8 条测试）。
>   5. [x] **拼写错 = 判为不认识（P1）**：拼写题严格判分（`STRICT_SPELLING`，ran ≠ run）；
>      错一次即 `markSpellingMiss`（again + relearn + 「不认识」），本轮重排、下次从零学；
>      背单词 / 锤炼 / 考试都不给第二次输入，判定未确认前锁住下一题与退出。
>      **2026-10-21 完成**（`core/vocab/spelling` 5 条 + 会话 / 面板 7 条）。
>   6. [x] **背单词 Spec（2026-10-22，七项全部落地，逐项见下）**：
>      ① 学习模式新词先过「4 条释义」（看答案/选错=不认识、首次选对=模糊、第二次起=认识；
>      判完停住等「下一词」）—— **已完成**（`core/vocab/learnStep` + `meaningOptions` + `useStudyLearnStep`）；
>      ② 组末拼写测试：学习多少拼多少（本组全部、不封顶），拼错显示英文原文照着重打
>      （输入非空即隐藏原文、重打不改判定）—— **已完成**（`groupEndOf` + `useStudySpellingRound`
>      + `StudySpellingRound`；每组大小 `reader:studyGroupSize` 可调持久化，锤炼模式保留不动）；
>      ③ 复习模式三键（认识/模糊/忘记）+「记错了」+ 复习侧组末拼写 —— **已完成**
      （`core/vocab/reviewStep` + `useStudyReviewStep`；模糊先不落库、摊卡后再选；
      键盘全部覆盖：H 看答案 / 1-3 三键 / U 不认识 / M 记错了，见 `useStudyHotkeys`）。
>      ④ **锤炼不抢「已判停卡」的卡**（2026-10-22 修）：规则抽到 `core/vocab/drill.ts` 的
>      `shouldDrill` —— 学习判完 / 复习已判 / 模糊待定一律不触发。踩的坑：
>      学习模式选错释义 → 判 again → 这个词当场成了 `isRelearning`，点「继续（看单词卡）」
>      的同一帧就命中「重学卡摊开释义 → 锤炼」分支，单词卡一帧都没露就被锤炼接管；
>      复习模式按「忘记了」也一样。**判完的卡不需要再门禁一次。**
>      ⑤ **背单词主界面两列布局**（2026-10-22）：工具条竖排进左栏，右栏只放卡片 + 动作条。
>      `.reader.studying .reader-main` 改 flex 撑高、`.study-split` 加
>      `grid-template-rows: minmax(0, 1fr)`（行高默认 auto 会被内容撑开，
>      只写 `flex: 1 / min-height: 0` 收缩链不成立，按钮仍会被顶出屏幕）；
>      卡片竖向 padding 32 → 18、词头 42 → 34，窄屏（≤1080px）回退上下布局。
>      ⑥ **编辑入口 & 编辑表单**（2026-10-22）：判完停在卡上（学习等「下一词」/ 复习已判 / 模糊待定）
>      也保留「✎ 编辑 / 删除」——之前只画在「还没评分」那条分支里，学习模式几乎每张卡都判完停着，
>      等于没有编辑入口。编辑时右栏改可滚、卡片让高（max-height 34vh），
>      「保存 / 取消」用 sticky 常驻右栏底部，不用 Tab 摸黑找。
>      ⑦ **R = 朗读全局可用**（2026-10-22）：原来只写在「普通卡」分支，前面几个状态分支都 return，
>      学习模式判完停卡时按 R 没反应。朗读提到状态分派之前（例外：拼写未判卷防剧透、光标在输入框）。
> - 本轮已完成：
>   - **旧语言点可编辑**（复查）：核对了库里 1930 条老语言点（745 句单条 `language`、
>     1185 句 `languages[]`），形态全在兼容范围；补一条「库里真实老数据」的编辑器回归
>     （打开 → 编辑 → 回填 → 改 → 保存）。真问题是另外两处：速读挖空只读旧字段
>     `sentence.language.phrases`（改过语言点后走 `languages[]`，挖空退化成生词），
>     以及入口按钮叫「＋ 语言点」容易被当成只能新增 —— 现在都改了
>   - **鱼双击切换大小**：双击不再一律复位成最小，改成三档循环**最小 → 50% → 最大 → 最小**
>     （`core/fishLayout` 的 `nextFishSize` 纯函数）；**默认尺寸 = 最大尺寸的 20%（76px）**，
>     不在三档上，所以第一下双击仍是「变最小」；只改大小不动位置，手柄拖拽 / 滚轮缩放不受影响
>     （**2026-10-21 完成**，`core/fishLayout` 3 条 + `ui/FishLayer` 6 条测试）
>   - **速读选词模式与阅读页共用**：速读顶栏加「选词模式(1)」按钮，点击 / 数字 1 切换
>     `useVocabMode`（与阅读页同一个开关、同一套计时会话）；删掉速读原来的独立 checkbox
>     （`reader:speedPickMode`）；速读里的点选 / 右键直接读这个状态。
>   - **删除同步**：「本句已在生词本」与「本页加入」两个入口共用 `deleteWord`——移出生词本时
>     同步清掉本页清单里的同名词（忽略大小写、重复条目一起清），不再只删一边（**2026-10-21 完成**）
>   - **语言点编辑体验 + 去重 + 旧数据兼容**：五个字段改成可换行的 `textarea`（对话框 560 → 720px），
>     **点输入框自动展开占满对话框剩余高度、点框外收回**（取消右下角拖拽；展开会挪布局，
>     按在框里时不会因 click target 偏移被误收回）；**点遮罩不再关闭**，只有「保存 / 取消」能关；`core/language` 增加老数据归一（单条 `language`、列表字段是字符串
>     都能回填编辑），结构 / 语法的换行与行首缩进原样保留（`white-space: pre-wrap`）；
>     阅读页与速读页原本就共用 `panels/LanguageEditor`，这轮把表单 ↔ 数据的规则收到 `core/language`，
>     正文 / 速读 / 日志三处重复的语言点正文抽成 `panels/LanguageLines`（**2026-10-21 完成**，
>     core 7 条 + 编辑器 3 条 + 组件 5 条测试）
>   - **背单词忘记不封顶 + 编辑暂停计时**（`core/vocab/extra` 7 条 + `useStudyTimers.paused` 2 条 +
>     `useStudySession` 6 条；忘记一直重排到认识/模糊，卡内编辑两只表都不走）
>   - **鱼的交互**：滚轮缩放 + 图片上按住拖动（悬停变手形），保留原两个手柄；双击改为三档循环
>     （最小 / 50% / 最大），`ui/FishLayer` 5 条测试
>   - **速读 Alt+点击复制整句**：复用阅读页的 `altCopyText`，面板捕获阶段处理（词 span 会
>     stopPropagation），`SpeedReadPanel` 2 条测试
>   - **统计页「重建并核对」**（`core/learningCheck` + `hooks/useLearningRebuild`）
>   - **列表无障碍**（重复动作按钮带条目名 + toast `aria-live`）
>   - **跟读模块瘦身**：`state/session` 1185 → **732**、`ui/App` 1191 → **624**、
>     `reader/ReaderApp` 1036 → **781**；`state/session.test.ts` 1057 → 拆成四个按主题的测试
>   - **上帝文件 BASELINE 清空**（`tool/check_god_file.mjs` 里已经没有存量），新文件超 800 行一律拆
>   - **架构门禁豁免只剩 1 条**：`core/stateBackup` 的 R6（备份文件名里的 UTC 日期，故意不动）；
>     `ui/App` / `ui/ChunkSplitter` / `ui/FishLayer` 的 R3 债全部销账
>   - 顺手修的：`state/localActivity` 遇到坏的 `reader:activity` 不再把这笔记录丢掉（当空库继续记）
> - 第二批（同日，可读性瘦身）：三个「AI / 考试」hook 拆完，规则各回各家
>   - `hooks/useApplyTaskResult` 508 → **410**：六个表格型任务的解析/校验/回执 → `core/aiApply`（16 条测试）
>   - `hooks/useQuizSession` 535 → **437**：设置 → `hooks/useQuizSettings`（5 条）、
>     候选池/出题集 → `core/quizPool`（13 条）、`isArticleKind` → `core/quiz`
>   - `hooks/useAiPack` 587 → **505**：起跑 + 轮询 → `adapters/aiRun`（8 条）、`jobPhaseLabel` → `core/aiPackage`
>   - 三个 hook 原有测试一条没改（13 / 8 / 10 全绿）；hook 覆盖 53 → **54 / 54**
> - 第三批（同日，阅读体验）：
>   - **阅读页滚动进度按文章记住**：`core/scrollProgress`（12）+ `state/scrollPrefs`（10）+
>     `hooks/useReadingScroll`（9）；内存优先、重开回落到 `reader:scroll:<文章标识>`；
>     存的是比例（换字号/衬线不错位），停滚 400ms 落一次盘
>   - **「同一篇」认正文签名**：`core/docSignature`（5 条）——文章标识可能是书名 / 空标题 / 「未命名」，
>     凡按文章记东西键里都带它（滚动进度、速读游标都用了）
>   - **速读游标不串篇 + 读完即归零**：键改成「文章标识 + 正文签名」（`core/speedRead.speedCursorKey`），
>     停在/读完最后一句再退出就清零；面板没关就换文章也会重置游标与成绩；hook 覆盖 54 → **55 / 55**
> - 第四批（同日，顶栏排版）：按钮区不再铺满视窗
>   - 宽度规则收进 `core/toolbarWidth`（7 条测试）：默认 `fit-content` + 800 下限 +
>     视窗上限，也就是「按钮多宽就多宽」，1080 和 2560 下是同一块、同一个位置
>   - 顶栏拆成「背景条铺满 + 里面 `.tb-inner` 定宽」，左边缘与正文/标题同一条竖线；
>     四行按钮各自定宽不收缩，窗口拉伸不会把按钮推来推去
>   - 「显示 ⚙」里加了宽度档位（自适应 / 窄 / 宽 / 铺满），选择存 `reader:toolbarWidth`（`useReaderPrefs`）
> - 第五批（同日，顶栏行数可调）：
>   - **行数可手动改**：`core/toolbarRows`（8 条测试）——四组控件（文章 / 视图 / 动作 / 统计）→ 4 / 3 / 2 行，
>     从尾部并（统计最矮，跟动作并）；分组顺序不变，合并处插一条 `.tb-sep` 竖线
>   - 档位存 `reader:toolbarRows`（`useReaderPrefs`），脏值回 4 行；「显示 ⚙」里多一个「工具条 N 行」
>   - 「选中朗读」从视图行挪到「显示 ⚙」右边，省一格宽度、视图行更短
>   - **实测（真实 CSS + headless）**：1080 视窗三档都在 ~190px 高（宽度被 `max-width` 压住，合并行会折回两行）；
>     1366 起 3 行档 155px；2 行档要 1920 且 `auto` 宽度才真的落到 108px。
>     也就是「行数少了要更宽」，窄屏靠 `flex-wrap` 折行兜底 —— 设置项 title 里已写明
> - 下一步优先级：
>   1. [ ] 真机验证：听写 diff / 理解题 / 仿写 / 语言点 / 写作历史 / TTS、跟读页（录音 / 撕块 / 选字锚定）、
>      以及「统计 → 重建并核对」。（**用户自己做**）
>   2. [ ] 观察项（不修，已钉测试）：跟读「合并 → 撕开 → 再合并」，最后一刀会被当成「撤销撕开」，
>      块又按 VAD 边界裂开。要修得让 store 知道「这条边界是不是 VAD 本来就有的」，
>      得动 `applyChunkEdits` 的口径，收益不值当。见 `core/chunkEditLog.ts` 注释。
>   3. [x] 可读性瘦身：`useAiPack` 587 → 505、`useQuizSession` 535 → 437、`useApplyTaskResult` 508 → 410
>      （规则分别落到 `adapters/aiRun` / `core/quizPool` + `hooks/useQuizSettings` / `core/aiApply`）。
>   4. [ ] 记录分页（P2）：**先不做**，触发条件写在这里，到了再做，别提前上
>      - 渲染层现在不需要它：`StatsPanel` 只取最近 8 条（`recentPractice`）、日志按天过滤、
>        错题本只算类型计数——没有任何一处把整份记录 `map` 出来。
>      - 要分页得**同时**满足：① 某个列表真要往回翻到全部；② 单次渲染超过约 200 行
>        （DOM 200 → 1000 行，首屏渲染大致 20ms → 150ms+）；③ 数据层不再截断
>        （`core/mergeBackup` 现在 练习 500 / 错题 300 / 写作 200 / 复述 200 / 会话 500，
>        恢复备份时更早的记录本来就没了，分页也翻不出东西）。
>      - 看这几个数字就够判断：`reader:practice` > 300 条、`reader:answerEvents` > 2000 条，
>        或 `reader:practice` 这个键 > 200KB（约 1500 条；每加一条都要整段 stringify + 同步写）。
>      - 真做的时候：服务端 `limit/offset`（SQLite 里已有表）+ 按 `at` 倒序的游标分页，
>        别在全量数组上 `slice`。
>
> 下面「Review 重构待办（2026-10-19）」保留为历史记录，里面的事项均已完成；
> 更早的录音 / PDF 抽取待办仍然有效，但别把旧状态当成最新状态。

## 数据来源标记（下一轮候选，2026-10-20）

> 本轮已完成「本篇生词来源」：`ArticleVocabEntry.via` + `core/vocabVia.ts`，
> 在写入边界标来源（AI / 词典 / 手动 / 语言点 / 旧数据），旧数据不按时间反推。
> 同一套思路还能用到下面这些内容，原则是：**同一字段有多个生产者、合并/覆盖会丢信息才加来源；
> 只在写入边界标，不靠时间或状态猜；旧数据写 `unknown` / `legacy`。**

- [x] **P1 易混项来源**：`VocabItem.confusables` 现在由 AI（`core/aiApply.ts`）和离线词典
      （`useDictTools.confuseFromDict`）两处写，界面分不出。加 `confusablesSource: 'ai' | 'dict'`，
      卡片「易混」块显示标签；老数据不猜。**2026-10-21 完成**：`core/vocabConfusables.ts` 管合法值，
      表格与卡片显示 `[AI] / [词典]`，备份迁移不猜旧数据。
- [x] **P1 词条字段来源**：`phonetic / partOfSpeech / meaning / definition` 可能来自 AI
      （`applyWordAnalysis`）、ECDICT/M-W（`enrichWithDict`）或手动编辑。加
      `fieldSources?: Partial<Record<字段, 来源>>`；顺带把现在 `status === 'edited'` 的「整条锁死」
      升级成「只锁手动改过的字段」。**2026-10-21 完成**：`core/vocabFields.ts` 管合法值与
      `isFieldLocked`，AI / 词典 / 手动各自在写入边界标来源。
- [x] **P2 已保存文章来源**：`SavedArticle.sourceKey` 只分「articles.json / 粘贴」，EPUB / 文件导入
      都落 `null`。加 `origin: 'library' | 'paste' | 'epub' | 'file'`；老数据不写、保持未知。
      **2026-10-21 完成**：合法值在 `core/articleOrigin.ts`，原文库/粘贴/EPUB/文件各自在入库边界标；
      文章选择器显示来源，备份导入只认白名单。
- [x] **P2 语境释义来源展示**：`ArticleVocabEntry.meaningSource` 已存
      `manual/context/library/dict/ai`。**2026-10-21 完成**：列表显示本篇释义来源徽标，
      优先于词条字段来源；没条目释义时不拿 `fieldSources.meaning` 冒充，零迁移。
- [ ] **P3 句子翻译/语法/搭配来源**：当前基本只有 AI / 导入写入，暂不加；等出现手动编辑再加
      `translationSource` 等。

**不要做的事**

- 不用 `addedAt`、`status`、字段是否为空反推来源。
- 不给只有一个写入方、来源也不影响合并的字段加 `source`。
- 新来源枚举放 `core/` 的守卫里；备份 / localStorage / AI 粘回等外部输入先过守卫。

> **2026-10-19 历史交接**：最新数据安全进展、换电脑带数据的步骤、下次优先做的事件表/分页，
> 见 [`docs/HANDOFF.md`](docs/HANDOFF.md)。本文件下面很多是较早的录音/抽取待办，
> 仍然有效，但别把旧状态当成最新状态。

## Review 重构待办（2026-10-19，一个一个改）

> 来源：[`docs/reviews/2026-10-19-full-review.md`](docs/reviews/2026-10-19-full-review.md) 里仍标 🟡 的项。
> 规矩：一次只做一个主题，做完单独 commit，提交前 `npm run gates`。

- [x] **ReaderApp 拆分 ①**：把工具栏 + 正文 + 侧栏抽成 `ReaderShell`，先只搬渲染，不改行为
      （`ReaderShell` 布局 + slot、`ReaderArticle` 正文、`panels/ReaderSidebar` 侧栏；新增 7 条组件测试）
- [x] **ReaderApp 拆分 ②**：各练习面板路由抽成 `SessionHost`（背词/考试/听写/听力/速读/仿写）
      （会话面板 props 映射移进 `SessionHost`；ReaderApp 只传 hook 结果，2733 → 2423 行）
- [x] **ReaderApp 拆分 ③**：把 `reader:batch` / `reader:last` 等散落 IO 移进对应 hook；验收 ≤1200 行
      （已完成 `reader:batch` → `useBatchQueue`、预生成 → `usePregenerate`、启动加载 → `useArticleBootstrap`；
      当前 **1040 行**（已达标 ≤1200）。散落 IO 基本收口，剩下的是接线与派生，按下面四刀往下切，每刀单独 commit + 跑门禁）

      **明天再战（每刀一次 commit，先补测试再搬）**
      1. [x] **派生统计簇**（风险最低，约 -100 行）：把 `totals` / `studyStats` / `todayCards` / `todayWrites` /
             `dayStats` / `last7` / `dueForecastRows` / `savedGroups` / `byArticle` / `confusableTodo` /
             `confusableBatch` / `lemmaCandidates` / `posCandidates` / `visibleBatch` 抽成
             `useReaderDerived({ library, sessions, studyDays, batch, ... })`；纯派生无副作用，用 `renderHook` 钉住
             几个关键输出即可。验收：`ReaderApp` 掉 ~100 行，行为不变。
             （已完成：`hooks/useReaderDerived.ts` + 9 条 hook 测试；日期键统计抽到
             `core/writing.countWritesOnDay` + 2 条 core 测试。`ReaderApp` 2424 → 2377 行，
             基线同步降到 2377；`npm run gates` 全绿）
      2. [x] **侧栏宿主**（约 -130 行）：新增 `ReaderSidebarHost`，接收 hook API 整包（`aiPack` / `aiTasks` /
             `exportApi` / `useDictTools` / learning 等）与少量状态 setter，在宿主里拼出
             `overview` / `mastery` / `stats` / `pick` / `vocab` 五组 props；`ReaderApp` 只传 `sideTab` + 宿主 props。
             先给宿主挂一个「假 API → 断言分组对象字段」的组件测试。验收：`ReaderApp` 掉 ~130 行。
             （已完成：`ReaderSidebarHost.tsx` + 10 条组件测试（假 API 映射 / 派生字段 / 会话按钮顺序）；
             `ReaderApp` 侧栏接线 190 行 → 宿主调用；`ReaderApp` 2377 → 2213 行，基线同步降到 2214；
             `npm run gates` 全绿）
      3. [x] **工具栏宿主**（约 -70 行）：同法抽 `ReaderToolbarHost`，把 `toolbar={...}`（约 76 行）整块搬走。
             （已完成：`ReaderToolbarHost.tsx` + 6 条组件测试；进度条/版本筛选仍由 `ReaderApp` 持有并传入。
             实际 2213 → 2190 行（-23）：顶栏多为分散的标量状态，能整包搬的只有 `useReaderDoc` / `pregen` / `tts`）
      4. [x] **会话外回调归位**（最大块，约 -250 行）：把 `retryMistakeVocab/Listen/Dict`、`commitBatchItems`、
             `addItemsToVocab`、`addPhrasesToVocab`、`removeWordFromVocab`、`copyLanguagePrompt`、`applyPaste`、
             `copyMissingAgain`、`applyAnyPaste`、`handleReview`、`handleEdit`、`saveRetell`、`deleteRetell`、
             `startSiege`、`toggleSkimmed` 按归属收进对应 hook（词库写入口仍只能有一个），每个 hook 补
             「成功 / 坏输入 / 幂等」测试。这刀最大，可以再拆成 2–3 个子主题分别提交。
             - [x] **4a 词库增删**：`commitBatchItems` / `addItemsToVocab` / `addPhrasesToVocab` /
                   `removeWordFromVocab` → `hooks/useVocabEdits`（+9 条钩子测试；`ReaderApp` 2190 → 2115）
             - [x] **4b 提示词复制**：`copyLanguagePrompt` / `copyMissingAgain` → `hooks/aiTasks`（+6 条钩子测试）
             - [x] **4c 粘贴应用**：`applyPaste` / `applyAnyPaste` → `hooks/usePasteApply`（+9 条钩子测试）
             - [x] **4d 复述 / 略读**：`saveRetell` / `deleteRetell` / `toggleSkimmed` → `hooks/useLearningData`（+4 条钩子测试）
             - [x] **4e 错题重练 / 包围战**：`retryMistakeVocab/Listen/Dict` / `startSiege` → `hooks/useMistakeActions`
                   （+7 条钩子测试；4a–4e 合计 2190 → 1993，-197）
             - 小结：四刀切完 `ReaderApp` 从 2424 降到 1993；离 ≤1200 还差约 800 行，下一轮继续找宿主边界。
      5. [x] **浮层面板宿主**：速读 / 语言点 / 计划 / 包围战 / 目标 / 导出 / 日志 / 全部生词 →
             `ReaderOverlaysHost`（+6 条组件测试；`ReaderApp` 1993 → 1946）。
             下一批候选：选区状态（exact/selIndices/ctrl/alt）、新建/导入态、显示偏好。
      6. [x] **选词模式状态机**：开关 / 计时 / 切走暂停 / 关闭记会话 → `hooks/useVocabMode`
             （+6 条假计时器测试；`ReaderApp` 1946 → 1892）。
      7. [x] **本篇派生**：掌握度 / 精读工作流 / 本篇复述 / 产出看板 → `hooks/useArticleDerived`
             （+5 条钩子测试；`ReaderApp` 1892 → 1784）。
      8. [x] **视图派生**：就绪清单 / 学习日志 / 打印索引 / 测验数 → `hooks/useReaderViewData`
             （+5 条钩子测试；`ReaderApp` 1784 → 1741）。
      9. [x] **文章工作区**：文档动作组装 / 新建导入态 / 语言点编辑 → `hooks/useArticleWorkspace`
             （+6 条钩子测试；`ReaderApp` 1741 → 1696）。
      10. [x] **会话服务层**：背词 / 考试 / 听力 / 快刷 / 听写 / 仿写 + 选词计时 + 错题重练
              → `hooks/useSessionServices`（+6 条钩子测试；`ReaderApp` 1696 → 1547）。
      11. [x] **AI 服务层**：复制提示词 / 应用结果 / 工作包 / 粘回路由 → `hooks/useAiServices`
              （+3 条钩子测试；`ReaderApp` 1547 → 1486）。
      12. [x] **正文小动作**：Alt 复制 / 两步删除 / 逐词高亮 / 点句朗读 / 生词定位 / 听写播放 / 离线例句
              → `hooks/useArticleUiActions`（+7 条钩子测试；`ReaderApp` 1486 → 1409）。
      13. [x] **视图拆分**：外壳 / 工具栏 / 侧栏 / 会话 / 面板 / 正文的槽位映射 → `ReaderScreen`
              （控制器与视图分离；`ReaderApp` 1409 → 1040，低于 1200 目标）。

      **验收与红线**：每刀 `npm run gates` 全绿（含上帝文件门禁，`ReaderApp` 基线只准下调）；不新增读写词库的
      effect（写入口仍只有 `useLibraryAutoFill` / `persist`）；拆完 `ReaderApp` 行数同步下调
      `tool/check_god_file.mjs` 的 `BASELINE`。全部切完再回头核对 ≤1200 的目标，若仍不达标继续找新的宿主边界。
- [x] **面板瘦身**：`SpeedReadPanel`（779 → 597）/ `StudyPanel`（746 → 512）拆「渲染块」与「会话状态机」
      （`StudyDrill` 抽出强制锤炼；速读拆出 `SpeedReadSentence` / `SpeedReadBasket` + `SpeedReadDone`；新增 12 条组件测试）
- [x] **补 hook 测试**：`useQuizSession`、`useDictation`、`useSpeaking`、`useAiPack`、`exportApi` 各补「初始/成功/失败/卸载」
      （共 36 条：`exportApi` 8、`useQuizSession` 8、`useDictation` 8、`useSpeaking` 6、`useAiPack` 6；
      定时器类 hook 用 `clearTimeout` 断言卸载清理，纯回调 hook 无卸载副作用）
- [x] **ReaderApp 集成测试**：假仓储挂载，断言自动补全只写一次、导入 AI 结果不重不漏
      （`ReaderApp.integration.test.tsx`：mock 仓储/词典/例句加载，恢复上次文章 → 补全写一次；
      粘回语言点 JSON → 写进词库一次、同份结果再应用不重复；顺带修了热力图月份 key 重复）
- [x] **`catch {}` 分类**：用户资产 IO 一律 `console.warn` + 可见提示；可选能力保留空 catch 并写明理由
      （新增 `reportStorageFailure`；词库读失败/学习记录写失败/待选写失败/文章列表读失败都已可见；
      TTS、剪贴板、`navigator.storage.persist()` 等保留空 catch 并注明可降级）
- [x] **无障碍**：给划词/悬浮气泡/纯图标按钮补 `aria-label`，键盘可走到主要操作
      （纯图标按钮已补：改名/编辑/删除/朗读/前一天/后一天等；句子加 `role=button`+`tabIndex`+Enter/Space，
      选词气泡加 `role=status`+`aria-live`，`ReaderArticle.test` 钉住）
- [x] **词库增量 upsert**：按 `id + 内容` 只重建变化的词条，替代每次全量 clear + rebuild
      （`server/sqliteStore.js` 按 `id + 内容` 对比：只删/重写变化与删除的词条；新增 1 条 rowid 稳定性测试）

## 听说读写扩展（本轮）

**状态：听、写各模块 MVP 已做，真机待验**

读（精读）/ 说（跟读）之外，已补「听」和「写」。AI 出题 / 给答案 / 批改三处提示词都按**严格 JSON schema** 写，解析层丢弃不合格项。

### 听（已做）
- [x] **听音拼词**：`core/quiz` 加 `ear` 题型（只放音、不给文字），进 SRS
- [x] **逐句听写 + diff**：`core/dictation.ts`（词级 LCS，标漏写/多写）；阅读页「听写」，漏写词可加入待选
- [x] **听力理解题**：`core/listening.ts`（严格 JSON 出题 + 解析校验 + 本地判分）；阅读页「理解题」，按篇存 localStorage
- [ ] 音频源：默认 TTS；**真实音频优先**（需下载音频后接入，见下）

### 写（已做）
- [x] **逐句语言点分析**：`core/language.ts`（结构/语法/idiom/词组/用法，写回 `Sentence.language`）；阅读页「语言点」+「显示语言点」
- [x] **仿写 + AI 严格批改**：`core/writing.ts`（出任务 + 评分 rubric + 批改）；阅读页「仿写」

### 待办
- [x] **写作练习历史**：批改后自动存一条（时间/文章/范句/作答/批改），仿写面板「历史」可回看/清空
- [ ] 真实音频：**暂不做**（需下载 mp3；当前统一用 TTS）
- [ ] 口语评分：**暂不做**
- [ ] 真机验证（**用户自己做**）：听写 diff、理解题判分、仿写两轮闭环、语言点显示、写作历史

## 精读 / 生词本（新功能，本轮）

**状态：核心 + 页面已做，真机待验**

已做：

- 数据模型 `src/types/document.ts`
- 清洗 `core/cleaner.ts`、切分 `core/segmenter.ts`、词库 `core/vocab.ts`、提示词 `core/analyzer.ts`、
  近似对齐 `core/aligner.ts`、导出 `core/exports.ts`（各带测试，全库 355 通过）
- IndexedDB 词库 `adapters/vocabRepo.ts`（独立库 `shadowing-vocab`，不动录音库）
- 精读页 `reader.html` / `src/reader/ReaderApp.tsx`：阅读 / 划词标生词 / 一键提示词 / 粘回 / A4 打印 / Anki CSV / SRS
- 抽取清洗：`tools/extract-articles.py` 加了软连字符与断词修复（2016 输出逐字节不变）；
  `tools/clean-articles.py` 就地清了现有库的 30 篇软连字符

待办：

- [ ] 用**带音频目录**的完整流程重跑 `extract-articles.py`，彻底修 2021 的粘连
      （现有库里的 `soundingout`、`Mississip pi's` 是旧的坏数据，就地清洗救不回来）
- [ ] 起点截断（开头半句话）仍要按版面几何定起点，未修
- [x] 词库备份已接进「导出全部（备份）」：词库 + 文章 + 学习记录（含答题事件）一个 JSON；覆盖/合并导入都支持
- [ ] 真机验证阅读页 `/reader`（旧 `reader.html` 已并入单入口路由）：划词、复制提示词、粘回、A4 打印、Anki 导入
- [ ] 句子级近似时间轴只在单测里验过，未在真实音频上校准
- [ ] **自动标词「本地词表白名单」模式**：内置四/六级、雅思分级词表（约几百 KB），
      让 AI 只筛「不在白名单里的词」，或纯本地标词（更准、更省钱、可复现）。
      现在先用「按水平描述」的 AI 版；需要时再做词表版。

## 2021-06-12 那期：已写出 30 篇，3 篇开头待修

素材（本地，不进仓库）：2021-06-12 那期的 PDF（86 页）+ 配套 74 个 mp3。
时长表用 `docs/PIPELINE-PDF.md` 里的 ffprobe 命令现生成。

跑法：`py tools/extract-articles.py --profile=2021 "<pdf>" "<音频目录>" <输出> <时长表>`

**2021 换了整套字体，2016 的常量一个都不匹配：**

| | 2016-09-10 | 2021-06-12 |
|---|---|---|
| 正文 | `EcoNewtext-Roman` 8.8pt | `MiloTE` 11.9pt |
| 正文大标题 | `OfficinaSanITC-BoldOS` 9.0pt | `MiloLNTE-Bold` 24.6/32.7pt |
| 行首标签(kicker) | 无 | `EconSansOSMed` 11.6pt |
| 结尾花饰 | `EcoPict-Two`（`7`） | `ZapfDingbatsITCTT`（`\x81`） |
| 目录写法 | 标题在前，靠标题字体认 | 页码在前，靠行首数字认 |
| 页眉高度 | y < 30 | y = 33 |
| 印刷页映射 | 恒为 `doc + 1` | 插入整页广告，偏移 0 → 2 |
| 文件名 | `009 Leaders - Interest-rate caps.mp3` | `005-Leaders---The-green-boom-<32位哈希>.mp3` |

### 已做完
- [x] 版式档案（`PROFILES`）+ `--profile`；**2016 输出逐字节不变**
- [x] 双文件名解析（`parse_audio_name` / `scan_audio`）
- [x] 页眉页码 → 印刷页映射，处理插广告的偏移
- [x] 目录解析兼容「页码在前」，并把正文体续行收进来（不然标题截断成 `The return of the`）
- [x] 结尾花饰按 `ZapfDingbats` 检出（57 个）
- [x] kicker 也能当起点锚（索引标题/音频标题常常指的是 kicker，正文大标题是另一句话）
- [x] 目录没命中时，用音频标题直接配正文锚点；页号靠「mp3 编号与印刷顺序单调一致」插值
- [x] `extend_start`：定位到大标题时往上圈进 kicker/副题，且不越过上一篇的结尾花饰
- [x] 结果：起点定位 55/74，写出 30 篇，**wpm 中位 138**，全部落在 110~175
- [x] 稿子进库：`public/articles.json` 66 篇（2016 的 36 + 2021 的 30），
      App 按文件名精确匹配，两期互不串（文件名写法不同，归一化那一档只在同代次里比）
- [x] `tools/try-extract.py`（无音频也能单测抽取机器）、`tools/inspect-fonts.py`（换期先核对字体）

### 还差什么
- [x] 2021 已写出 30 篇并进了库（`public/articles.json` 现在 66 篇 = 2016 的 36 + 2021 的 30）
- [ ] **3 篇开头是半句话**，抽取脚本会在报告里列出来（`开头疑似半句话`）：
      `007 Leaders Latin America`、`017 Hispanics and QAnon`（这条是误报，原题就是小写 `qAnon`）、
      `084 Art and activism`（`countryDaniel` 粘在一起，副题被截）。
      根因：这些文章的「栏目标签 + 大标题 + 副题」分散在不同栏，
      而正文第一段所在栏在行流里的位置比标题栏更靠前，起点取到标题栏就跟丢了开头。
      → 需要按版面几何（栏 + y）而不是行流下标来定起点。
- [ ] 起点只到 55/74。剩下的多是 `The world this week` / `Letters`（纸面是表格排版），
      以及标题太通用的几篇（`Politics`、`Migration` 会撞车）。
- [ ] 2021 每条音频的标题是**网络版标题**，和纸面索引不完全一样
      （`Literacy` vs 索引 `Reading in America`），所以目录命中只有 26/74，
      另外走的是「音频标题直接配 kicker」那条路。

**验收标准**：正文开头必须是完整一句话（或者干脆是副题那行），不能是半句话。
目前 27/30 达到。

## High Priority

### 用户反馈四项（本轮）
**状态：已做，真机手感待验**

1. **录音发闷 / 声音小** — 发闷的根因是 `noiseSuppression`（Chrome 削高频）。
   录音默认「原声优先」＝关降噪/回声、**保留自动增益**；录音那行加**设备下拉 + 原声/降噪 + 试录 2.5 秒**。
   另外发现「三个全关」会连累连续跟读（小声麦收不到电平 → 读一半就自动停）和回放音量，
   所以把判定阈值改成**自适应**（`max(0.006, 噪声底+0.008)`），并加了**回放响度对齐标准音**
   （`core/loudness.ts` + `core/wav.ts`，缩放到 WAV 播放，不碰 WebAudio 增益链路）。
   换设备（尤其蓝牙耳麦 → 有线/USB）比调参数更有效。
2. **高亮更醒目** — 当前块放大加粗 + 左色条 + 外发光，非当前块压暗。
3. **显示模式（`V`）** — 全文 / 聚焦（当前块大字、邻近压暗）/ 单块，存本机。
   打开「选字定块」会自动切回全文（要跨段拖选）。
4. **手动撕开音频块（`X`）** — 当前块波形，像剪辑软件：点波形从该处试听、可缩放/平移、
   试听长度可调（含到块尾/循环）+ `空格` 播放暂停 + `Enter` 在播放头撕开 + `←→` 微调
   + 合并下一块 + 清除。刀口按音频时间存校准，换粒度/刷新都在。
   第一版把 canvas 缓冲当成了布局尺寸，导致「波形越画越长、把文字也带长」——已改成
   CSS 定显示尺寸、缓冲只做绘制；grid 列也加了 `minmax(0,1fr)`。
   撕开时把原块的手动锚点按比例拆成两个；用户可再用「选字定块」重钉。

- [x] 录音按**音频时间**挂块（`core/takeChunk.ts`）：撕开/换档位后不再串块、A/B 不再放错音
- [x] 导出链接复用 object URL（原来每次渲染泄漏一个，录音时 60fps 放大）
- [x] 录音时重渲染降频（电平节流 25fps）+ 列表计数改 Map/Set 查表
- [x] 撕开不再重跑 VAD（长文章每刀省 ~350ms）
- [x] IndexedDB 建 `fileName` 索引：开文件只取本篇录音，不再 `getAll()` 全库
- [x] 波形按「每像素 min/max」缓存（`useColumns`），播放时不再每帧重扫采样
- [x] 归一化 WAV 缓存加 LRU（`core/lru.ts`，留 8 条）
- [ ] 真机验证：拖刀口/试听、撕开后时间对得上、刷新后刀口还在
- [ ] 真机验证：原声/降噪/换设备确实改变音色（本机没有可用浏览器，只过了单测和 build）
- [ ] 真机验证：连续跟读读满一句不被提前掐断；回放响度和标准音接近
      （`speechRms`/`matchGain`/`floatToWav` 过了单测，但真麦克风下的电平还没验）


### 整体平移（用户实际碰到的问题）
**状态：已做**

用户反馈「文本和音频可能有时间差」。根因：音频不一定念副题，文本整体比音频多一截，
**误差是固定的词数**，按比例摊词修不掉。加了个「文字偏移」手动校准：
`alignTextToChunks(text, chunks, offsetWords)` 把词窗整体平移，
首尾锚在 0/total 所以「拼起来等于原文」不受影响；按篇记住。
UI 上是 `[` `]` 和 ±3/±15 按钮。20 个对齐测试 + 6 个 store 测试守着。
**后来补的**：原来只记在 `SessionStore` 的内存 Map 里，刷新就没了。
现在经 `CalibrationRepoPort` 存 localStorage（`adapters/calibrationRepo.ts`），按篇读回来。

### 标正文起点（用户实际碰到的问题）
**状态：已做**

用户实测：`012 Briefing - The post-truth world` 的正文第一句 `Dishonesty in politics is
nothing new;` 出现在**第 4 块** —— 音频前面有文本里没有的引子。
查过 PDF：那一篇确实就从这句开始（前面只有副题），4188 词 / 1858 秒 = 135 wpm，
和已知正确的那篇一致，**不是抽取抽漏了**，是音频多了一截。

加了「正文从这块开始」（`S` 键）：标了之后只对第 k 块往后摊词，前面的块留空并注明原因。
好处是误差一次清掉，而且摊词区间变成真实朗读区间，后面的漂移也变小。
按篇记住，和整体平移一起存 localStorage。7 个 store 测试守着「拼起来还是原文」「被夹在合法范围」。

### 连续跟读（用户要求）
**状态：已做**

勾上后空格跑一整圈：标准音 →（空档 0.6 秒）→ 录音 → 回放我的录音。
录音中按空格或 `R` 都能提前收尾并回放。手动那条路：`R` 停录后也会自动回放。
（早先是录完跑 `compareAB`「标准 → 我的」，用户要求改成录完直接回放我的。）
自动结束用**电平判定**（说完静几秒算完，默认 2.5 秒、界面上可调）而不是固定时长 ——
固定时长要么掐掉读一半的人，要么让人干等好几秒。兜底上限按录音总时长算（连读时也不会无限录）。
勾选时先摸一次麦克风，权限问题当场暴露。假时钟 + 手动喂电平的单测守着。

- [x] 阈值改成**自适应** `max(0.006, 噪声底+0.008)`（噪声底取见过的最低电平，单调不增），
      不再依赖固定的 `0.06`——USB 麦电平 0.01/0.09 那种也能用
- [x] 「静音多久算读完」默认 2.5 秒并做成可调（1.6/2.5/4/6），读得慢/句中有停顿的人够用
- [x] 录音峰值 < 0.03 时提示「麦克风电平过低」，引导去系统里调增益
- [ ] 真机验证：0.09 峰值、慢速朗读不再被提前掐断
- [x] 录音首尾静音裁剪：`Take.speechFrom/speechTo` + `core/loudness.speechBounds` + `playTake` 区间回放
      已在 76e7743（2026-10-22）实现，单测覆盖；真机听感归到上面的真机验证项。

### Resync Anchor (用户要求)
**状态：已做（换了入口：鼠标选字，而不是按钮）**

用户最初：『放todo吧』（关于 re-anchor 功能）；后来改主意：原文面板右上角加「选字定块」开关，
鼠标选中文字就等于给当前块打锚点。

- **问题**：文本↔音频是按时长比例摊的（proportional mapping），t=0/t=T 准，中间有峰值误差。
- **症状**：31 分钟 / 89 块的文章，后三分之一可信度差（中位数差 7 词，最大 39 词）。
- **做法**：`core/alignText.ts` 的 `resolveAnchors` + `alignTextToChunksWithAnchors`。
  锚点 = `{ atSec, startWord, endWord, text }`：
  - `atSec` **按音频时间认块**，换切块粒度不失效；
  - `text` 是当时选中的原文，**改别处文字后靠它在新闻表里重新定位**（`findWordSequence`，
    重复短语取离原位最近的），所以分次标记的进度不会因为改文本全废。
  锚点之间的边界按时长比例摊（复用 `alignTextToChunks`），首尾 b[0]/b[N] 锚死，
  所以「拼起来等于原文」仍然成立（有测试）。
- **冲突处理**：同一块只留一个锚点；重叠/乱序的靠前的赢。
- **UI**：`ScriptPanel` 里 DOM 选区 → 字符下标 → 词序号（`pickWords.ts`，纯函数）。
  之前按子节点猜端点，选区落在元素上/段交界时偶尔失效；改成量字符下标后稳了。
- **进度**：按篇存 localStorage，标到一半关掉/刷新都还在，可分批标完。
- **可视化/微调**：边界竖线**插在精确词位**（不是画在整段两端）——
  否则相邻锚点把段边界盖住时，调词号但线不动。配色：已锚定 = 绿粗(起)/红细(终)，
  当前块 = 黄粗(起)/天蓝粗(终)。面板下方有起点/终点 −＋ 按钮，
  快捷键 `,` `.`（起点）、`Shift`+`,` `.`（终点）左右各挪一个词；
  当前块没锚定时按这些键会先按现有对齐钉一个再挪。
  标记 span 里没有文字，所以不影响选字定位的 textContent。
- [x] 单点锚定、后续按比例重新摊开
- [x] 全文 rejoin 正确（多锚点 / 重叠 / 换粒度 / 改文本重定位都测了）
- [x] 开头结尾高亮 + 快捷键微调 + 进度持久化
- [ ] 真机手感待验：鼠标跨段拖选、双击选词、从整段顶部开始拖、绿线标记的观感

### 自动带原文已接进 App
- [x] `core/matchArticle.ts` 三档匹配（精确 → 归一化 → 期号），12 个测试
- [x] `adapters/scriptRepo.ts` 取 `public/articles.json`，一次缓存；取不到当没这功能，不报错
- [x] `load()` 里自动摊到块上，`scriptSource` 区分 auto / manual / none
- [x] UI 标注来源；库里没有时提示「得手动粘」
- [x] 76 个测试通过，`npm run build` 通过

## Medium Priority

### PDF 自动抽取优化
- [x] 用 `EcoPict` 花饰符定位文章终点，替掉「下一篇标题在哪」→ 36/70 篇通过 wpm 闸门，009 相似度 99.7%
- [x] 目录页按「9pt 粗体行数 ≥ 20」识别（不能用「带页码的行占比」，正文页的「Also in this section」交叉引用框会误判）
- [x] 花饰符本身（「7」）和漏进来的图表编号从正文里剔除
- [ ] **34/70 篇仍拿不到原文**，其中多数是「The world this week」和 Lexington / Bello 这类栏目短文，纸面上找不到对应标题。下一条。
- [ ] 目录里根本没这一条：002 Politics、003 Business、051-054（Britain 四个短讯）、077 Building materials。「The world this week」在纸面上是表格排版，标题字体不是 9pt BoldOS，得单独处理。
- [ ] 已被 wpm 闸门拒掉的 25 篇：多数被判「没有自己的结尾标记，终点与下一篇共用」，然后算出语速 40~90 wpm（明显截断）。这批的终点配对还是不对，不是过滤规则的问题。
- [ ] `ALIASES` 手工映射（已处理 7 个：Obamacare / Tweetganda / The NHS / Race relations / Building materials 等），剩下的看上面两条。
- [ ] Leaders 页的 display column（lede）处理目前能工作，但还可以更通用（不只针对包含 size>12 的情况）。

## Low Priority
- [ ] 浏览器端真实环境验证（`getUserMedia`、`MediaRecorder`、seek 精度）：README.md 中 6 项未验证清单
- [ ] 清理端口 5173 的 vite 后台进程（开发时遗留）

---

## 下班交接（2026-10-22 收尾，下次从这里接）

### 已改完，等你真机过一眼
- [ ] 两列布局：工具条在左栏，卡片 +「下一词」同屏不滚；768px / 900px 高各看一眼
- [ ] 编辑表单：✎ 编辑打开后「保存 / 取消」常驻右栏底部（sticky），不用 Tab 摸黑找
- [ ] 锤炼：学习模式选错释义 → 点「继续」先看到单词卡；复习模式按「忘记了」停在卡上看答案
- [ ] R 朗读：释义题 / 看答案高亮页 / 判完等「下一词」三个屏各按一下
- [ ] 组末拼写节奏 + 拼错卡的空格确认手感

### 代码债：超过 600 行的文件（2026-10-30 复测：只剩 1 个，且在门禁线下）
- [x] `src/core/aiPackage.ts` 605 → 270
- [x] `src/core/analyzer.ts` 673 → 18
- [x] `src/ui/App.tsx` 624 → 408
- [x] `src/core/quiz.ts` 706 → 516
- [x] `src/state/session.ts` 755 → 559
- [x] `src/reader/hooks/useStudySession.ts` 769 → 699 → **497**（判分账本 + 队列时序抽出；
      已回到 500 行硬线下，`check_hook_size` 的 BASELINE 里没有它）
- [x] `src/reader/ReaderApp.tsx` 796 → 732 → **693**（props 收包 + 路由接线抽出）
- [ ] `ReaderApp` **故意不再切**：纯装配与门面层（20 个 hook 的接线 + `ReaderScreen` 的 props 映射），
      再切要加 ref 桥接。真要动，先涨门禁线或改 `ReaderScreen` 的平铺 props 约定，别硬拆

> 拆法沿用本轮：纯规则进 `core/`（带同名测试）、状态机进 `hooks/`、视图只收 props；
> 每拆一块单独 commit，拆完跑 `npm run gates`。`SideVocab.tsx`（560）没超 600，先不动。
>
> 当前最大文件（2026-10-30）：`server/sqliteStore.ts` 743、`ReaderApp.tsx` 693、`SideVocab.tsx` 560。
> 上帝文件门禁的 `BASELINE` 是**空的**（新文件超 800 一律拆）；hook 门禁的 `BASELINE` 也是空的。

### 可选优化（没做，等你定）
- [x] 把「预计下次：认识 / 模糊 / 忘记了」那行挪进卡片的 SRS 行，再省 ~20px，768px 高的笔记本更从容
- [ ] 编辑时是否隐藏三键评分区：现在保留（滚一下能到），隐藏更清爽但会挡住「编辑完直接评分」的路

---

_最后更新：2026-10-30（数据安全交接见 docs/HANDOFF.md）_