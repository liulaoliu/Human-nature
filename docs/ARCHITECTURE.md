# 架构说明（分层 / 依赖方向 / 新代码放哪里）

> 这份文档 + `docs/TESTING.md` + `tool/check_*.mjs` 是**可执行的约定**：
> 光写「我们分层」没用，`npm run gates` 会把违规拦下来。
> 结构变化时**同一次提交**里更新本文（见 AGENTS.md「收尾门禁」）。

## 一、分层与依赖方向

```
src/types/       纯数据模型（Document / VocabItem / SentenceLanguage…），零逻辑
src/core/        纯领域逻辑：不碰 React、不碰 DOM、不碰存储 —— 全部可单测
src/adapters/    实现 core 端口（ports）的 IO 层：SQLite(HTTP) / IndexedDB / fetch / TTS / 备份
src/reader/      React 视图层
  hooks/         有状态编排（会话状态机、与 IO 的接线），不含排版
  apply/         无 React 状态的 AI 结果应用（factory + 按任务处理器，不放 JSX）
  quiz/          无 React 状态的考试判分（factory，不放 JSX / 状态）
  batchItem.ts   待选 / 查词一题的共享形状（词 + 来源句 + via），全 reader 只此一份
  panels/        展示组件（尽量薄：收 props、渲染）
  ReaderShell.tsx  页级布局外壳（工具栏 / 正文 / 右侧栏三个 slot、页级皮肤）
  ReaderArticle.tsx 正文区（标题 + 编辑态 + ReaderBody）
  SessionHost.tsx   会话面板路由（背词/考试/快刷/听写/听力/仿写/回译 → 对应 panel）
  panels/ReaderSidebar.tsx 右侧栏（页签 + 五个面板的接线）
  ReaderSidebarHost.tsx 右侧栏宿主（hook 整包 + 派生值 → 五组面板 props）
  ReaderToolbarHost.tsx 顶栏宿主（文章管理 / 朗读 / 预生成 / 统计 / 显示设置 → ReaderToolbar）
  ReaderApp.tsx  组装：状态总线 + 把 hooks/panels 接起来
  reader.css     样式入口：只按固定顺序 @import styles/ 下 8 个分片
  styles/        按功能拆的样式分片（基础 / 侧栏顶栏 / 选词与 AI / 背单词 / 语言点与计划 / 选择器 / 主题与考试 / 速读与编辑）
  FishLayer.tsx   装饰鱼（拖拽 / 缩放；布局规则在 core/fishLayout，读写在本机偏好）
src/global.css    全局基础样式（变量 / body / 按钮 / 滚动条）；阅读页自己的 base 在 styles/01-base.css
```

> 旧的跟读页（`src/ui`）已于 2026-11-22 下线：项目从「跟读 + 精读两套页面」
> 收敛成只有一个阅读页，速读里的「🎧 复读」接替了原来的跟读练习场景。

**依赖只能单向往里收**（由 `tool/check_architecture.mjs` 的 R1/R2 保证）：

```
types ← core ← adapters ← reader
                 ↑
        core ← reader/hooks（注入端口，不直接开库）
```

- `core` **不许** import `react / reader / adapters / ui / state`，也不许碰 `localStorage / indexedDB / document / window`。
  → 想读存储？在 `core/ports.ts` 定义端口，由 `adapters` 实现、由 `reader` 注入。
- `adapters` 不许认识界面。
- 展示层（`reader/panels`、`ui`）不许直接读写 `localStorage / indexedDB`（R3）；面板本地状态走 `useLocalStorageState`。
- hooks 不许直接开 IndexedDB（R4）；仓储从 `ReaderApp` 注入。

## 二、新代码放哪里（选层清单）

| 你要加的东西 | 放哪 | 注意 |
|---|---|---|
| 计算 / 规则 / 解析 / 纯函数 | `src/core/<领域>.ts` | 必须有同名 `.test.ts`（R7）；不许碰 IO |
| 词条「类型」相关的判断与标签 | `src/core/entryKind.ts` | **SSOT**，视图不许再抄一份字面量（R5）。`isStudyable` 判定「能不能背/考」：用法笔记（中文说明）不进卡片；**无释义的卡也不进**——没中文意思选义题出不了、卡片只能显示「无释义」，先去补释义（2026-10-24） |
| 语言点（词组/习语/用法）的收集与键规则 | `src/core/langPoints.ts` | 与 `vocab.ts`（单词规则）分开 |
| 语言点手动编辑（表单 ↔ 数据、多行拆条、列表摘要、旧数据归一） | `src/core/language.ts` | `getSentenceLanguages` 负责兼容老数据（单条 `language`、列表字段是字符串）；结构 / 语法的换行与缩进原样保留。阅读 / 速读共用 `panels/LanguageEditor`；正文 / 速读 / 日志共用 `panels/LanguageLines`。**点遮罩不关闭**，只有「保存 / 取消」能关；点输入框展开、点框外收回 |
| 单词的词形 / 合并 / 排期规则 | `src/core/vocab.ts`（对外出口）+ `src/core/vocab/*` | 子模块按职责分：`word` / `merge` / `analysis` / `library` / `review`；新规则放进对应子模块，别把 facade 再撑大 |
| 词库增量 diff / apply / 是否回退整库 | `src/core/vocab/delta.ts` | `diffVocabLibraries` / `applyVocabDelta` / `shouldSendVocabDelta`；线协议字段与 `server/vocabDeltaProtocol.ts` 由 `delta.contract.test.ts` 钉住，两端改动必须同步 |
| 打印/导出的「选哪些条目」 | `src/core/printPlan.ts` | 面板只收集选择 + 渲染 |
| 仿写批改记录成册（A4 / Markdown） | `src/core/writingExport.ts` | 只做「记录 → 文本」；来源 / 稿次叫什么仍走 `writing.ts` 的 `writingRecordLabel`，别在导出里再写一份 |
| 仿写历史的来源 / 本篇·全库筛选与清空范围 | `src/core/writingHistory.ts` | 金句课记录由小课堂自己展示；这里只分组 `writing / production / drillSentence`，清空只清当前筛选、永远保留金句课。视图用 `WritingHistoryList`，别在面板里重算来源 |
| 仿写历史的子视图 / 详情定位 ↔ URL | `src/reader/route.ts` 的 `parseWriteQuery` / `writePanelPath`（`wv` / `wr` / `ws`） | 历史列表与详情都进地址：`/p/write?wv=history&wr=<recordKey>&ws=all`，刷新 / 分享 / 返回键都能落回同一条记录；`WritingPanel` 只渲染、不写 query（`onNavigateWrite` 由 `ReaderApp` 接到 `writePanelPath`）。从精读的「练习历史」点进来要带 `back=intensive`（`WritingPanelActions.onOpenHistory`），否则关掉仿写会掉回文章主界面。点一行**不**直接灌表单，详情里点「载入到表单继续改」才 `loadRecord`，翻历史不冲掉草稿；悬浮摘要 / 上一条·下一条复用 `panels/golden/WritingHoverCard` + `GoldenHistoryView` 的同一套语义 |
| 统计面板的区间汇总 / 当天明细 | `src/core/statsSummary.ts` | 本周 / 本月 / 累计与「点开某天」共用一套区间判定（逻辑日 04:00 结算）；背词 / 写作 / 复述 / 读完 / 金句 / 练习六份记录只在这里合计，面板只画数字。活动量仍走 `activity.sumCats`，写作字数仍走 `speedRead.wordCount` |
| A4 打印页的外壳与转义 | `src/core/printHtml.ts` | `escapeHtml` + `a4Document`（页边距 / 字号 / 行高参数化，样式顺序「基础 → 调用方」）；各导出器只写自己的布局样式，别再各抄一份 `<!doctype html>` 和 `@page` |
| 日期热力图选择器（导出 / 生词浏览共用） | `src/reader/panels/DayHeatmap.tsx` | 日历分档仍走 `core/activity.buildHeatmap`；点格子只回调日期 |
| 生词浏览页筛选 ↔ URL query | `src/reader/browseQuery.ts` | 默认值不写；坏值回落；日期 / 选篇排序去重；`picked=all` / 空串语义分明 |
| 生词浏览页的范围 / 类型 / 搜索 / 日期 / 状态筛选 | `src/core/vocabBrowse.ts` | 本篇 / 选篇归属走 `articleEntryViewsFrom`；日期 = 入库日 + `dayKeyLocal`（可多选）；状态复用 `isDue` / `isFresh`（待复习每分钟刷新）；搜索防抖 250ms 只影响 URL 同步；选篇 A4 走 `browseA4Rows`（按篇出行 + 篇内编号）；面板只收选择 + 渲染 |
| 文章包（单篇 / 多篇导出） | `src/core/articlePackage.ts` | 只带选中篇的正文 / 词条 / 语言点 / 能归属到这篇的记录；全局统计（活动、学习时长、选词会话）不随单篇走。导入侧仍走「合并导入」，覆盖导入会被拒绝 |
| 删除本篇文章数据（只留正文） | `src/core/articleReset.ts` + `src/reader/hooks/useArticleDataReset.ts` + `POST /api/store/learning/purge-article` | 纯函数三件套：`stripArticleToBody`（句子回默认态、去翻译/语法/语言点/金句/复习进度）、`stripArticleFromLibrary`（删按篇收录 + 指向这篇的 source/contexts/examples + 仅属于本篇的词条，写墓碑防旧备份复活）、`stripArticleFromLearning`（删按篇学习记录，并按被删词条清每日学词 / 词条错题 / 目标块进度；活动等全局统计不删）。归属键统一走 `articlePackageAliases`，引用同时看 `articleId` 与 `fileName`。钩子里先保存纯正文，再 `persistNow` 清词库、调仓储 purge SQLite（append-only 表也要真删），最后同步本地 setter / 清理待选；两步确认（3 秒）与「删除保存」一致 |
| 日期键（今天/哪天） | `src/core/activity.ts` | `dayKeyLocal`（逻辑日，04:00 结算）/ `calendarDayKey`（日历日）；**不许自己拼**（R6） |
| 学习记录「重建派生后对账」 | `src/core/learningCheck.ts` | 只比派生聚合（活动 / 题型统计），不比 `practice` 等原始记录（会把「还没同步」误报成差异） |
| 回译（中译英）提示词 / 批改解析 / 原句对照 | `src/core/backTranslate.ts` | 原句只是参考，不是唯一答案；专名拼写差异 `deduct:false`。存档自包含，别在视图里另写一套解析 |
| D老师小课堂：金句候选 / 目标抽取 / 课程构建 / 统计 / Markdown | `src/core/golden.ts` + `goldenProgress.ts` + `goldenMarkdown.ts` | 纯函数；内容存 `SavedArticle.golden`，进度存 `LearningData.goldenDrills`；每句目标上限 `clamp(词数, 6, 20)`（`goldenTargetLimit`），短句少、长句最多 20 |
| D老师小课堂：导入校验 / 合并 / 改正文失效 | `src/core/goldenParse.ts` | `normalizeGoldenLesson` / `mergeGoldenIntoArticle` / `pruneGoldenLesson` 只在这里；AI、备份、文章包共用 |
| D老师小课堂：挖空 / 拼句 / 逆向默写判分 | `src/core/goldenDrill.ts` | 填空默认一个词一个空，并按 `keep up with → with → up with → keep up with` 细分轮次；随后追加「一个词 → 全部目标词 → 分句/整句」的复述轮（长句最后一轮只挖目标所在分句）；拼句仍按语言点块 |
| D老师小课堂：仿写考试 | `src/core/goldenExam.ts` + `src/reader/hooks/useGoldenExam.ts` | 完成 5/10 句后解锁；本地先出题，AI 可重出题并批改；题存 `GoldenLesson.exam`，成绩存 `WritingRecord.source='goldenExam'`；AI 结果必须过 `normalizeGoldenExam`（句子 id / 范句 / mustUse 校验） |
| D老师小课堂：每句仿写 / 批改 | `src/core/goldenExam.ts` + `src/reader/hooks/useGoldenImitation.ts` + `GoldenSentenceImitation.tsx` | 每句「小结」后先做一次当前句仿写，再进入下一句/逆向回顾；题面由当前句本地生成，不写 `GoldenLesson.exam`；成绩存 `WritingRecord.source='goldenSentence'`；整课考试与单句仿写共用同一套批改、解析、粘贴框和反馈展示 |
| D老师小课堂：AI 结果粘贴框开合 | `src/reader/hooks/useGoldenPasteBox.ts` + `GoldenPasteBox.tsx` | 本句仿写 / 语言点造句 / 错因订正 / 仿写考试共用：手动复制提示词才展开；AI 直连成功不展开；应用成功才清空并收起，失败保持展开和输入。新结果框接这个 hook，别在组件里各写一份 |
| D老师小课堂：内容 / 选句 | `src/reader/hooks/useGoldenLesson.ts` | 本地推导、候选、统计、`progressFor`、写回 `doc.golden`；不碰视图状态 |
| D老师小课堂：会话外壳 | `src/reader/hooks/useGoldenSession.ts` | `open/view/phase/index/recallIndex` + localStorage 恢复；只存“人走到哪了” |
| D老师小课堂：当前句与进度写入 | `src/reader/hooks/useGoldenCurrent.ts` | 当前句、目标、`drillKey`、当前记录、小结 / 重练；进度唯一入口仍是 `recordGolden` |
| D老师小课堂：练习状态机 | `src/reader/hooks/useGoldenFillAssemble.ts` | 细碎轮次、输入、判分与写回；换句 / 重练只走 `resetFillAssemble` |
| D老师小课堂：逆向回顾 | `src/reader/hooks/useGoldenRecall.ts` | 待回顾队列、默写输入、判分 / 看答案、逐句推进；判分一律按 `recallList[recallIndex]`，不用学习页的 `index` |
| D老师小课堂：组合根 | `src/reader/hooks/useGoldenDrill.ts` | 把选句、会话、当前句、填空拼句、回顾、热键装在一起；只做编排，不重写子状态机规则 |
| D老师小课堂：快捷键 | `src/reader/hooks/useGoldenHotkeys.ts` | Enter 主操作、Ctrl+Enter 默写提交、H/R/S/X/Q/E/Esc；输入框只放行提交键 |
| D老师小课堂：功能装配 | `src/reader/hooks/useGoldenFeature.ts` | 把 drill + bank + 去仿写 / 导出收成一个 `actions`，ReaderApp 不再自己拼回调 |
| D老师小课堂：会话位置 | `src/reader/hooks/goldenSession.ts` | `GoldenView` 枚举 + localStorage 解析；加视图时改这一处 |
| D老师小课堂：AI 提示词 / 解析 / 与本地合并 | `src/core/goldenAi.ts` | AI 只挑句/加注释，不写原句；目标必须逐字出现；AI 与本地目标取并集，本地语言点不被 AI 覆盖 |
| 仿写批改契约 v2 / 错因标签 | `src/core/writing.ts` + `src/core/writingErrorRules.ts` | 批改只认 `version: 2`；每条 issue 的 `rule` 来自闭集、`key` 是具体卡身份；旧记录用 `tools/backfill-writing-v2.mjs` 一次性回填；视图不许另写一套分类 |
| 写作闭环验收（目标 3 条 / fixed-remaining / 轮次） | `src/core/writingRevision.ts` | 第二稿起从上一稿 issues 选最多 3 条目标（must-fix 优先、再按影响排序）；普通仿写与奶牛工棚共用；提示词只要求 `checks`，`fixed` 必须逐字引用新稿；`remaining/unknown` 不许过关；最多 3 稿，没清完只能结束本文，不伪造过关。验收结果挂在当稿 `WritingFeedback.verification`，不新开表 / 路由 |
| 段落评分 rubric（5 维 1–3） | `src/core/writingRubric.ts` | 段落结构 / 衔接只放在整体评分里，不变成句子级 issue；任务像段落或文本够长才要求 AI 输出；缺项 / 越界整块丢弃，优先项取最低分（同分按维度顺序） |
| 错因趋势 / 推荐聚合 | `src/core/writingErrors.ts` | 本篇 / 全库、规则 / 类型 / 句子 / 推荐都从 v2 记录现算；同一记录同 key 去重；分数统一百分制 |
| 错因复习（Leitner） | `src/core/writingErrorProgress.ts` + `writingErrorReview.ts` | v11 `writing_error_progress` 为持久状态；答错 1 天、连对 3/7/14/30/60 天，连对 6 次移出队列；暂停/恢复也在这里 |
| 错因复习界面 / 状态写入 | `GoldenErrorReview.tsx` + `useGoldenFeature.ts` | 状态表由 `setWritingErrorProgress` 唯一写入；`answerEvents` 只做审计；长答案先看答案再自评，不逼整段输入 |
| 金句课「加入本课」语言点 | `GoldenLesson.extraPoints` + `core/goldenLangPoint.ts` | 只追加到语言点造句的可选项，**不写 `sentences[].targets`**（targets 参与 `goldenDrillKey`，改了会让进度失效）；同句同英文去重，改正文时随句子 prune |
| 金句课 → 仿写 | `src/reader/hooks/useWriting.ts` 的 `start({ model, mustUse })` | 总结页「去仿写」把本课目标带进 mustUse；不另写一套仿写提示词 |
| 全库金句本 / Markdown / Anki / A4 | `src/core/goldenBank.ts` | 只读摊平 `SavedArticle.golden` + `goldenDrills`；搜索/状态筛选/导出，不写库 |
| 正文划词 / 选区 | `src/reader/hooks/useSelection.ts` 组合 `useSelectionNavigate` / `useSelectionDrag` / `useSelectionBatchActions`；DOM 小工具在 `selectionDom.ts` | 组合根只连接；正文定位、拖选判词、加待选各自一个状态边界；字符区间 → 词下标在 `core/wordSelect.ts` |
| D老师小课堂：错因去练 | `src/reader/hooks/useGoldenStartSentence.ts` | 按 `sentenceId` 找当前 lesson 的 `ordered`；本篇未选题先写入 `selected` 再落到 `fill`；非本篇返回 false，界面必须 flash，不能静默无反应 |
| D老师小课堂整页面板 | `src/reader/panels/GoldenPanel.tsx` + `panels/golden/*` | 壳只做标题栏 + 视图路由；`plan/drill/recall/summary/bank/exam/errors/history` 都走 `/p/golden?gv=…`，详情再用稳定 `recordKey`；URL 变化只由路由 effect 回灌视图，用户切视图后由视图 effect 写回 URL（打开 push、回课程页 replace），两边不互相抢写 |
| D老师小课堂：错因复盘 / 历史详情 | `GoldenErrorsView.tsx` + `GoldenHistoryView.tsx` + `route.ts` | 从错因「去练」进 `fill`，不混用错因卡 SRS；历史详情用 `recordKey` query 定位，返回键回错因 |
| 错因复习：到期 / 随机 / 全部 + 回车 / 跳过练过 / AI 批改 | `GoldenErrorsView.tsx` + `GoldenErrorReview.tsx` + `ErrorFixAi.tsx` + `core/writingErrorProgress.ts` | 三种入口共用当前 scope / since 的 `allCards`：到期走 `dueCardsFromProgress`，随机 `randomWritingErrorCards`（最多 20 张），全部走 `reviewableWritingErrorCards`（不看 due，仍跳过 paused）；判完焦点落在结果块，Enter 走下一个；「练过的不练」按 `reviews/lastAt` 过滤，「对的不练」按 `lastCorrect/streak` 过滤（上次答错的仍保留）；AI 批改复用 `useGoldenImitation`，记录 `source='goldenError'`，不改变本地判定的 SRS，也不反哺错因趋势 |
| 金句课历史定位 / 悬浮摘要 | `src/reader/route.ts` + `WritingHoverCard.tsx` + `GoldenRecordDrawer.tsx` | `parseGoldenQuery` / `goldenPanelPath` 只做 URL 纯函数；历史行和错因行共用 `WritingHoverCard`；「看批改」抽屉复用 `GoldenFeedback`，「历史 ↗」走路由 |
| 复读：录音时长 / 电平阈值 / 说完静音判定 | `src/core/recording.ts` | 纯函数（`recordCapMs` / `voiceThreshold`）；别再往 hook 里塞魔数 |
| 复读：标准音 → 录音 → 回放 → 下一句 | `src/core/repeatCycle.ts` | 纯状态机；步骤一变由 effect 执行，别写一串互相调用的回调 |
| 复读：录音属于哪一句 / 改正文后还算不算 | `src/core/repeatTake.ts` + `adapters/repeatTakeRepo.ts` | key = 文章标识 + 句 id，另带 `sentenceText` 文本戳；改一句只失效那一句 |
| 顶栏按钮区多宽 | `src/core/toolbarWidth.ts` | 默认 `fit-content`（按钮多宽就多宽）+ 800 下限 + 视窗上限；档位 auto/窄/宽/铺满 存本机（`reader:toolbarWidth`），展示层只拿算好的 style |
| 顶栏按钮区分几行 | `src/core/toolbarRows.ts` | 四组控件（文章 / 视图 / 动作 / 统计）→ 4 / 3 / 2 行：从尾部并（统计最矮，跟动作并）。`ReaderToolbar` 只按 plan 铺行，不改顺序；合并行插 `.tb-sep` 竖线，档位存 `reader:toolbarRows` |
| 正文字号调节 | `src/core/fontSize.ts` | 12–32px、0.5px 步进（滑杆 / A− A+ 共用一份边界与格式化）；存 `reader:size`（px），旧四档 `sm/md/lg/xl` 兼容映射 16 / 18 / 20.5 / 23；`ReaderShell` 只注入 `--read`，不再用 `.size-*` class |
| 文章键（「同一篇」怎么认） | `src/core/docSignature.ts` 的 `articleKey` = `标识@正文签名` | 签名只由句子文本算（djb2，句间有分隔）。**凡按文章记东西，键里都要带它**：标识可能是书名 / 空标题 / 「未命名」。滚动进度 / 速读游标与本页清单 / 听写游标 / 听力题缓存**一律用 `articleKey`**，不许各自拼 |
| 文章阅读顺序 / 上一篇下一篇 | `src/core/articleOrder.ts` + `src/core/articleSequence.ts` | 已保存文章按「组名字母序、单篇最后、组内 createdAt 旧→新」固定排序，**不按 updatedAt 漂**；下拉与翻页共用同一条序列。最近打开另存 `src/core/recentArticles.ts` + `src/state/recentArticles.ts`，只在选择器顶部单独成组，不进目录顺序 |
| 目录分页：游标怎么编 / 哪本是哪本 | `src/core/articleMetaPaging.ts`（客户端）+ `server/articlePaging.ts`（服务端） | 两边各写一份、**不许互相 import**，口径由 `core/articleMetaPaging.contract.test.ts` 钉死（游标串逐字节一致）。排序键 = `COALESCE(createdAt, updatedAt)` → title → id，只管「翻页稳定」，**不改阅读顺序**（那是 `articleOrder` 的事）。`book` 三态：`undefined` = 全部、`''` = 单篇、有值 = 那一本，别用 `null`/`''` 混着当「全部」。**这个排序键同时被 `SCHEMA_V15` 的表达式索引 `idx_articles_catalog` 复刻了一份**（见下） |
| 目录查询的索引 | `server/sqliteSchema.ts` 的 `SCHEMA_V15` / `SCHEMA_V16` | `articles` 是一行装整份 payload 的宽表（实测 1,033 篇 / 25MB / 6306 页），**要拿任何非索引列都会回表扫全表**（实测 92ms，见 `docs/PERF-NOTES.md §24`）。所以有 `idx_articles_catalog(COALESCE(created_at, updated_at), title, id, book, source_key, created_at, updated_at)`。**改 `META_ORDER_KEY` 必须同步改这个索引**，表达式逐字不一致 SQLite 就认不出来、退回 temp b-tree 排序；**列也必须把查询要返回的全都带上**，少一列就从 `USING COVERING INDEX` 退回 `USING INDEX`（v15 漏了 `created_at`/`updated_at`，卡在 17.7ms，v16 才补齐到 0.11ms）。`server/sqliteStore.catalogIndex.test.ts` 用**查询计划**（不是毫秒数）盯住这件事 |
| 语言点投影的索引 | `server/sqliteSchema.ts` 的 `SCHEMA_V17` | `GET /articles/digest` 要按 `EXISTS (lang_points WHERE article_id = s.article_id AND sentence_id = s.id)` 筛句子。只按 `sentence_id` 建索引时 `EXISTS` 回来还得核对 `article_id`，是 `USING INDEX`（回表）—— 实测投影 120.6ms 里 40ms 在这一段。所以有 `idx_lang_points_article_sentence(article_id, sentence_id, ordinal, id, source, structure, grammar, at)`：**`article_id` 必须在首列**，末尾那几个列是给紧接的语言点查询免回表用的。`server/sqliteStore.digestIndex.test.ts` 同样只盯查询计划。词条那一段（14,407 行 / 46ms）**刻意没优化**，理由记在 `docs/STORAGE.md` 与 `TODO.md` |
| 目录标题搜索 | 服务端 `server/articlePaging.ts` 的 `parseQuery` / `likePattern` + SQL `title LIKE ? ESCAPE '\'`；客户端 `core/articleMetaPaging.ts` 的 `normalizeQuery` / `filterMetaByQuery` 只做离线兜底 | **搜索必须在服务端做**：目录分页后客户端只有当前几页，本地过滤会把「明明存在的标题」判成搜不到，而且不报错。`%` `_` `\` 必须转义成字面量，否则搜 `100%` 命中整库。分页游标要按「范围 + 搜索词」分开存（`useArticleBootstrap` 的 `catalogKey`），否则在搜索结果上点「加载更多」会拿搜索的游标去翻全量 |
| 目录 state 的局部更新（存/删/改名/导入后） | `src/core/savedList.ts` 的 `applySavedPatch` / `orderSavedArticles` | **写入一篇就只并那一篇**，不许再 `repo.list()` 回读整库（1,033 篇时保存一次要等全量）。`orderSavedArticles` 必须与 `repo.list()` 同序（`updatedAt` 倒序 → title → id），**不是** `articleOrder` 的目录顺序。`setSaved` 因此接受 updater：各 hook 的参数类型写 `SavedListUpdate`。整库级操作（备份导入）仍走全量刷新 |
| 阅读页滚动到哪 | `src/core/scrollProgress.ts`（比例口径、脏值兜底）+ `src/state/scrollPrefs.ts`（`articleKey` 存，内存优先） | 存比例不存像素：换字号/衬线/译文后还能回到同一段；`ReaderShell` 只拿 hook，不碰 localStorage（R3） |
| 精读面板滚动到哪 | `src/reader/hooks/usePanelScrollMemory.ts` | 去考试 / 速读再回来还停在原位；只存内存、按 `articleKey` 分开，卸载保存 / 挂载恢复，不挂 scroll 监听、不写 localStorage；最多记 20 篇（淘汰最久没用） |
| 速读「读到第几句」 | `src/core/speedRead.ts` 的 `speedCursorKey(articleKey)` | 只按标识存会串篇（空标题 / 同名 / 「未命名」共用一个标识）；读完最后一句退出即清零 |
| 装饰鱼放哪 / 多大 | `src/core/fishLayout.ts`（范围夹取、脏值兜底）+ `src/state/fishPrefs.ts`（按页面存/读） | 视图只管拖拽手势 |
| 需要读写存储/网络 | `src/core/ports.ts` 定义端口 → `src/adapters/*` 实现 | 内存兜底实现放同文件（隐私模式） |
| AI 结果落地（解析表格 → 写库 + 回执） | `src/core/aiApply.ts` + `src/reader/apply/*` | 六个表格型任务在 core；自动标词（要离线词典）在 `apply/autoVocab`，查词（要来源句）在 `apply/analysis`；`useApplyTaskResult` 只负责保住函数身份 |
| 考试「考哪些词 / 每词出几题」 | `src/core/quizPool.ts` + `src/core/quizHistory.ts` | 范围 × 题型 → 候选词与题量；下一轮只从「没答过」里抽：词级按 `itemId`、文章级按题目 id，新题不够只考剩下的，不拿旧题凑数；全考完后自动清空本轮记录、重新开一轮（不会卡死）。错题重练 / 包围战不过滤 |
| 考试再来一轮 / 本轮数量 | `src/reader/hooks/useQuizStarts.ts` | 每轮记 `lastRound`（来源 / 范围 / 题型 / 实际题数）；`restart(limit)` 完整复现上一轮、只换数量，文章测验不会掉成词级；结算页先选数量再开 |
| 拷打拼错 → 从头重学 → 回来继续 | `useQuizSession.ts` 的 `suspended` / `resumeFromRelearn` + `useStudyQuizListen.ts` 的 `onClosed` + `useRoutedFlows.ts` 的 flow→flow replace | 考试不关卷，只挂起（队列 / 指针 / 成绩留着）；挂起期间停表、注销考试快捷键、不结算；背单词点「结束」回调恢复；`SessionHost` 只画最上面一层；两个整页会话直接切换用 replace，别让返回键把已结束的会话再开一轮 |
| 拷打结算页的造句不被重练打断 | `useQuizCompletion.ts` 的 `sentenceRound` + `QuizPanel` 的 `sentenceDrill` | **记忆 / 词块拷打不自动「反复鞭打」**：结算页的造句才是落点，自动重练会把整轮造句闪掉；用户要重练就点按钮。手动重练后 `queue / results` 变成错题小轮，但造句仍用最初的整轮题目 + 结果（`sentenceResults` / `sentenceQuestions`），不会缩成一道 |
| 记忆 / 词块「先看一遍」 | `src/reader/hooks/useDrillWarmup.ts` | 预习状态、候选池、本轮题数都在这里；改数量按同一 track 重抽卡，看完才 `begin()`；结算「再来一轮」重新出预习卡，不直接开考 |
| 记忆 / 词块拷打结算造句 | `src/core/drillSentence.ts` + `panels/DrillSentenceStage.tsx` | **一条判分结果 = 一道独立造句题**：每个词 / 词块只用自己，不再把多个词硬塞进同一句；素材由 `drillSentencePoints` 从判分结果 + 本轮题目反推（每词条一个点、不截断，词块优先取本场实际考的那条，中文用法笔记不当 `mustUse`），`buildDrillSentenceItems` 逐点出题，`DrillSentenceStage` 用标签切换、每题各挂一份作答 / 批改状态；停在第几题与每题作答按「这一批题」（`drillSentenceId`，顺序无关）存本机草稿（校验/裁剪在 `core/drillSentenceDraft.ts`，读写 `reader/drillSentenceDraft.ts`，最多 8 轮），刷新回到原题、换一批才回第 1 题；批改 / 解析 / 粘贴 / 历史复用 `useGoldenImitation` + `GoldenSentenceImitation`，成绩存 `WritingRecord.source='drillSentence'`；`drill` 随考试快照落盘，刷新结算页还能接着写 |
| 各模块的本轮数量选择器 | `src/reader/panels/RoundSizeSelect.tsx` + `RoundStartPrompt.tsx` | 统一档位文案 / `0 = 全部` / 自定义单位；精读七种拷打（记忆 / 词块在预习页）、考试设置、结算「再来一轮」、听写、听力、背单词的新词配额 / 每组词数共用；各模块只负责状态和「开始」动作 |
| 精读七种拷打各自的每次题数 | `src/core/intensiveDrill.ts` | 七种入口（记忆 / 词块 / 英英释义 / 语法标记 / 语法·结构 / 听力 / 错题包围战）、档位 5/10/15/20/30、默认 10；坏数据逐项回默认。七种各存各的，统一在 `reader:drillLimits`，设置存取在 `hooks/useQuizSettings` |
| 精读面板的阶段 / 拷打入口 | `src/reader/hooks/useIntensiveActions.ts` + `panels/DrillLauncher.tsx` | 阶段→工具、拷打→题型两张表；记忆 / 词块直接进预习页（数量也在预习页选），其它入口由 `DrillLauncher` 先弹数量，确认后传给 `startDrill` / `startArticleDrill` / `startSiege` |
| D老师奶牛工棚（产出训练） | `src/core/production.ts` + `productionPrompts.ts` + `productionHistory.ts` + `hooks/useProductionSession.ts` + `hooks/useProductionPacks.ts` + `panels/ProductionPanel.tsx`（壳）+ `panels/ProductionSetupView.tsx` / `ProductionRunView.tsx` / `ProductionDoneView.tsx` | 三种模式：全脂（AI 随机定主题）/ 脱脂奶（用户定主题）/ 风味酸奶（粘贴中英对照，本机逐句拆、可手动对齐、支持英译中/整段连写）。全脂 / 脱脂奶都有「带本机词块」开关；带词块时从 `library.items` 抽目标块并做硬校验，支持翻译 / 挖空 / 词序三种题型、难度和 due/weak/recent/mistakes/theme 范围。作答/批改/重写仍写 `writingRecords`（`source='production'`）；目标块进度由 attempts 归并后落 `reader:productionProgress` / `production_progress`（v13，跨设备恢复；attempts 仍是事实源）。会话草稿在 `reader:productionDraft`（键 `productionDraftKey(articleId, mode)`，三种吃法各存一组、最多 9 组，随整库备份导出/导入），刷新可恢复，多标签页通过 BroadcastChannel / storage 同步（取较新）；开一组只清该组自己的草稿（`clearFor(mode)`），暂停的酸奶不会被全脂 / 脱脂奶启动时抹掉；选草料屏只在「暂停的正是当前吃法」时把主按钮变成「继续这一组（第 N 题）」，暂停的是别种吃法只提示「切过去继续」；批改除调 AI 外还可「复制批改提示词」手动粘回（`useProductionAttempt.manualGrade`，与 `GoldenSentenceImitation` 同一套 `GoldenPasteBox`）；历史/统计/导出在 `ProductionHistoryPanel`，用 `?ph=1` 做可刷新/可分享子视图，筛选和目标块详情写 `pm/pa/pt/ptk`（解析 / 构造只在 `route.ts` 的 `parseProductionQuery` / `productionPanelPath`，面板不直接碰 `useSearchParams`）；顶栏和今日计划区分到期/新目标/薄弱，`due` 单组最多 6 个并自动开始；产出 must-fix 错因经 `useProductionErrors` 进 `writing_error_progress`（新增或内容变化都更新）；第二稿起按上一稿选出的最多 3 条目标验收，`fixed` 才放行（`core/writingRevision.ts`，结果挂 `feedback_json.verification`）；批改后可「追问 D老师」；趋势/高频错因只看最近 1000 条；旧记录用 `useProductionLegacyMigration` 一次性补 `sessionId`，同时写 `reader:productionLegacyBackup` 和 `reader:productionLegacyReport`（选草料页显示归组明细）；目标块进度首次/结构变化全量回算、新增 attempts 只增量叠加，落表会清掉不在 payload 里的孤儿行；草稿保存只用较新 `at` 覆盖，旧标签页晚到的保存不会盖掉新草稿；答案和追问支持 Web Speech API 语音输入（不支持则隐藏按钮，只收最终识别结果）；「暂停」只置 `paused` 不关面板，回到选草料屏接着原题继续（`resume`）；风味酸奶的逐句对子存在会话里（`core/productionYogurt.ts` 的 `yogurtPairsOf` / `remapYogurtPrompts`），挤奶屏左侧常驻断句列表、可就地改断句并按同一句续做（`hooks/useProductionYogurtPairs.ts` + `panels/production/YogurtPairEditor.tsx` 两屏共用；挤奶屏编辑器在作答区下方，断句列表定高滚动、点条目直接跳到那一句，按原文存作答快照与「已交」标记所以跳回来不会丢半截答案（`hooks/useProductionJump.ts`）；选草料页主按钮吸底（`.production-setup-foot`，按 §三·六 的吸底写法，负 margin 抵消 `.production-body` 的内边距）；批改粘回框复用 `hooks/useGoldenPasteBox.ts` + `panels/golden/GoldenPasteBox.tsx`，应用成功才收起 |
| 考试判分落库 | `src/reader/quiz/createQuizCheck.ts` | 对/错 → SRS、错题本、活动、答题事件、朗读、自动切题；无 React 状态，主 hook 传当前快照 |
| 出题素材（答案归一化 / 挖空 / 干扰项 / 语法标记 / 洗牌） | `src/core/quizParts.ts` | 从 `quiz.ts` 抽出；题型枚举、`makeQuestion`、判分仍在 `quiz.ts`，公开 import 不变 |
| 服务端跑批（起跑 + 轮询 + 取消） | `src/adapters/aiRun.ts` | 有界（40 分钟超时 / 连续 20 次失联）+ 可取消；runId 由客户端生成并随启动请求发过去，服务端**先占位再读 body**，所以启动响应还没回来时点取消也能停；取消先 `POST /api/ai/cancel` 停服务端，再打断本地轮询；hooks 里别自己 `fetch('/api/ai/run')` |
| 有状态的交互流程 | `src/reader/hooks/use*.ts` | 一个 hook 一件事；**同一份状态只允许一个写入方**；新 hook 目标 ≤ 200 行、300 行提醒、硬线 500 行（`check_hook_size`） |
| URL ↔ 文章导航 | `src/reader/hooks/useReaderRouting.ts`（`useReaderArticleIdentity` / `useReaderPanelRouting`）+ `useReaderArticleNavigation.ts`（路由 / workspace） | ReaderApp 不自己拼 `b:` / `s:` 前缀，也不自己实现「返回就关文章」 |
| 阅读页语音栈 | `src/reader/hooks/useReaderSpeech.ts` | 引擎探测 / 音色 / 朗读 / 整篇预生成一起收口，组合根只拿结果 |
| 离线 TTS 引擎（Kokoro / Piper） | `tools/tts-local.mjs`（模型/推理）+ `tools/kokoro-dml.mjs`（DirectML 图改写）+ `tools/tts-core.mjs`（音色白名单/降级/缓存） | Kokoro 走 ONNX Runtime（`kokoro-js`，int8 模型 92MB 放 `<repo>/.kokoro/model`，gitignore），Piper 保留；降级链 **Edge → Kokoro → Piper → 浏览器**。Windows 默认尝试 DirectML（官方图里 group=512/1090 的 ConvTranspose 不兼容，改写为等价基础算子；另给 STFT 相位支路做稳定补丁——近零虚部的象限判断加微偏置、近静音频点相位归零，避免 DML 浮点微差触发 ±π 跳变出金属声；改写结果缓存到 `.kokoro/dml-model`，失败/无 GPU 自动回退 CPU；`KOKORO_DEVICE=cpu` 强制 CPU；Kokoro 服务端缓存 key 带 `LOCAL_TTS_CACHE_VERSION`、前端音频 URL 带 `rev`，补丁/模型升级后旧缓存自动失效），服务启动后由 `appServer.ts` 后台 `warmKokoro()` 预热模型与内核。模型/推理只在服务端脚本、别打进前端；`local:kokoro-*` / `local:piper-*` 白名单在 `tts-local.mjs` 常量里，`tts-core.mjs` 的 `LOCAL_VOICE_MAP` 跟着生成；失败按引擎分别冷却 60s，`/api/tts/engines` 的 `local.reason` 汇总两引擎状态 |
| 阅读页全局键盘 | `src/reader/hooks/useReaderHotkeys.ts` + `useHotkeys.ts` | W / 1 / A / D / R 的启用条件只在这里；R 读选中句（再按停止、再按从头读，复用工具栏「读本句」的 speak）；禁止再直接 `window.addEventListener('keydown')` |
| 正文 / 工具栏可见性 | `src/core/readerView.ts` 的 `readerViewFlags()` | 考试、金句、速读、背词、浏览……统一算 `examActive / readingView`，视图不自己拼布尔 |
| 面板 / 列表 / 对话框 | `src/reader/panels/*.tsx` | 不准塞领域判断；判断回 core |
| 词库自动补全（例句/收藏…） | 加进 `src/core/libraryAutoFill.ts` | **不许再写第二个 effect 去读写词库**（见下） |
| 背单词的「加练 / 重练忘记的」出场次数 | `src/core/vocab/extra.ts` | 评「忘记了」就追加到队尾，**不封顶**，直到评「认识 / 模糊」；模糊即收尾、不再追加；「重练忘记的」每轮只发起一次。hook 只调 `planExtra` / `planRetryForgot`，不改评分 |
| 背单词计时（单卡 / 本轮总时长） | `src/reader/hooks/useStudyTimers.ts` | 归零只看换卡 / 换轮；`paused`（卡内编辑）只停表不归零，停表前把未落盘秒数补记 |
| 单词「学过没有 / 要不要复习」 | `src/core/vocab/review.ts` 的 `isFresh` / `hasReviewHistory` / `isRelearning` | 别再看 `repetitions === 0`：答错后它也会归零；新词 = 从未排期（interval 0 + due null + 非重学） |
| 拼写判错 → 判为「不认识」 | `src/core/vocab/spelling.ts`（`spellingMatches` / `markSpellingMiss`） | 一次判定：SRS again + `relearn + 1` + 「不认识」标签；会话负责重排与锁导航，视图不算规则 |
| 背单词「学习新词」这一步怎么判 | `src/core/vocab/learnStep.ts` | 看答案 / 选错 = 不认识（again），首次选对 = 模糊（hard，防蒙对），第二次起 = 认识（good）；词库不足 4 个释义时 `fallback` 退回普通卡。停留时长 `LEARN_REVEAL_HOLD_MS`（可打断）。选对次数记在 `ReviewState.meaningPasses`（跨轮持久，判不认识归零） |
| 背单词「选中文释义」的四个选项 | `src/core/vocab/meaningOptions.ts` | 正确 + 3 干扰项，卡 id 做种子的稳定哈希定序；`correctOptionIndex` 供「揭示答案时给正确项上浅绿」用。视图与会话共用这一份，不许各算一套 |
| 背单词「复习单词」三键 | `src/core/vocab/reviewStep.ts` | 看见单词就能判，不用先翻面：认识 → 立刻写 good、摊卡显示释义并停留 `REVIEW_GOOD_HOLD_MS`（默认 800ms，可按空格提前），到点自动换下一张；模糊 → **先不落库**、摊卡等「下一词」（hard）/「记错了」（again）；忘记 → 立刻 again 并停卡。模糊先不写库是为了「一次决定一次落库」——先 hard 再 again 会在统计里算两次、还把刚加的 repetitions 又清零 |
| 背单词的键盘映射 | `src/reader/hooks/useStudyHotkeys.ts` | 面板上每个按钮都标了对应键：空格/回车 = 主操作（看答案 → 继续 → 下一词；复习模式 = 看一眼释义）、H = 看答案、1/2/3 = 认识/模糊/忘记了、U = 不认识、M = 记错了、R = 朗读、Q/E = 上一个/下一个、Esc = 结束。「看答案」用 H 而非 A：释义题的 A/D 是左右切换选项 |
| 背单词「组末拼写测试」（学习模式） | `src/reader/hooks/useStudySpellingRound.ts` + `src/core/vocab/review.ts` 的 `groupEndOf` | 学了多少拼多少（本组全部，不封顶）。`groupEndOf(index, total, size)` 按队列位置切组，size≤0 或 ≥total = 整轮一组；每组大小存 `reader:studyGroupSize`（0 = 跟随范围）。拼错判「不认识」并落库，显示英文原文要求照着重打（输入为空才显示原文），重打不改判定；全拼完主 hook 才把 index 推到组末。正面拼错的卡面状态机在 `hooks/useStudySpellGate.ts`——拆出去的 hook 只管界面状态，落库仍只有主 hook 一个写入方 |
| 序列进度（第几个 / 共几个 / 还剩几个） | `src/core/vocab/progress.ts` 的 `roundProgress` | 组末拼写与「重学 / 重练」队列共用：position 从 1 起、越界夹到总数、remaining 不含当前词。视图只套结果，不各自 `Math.min` / `Math.max` |
| 「本轮有几个词在重学 / 还剩几个」 | `src/core/vocab/studyView.ts` 的 `relearnProgress(queue, index, items)` | **每次渲染按词库最新状态重算**（用户 2026-12-01 要求动态）：`relearn` 是 SRS 中间态（答对两次才退出），冻结的数字会变成谎言。三条口径固定在这里——① 用**词库最新状态**不用队列快照（判过的词 `relearn` 已变）；② **按 id 去重**（加练会让同一个词在队列里出现多次）；③ `remaining` **不含当前卡**。**不做进度条**：实时口径下已退出重学的词直接从分母消失，`total - remaining` 不是「做完了几个」，拿它画条会说谎。有真分母的是 `retrying` 整轮队列，用 `StudyRetryProgress` |

## 三、两条硬约定（都是踩过坑换来的）

### 1) 词库的「自动补全」只有一个写入口

`core/libraryAutoFill.ts` 是纯函数：输入词库 + 素材 → 输出下一个词库。
`ReaderApp` 里只有一个 effect 调它、只写一次。

**为什么**（踩坑 #1）：以前「离线例句补全」和「语言点收藏」是两个 effect，各自
`读 library → 算 → 写 library`。两个 effect 在同一个渲染里从**同一份快照**出发，
后写的覆盖先写的；再叠加「基于旧快照重算」，就变成你加我删、词库数量在
7694/7696 之间来回跳。现在：**写入方唯一 + 纯计划 + 幂等**，这类 bug 从结构上消失。
新增自动补全时，往 `autoFillLibrary` 里加一格，不要在 React 里再写一个 effect。

### 2) 谁是「事实来源」谁负责算

- 词条类型：`core/entryKind.ts`（`KIND_LABEL` / `KIND_ORDER`）。
- 按篇收录 / 编号 / 语境释义：`core/articleVocab.ts`（`ArticleVocabEntry` 唯一 SSOT）、
  `core/articleNums.ts`、`core/articleMeaning.ts`。视图里不许再过一遍「正文 ∩ 词库」。
- 句子原文共享：`core/vocab/sentenceTexts.ts`（落盘 `compact`、读出 `hydrate`；同一句只存一份）。
- 打印范围/内容/分组：`core/printPlan.ts`（同时是文案来源 `PRINT_*_LABEL`）。
- 日期：`core/activity.ts`。
- 语言点的键与签名：`core/langPoints.ts`。
- 回译的提示词 / 批改解析 / 原句接近度：`core/backTranslate.ts`（原句是参考，不是唯一答案）。
- 易混项来源：`core/vocabConfusables.ts`（`ai` / `dict`；旧数据没有来源就不标，不按内容猜）。
- 词条核心字段来源/锁定：`core/vocabFields.ts`（音标 / 词性 / 中文释义 / 英英释义；
  `ai` / `dict` / `manual`；手动改过的字段才锁，旧数据仍按 `edited` / `mastered` 整条锁）。
- 背单词「标过不认识 → 复习/加练先选中文释义」：`core/vocab/review.ts`
  （`needsMeaningCheck` + `canQuizMeaning`）；视图只根据结果渲染，不再自己判断。
- 背单词「加练 / 重练」的出场账本：`core/vocab/extra.ts`（`planExtra` / `planRetryForgot`）；
  评「忘记了」就重排到队尾，**不设次数上限**（练到用户自己评认识/模糊为止）；「模糊」是收尾条件，
  不再追加；「重练忘记的」每轮只发起一次。复习侧靠 `ReviewState.relearn` 把它排进下次复习队列最前，
  hook 不许再自己数出场次数。
- 背单词计时：`hooks/useStudyTimers`（`paused` 暂停、每 15s 落盘）；卡内编辑的时间不算学习时长。
- 序列进度（第几个 / 还剩几个）：`core/vocab/progress.ts` 的 `roundProgress`；
  组末拼写、重学 / 重练队列共用一份，视图不各写 `Math.min(index + 1, total)`。
- 「本轮有几个词在重学 / 还剩几个」：`core/vocab/studyView.ts` 的 `relearnProgress`，
  **每次渲染实时算**（用词库最新状态、按 id 去重、remaining 不含当前卡）；
  只在普通复习队列显示一句说明，**不做进度条**（理由见 §二 SSOT 表那一行）。
- 复习状态分类：`core/vocab/review.ts` 的 `isFresh` / `hasReviewHistory` / `isRelearning`；
  `ReviewState.relearn` 是进入重学的唯一标记（again 时 +1，连续两次答对才清零）。
  **不要用 `repetitions === 0` 判新词**：答错会把它归零，那样「记住过又忘」的词会掉回新词、
  从复习队列消失，还重复占每日新词配额。
- 拼写判错：`core/vocab/spelling.ts`。`spellingMatches` 只忽略大小写/空白，不做词形兜底；
  `markSpellingMiss` 写 again + `relearn` + 「不认识」。会话（背单词 / 考试）判定后必须锁住
  「再输一次 / 下一题 / 退出」，确认后才允许继续；重排由 `useStudySpelling.applySpellingMiss` 做。
- 选「忘记了」= 确实忘了：直接按 again 落库（repetitions 归零、进入重学），**不再弹二次确认**。
  用户点忘记已是明确表态，多一步「确实忘了 / 其实记得」是冗余（2026-10-24 移除）。
- 超时「强制锤炼」该不该出现 + 为什么出现：`core/vocab/drill.ts` 的 `drillReason`
  （`shouldDrill` = `drillReason !== null`）。锤炼是**评分门禁**（先做题才允许评分），
  所以「已经判完、停在卡上等下一词」（`parked`：学习判完 / 复习已判 /
  模糊待定）、学习模式四选项那一关、拼错判定页，一律不触发。
  来路只有两条，界面必须分开写（`DrillBoard` 的 `reason`）：
  `timeout` → 「⏱ 超时锤炼」（这张卡停太久）、`relearn` → 「♻️ 重学补考」
  （忘过 / 标过不认识的词，评分前补一道题）；两条同时成立时报 `timeout`。
  题是同一套，但用户在看的是「我为什么又被拦下了」，标题混用会被当成 bug。
  踩过的坑：学习模式选错释义 → 判 again → 这个词立刻成了 `isRelearning`，
  点「继续（看单词卡）」的同一帧就命中「重学卡摊开释义 → 锤炼」分支，
  单词卡一帧都没露就被锤炼接管；复习模式按「忘记了」同样。**判完的卡不需要再门禁一次**。
  第二个坑（2026-10-22）：重学卡的「摊开过释义」一旦为真就一直为真，过完面板会**原地重开**，
  用户写完搭配也退不出去。所以「本卡本轮已锤炼完」由 `cleared` 统一兜，两条触发各自不用再记。
  第三个坑（2026-10-24，用户报「一个新单词点『显示释义』就直接进锤炼」）：旧规则把
  「重学卡摊开释义」(relearnRevealed) 直接当成锤炼触发条件。摊开释义是**被动查看**
  （用户只想知道这词什么意思），锤炼是**主动考核**（拼写 + 选义 + 搭配）。混在一起的后果：
  点一下「显示释义」整页就被锤炼接管，**释义一帧都没露**；而且 relearn 标记来源极隐蔽
  （按一次 U「不认识」或 3「忘记了」就永久写上），用户压根不记得这词被标过，
  于是表现为「莫名其妙就进锤炼」。**摊开 = 给他看；评分 = 才拦他做一道题**：
  规则改成 relearnScoring（重学卡 + 此刻正要评分），会话层用 pendingScore 把那次评分
  **押后**——点「认识」先进锤炼板，过了自动按他点的分落库，不用再点一次。
  连带修：复习模式重学卡的三键以前被 ready: !relearning 堵死（点「认识」根本不落库，
  只能跳过），现在 relearning 不再挡 ready，改由上面的「押后 → 锤炼」接管评分。
- 锤炼的步骤顺序：`panels/StudyDrill.tsx` 的 `buildSteps`。拼写 → 选词义 → 写搭配
  （有哪步数据才出哪步）。2026-10-24 曾插过一步「看卡（继续写搭配）」，当天删掉：
  它不判对错、不产生状态，只多一次点击。写搭配那一步也**只留输入框**（2026-10-24 用户要求）：
  不再显示单词 / 释义 / 提示语，选完释义直接写，靠回忆出搭配。
  锤炼做完回单词卡的那个展示在 `useStudyCardUi.clearDrill` 之后，不在这里。

### 2.4.1) 词形只做屈折还原，派生词是另一个词

- `core/vocab/word.ts` 的 `canRewriteTo(from, to)` 是**改词条 word/lemma/id 的唯一闸门**：
  只放行屈折（-s/-es/-ies/-ed/-d/-ing/-n/-en、双写尾辅音、去 e、y→ies、-ses→-sis、不规则表），
  加/去**派生**词缀（un-/in-/dis-/non-… 前缀，-ly/-ness/-tion/-er/-al… 后缀）一律拒绝。
- 为什么：`-ing/-ed 辨析`（`applyPosAnalysis`）与「原形校正」（`applyLemmaMap`）都会拿 AI 给的「原形」
  改词条 `word`。改名**只动 word/lemma/id，不动释义/用法/例句**，AI 又常把
  `unchallenged` 的「原形」写成 `challenge` —— 于是 `challenge` 卡上挂着
  `a. 未引起争论的`，词性和释义全错位（2026-10-22 用户报的四个词）。
  拒绝的代价只是「词形没被规整」，误改的代价是整张卡张冠李戴，所以宁严不宽。
  `applyLemmaMap` 本身是哑映射（离线词典的词形表也要用它），**过滤放在 `core/aiApply` 的 AI 边界**。
- 同一类问题的另一半：**词性与释义必须同源**。词典（ECDICT / M-W）给的是词头**首义**的词性，
  AI 查词给的是**语境义**。所以 `applyWordAnalysis` 在释义被换掉时让词性跟着换（AI 没给就清空），
  `dictEnrich` 只在同批补释义时才补词性，`ecdict.glossForPos` 按词性挑释义行。
  卡内编辑只提交**改过的**字段（`editItem` 会把传入的每个字段标 `manual`，全传＝整条锁死）。
- **词典给的词性只是占位，AI 看过语境就由 AI 定**。`fieldSources.partOfSpeech === 'dict'` 表示
  这个词性是词头首义、不是语境义，此时 AI 重查只要给了词性就覆盖它——**哪怕释义一字未变**
  （`rival` 真实病例：义项早就是「与……匹敌」，但 dict 的 `n.` 一直压着，因为旧逻辑
  「释义没变就不动词性」，重查多少次都改不回来）。反过来，释义换了而 AI 没给词性时**宁可清空**，
  不允许「旧词性 + 新释义」凑一对。  查词提示词里把这条写死：词性按上下文用法定，
  词性/中文含义/搭配/例句/英文释义**五样同属一个义项**。
- **这条不变量由 `core/vocab/sense.ts` 守，不靠各写入方自觉**：
  - `reconcileSense(item)`：释义自带词性标记（`n. 誓约` / `vt. 引起`）时词性跟它走，用户手填的不动；
    `applyWordAnalysis` / `enrichWithDict` / 词库自动补全出门前都过一遍；
  - `useApplyTaskResult` 的回填：**AI 给了释义却没给词性时，词性留空**，绝不拿词典词头首义顶上；
  - `tool/check_vocab_sense.mjs`（在 `npm run gates` 里）把两类硬矛盾判为失败：
    ① 词性与释义首标打架、② 单词条目的 word 被污染（`term ... ...`）；
    「词典占位词性 + AI 语境释义」只告警（可能对，也可能像 `rival` 那样错），需要重查确认。
  - 词组 / 用法笔记（`kind` 非空或 word 带空格）不参与这套判断——它们没有「词性」这回事。
- 存量数据用 `tool/audit-vocab.mjs` 体检（A 词形被改成派生词 / B 词性与释义首标打架 /
  C 英英是动词义却标名形）；`--fix` 走和线上一样的 `openStore → saveVocab` 事务路径。

视图里**不许**再出现这些规则的第二份实现（门禁 R5/R6 会拦）。

### 2.5) 每篇生词独立：全局一条，按篇一层

- `VocabItem`（`library.items`）仍是**复习 / 词义主数据**：一个 lemma 一条，背单词只背一次。
- `ArticleVocabEntry`（`library.articleEntries`）记**这一篇收了哪些词**：`articleId + lemma + origin +
  via + addedAt + 语境释义 + printedAt`。本篇列表、编号、正文高亮、按篇打印都只读这一层。
- **新文章不继承总词库**：不许再用「正文里出现过 + 词库里有」判断本篇归属；只有自动标词 / 手动加入
  / 语言点自动收藏会写条目。词组 / 习语 / 用法也收进本篇（侧栏语言点页签），但 `articleNums` 只给单词编号。
- 编号 = 本篇条目数组的下标 + 1（加入顺序），删除后自然重排；自动 / 手动共用同一套编号。
- `origin` 只保留粗粒度 `auto / manual`（打印、老逻辑用）；**细分来源看 `via`**（`ai / dict / manual /
  language / auto / batch / legacy`）。合法值与守卫只在 `core/vocabVia.ts`，UI 显示时优先 `via`、
  没有才退回 `origin`；旧数据无法还原具体来源时用 `batch / legacy`，**不按时间反推**，也不许猜成「手动」。
- 打印是「按篇行」：`core/printPlan.ts` 产出 `PrintRow { item, articleId, number, meaning }`，
  同一词在不同篇各有一行、各用本篇编号，不再按 lemma 跨篇去重。
- 本篇语境释义来源：`ArticleVocabEntry.meaningSource` 由 `core/articleMeaning.ts` 的
  `resolveArticleMeaning` 解析，列表标签统一走 `meaningSourceLabel`；没有条目释义时不为它标来源，
  也不拿词条 `fieldSources.meaning` 冒充本篇来源。
- 已保存文章来源：`SavedArticle.origin`（原文库 / 粘贴 / EPUB / 文件）只在入库边界写，
  合法值与标签在 `core/articleOrigin.ts`；旧文章没有 `origin` 就保持未知，不按 `sourceKey` 反推。

### 2.6) AI 跑批：一次点击排完、回执说真话、闭卷先学

「一键跑批」是把几十个 AI 小任务串起来补数据。它的坑不在调用，而在**看起来没反应**：

1. **待办要一次排完，不许 `slice`**。`pickExamples` / `pickPhrases` / `pickMarks` /
   `pickContextLookup` 以前都是 `.slice(0, 30)`：缺口 90 个，点一次只补 30 个，
   而且被 slice 掉的词下次仍排在队首 —— 用户看到的就是「点十次还在补同一批」。
   现在它们返回**全量**，`exampleChunks` / `phraseChunks` / `markChunks` / `contextChunks`
   负责按 30 个切块，`buildAiJobs` 每块一条任务；`countAiJobs` 必须用同一组 chunk 函数计数。
2. **「查过」不等于「查到了」**。`pickNeedInfo` 原来只认 `status === 'unqueried'`，
   于是模型漏掉的词永远停在空卡状态，面板上「有释义 308/497」怎么点都不动。
   现在：**没有释义的都要补**（手填过的除外），只差音标的才看 `status`（避免半成品无限重试）。
3. **回执要数实际写入**。`applyExample` / `applyPhrase` 以前拿 `rows.length` 说
   「已加入 N 个词的例句」—— 词形对不上时一行都没写进去，照样报成功。现在数**引用变了的词条**，
   并把对不上的词点名。同理 `useAiPack` 收尾按「成功 / 失败」如实说，不再一律「完成」。
4. **「本轮都跑过了」要问一句**。`pending` 为空时再点就是原样重跑一遍（重新花钱调 AI），
   先 `confirm` 说明「数据没变化多半是模型没返回」；一轮里一条都没应用成功就提前 `break`，
   别让 `settle()` 白等 3 秒。
5. **进度按「问过」算，覆盖率另算**。词块阶段用 `chunksAsked`（`phrases` 字段存在，空数组也算）
   算进度；`withChunks` 只用于产出看板的「词块覆盖」。否则 AI 明确回「无搭配」的词会
   把这一阶段永远卡在 99%，`精通` 等级锁死。
6. **闭卷回忆要先学一遍**。记忆拷打 / 词块拷打是回忆题，直接开考等于让用户猜，猜错还会被当成
   「没记住」写进 SRS 和错题本。`useQuizSession.startDrill(kinds, scope, { warmup, limit })` 先出一道
   `DrillWarmup` 预习卡（词 + 释义 + 词块），点「开始拷打」才 `begin()`；**本轮题数就在预习页选**，
   改数量会按同一候选池重新抽卡（`setWarmupLimit`），确认后把最终题目入队。
   卡片内容由**题目反推**（`core/quizWarmup` 的 `buildWarmupCards`），不另写一套「考哪些词」的筛选。
   记忆 / 词块的结算页点「再来一轮」也回到这张预习卡，而不是直接开考或在结算页另弹数量。
   英英释义 / 语法标记 / 听力这些不涉及「没见过」的题型不加预习，仍在入口处选数量。
7. **三条路各自一个 hook**（2026-10-28）。`useAiPack` 原来 471 行，同时管文件、剪贴板、轮询和队列；
   现在只剩 187 行共享编排：
   - `useAiAgentPack`（98 行）：导出 / 导入 `ai-jobs-*.json`；
   - `useAiWebPack`（146 行）：网页版分批复制、粘回、缺项重试、重置进度；
   - `useAiLocalBatch`（210 行）：服务端直连、自动串联多轮、取消、跳过。
   共享状态（`doneIds` / `autoVocabDone`）留在 `useAiPack` 一处，三个路径 hook 只拿注入的
   `applyResults` / `setDoneIds`，不各自再写一份进度库。原来的 `useAiPack.test.tsx` 继续当
   组合层集成测试，覆盖三条路径的接线。

## 三·五、数据安全（事故之后立的规矩）
用户的词库是**唯一资产**，任何重构都不许让它的丢法变多。四条铁律：

1. **单写入口**：词库只由 `hooks/useVocabLibrary.persist` 写；增删动作统一走
   `hooks/useVocabEdits`（只经 `persist`，且以 `libraryRef` 为基准避免连续写互相覆盖）；
   自动补全只由 `core/libraryAutoFill` 这一个 effect 写。新需求加「自动补全」→ 往计划函数里加一格。
2. **读成功才写**：加载态三态（pending/ok/failed）；failed 时 persist 直接拒绝并提示先导备份。
3. **覆盖前留快照**：整库覆盖（导入/备份/迁移/冲突兜底）追加一版历史，常规增量保存按
   10 分钟节流留快照（最近 5 版 + 历史最大的一版永久保留，SQLite 侧 gzip 存；连续评分
   不再每次双写 26MB）。**界面没有一键退版**（「恢复上一版词库」已下线）；
   误清/误导入靠「导入备份」或按需从 `/api/store/vocab/snapshots` / `data/backups/` 手工救。
4. **写入要带版本号**：前端在内存里仍持有**整份**词库，但常规评分/编辑优先走增量
   `PATCH /vocab/delta`（`baseUpdatedAt: <读到的 updatedAt>` + 变化条目），导入/备份/迁移/
   顺序变化/冲突兜底才走整库 `PUT /vocab`（`X-Vocab-Base: <updatedAt>`）。服务端对不上都返回 409。
   409 不能盲写、也不能只把改动留在内存：先 GET 服务端最新版，按 lemma / 按篇条目合并（含墓碑）
   后带新 base **重试一次**（整库 PUT）；仍冲突才进入只读，并把本页这一版写本地置脏（增量失败时
   追加本地 op log + 清 revision），刷新后还能合并回来。**不带版本头 = 强制覆盖**，
   只留给迁移脚本和 `tool/*.mjs`。详见下面「整份覆盖 / 增量的代价」。
5. **同一份事实存多处**：词条 ← SQLite(`data/xueba.db`) / IndexedDB 镜像 / 文章 `Sentence.vocab` /
   待选清单(localStorage) / 错题本 / 「导出全部」JSON；语言点 ← 文章 `SentenceLanguage` / 词库里的语言点条目。
   → 坏了就靠「导入备份」＋ 历史快照 / `data/backups/`；写入侧永远走上面四条。

> 新增「用户资产」时先问：**它有第二份吗？** 没有就先补上第二份，再谈别的。
>
> D老师小课堂是“内容 / 进度”分开的样板：AI 生成的金句课存 `SavedArticle.golden`
>（随文章备份、文章包、SQLite/IndexedDB 走）；每句首次对错 / 是否掌握存
> `LearningData.goldenDrills`（SQLite `golden_drill_records` + localStorage + 备份 + 文章包）。
> 重新生成 AI 只换内容，**不删除**进度；导入旧备份没有这两个字段时保留现有数据。

### 整份覆盖 / 增量的代价（2026-10-22 两次事故的结构原因）

前端在内存里持有整份词库；2026-12-25 起常规保存改为 `PATCH /vocab/delta`，只发变化条目，
但底层语义仍是「基于服务端版本的乐观写」：

- **版本号**：`updatedAt` 严格单调递增（同毫秒连存会自增 1ms，否则旧客户端能蒙混过关），
  整库 PUT 用 `X-Vocab-Base`、delta 用 `baseUpdatedAt` 当乐观锁令牌；409 时先合并服务端最新版
  并整库重试一次，仍冲突才停写 + 本地置脏，**不允许**在没合并的情况下拿新版本号把旧词库写上去。
- **不适合增量的场景**：条目顺序变化、可选区块 presence 变化、未知顶层字段、重复/空 key、
  一次改动过大（阈值见 `core/vocab/delta.ts`）或编辑批量导入，直接回退整库 PUT，
  不要硬拆 delta 让两端口径分叉。

### 存储：SQLite 主存，IndexedDB 只做兜底

词库 / 已保存文章默认走本地服务的 SQLite（`data/xueba.db`，Node 自带 `node:sqlite`）；
服务没起、静态部署、Node < 22.5 时自动回退 IndexedDB。详细取舍、schema、迁移和导出见
[`docs/STORAGE.md`](STORAGE.md)。改数据层时：

- 先改 `src/core/ports.ts` 的端口，再改 `src/adapters/*` 的 HybridRepo，**不要**在视图里直接 `fetch('/api/store')`；
- 服务端只暴露固定路由（`server/storeApi.ts`），不加任意 SQL 接口；
- SQLite 内部分两层：词库（v18 起）以 `vocab_items` / `vocab_article_entries` /
  `vocab_sentence_texts` / `vocab_tombstones` + `vocab_meta` 为事实来源（旧 `vocab` 单行只作
  v17 迁移来源），文章仍是 `articles.payload` JSON；`words` / `article_sentences` /
  `lang_points` 等是**同一事务里重建的派生表**；
  不要绕过 `saveVocab` / `saveVocabDelta` / `saveArticle` 直接写主表或派生表；
- schema 变更走 `PRAGMA user_version` 迁移；新表/新列要留旧库升级测试；
- 用户资产写入必须同时考虑 IndexedDB 兜底和「导出全部」；
- 上帝文件门禁扫描 `src/`、`tools/`、`server/`：新文件 >800 行直接失败，拆出去再写。

**磁盘是跟着写放大走的**（一天一次全量保存就能吃掉几百 MB）：

| 东西 | 策略 | 为什么 |
| --- | --- | --- |
| `vocab_snapshots` | 最近 5 版，**gzip 存 BLOB** | 整库 payload 16MB，明文 6 版就是 96MB；压完 ~2MB；delta 自动快照按 10 分钟节流，整库 PUT / 迁移强制留一版 |
| 词库主存（v18） | `vocab_items` 等按 item 行存 `payload` TEXT + `vocab_meta` | 单条评分只 UPDATE 一行 + 单条 `words` 投影，不整库 parse/stringify/gzip；旧 `vocab` 单行只用于迁移 |
| `words` 投影 | 增量/整库同一事务更新 | 查询用；不要和主表分开写 |
| `data/backups/` | 每日一份 `VACUUM INTO`，留 5 天 | 防整库文件被删坏；一天 ~60-90MB |
| `-wal` | 每次保存后 `wal_checkpoint(PASSIVE)`，启动与 `close()` 时 `TRUNCATE` | 一次保存写 16MB，PASSIVE 只「并」不「缩」，不主动截断会一直占几十 MB |
| 空闲页 | 启动时 `freelist/total ≥ 15%` 才 `VACUUM` | 删过快照/文章后文件不会自己缩；但别每次启动都全量重写 |

> 数字来自实测：这套策略把 `data/xueba.db` 从 226MB 收到 51MB、`-wal` 从 55MB 收到 0。

## 三·六、吸顶 / 吸底（**按需**使用，不是全局默认）

工具条跟着内容滚跑掉是这一版被提得最多的问题（速读顶栏、速读「读本句/下一句/退出」、
D老师小课堂的顶部区（阶段按钮 + 当前句/预览文本）、语言点的「语言点（N）+ 条目列表」、保存/取消）。**但吸顶吸底是一种取舍，不是所有界面都该加**：
它拿可视高度换「随时够得着」，加错了就是白白吃掉正文、还多两层边框。

### 什么时候值得吸

- 滚走以后**找不到上下文或操作**：翻页/切句、保存/取消/加入、当前页签或当前条目列表；
- 内容**明显超过一屏**，且用户会在中途反复用那条工具；
- 条本身**矮**（一行按钮 / 一条标题），吸住后仍给正文留足高度。

### 什么时候别吸（默认不吸）

- **一屏放得下**的弹窗、短面板、设置页 —— 吸了只是多两条边框线，用户根本滚不到需要它的位置；
- **侧栏里的窄条**（如背单词的左工具条 `.study-side`）：栏本来就窄，吸住直接压掉可读高度；
- **正文、表单、卡片、列表主体**：这些是「在读/在填」的内容，不该被钉住（也见下面第 6 条）；
- **窄屏 / 手机**：吸顶 + 吸底一起上，正文只剩半屏；真要做就在媒体查询里让它们回到普通流。

### 决定要吸之后，统一按这套写（别每个面板各发明一套）

1. **先认出滚动容器**：`position: sticky` 相对**最近的滚动祖先**算，不是相对窗口。
   精读/速读是 `.reader-main`（`overflow:auto; padding:24px 34px`）；
   语言点编辑器是 `.lang-editor` 自己（`max-height:86vh; overflow:auto; padding:14px 16px`）。
   写之前先在 DOM 里确认谁在滚 —— 容器换了，sticky 全部失效，而且不报错。
   反例：金句课的 `.golden` 曾自己写 `overflow:auto` 却没有高度约束，实际滚的是 `.reader-main`；
   sticky 于是参照一个「不滚的滚动容器」，看起来完全没吸顶。整页会话的滚动统一交给外层。
2. **负 margin + 等量 padding 抵消容器的内边距**：让吸住的条贴到容器边上、横铺满，
   又不改变「还没吸住」时的位置。源头是精读顶栏 `.reader-toolbar`：
   `margin:-24px -34px 16px; padding:14px 34px 10px;`；
   语言点同理 `margin:-14px -16px 0; padding:14px 16px 8px;`。
3. **底色必须不透明**（页级 `var(--bg)`、面板内 `var(--panel)`），再给 `z-index`（页级 20–25）。
   底色差一点就会出现「正文从按钮缝里穿过去」；`z-index` 还要低于真浮层
   （清单 `40`、对话框 `60`）。
4. **吸底必须抹掉 `.bar` 自带的 `margin-bottom:16px`**，否则吸住时下面漏一条正文。
5. **别拿 `position: fixed` 假装吸底**：fixed 脱离文档流，会盖住最后一屏内容。
   只有真浮层（`.speed-basket-panel`、`.toast`、`.lang-editor-overlay`）才 fixed。
6. **只吸「工具条」**：按钮行、标题 + 条目列表。表单/正文/卡片不进 sticky ——
   两个吸底块叠一起时，第二个就得写死第一个的高度，字号一变就错位。
7. **要一起吸的东西包一层**：标题 + 列表这种组合，包成 `.lang-editor-head` 让**一个**元素 sticky；
   不要把两个兄弟分别 sticky（第二个要写死第一个的高度）。
8. **测试与验收**：jsdom 没有布局，sticky 断言不了。
   结构改动要保证测试用**后代选择器**（`querySelector('.lang-item')`），别写 `>` 直连 ——
   包一层包装元素就全红。改完按 F5 肉眼确认三件事：滚动时条不动、底下不透、按钮贴边。

## 三·七、DOM 嵌套：会进 `<p>` 的组件只能用 phrasing content

阅读正文的段落是 `<p className="para">`，而每句话的译文、语言点、生词高亮都挂在它**里面**。
HTML 规定 `<p>` 只能装 phrasing content（`span` / `b` / `button`…），**不能装 `<div>` / `<ul>` / `<table>` 这类块级标签**。
违反了会怎么样：

- dev 下 React 18 打 `validateDOMNesting(...): <div> cannot appear as a descendant of <p>`，
  一屏警告把真正的错淹掉；
- 真机上浏览器会按容错规则**提前闭合 `<p>`**，后面的节点被挪到段落外，样式莫名其妙错位。

**写法**：进 `<p>` 的组件一律用 `<span>`，块级外观交给 CSS：
`.tr-block`（译文）、`.lang-block` / `.lang-line` / `.lang-src`（语言点）、`.lang-phrases`（词组行）
都是 `display:block` / `flex` 的 `span`。新加「一行一块」的东西照这个写，别顺手用 `<div>`。

**为什么容易漏**：`<p>` 在 `ReaderBody`，渲染 `div` 的是它引用的 `LanguageLines` ——
单看任何一个文件都合法，合起来才非法。所以检查必须**跨组件**：

- 门禁 **R8**（`tool/check_architecture.mjs`）：把 `<p>…</p>` 里引用的自定义组件递归追下去，
  谁渲染树里有块级标签就报谁；
- 回归测试 `src/reader/panels/domNesting.test.tsx`：直接量渲染后的 DOM
  （`p` 后代里不许出现块级元素）。**别改成断言 `console.error` 里的 `validateDOMNesting`** ——
  那条警告按 (childTag, ancestorTag) 全局去重，同文件里前面用例触发过，后面就永远是绿的。

## 三·八、单入口 SPA 与阅读页路由（BrowserRouter，不要改回 hash）

全站只有 **一份 `index.html`、一个 `src/main.tsx`、一棵 React 树**。
`src/main.tsx` 建 **根 BrowserRouter（没有 basename）**，`src/AppRoutes.tsx` 切两段：

```
/                   replace 到 /reader（旧的跟读页已下线，`/` 不再画页面）
/reader/**          精读 / 生词本（src/reader/ReaderRoot，按路由 lazy 加载）
*                   认不出的地址 → 回 /reader
```

> 以前是 `index.html` + `reader.html` 两个入口、两个 `createRoot`，互跳整页重载，
> 阅读页面板也拿不到跨文档的历史。现在合并成一个入口；**代码仍然 code-split**：
> `ReaderRoot` 用 `lazy()`，词典 / PDF / 面板只在进 `/reader` 时才下载。
>
> 跟读页下线后，`/reader/**` 这层前缀**保留**：收藏夹、旧链接、`panelPath()`
> 生成的地址都还指着它；`/` 只做一次 replace 跳转，不留在历史里。
>
> 阅读页 CSS（`src/reader/reader.css`）用 `?inline` 字符串在 `ReaderRoot` 挂载时注入、
> 卸载时删掉。不能改成普通 `import './reader.css'`：那样 Vite 会把 `<link>` 留在 head，
> 阅读页的全局 `body` / `button` / `::selection` 规则会一直挂着（`src/global.css` 才是全局基线）。

阅读页的路径（`route.ts` 构造，**都带 `/reader` 前缀**）：

```
/reader                            文章列表（没打开文章）
/reader/a/<slug>                   读某一篇
/reader/a/<slug>/p/<panel>         读某一篇 + 开面板 / 整页会话
/reader/a/<slug>/p/<panel>/<浮层>  读某一篇 + 面板 + 盖在它上面的浮层（`/p/speed/lang`）
/reader/a/<slug>/p/production        D老师奶牛工棚（产出训练整页会话）
/reader/a/<slug>/p/<会话>?back=<面板>  从布尔面板点开的整页会话（关掉后回该面板）
/reader/p/<panel>                  没有文章时也能开的（计划/日志/统计/生词本/背单词…）
```

生词浏览页的**筛选**写在 query 上（页面本身仍在 `<panel>` 里，不另开路径）：
`/reader/a/<slug>/p/browse?kind=word&q=run&days=2026-10-01,2026-10-02&status=due&mastered=0&picked=saved:A`。
默认值不写；`scope` 只在和入口（`browse` / `browse-article`）不同时写；筛选改动只 **replace**、不 push
（返回键不会一步步经过每次输入）。解析 / 构造在 `reader/browseQuery.ts`，接线在 `hooks/useBrowseFilters.ts`。

**整页会话里的子视图 / 筛选**同理写在 query 上，但解析和构造必须收在 `reader/route.ts` 一处：
金句课历史用 `parseGoldenQuery` / `goldenPanelPath`（`?gv/gr/gs/from`），
奶牛工棚历史用 `parseProductionQuery` / `productionPanelPath`（`?ph/pm/pa/pt/ptk`）；
打开子视图 push、页面内改筛选 / 返回 replace。**面板里不许各自 `useSearchParams` 拼 query**——
同一个地址的两半各拿各的快照再整份重建，会互相覆盖（2026-11-06 复审：工棚主面板写 `ph` 时
把历史筛选抹掉，反之亦然）。坏值一律忽略，不把页面搞崩。

`<panel>` 有两类，都在同一张 `PanelName` 表里：

- **布尔面板**：`intensive` / `speed` / `plan` / `journal` / `export` / `goal` / `stats` / `browse` / `browse-article`；
  `browse` 与 `browse-article` 是同一个 `VocabBrowsePanel`，URL 只决定首屏范围（全部 / 本篇）；
  类型 / 搜索 / 日期 / 含已掌握是页面内筛选，不写 URL。
- **整页会话 / 工具页**：`study`（背单词）/ `quiz`（考试）/ `quick`（快刷）/ `dict`（听写）/
  `listen`（听力）/ `write`（仿写）/ `back`（回译）/ `golden`（D老师小课堂）/
  `production`（D老师奶牛工棚）/ `lang`（语言点编辑）/ `compose`（新建/导入文章）。

**浮层（`OVERLAY_FLOWS`）只能叠在布尔面板上**，目前只有 `lang`：语言点编辑器是居中弹层
（`.lang-editor-overlay`），从速读里点「语言点」时它盖在速读上面、底下的速读不能停 ——
地址写 `/p/speed/lang`，关掉弹层 replace 回 `/p/speed`。只用一个 `panel` 会把速读从地址里挤掉，
`useRoutedPanels` 随即关掉速读，表现就是「一开语言点就掉回阅读主界面」（2026-10-26 用户反馈）。
整页会话（背单词 / 考试…）自己就占满正文，**不往上叠**，`panelPath` 会忽略这种浮层。

**从布尔面板点开的整页会话用 `?back=<面板>` 记返回目标**（`route.ts` 的 `flowPath` /
`parseReaderRoute`）。例如精读面板里点「记忆拷打」→
`/reader/a/<slug>/p/quiz?back=intensive`：考试仍占满正文，但页面内退出 / 浏览器返回 /
深链接打不开时都回到 `/p/intensive`，而不是掉到文章主界面。`back` 只认布尔面板名，
坏值忽略；它不影响当前渲染哪一页，只决定 `useRoutedFlows` 关闭时 replace 回哪一层。

**子视图（`gv` / `ph` / `wv` 这类 query）只在对应面板里认**：`parseReaderRoute` 只在
`panel === 'golden' | 'production' | 'write'` 时解析这组键，别的面板一律忽略（避免
`/p/speed?gv=history` 被误当成小课堂历史）。写回地址的入口同样只有一个——`ReaderApp` 把
`goldenPanelPath` / `productionPanelPath` / `writePanelPath` 包成 `*Actions.onNavigate` 传进面板，
面板自己不许 `useSearchParams().set`。**深链接打开子视图不能顺手重置会话**：
`useReaderFlowRouting` 的 `write.open` 在 `route.write?.view === 'history'` 时只 `setOpen(true)`，
不走 `useWriting.start()`（那会清掉正在写的范句和作答）。

懒加载面板在 `ReaderOverlaysHost` 里**每个面板各包一层** `PanelBoundary + Suspense`
（`panels/PanelBoundary.tsx`）：某个 chunk 加载失败或渲染抛错时，只换掉这一块并给「重试 / 关闭」，
不要把整个 `Suspense` 放在外层——那样一个面板坏掉会连带其它面板，异常还会冒到整棵树把阅读页打白。
`PanelLoading` 必须带「取消」出口，避免 chunk 一直不回来时用户无路可走。

**为什么整页会话也要进 URL**：它们一打开就占满正文，用户按返回键应该回到「点它之前那一页」
（文章 / 列表 / 上一个面板），而不是直接退出阅读器。D老师小课堂的地址是
`/reader/a/<slug>/p/golden`；课内步骤（选金句 / 遣词造句 / 逆向回顾 / 总结）只改组件内 view
和本机会话快照，不再往历史里塞每一小步。接线在：

- `route.ts` 的 `useRoutedPanels`：布尔面板 ↔ URL；
- `hooks/useRoutedFlows.ts`：会话状态 ↔ URL。规则是
  **点按钮打开 → push 一层；浏览器返回 → 关会话；页面内点退出 → replace 掉这一层**。
  从布尔面板点开的会话在 URL 里带 `?back=<面板>`，退出 / 打开失败回该面板；
  没有 `back` 才退回文章页，别停在空界面。**动作 hook 不要自己先关面板**：
  先 `setIntensiveOpen(false)` 会把历史层换成文章页，`back` 就没了（2026-11-05 用户反馈）。
  两个整页会话**直接切换**（考试挂起去背单词、学完回考试）时用 `replace`：
  被替换掉的那一层已经关掉，返回键不该再把它重新开一轮。

**正文槽位**的四种状态由 `screen/bodyMode.ts` 的纯函数判定（`composer` / `loading` / `missing` / `article`）：
只有用户主动点「新建」才进 Composer；URL 指向文章但索引/正文还没到时显示 loading，
索引里查无此篇显示 missing。视图里不要再写 `composing || !doc` 这种把「还没加载」当成「新建」的条件。

**`<slug>` 不是内部标识**。内部标识长这样：`b:005 Leaders - Post-truth politics`、
`s:saved:1761234567`，直接塞 URL 会变成 `b%3A005%20Leaders…` 一串乱码。
所以地址栏里放的是**由标题算出来的可读片段**：

```
/reader/a/post-truth-politics
/reader/a/elections-in-hong-kong
```

规则在 `core/articleSlug`（`slugify` / `shortHash`）与 `core/articleIndex`（双向索引）：

- 只保留 `[a-z0-9-]`，所以 URL 里永远不会有需要百分号转义的字符；
- 两篇标题撞车（或中文标题被剥成空串）→ 双方都加 `-<4位hash>`。**不是「先到先得」**，
  否则删掉一篇文章会让另一篇的 URL 悄悄变掉；
- 反查要等文章目录 + 已保存列表都加载完（`indexReady`）。索引没好时点文章**直接加载**、
  URL 先留空，索引到齐后自动补上 —— 千万别写成「算不出 slug 就 return」，那是「点了没反应」。
- **目录分页后索引只覆盖「已加载的那几页」**（2026-12-03）：`buildArticleIndex(book, saved)` 的
  输入就是内存里的 `saved`。所以跨页的 slug 算不出来 → 走上面那条「算不出就直连加载」的兜底，
  不要因为「索引里没有」就判文章不存在。同理「上一篇 / 下一篇」(`articleNeighbors`) 只在
  已加载范围内翻页，跨页会断，这是接受的取舍；要根治得让服务端算邻居。
- 补 URL 时如果面板已经开着，要把面板一起带上（`/reader/a/<slug>/p/<panel>`），
  否则会把面板从地址栏挤掉、随后被 `useRoutedPanels` 关掉。

### 返回键的层级（别改成 replace）

`useArticleRoute` 里补 URL 用的是 **`navigate()` 默认的 push**：

```
/ → /reader → /reader/a/<这篇> → /reader/a/<这篇>/p/<面板>
```

返回键：关面板/会话 → 回文章 → 回文章列表 → 才离开阅读页。

**这里曾经用 `replace` 补 URL**，后果是 `/reader` 那一层被覆盖掉，历史里只剩文章页，
按返回直接跳回主界面 —— 用户反馈的「按返回键直接返回主页面」就是它。
刷新时 URL 里本来就有 slug，补 URL 那段会直接 return，所以不会越堆越多。

**四处必须一起改**，漏一处就是刷新 404 / 白屏 / 面板关不掉：

1. **代码**：`src/main.tsx` 的根 `BrowserRouter`（无 basename）+ `src/AppRoutes.tsx`；
   `src/reader/route.ts` 构造**带 `/reader` 前缀**的完整路径。
2. **dev**：`vite.config.ts` 的 `spaRoutePlugin` 把 `/reader*` 与旧 `/reader.html`
   改写成 `/index.html`。
3. **生产**：`server/httpApp.ts` 的 `isSpaFallback()` 把前端路由统一回落 `index.html`；
   **带扩展名的缺失资源仍然 404**（旧 `/reader.html` 例外，它要打开阅读页），
   绝不能回落成 HTML —— 否则浏览器把一段 HTML 当 JS 解析，报一堆莫名其妙的语法错。
4. **`base: '/'`（绝对路径）**。相对路径 `./assets/x.js` 在 `/reader/a/<slug>` 下会解析成
   `/reader/a/assets/x.js` → 404。代价是不能部署在子路径下（本地自用，够）。

**老地址**：`src/main.tsx` 的 `normalizeLegacyUrl()` 在 `createRoot` 前把
`/reader.html#/a/x` 换成 `/reader/a/x`、`/index.html` 换成 `/`，收藏夹/外链不会断。

> 曾经用过 HashRouter（`#/a/xxx`）：省掉服务端配置，但 URL 丑、和「返回键回主界面」的
> 层级语义不符。既然要干净的层级，就按上面把服务端一起做掉。

### 新增整页界面 checklist（照抄，别另发明）

以后再加「一打开就占满正文」的会话 / 工具 / 向导 / 编辑器，按顺序做：

1. **先定名字**：在 `route.ts` 的 `PanelName` 里加一格；整页会话同时加进 `FLOW_NAMES`
   （布尔面板和会话共用一套 URL，不要再造 `?open=xxx` 之类的第二套参数）。
2. **写路径构造**：`panelPath(slug, name)` 自动带 `/reader` 前缀；不要把 `/reader` 写死在视图里。
3. **接状态**：布尔面板进 `useRoutedPanels`；会话进 `useReaderFlowRouting` 的 `FlowControls`
   （`active` / `open` / `close` 三个字段），**不要在组件里各自 `navigate`**。
4. **定历史**：按钮打开用 push；页面内关闭用 replace；浏览器返回只负责 `close()`。
   深链接打开失败先 `bump()` 再判，失败回落 `/reader/a/<slug>` 或 `/reader`。
5. **等数据**：需要词库 / 文章 / 当前句的会话，把 `ready` 传进 `useRoutedFlows`；
   没就绪时先不开、也不判失败，避免刷新时被误踢回文章页。
6. **补测试**：`route.test.ts` 测解析 / 构造 / 未知面板；`useRoutedFlows.test.tsx` 测
   push / replace / 返回关闭 / 深链接失败；`useReaderFlowRouting.test.tsx` 测字段映射；
   `AppRoutes.test.tsx` 测两段路由。用 `Link` 的组件测试包 `MemoryRouter`。
7. **查回落**：dev 的 `spaRoutePlugin`、生产的 `isSpaFallback()`、旧地址 `normalizeLegacyUrl()`、
   `base: '/'` 四处对齐；`/assets/missing.js` 必须还是 404。
8. **收样式**：阅读页 CSS 用 `?inline` 在 `ReaderRoot` 注入 / 卸载；静态 `import './reader.css'`
   会把全局规则带到 `/`，不要改回去。
9. **浮层**（居中弹层，如语言点编辑器）：它不是整页会话，但同样要有 URL。加进
   `route.ts` 的 `OVERLAY_FLOWS`，地址写成 `/p/<布尔面板>/<浮层>`：打开时**保留底下那一层**，
   关闭用 replace 回到它。别当成普通 flow —— 那会把底下的速读/计划从地址里挤掉、随即被关掉。

### 首屏：慢在哪，怎么量

别凭感觉。两条命令：

```bash
curl -s -o /dev/null -w "%{time_total}s\n" http://localhost:5174/reader      # dev
curl -s -H 'Accept-Encoding: gzip' -o /dev/null -w "%{size_download}B %{time_total}s\n" <bundle>  # 生产
```

已经落地的五条（都是实测数字，不是"应该会快"）：

| 做法 | 为什么 |
|---|---|
| **HTML 里的骨架屏**（`index.html` 内联，按 `data-entry` 只在 `/reader*` 显示） | JS 下载/解析期间有轮廓，不是白屏。`createRoot().render()` 会清空容器，不用手动移除 |
| **水合先于挂载**（`ReaderRoot`） | 学习记录以 SQLite 为准：先把服务端记录落进 localStorage，再挂 `ReaderApp`。旧做法「本地有记录就立刻画、后台水合」会让 React state 用旧缓存初始化，随后一改就反过来盖掉服务端更新。本地服务正常时只多几十毫秒；静态部署 health 很快失败；最坏等 3s 也先画 |
| **面板 `lazy()`**（`ReaderOverlaysHost` / 会话宿主 / 金句 / 新建） | 8 个浮层首屏不加载；2026-12-03 起 `SessionHost` / `GoldenPanel` / `Composer` 也按需加载。生产 `ReaderRoot` 883 → 453KB，500KB 警告消失 |
| **稳定 chunk**（`vite.config.ts` 的 `manualChunks`） | React 与 `src/core` 单独成 chunk：改阅读页 UI 时这两块哈希不变，用户只重下业务 chunk。首屏 4 个 JS chunk 共约 923KB / gzip 321KB |
| **dev `server.warmup.clientFiles`** | 启动时把首屏模块先转译好，避免第一次打开时 200+ 模块、最深 7 层的 transform 瀑布 |

**dev 与生产差多少**（2026-10-23 实测）：

| | 首屏要拿的东西 |
|---|---|
| dev（vite） | **219 个模块**，独立请求，import 瀑布最深 7 层 |
| 生产（`npm run app`） | **4 个首屏 JS chunk 共约 923KB → gzip 321KB** + 一个 css；`ReaderRoot` 单块 453KB，已低于 500KB 警告线 |

所以「首屏还是慢」先确认跑的是哪个：日常开发用 `dev.cmd` / `dev.sh` / `npm run dev:all`
（dev 在 5174，有 HMR，慢是 vite 的固有代价），要看真实体感用 **`npm run app`**
（build + 起生产服务，同一个 5173 端口；常驻服务开着时先停掉，避免端口冲突）。

⚠️ `server/httpApp.ts` 的静态服务现在会 **gzip 文本资源**（js/css/html/json/tsv，>1KB，
按 mtime+size 缓存结果）。这个以前是缺的 —— 首屏几百 KB 的 JS 一直明文发。

## 三·九、状态与边界：先问归属，再谈工具

这一节是「新状态放哪、组件怎么收 props」的决策顺序。先按顺序问，别一上来挑库。

### 1. 状态归属决策树

| 这份状态活多久 / 谁要用 | 放哪 | 例子 |
|---|---|---|
| 只在某个组件里，刷新就没了 | 组件内 `useState` | 气泡开合、输入框焦点、下拉展开 |
| 一次会话内有效，关闭就丢 | 会话 hook | 背词队列、判分、组末拼写、计时 |
| 刷新 / 把地址发给别人要回到 | URL + 路由 hook | 当前文章、打开的面板、整页会话 |
| 跨篇 / 跨天 / 重启还要在 | 仓库（repo / IndexedDB / SQLite） | 词库、学习记录、AI 结果 |
| 两棵以上互不相邻的树同时读写 | **才考虑**全局 store | 目前没有这种场景 |

配套规则：

- **同一份状态只允许一个写入方**；派生值不要存第二份。
- **谁是事实来源谁负责算**：词条类型、打印口径、日期键、语言点键都在 `core/`；
  视图只显示，不重算。
- **会话状态不跨路由共享**：换文章 / 换模式 / 关闭会话必须能一处 reset 干净；
  全局单例最容易在这里漏。

### 2. 深 drilling 与宽接口是两件事

- **深 drilling**：同一个 prop 从 A 穿过 B、C 才到 D。中间层不关心它，只负责转发。
- **宽接口**：`SessionHost` 只把一份会话状态交给 `StudyPanel`，但一次给了 80 个字段。

诊断时**先数深度，再数字段**。深 drilling 用组合 / 局部 Context / 把子组件上移都能解；
宽接口用全局 store 只会把「显式 80 个字段」换成「隐式 80 个订阅」，领域逻辑一行没少，
还多出 reset、测试隔离、双事实来源和重渲染四笔债。

**默认顺序**：按域分组 → 拆行为边界 → 叶子组件只拿自己那组 → 最后才考虑 Context / store。

### 3. 容器 / 展示 / 翻译层

复杂会话统一按三层放：

1. **状态层**：hook / 状态机，负责队列、判分、落库、计时；
2. **翻译层**：把 hook 结果映射成视图模型，只做映射，不写业务规则；
   现有例子：`ReaderScreenFromModel.tsx`、`StudyPanelFromModel.tsx`；
3. **展示层**：面板和叶子组件只收视图模型 / 显式 props，测试不需要 Provider。

约束：

- 一个视图模型**只服务一个面板**，别做成「万能 AppStore」；
- 翻译层可以平铺，也可以按域分组；分组要按「谁一起变」，不是按字母表；
- 叶子组件只拿自己那 10–20 个字段；父组件不要把整包模型继续往下传；
- 纯展示组件不读 localStorage、不读 URL、不调仓库。

### 4. 按变化率分组

同一个模型里，字段的变化频率差太多时，拆组：

- **设置**（模式 / 牌组 / 范围 / 配额）：用户偶尔改；
- **本轮**（队列 / 进度 / 计数）：切卡时变；
- **卡面**（是否翻面 / 输入 / 判卷）：每次按键都变；
- **模式**（学习关 / 复习三态 / 锤炼 / 拼写测试）：判分时变；
- **动作**（回调）：身份稳定，和状态分开。

这样以后接 `memo` / selector 时，边界是现成的；现在也不至于为了一个输入框重渲染整棵设置树。

### 5. 什么时候才允许上全局状态库

四条至少满足三条，并且**先写决策记录**：

1. 两棵以上互不相邻的组件树同时读写同一份状态；
2. 需要跨路由保留，且 URL / 仓库都不适合；
3. 需要时间旅行、协作、离线冲突合并等 store 才擅长的能力；
4. 性能瓶颈已实测，必须靠细粒度 selector 才能解决。

决策记录必须回答：**生命周期、怎么 reset、测试怎么隔离、与 URL / 仓库谁是事实来源**。
答不上来就不加。React Context 按同一标准审：大 Context 就是没有库的全局 store。

### 6. 提交前自查

- 新状态写在哪一层？有没有第二个写入方？
- 视图里有没有重算 `core/` 已经负责的规则？
- 新组件是不是只拿自己那组 props？有没有把整包模型继续下传？
- 这次拆分是拆了**行为边界**，还是只把 props 搬了个家？
- 如果引入了 Context / store：reset 和测试隔离在哪？事实来源是谁？

## 三·十、语言：一律 TypeScript（机器会拦）

**结论：`src/` 和 `server/` 下只许 `.ts` / `.tsx`。没有例外，不许再写 `.js`。**

- 前端：`src/` 已无 `.js`，新文件一律 `.ts`（纯逻辑）或 `.tsx`（有 JSX）。
- 服务端：`server/` 也是全 `.ts`。Node ≥ 23.6 原生跑 `.ts`（本机 26.4 验过），
  `node server/appServer.ts` 直接起，**没有** `dist-server` 构建步骤、没有 tsx/ts-node。
  类型由 `npm run typecheck:server`（`tsconfig.server.json`：`strict` + `noUncheckedIndexedAccess`
  + `verbatimModuleSyntax` + NodeNext）把关，**不是**由运行时。
- 测试同理：`server/*.test.ts`、`src/**/*.test.ts`。测试不是法外之地，
  服务端测试进 `typecheck:server` 的程序，写不类型化就过不了门禁。
- `tools/*.mjs` 是命令行脚本（AI 跑批 / 构建 / 一次性迁移），允许 `.mjs`，不在门禁管辖内。
- 门禁：`tool/check_architecture.mjs` 的 **R9**（`src/` `server/` 出现 `.js/.jsx/.cjs/.mjs` 直接失败）
  + `npm run typecheck:server` + `npm run gates:server`。

写类型的三条硬要求（都是踩过之后定的）：

1. **不许 `@ts-nocheck` / `@ts-ignore` / 大面积 `any`** 换绿。类型要表达形状，不是把报错压掉。
2. **在边界处断言一次**：HTTP 响应、SQLite 行、`JSON.parse` 的结果都是 `unknown`，
   在文件顶部声明 `interface XxxResponse`，再用一个 `const json = async <T>(r: Response) => (await r.json()) as T`
   收口；断言里用真实字段名，读代码的人能看出数据长什么样。
3. **服务端程序不 import `src/`**（NodeNext 要求显式扩展名、lib 只有 ES2022，拉进来就编译不过）。
   两边共用的清单/常量：要么在 `server/` 里各写一份并**注释声明必须同步**，
   再用契约测试钉死（`server/learningContract.test.ts`、`src/core/learningSections.contract.test.ts`）；
   需要同时 import 两侧的断言，放在 `src/` 那一侧（bundler 解析两边都能读）。

## 三·十一、速读里的复读（音频复读）

旧的跟读页已经下线，但它的「复读」只在速读里保留了一条轻量版本：不复刻
**外部音频 ↔ 文本对齐**（导入音频 / VAD 切块 / 波形撕开 / 锚点校准）。
D 老师的音频是按句子文本现生成的，`sentence` 天然就是块，所以只做「练」的那半：
**标准音 → 录音 → 回放 → 下一句**。

- **入口是速读里的模式开关**，不是新的 URL 面板：速读本身已经是 `/p/speed`
  的布尔面板，复读只是它里面的一列。默认关闭；关着时页面与原来完全一致。
- **打开后速读让位**：计时暂停（`useSpeedReadState` 的 `paused`）、超时拷打不触发、
  译文与语言点常显、`🔊 读本句` 隐藏；空格 / R / B / C / A / D 交给复读。
  两个 hook 都注册在 **priority 25**（同优先级会同时收到事件），所以
  `useSpeedReadSession` 用 `isRepeatHotkey` 显式让开 —— 新增复读键必须同时改这里。
- **当前句只有一份**：复读用速读的 `index` / `go`，不另存游标；复读翻句就是速读翻句。
- **连续跟读是纯状态机**：`core/repeatCycle`（`start → refEnd → recEnd → takeEnd → next/stop`），
  步骤一变由 effect 执行，别再写一串互相调用的回调（停不掉 / 停两次都是那么来的）。
- **录音按文章 + 句子存**：`adapters/repeatTakeRepo`（IndexedDB `reader-repeat`），
  key = `articleKey + sentenceId`，带 `sentenceText` 文本戳。`articleKey` 用文章标识
  **不是**正文签名：改一句只应让那一句失效，不该把整篇录音全作废。
- **录音记录独立**：`RepeatTake` 属于「某篇文章的某一句」，key 与文本戳见下；
  不要为了复用去借旧跟读页的 `Take`/`TakeRepo`（那两个已随模块删除）。共享只发生在
  `core/` 与 `adapters/`，视图层不要再出现 `src/ui` 的引用。
- 播放器懒建：复读关着时不创建 `<audio>`；无 `src` 的元素不调 `pause()`
  （jsdom 里 `pause` 未实现，测试会刷错误）。

新增文件：`core/repeatCycle.ts`、`core/repeatTake.ts`、`adapters/repeatTakeRepo.ts`、
`reader/hooks/useRepeatSession.ts`、`useRepeatRecorder.ts`、`useRepeatTakes.ts`、
`reader/panels/SpeedRepeatPanel.tsx`、`reader/repeatKeys.ts`。

## 三·十二、读写都要「只碰需要的那一块」（2026-12 分页那轮的教训）

这一节是 2026-12 那三轮债（`docs/HANDOFF.md` #5–#8）换来的**设计期规矩**。
共同病因只有一句：**数据长大了，但读取形状没跟着变**。而且它**不报错**——
功能全对、测试全绿，只是越用越慢，等有人忍不了才发现，那时改动面已经横跨前后端。

实际踩到的四次，形状一模一样：

| 症状 | 病因 | 现在怎么防 |
|---|---|---|
| 首屏拉 24.9MB 明文 / 4.15MB gzip | 启动把整库正文当「目录」用 | 目录元数据化（`/articles/meta`）+ 正文按需单篇 `get` |
| 目录 40KB gzip 还嫌大、上千篇卡渲染 | 全量一次灌 | 按书 + 游标分页（`/articles/meta?book=&cursor=&limit=`）+ `/books` |
| 搜索「明明存在的标题」搜不到 | 分页后只剩当前 100 条，却还在客户端过滤 | 搜索挪服务端 `?q=`（客户端过滤等于静默截断） |
| 打开日志 / 打印 / 浏览就拉 23.7MB | 它们要「扫全库」，就顺手要了整份 payload | 加瘦身投影（`/articles/digest` 2.1MB、`/books` 222KB） |

对应第 4 条的写半边也有一份：保存 / 改名 / 删除 / 导入后 `repo.list()` 回读整库，
被 `core/savedList.ts` 的 `applySavedPatch` 换掉了（只有整库级的备份导入仍然全量）。

### 规矩（写新功能前逐条问，别等性能问题出现）

1. **先分开「目录」和「内容」**。列表 / 选择器 / 计数 / 排序只该要目录字段
   （`id` / `title` / `book` / `createdAt` / `count`）；正文、段落、句子、语言点各自按需取。
   一个接口既返回目录又返回正文时，问一句：**调用方真的每一条都要正文吗？**
2. **要「扫全库」但只读几个字段 → 加投影，不要拿整份数据**。
   判据很硬：把需要的列拼起来多大？和 `payload` 总量差一个数量级就说明该做投影。
   （日志只需要有语言点的那 3,122 句正文 + 3,293 条语言点 = **2.09MB**，而不是 23.7MB。）
   **这个数必须真的量过**：我们第一版估成 0.44MB（只算了「有 `at` 的那部分文本」），
   实测 2.09MB —— 差了 4.7 倍，因为漏算了整句 text、全部词条和 JSON 结构开销。
   投影要**在服务端用 SQL 直接在派生表上算**，别「先全量再客户端 filter」。
3. **搜索 / 过滤 / 排序必须跟着数据走**。数据在服务端分页，这些就必须在服务端做。
   留在客户端 = 只在已加载的那一页里搜，**结果缺失还不报错**，这是最坏的一种 bug。
   顺带三件易漏的事：`%` `_` `\` 要转义成字面量；游标要按「范围 + 搜索词」分别存；
   输入去抖但清空要立即生效。
4. **写操作只更新受影响的那几条**，别回读整库。增量更新的排序口径必须
   **和 `repo.list()` 完全一致**（不是和 UI 的目录顺序一致），否则列表会莫名跳位。
   建立时间这类「服务端也会沿用的字段」要在 `save()` **之前**定下来，别写完再读回来确认。
5. **`null` 与空数组是两件事**：`null` = 还没拉到 / 拉不了（调用方回退），
   空数组 = 真的没有。混用会让「全库确实没有」被当成「没加载」而回退成全量。
6. **全量的入口要少而显眼**。现在只剩 `ensureSavedFull()`（导出备份 / 文章包），
   由 `hooks/useArticleProjection.ts` 按 `fullEnabled` 单独触发。
   **架构门禁 R10** 会拦：`src/reader/` 下出现 `ensureSavedFull(` 或 `.list()` 就失败
   （白名单只有 `useArticleBootstrap` / `exportFiles` / `backupIO`）。

### 落地时按这个顺序做（顺序错了会返工）

1. **服务端**：派生表够不够？先写 `server/xxxPaging.ts` 这类纯函数（游标 / 参数解析）并测；
2. **契约测试**钉死两端同口径（`*.contract.test.ts`：常量同值、游标串互解、参数归一相同）——
   `server/` 不许 import `src/`，所以**两边的断言都放在 `src/` 那侧**；
3. **adapter** 加可选方法 + 离线兜底（同一套游标，在 `core/` 里用纯函数实现）：
   `listDigestPage?` / `listMetaPage?` / `listBooks?` 都是可选的，**老实现自动回退**；
4. **视图层**只改「数据从哪来」，一口气把 `ensureSavedFull()` 的调用点删掉，
   别留「先这样、以后再改」——留着就再也不会改；
5. 补测试时特别注意两类容易写错的断言：**已缓存的不再请求**（不是「又请求了一次不带参数」）、
   **ref 要稳定**（见 §三·九 的 hook 测试坑）。

## 三·十三、手机同步：独立端口 + 只读备份接口（2026-12-21）

手机端（`I:\Examples\dlaoshi_app`）要拉电脑的存档，但主服务 5173 只监听 `127.0.0.1`
且挂着一整套无登录态的 `/api/store/*`，**不能把它绑到 `0.0.0.0`**。所以同一个 `appServer.ts`
进程里另起一个独立监听（默认 `5180`），只暴露一个只读接口：

- `server/phoneBackup.ts`：`buildPhoneBackup(store, exportedAt)` 把 SQLite 里的数据拼成
  **Web / 手机备份格式**（`library` + `articles` + 16 个学习记录顶层键，`studyDays → studyStats`、
  `sessions → stats` 沿用历史键名）。不是 `store.exportAll()` 的 `xueba-sqlite-export` 格式。
  浏览器 localStorage 的 `readGoal` / `goalMemo` / `productionDraft` 不在 SQLite，不写（缺省合法）。
- `server/lanSync.ts`：`createLanSyncHandler` / `startLanSyncServer`。路由只认
  `GET /phone/backup`，必须带 `X-Sync-Token`（sha256 + `timingSafeEqual` 防时序），否则 401；
  非 GET 405、其它路径 404；`Cache-Control: no-store`、`nosniff`；按 `Accept-Encoding: gzip`
  压缩（大库 30MB+ 走热点值得压）；**不发 CORS 头**（浏览器网页读不到，手机原生客户端不需要）。
  `exportedAt` 取数据库（含 `-wal`）最后修改时间而不是请求时刻：数据没变时整份 JSON 逐字节一致，
  手机端 `BackupService.merge` 按文本指纹直接跳过，不会每次拉取都把 33MB 重新解析合并一遍。
  配对码 6 位数字自动生成，存数据库同目录 `data/lan-sync-token.txt`（被 gitignore）；环境变量
  `XUEBA_LAN_TOKEN` 可覆盖；`XUEBA_LAN_PORT` 改端口；`XUEBA_LAN_SYNC=0` 关闭同步监听。
- `server/lanInfo.ts`：`npm run lan:info` / `同步信息.cmd` 打印网卡 IPv4 地址 + 端口 + 配对码，
  常驻服务后台静默启动时用户靠它配对（与 appServer 共用 `lanSync.ts` 的解析逻辑）。
- 网页界面：主服务同源 `GET /api/lan-sync`（仅本机 + `allowLocalRequest` 防跨站，含配对码）把
  `lanSyncState` + 当前网卡拼成 `{ enabled, running, port, token, error, addresses: [{ name, url }] }`；
  侧栏 `PhoneSyncInfo.tsx` 折叠区展开时拉取并显示地址 / 网卡名 / 配对码，带刷新按钮。地址每次现取
  `lanAddressEntries()`，换热点 / Wi-Fi 后 DHCP 换 IP 刷新即可看到最新值。响应在前端先过
  `core/lanSyncInfo.ts` 的 `parseLanSyncResponse` 守卫（坏地址丢弃）。
- 同步监听起不来（端口被占等）只打 `[lan-sync]` 日志，**不影响主服务**；`5173` 绑定保持
  `127.0.0.1` 不变。
- 测试：`server/lanSync.test.ts` 用临时 SQLite + 真实端口起服务，覆盖 401 不泄露内容、200 载荷
  键名与数据、gzip、405/404、配对码落盘复用、地址过滤、SQLite 打不开 503。手机侧契约
  （`/phone/backup` 路径、`X-Sync-Token` 头、备份键名）由 App 仓库的测试守着；两边改口径要一起改。

## 四、有意为之的例外（别当违规修）

- **单词和语言点共用一份词库存储**（`VocabItem.kind` 区分）。
  取舍：打印/导出的「按篇 / 按日期 / 未打印 / 分组」整套选项可以零成本复用；
  代价是显示层要按类型分开渲染（侧栏「生词 / 语言点」两个页签，`LangPointList`）。
- **`ReaderApp.tsx` 693 行（800 行硬门禁内，余量 107 行）；视图在 `ReaderScreen.tsx`（208 行）+ `screen/` 三个槽位**：
  路由/面板接线已经抽到 `hooks/useReaderRouting.ts`（`useReaderPanelRouting` / `useReaderArticleRouting`），
  本机临时状态（粘回框 / 高亮气泡 / 文章正文选区）抽到 `hooks/useReaderLocalState.ts`，
  分组模型 → 平铺 `ReaderScreen` props 的翻译层在 `ReaderScreenFromModel.tsx`。
  再往里加东西先抽 hook，别顶门禁。它现在只做装配：状态声明、hook 接线、
  把结果拍平成 `ReaderScreen` 的 props。**两种"分叉"要警惕**：
  同一份数据两个写入方、同一套规则两处实现 —— 都拆到下面列出的 hook / core 里。外壳/正文/侧栏已抽到 `ReaderShell` / `ReaderArticle` / `panels/ReaderSidebar`；
  九个浮层开关（速读/计划/精读/日志/导出/备忘/统计/全部生词 + 日志选中日期）整包在 `hooks/useReaderPanels`，
  阅读页只关心「哪块盖在正文上」，别再往组合根里塞 `useState`。
  **props 只在两处还是平铺的**：`prefs`（18 个本机偏好）与 `articleVocab`（本篇生词口径）走整包
  （`prefs={prefs}` / `articleVocab={articleVocab}`），由 zone 自己取 —— 平铺过一遍的代价是
  `ReaderScreenProps` 得把这两个 hook 的每个类型再抄一遍，抄漏一处就是两套类型；其余字段仍是平铺。
  练习面板路由在 `SessionHost`，侧栏接线在 `ReaderSidebarHost`，顶栏接线在 `ReaderToolbarHost`，
  `screen/ReaderToolbarZone` / `ReaderSidebarZone` / `ReaderBodyZone` 只做「props → host」映射（不读存储），
  学习记录落盘 / 解析在 `hooks/useLearningCollections`，写动作在 `hooks/useLearningActions`，
  `hooks/useLearningData` 只装配并把 `readDone` 并进导出快照 / 合并 setters；「重建并核对」在
  `hooks/useLearningRebuild`（挂进 `useLearningData` 一起返回，避免再多一个装配点），
  学习记录版本快照在服务端 `server/sqliteLearning.ts`（v12，节流 + gzip，最近 12 版），
  侧栏入口是 `panels/LearningSnapshots`；「上次导出多久了 + 下载整库」在 `panels/BackupHealth`
  （纯规则 `core/backupReminder`、localStorage 读写 `adapters/backupHealth`），
  派生统计簇在 `hooks/useReaderDerived`，词库增删 / 评分 / 编辑在 `hooks/useVocabEdits`，复述 / 略读动作在 `hooks/useLearningActions`，错题重练 / 包围战在 `hooks/useMistakeActions`，本篇派生在 `hooks/useArticleDerived`，就绪清单 / 日志 / 打印索引在 `hooks/useReaderViewData`，文章工作区 / 新建导入在 `hooks/useArticleWorkspace`，六种会话与错题重练在 `hooks/useSessionServices`，AI 复制/工作包/粘回在 `hooks/useAiServices`，正文小动作在 `hooks/useArticleUiActions`；布局/槽位在 `ReaderScreen`（只做映射，不读存储），提示词复制在 `hooks/aiTasks`（普通 factory，不占 hook），粘贴应用在 `hooks/usePasteApply`，本机偏好（18 个小开关）在 `hooks/useReaderPrefs`，本篇生词口径在 `hooks/useArticleVocabView`，精读工作流的阶段→工具 / 拷打→题型两张表在 `hooks/useIntensiveActions`，修饰键与队列自动朗读在 `hooks/useModifierKeys` / `hooks/useQueueAutoSpeak`，
  考试设置（题型/范围/题量/鞭打）在 `hooks/useQuizSettings`（候选池与出题集在 `core/quizPool`），
  回译出题 / 导航在 `hooks/useBackTranslateSession`，批改与存档在 `hooks/useBackTranslateGrading`；
  播放媒体与一次播放生命周期在 `hooks/useTtsMedia`，连播 / 点词 seek 在 `hooks/useTtsPlayback`；
  速读状态 / 计时在 `hooks/useSpeedReadState`，阶段推进在 `hooks/useSpeedReadFlow`；
  文章打开 / 保存 / 编辑 / 列表分组在 `hooks/useArticleOpen` / `useArticleSave` / `useArticleEdit` / `useArticleBookGroups`；
  会话服务按学习组 / 快练输出组拆在 `hooks/useStudyQuizListen` / `hooks/useQuickWritingBack`，
  关闭注册表在 `hooks/useSessionClosers`（按组关闭的唯一规则），父层只留装配；
  导出 / 打印 / 备份导入在 `hooks/exportApi`，内部按 `exportFiles` / `backupIO` / `printActions` 三块普通 factory 分开；
  AI 结果落地规则在 `core/aiApply`、服务端跑批客户端在 `adapters/aiRun`，
  软上限 800 行（上帝文件门禁的线）。
- **展示层不直接读写 localStorage**：`FishLayer` 的布局在 `state/fishPrefs`（规则在 `core/fishLayout`），
  `ReaderShell` 的正文滚动位置在 `state/scrollPrefs`（规则在 `core/scrollProgress`，
  节流与恢复在 `hooks/useReadingScroll`）。R3 没有存量豁免（旧的 `stateBackup`
  已随跟读页删除，备份走 SQLite / 文章包那套）。
- **旧跟读模块已于 2026-11-22 删除**：`src/ui`、`state/session*`、`state/calibrationLedger`、
  `state/{anchorEditor,chunkEditor,cycleRunner,levelMeter,localActivity,playbackController,recordingController,shadowingPrefs}`、
  `adapters/{takeRepo,scriptRepo,scriptEditRepo,calibrationRepo,audioPick}`、
  `core/{alignText,aligner,anchorEdits,chunkEdits,chunkEditLog,pickWords,scriptAlign,shadowingState,takeChunk,vad}`
  一并下线（含对应测试）。保留的只有复读真正用到的 `core/recording`、`core/loudness`、
  `core/wav`、`core/lru`、`core/fishLayout`，以及 `core/ports` 里阅读页还在用的部分。
  练习场景由速读里的「🎧 复读」承接，不再恢复「外部音频 + 切块/对齐」那一套。
- **离线词典/例句加载器已搬到 `adapters/`**：`adapters/dictionary.ts`、`adapters/tatoeba.ts`；
  `core/dictionary.ts` 只保留纯断词判断（不碰 fetch）。

### Hook 是函数：默认 200 行，300 行起该拆了

Hook 不是什么特殊物种，它就是一个函数：接收参数，返回状态/动作。它大，通常不是需求大，
而是把**纯规则、IO、状态机、任务分派**全塞进了一个闭包。规矩：

- **默认目标 ≤ 200 行**；200–300 行要能一句话说清「为什么必须是一个 hook」；
- **300 行起门禁提醒**；**500 行硬线**：新 hook > 500 直接失败，存量基线只准变小；
- 写之前先过五问：
  1. 没有 React 状态 / effect？→ 写普通函数或 factory，别包成 hook；
  2. 是纯判断 / 解析 / 格式化？→ `core/` + 单测；
  3. 是定时器 / 存储 / 网络？→ 独立 hook 或 adapter，别和业务状态混；
  4. 只是搬 props / 拍平返回值？→ **别拆**，先改 API；
  5. 同一段 reset / timer / snapshot 出现第二次？→ **先抽，再写新逻辑**。
- 反模式：一个 `useCallback` 里塞十个任务处理器；用 `useMemo` 包纯函数只为「看起来像 hook」；
  为了行数把 return 映射搬到新文件。

判断顺序仍是先找**能单独测试的职责**（状态机 / 输入判分 / 会话位置 / IO 接线）；
只是把 props 搬来搬去的「拆」不算拆。
2026-10-28 的例子：`useGoldenDrill` 602 行 → 把「填空 + 拼句」拆成
`useGoldenFillAssemble`（当前句的轮次、输入、判分、写回），主 hook 只留选句 / 会话 / 逆向回顾；
`useQuizSession` 581 → 496（预习卡进 `core/quizWarmup`、恢复进 `useQuizSessionSnapshot`、自动切题进
`useQuizAdvance`），再 496 → 294：进行中状态进 `useQuizRunState`、出卷进 `useQuizStarts`、判分改成
`reader/quiz/createQuizCheck` factory、完成结算 / 反复鞭打进 `useQuizCompletion`、计时 / 快捷键进
`useQuizTimer` / `useQuizHotkeys`（现在 **302** 行）；`useAiPack` 536 → 471（进度/提示/结果应用进 `core/aiProgress` /
`core/aiApplyResult`），再 471 → **189**：本地 / agent / 网页三路各自成 hook（`useAiLocalBatch` 210、
`useAiAgentPack` 98、`useAiWebPack` 146），主 hook 只留编排。
`useDictation` 498 → 430（自动下一句与考试共用 `useDelayedAction`；恢复/落盘抽 `useDictationSnapshot`；
开篇/片段/错题重练合并到 `beginRound`），再 430 → 247（偏好进 `useDictationPrefs`、装题/游标进
`useDictationRounds`、判分进 `useDictationChecking`）。
`useApplyTaskResult` 486 → 77：没有 React 状态，改成普通 factory + 按任务拆处理器，hook 只留 `useMemo` 保函数身份
（依赖里逐个列出 `ApplyTaskParams` 的字段，见文件内注释：类型加字段必须同步加）。
其余 hook 的 effect / callback 一律列全依赖（setter、ref、`useCallback` 化的内部账本动作都算稳定引用），
不再用 `react-hooks/exhaustive-deps` 豁免；全库唯一保留的豁免就是上面这处手写字段表。
`useStudySession` 718 → 699 → 497 → **445**：队列时序 / 组末拼写 / 收尾重练进 `useStudySequence`，卡面开关进
`useStudyCardUi`，换卡重置进 `useStudyCardReset`（子 hook 的 reset 用 ref 注册，`resetCardUi` 引用保持稳定），
退出 / 上一个 / 下一个 / 标不认识与拼错锁进 `useStudyNavigation`，当前卡与选释义门禁派生进
`core/vocab/studyView`（纯函数，单独测试），拼写判卷与模式切换进 `useStudySpelling`，评分 / 学习四选项 /
复习三键 / 锤炼门禁进 `useStudyAnswering`；主 hook 只剩设置池、装载、快捷键和返回映射。拼写 / 答题都收
`ui` 卡面对象，不再逐个透传 `checked / pendingScore / setRevealed`。

**奶牛工棚的 hook 体量与起跑编排**（2026-11-06 复审；第二棒已拆 `start`）：
`useProductionPacks` **162 行**——只留 `generating / packError / pasteKind / pendingPacket` 四个状态、
三路分支选择和粘回入口；三段起跑编排（`runYogurtStart` / `runTopicStart` / `runTargetStart`）
落到 `hooks/productionPackRuns.ts`（428 行，普通函数不是 hook；`callAi` / `flash` / `onStart`
从参数传入，不另开读写口子）。`useProductionSession` 295 行——只做会话编排（选池、开题、进度、
草稿、追问、旧记录迁移的接线），规则早已下沉 `core/production*`；`useProductionAttempt` 292 行——
「当前这一稿」是一个整体状态（答案 / 批改 / 命中 / 稿次），`grade` 的写回必须原子。
两者都在 300 行提醒线以下；真要再切，按域拆，别为了行数把 return 拍平。

### 背单词会话为什么不上全局状态管理器（2026-10-28）

现状看起来像 prop drilling：`StudyPanel` 有 79 个 props，`useStudySession` 返回 80 个字段。
但调用深度只有 `SessionHost → StudyPanel` 一层，子 hook 的入参也只有一层；这不是「同一个 prop
穿过四五层中间组件」，而是**一个宽视图模型**（判断顺序见 §三·九）。全局 store 只能把显式 props
变成隐式订阅，不会减少 `useStudySession` 里的状态机、落库和规则，还会带来会话结束/换轮的 reset、
测试隔离、与 `library` / URL 双事实来源，以及每次输入都重渲染整棵会话树的问题。React Context
同样是这个代价，除非再拆 selector，等于自己实现一个状态管理器。

真要降复杂度，按域拆而不是上 store：设置 / 本轮队列 / 卡面 / 学习关 / 复习关 / 锤炼 / 组末拼写
各自成组；`StudyPanel` 按现有分支拆成子视图，每块只收自己那 10–20 个 props。总规则不变，
但每个组件的认知边界变小。纯展示面板继续收显式 props，测试不需要 Provider。
2026-10-28 已按这个方向落地：`StudyPanelFromModel` 做唯一翻译层，`StudyPanel` 收
`round / settings / cardUi / modes / edit / actions` 六组模型，卡面与拼错页各自成组件。
`StudyPanel` 514 → 268 行，`SessionHost` 339 → 257 行；新增的边界是
`panels/studyPanelModel.ts`（模型类型）、`panels/StudyPanelFromModel.tsx`（翻译层）、
`panels/StudyCardView.tsx`（卡片正文）、`panels/StudyCardTools.tsx`（编辑/删除条）、
`panels/StudySpellMiss.tsx`（拼错确认页）。

### AI 结果应用：factory + 处理器，不包成 hook

`useApplyTaskResult` 原来把 10 个任务塞进一个 486 行 `useCallback`。它没有 React 状态，
所以按「Hook 是函数」的规矩拆成：

- `reader/apply/createApplyTaskResult.ts`：普通 factory，只做空输入、取最新词库、表格任务/处理器分派；
- `reader/apply/types.ts`：入参 / 回执 / 上下文，视图和处理器共用一份；
- `reader/apply/{autoVocab,goldenLesson,listening,language,writing,analysis,tableTasks}.ts`：一个任务族一个处理器；
- `reader/hooks/useApplyTaskResult.ts`：只剩 `useMemo`，负责保住函数身份。

新增 AI 任务：`HANDLERS` 加一条 + 对应处理器 + 测试，不要在 hook 里继续加 if。

### 拆文件：拆**职责**，不是拆行数

超过 300 行的 hook（或 200 行但职责不单一）、或超过 600 行的普通文件，先判断它是哪一种，再决定拆不拆：

| 它是什么 | 怎么办 |
| --- | --- |
| 一堆**状态机 / 优先级判断**藏在 JSX 里（九种状态靠三元链排先后） | **拆**。拆出来能单独测「哪个状态下出现哪个按钮」，顺序错了就是二次写库 |
| 只是把一个 hook 的结果**拍平**成另一个组件的 props | **别拆**。拆了就是搬运 props，两头都得改，还多一层文件 |
| 编排器，子逻辑已经在子 hook 里（`grading` / `spellingRound` / `timers` / `spellGate`） | **只拆独立状态机**：有自己的一组状态与推进规则（队列时序 / 卡面开关 / 答题判定）才拆；只是互相传十几个 setter 的别拆，那会比编排器更难读 |
| 组合根（`ReaderApp`） | 只搬「成组的状态」出去（见 `useReaderPanels`），别为了行数把 `ReaderScreen` 的 props 改成嵌套对象 —— 那要让 4 个文件一起改 |

例子（2026-10-23）：`panels/StudyPanel` 的动作区（锤炼 / 学习释义页 / 判完等下一词 / 复习三态 /
忘了但刚选对 / 可评分 / 拼写待检查 / 等翻面）拆成 `panels/StudyActions`，配 9 条分支测试；
583 → 529 行。普通文件硬线 800；hook 硬线 500（见上一节）。

## 五、命令

```bash
npm run gates        # 收尾门禁：tsc + 全部测试 + 上帝文件 + hook 体量 + 架构 + ESLint
npm run lint         # 只跑 ESLint（hook 规则 / 禁 any / 空 catch；风格类不进来）
npm run check:arch   # 只跑架构门禁（含存量豁免清单）
npm run check:size   # 只跑上帝文件门禁（含基线）
npm run check:hooks  # 只跑 hook 体量门禁（目标 200 / 300 提醒 / 500 硬线）
npm test             # vitest run
npm run test:watch   # 开发循环
```

门禁细节与「测试怎么写」见 `docs/TESTING.md`；工作流与收尾清单见 `AGENTS.md`。
