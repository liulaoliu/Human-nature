# 测试规范（分层 / TDD / 门禁 / 踩坑）

> 这份文档是**可执行规范**：门禁在 `npm run gates`，踩坑清单是「别再犯」的记录。
> 借鉴 patrol_helper 的做法：TDD 是**方法**，分层是**选层**，门禁是**验收**。
> 组件/钩子测试环境已就绪（jsdom + Testing Library，见 §5）；浏览器能力走 §4 人工用例。

## 一、测试分层与选层判定矩阵

| 功能性质 | 必须补的测试层 | 本仓库放哪 |
|---|---|---|
| 纯逻辑（计算 / 规则 / 解析 / 键规则） | **单测**（`src/core/*.test.ts`） | 已有 123 个测试文件（`src/core` 125 个模块，除 `ports` / 夹具外都有同名测试） |
| 数据层（IndexedDB / fetch / 备份） | 单测（内存兜底实现 / 假端口） | `adapters/` 的 Memory* 实现 |
| 有状态编排（effect / 会话状态机 / 写入策略） | **钩子测试 + 把判断抽成纯函数** | `hooks/useLibraryAutoFill.test.tsx`、`hooks/useReadDone.test.tsx`、`core/libraryAutoFill.ts` |
| 路由 / 历史 / 深链接 | **纯函数单测 + 钩子测试（`MemoryRouter`）** | `reader/route.test.ts`、`hooks/useRoutedFlows.test.tsx`；用 `Link` 的组件测试包 `MemoryRouter` |
| 单个面板 / 列表 / 对话框 | 组件测试（环境已就绪；48 个面板组件 / 45 个测试文件，纯排版子组件靠父面板覆盖） | `reader/panels/*` |
| 视图模型 / 翻译层（hook 结果 → 面板模型） | **纯函数单测**：分组、动作身份、默认值 | `ReaderScreenFromModel.test.tsx`、`StudyPanelFromModel.test.tsx` |
| 浏览器能力（打印对话框 / TTS / 剪贴板 / IndexedDB 真库） | **人工用例**（§4） | 登记，不写自动化 |

**判定原则**：先问「这块判断能不能抽成纯函数」。能 → 抽出去写单测（最便宜、最稳）；
不能（纯排版/手势/浏览器 API）→ 组件测试或人工用例。**别用「跑起来点一下」当测试。**

## 二、需求完成门禁（Definition of Done，收尾逐条勾）

```
□ 先写/改测试，再写实现（TDD；至少：新规则一落地就有用例钉住）
□ 按 §1 矩阵补齐对应层；领域判断不在组件里
□ 新增 core 模块 → 同名 .test.ts（否则架构门禁 R7 失败）
□ 新增/修改整页界面 → 路由四件套齐全：可寻址、返回层级、深链失败回落、URL hook 测试
  （按 docs/ARCHITECTURE.md §三·八「新增整页界面 checklist」逐条做）
□ 新增视图模型 / 翻译层 → 纯函数测试「字段落到哪一组、动作是否保持原身份」
□ 新 hook 按 ≤ 200 行目标规划；300 行起提醒、500 行硬线，超 300 先拆职责（`check_hook_size`）
□ npm run gates 全绿：tsc + 全部测试 + 上帝文件门禁 + hook 体量门禁 + 架构门禁 + ESLint
□ 结构/分层/新增目录变化 → docs/ARCHITECTURE.md 同步
□ 新增踩坑 → 本文档 §3 补一条（编号 +1）
□ 影响面跨模块 / 动了共享层（type、core 通用函数）→ 跑全量 npm test
□ 浏览器能力相关 → §4 登记人工用例（含通过标准）
```

## 三、踩坑清单（别再犯）

1. **两个 effect 各自「读库 → 写库」= 互相覆盖**。
   现象：词库条目数在 7694/7696 之间来回跳（导出面板数字跳动）。
   根因：同一次渲染里两个 effect 从同一份快照出发，后写的覆盖先写的；再叠加「基于旧快照重算」就成了死循环。
   规矩：**同一份状态只允许一个写入方**；自动补全统一走 `core/libraryAutoFill.ts`（纯函数、幂等），
   依赖里**不放被写的状态**（要读就读 ref）。
2. **日期键别自己拼**。以前「今天」有 4 种算法（`slice(0,10)` 的 UTC、本地 0 点、减 4 小时…），
   凌晨学习和目标/连续天数对不上。现在只有 `core/activity.ts` 的 `dayKeyLocal`
   （逻辑日，**04:00 结算**，本地时区）与 `calendarDayKey`（日历日）；门禁 R6 拦自己拼。
3. **跨领域字段别让两个领域共用键**。中文「用法笔记」曾经用笔记里那个英文单词当去重键，
   结果和真正的单词词条撞车，把单词误标成「用法」（不进背单词/考试）。
   规矩：不同形状的数据有不同的键规则（`core/langPoints.ts` 的 `langPointKeyAndKind`）。
4. **自动补全必须幂等且有「终结标记」**。否则同一件事会被反复做（无限写库、AI 任务反复排）。
   例：语言点按**每篇内容签名**记账（`reader:langCollected`）；例句按条数封顶；
   语法标记写空数组表示「查过、无可标」。
5. **老数据的兼容与修复要有判据**。修早先版本的误标时不能凭猜：
   `repairLanguageKinds` 用「有 kind 但没有 `langPointId`」判定是旧数据 —— 新代码写入的一定带标记。
6. **打印/导出的选项是「范围 × 内容 × 分组」的笛卡尔积**，任何一处自己实现都会漂。
   现在统一在 `core/printPlan.ts`，面板只是收集选择（门禁会拦面板里出现 `lastPrintedAt` 之类的领域判断）。

7. **「读失败 → 写空库」= 数据全灭**（真实事故，丢过一次 7694 词）。
   链路：词库从 IndexedDB 读失败 → 拿到空库 → 加载态被置成 true → 自动补全把「空库 + 语言点」写回去。
   规矩三条：**读成功才允许写**（`libraryLoad === 'ok'` 硬闸）；**覆盖前留快照**（保留最近 5 版 +
   历史最大的一版永不淘汰）；**同一份事实存多处**（词库 / 文章 `Sentence.vocab` / 待选清单 /
   错题本 / 导出 JSON，任何一处被毁都能重建）。
   第四条（2026-10-23 补）：**整份覆盖要带版本号**。前端持有整份词库，保存就是全量 PUT；
   写回必须带 `X-Vocab-Base`（读到的那一版 `updatedAt`），服务端对不上回 409。
   测这件事要两头都测：`sqliteStore.saveVocab` 的版本校验（客户端 A/B 交叉写），
   以及 `HybridVocabRepo` 的接线（带对 header；409 先合并重试一次，仍失败才停写并落本地置脏）。
8. **「只存在于一处」的东西，出事就真没了**。能从别处救回的只有「别处还留着痕迹」的词
   （文章里的 `Sentence.vocab` / 待选清单 `reader:batch` / 错题本 / 以前导出的 JSON）；
   直接从正文点选、只写进词库的那部分救不回。
   所以新增任何「用户资产」时，先问：**它还有第二份吗？**

9. **CSS Grid 里给某一项定 `grid-row` 会把它抢到前面的列**，正文被挤走。
   现象：语言点列表的「改 / 删」跑到了左边，原文/翻译被推到右半边、来源句被截断。
   根因：自动放置算法**先**摆「行位置确定」的项（`.lp-act{grid-row:1/3}` 占了第 1 列），
   剩下正文（含 `grid-column:1/2` 的来源句）只能去第 2 列/下一行。
   规矩：左右两栏的列表用 `display:flex`（`.lp-body` 撑满 + `.lp-act` 贴右），别用「只给一侧定位」的 grid；
   组件测试断言 `.lp-body` / `.lp-act` 的从属与先后，防止再漂。
10. **TTS 兜底不能只押浏览器 `speechSynthesis`**。Linux Chromium 默认没装 `speech-dispatcher`，
    `getVoices()` 是空数组、`speak()` 静默失败；服务端 Edge 也可能因 IPv6 / 代理报 `ENETUNREACH`
    （Node 默认不走系统代理，`tools/tts-core.mjs` 显式读 `HTTPS_PROXY` / `HTTP_PROXY`）。
    规矩：**服务端本地引擎（Piper）先兜底，浏览器语音只作最后一道**；
    离线音色必须能在顶栏手动选；离线引擎没有逐词时间戳时**不要缓存空数组**，否则 Edge 恢复后也拿不回高亮。
11. **IndexedDB 不能是唯一资产库**。它按来源隔离、会被浏览器回收、多标签没有统一事务；
    数据层已改为 **SQLite 主存（`data/xueba.db`）+ IndexedDB 兜底/镜像**。
    规矩：新增用户资产先走 `core/ports.ts` 端口 → `adapters` 的 HybridRepo；schema 变更走
    `PRAGMA user_version` 迁移；服务端只加固定路由（`server/storeApi.ts`），不加任意 SQL 接口。
    详细取舍见 `docs/STORAGE.md`。
12. **写库失败后只清 `pending` = 这一块永远不再重试**。
    现象：服务临时停掉时答的题，服务恢复后不刷新就一直没进 SQLite；只有下次改到同一 section 才碰巧补上。
    规矩：失败**保留 dirty**，按 5s 起、最长 60s 的退避**整份重试**（不能只重放 pending，
    否则更早失败、已经不在 pending 里的 section 会漏）；卸载时置 disposed，别让在途请求又排定时器。
13. **测试里别直接摸全局 `localStorage`**。Node 26 自带只读全局，jsdom 又因不透明来源跳过，
    `@vitest-environment jsdom` 也不保证拿得到 —— 直接 `localStorage.setItem` 会报
    `Cannot read properties of undefined`。规矩：组件/钩子测试统一
    `installFakeStorage()`（`src/reader/testStorage.ts`），`afterEach` 还原；详见 §5.2。
14. **读接口不要顺手写库**。`HybridArticleRepo.list()/get()` 以前会把本地较新的文章 `PUT` 回服务端，
    读一次列表就 N+1 次网络写，失败还会把 repo 切成 local。规矩：读只读 + 合并；迁移放显式
    `reconcile()`，由宿主在启动时调一次；新增仓储先问「这个方法有没有副作用」。
15. **全局键盘只能有一个分发器**。各模式各挂 `window.addEventListener('keydown')` 时，靠内部
    「当前是不是我」判断，新增模式很容易一次按键触发两个动作。规矩：一律用
    `src/reader/useHotkeys.ts` + `hotkeys.ts`，按优先级只让最高层响应；同优先级才并行
    （如 ReaderApp 的 Ctrl 跟踪 + 正文快捷键）。
16. **空 `catch` 要分类**。用户资产（词库 / 学习记录 / 备份 / 待选）写失败必须
    `reportStorageFailure()`（log + 广播 `reader:storage-error`）或 `flash` 可见提示；
    可选能力（TTS、剪贴板、持久存储申请）可以保留空 catch，但要写明「失败可降级」的理由。
17. **本篇生词别再用「正文 ∩ 词库」算**。那会把总词库里恰好出现的 the / is / are
    自动算进新文章、带编号，用户根本没在这篇标过。规矩：本篇只认 `library.articleEntries`
    （SSOT 在 `core/articleVocab.ts`）；编号走 `core/articleNums.ts`，语境释义走
    `core/articleMeaning.ts`。语言点也收进按篇条目，但只有普通单词参与正文编号。
18. **替换旧资产要先写新的、再删旧的**。录音曾先 `repo.remove(旧 take)` 再 `repo.save(新 take)`；
    IndexedDB 配额满时新录音没存进去、旧的已删，这一块两条都没了。规矩：先保存成功，再清理旧版本；
    失败时写 `SessionState.error` 等可见提示，且 `stopRecording()` 自己不 reject（调用方多是 `void`）。
19. **元素级脏数据要逐条丢，不能整批吞**。`JSON.parse` 成功 ≠ 数据可用：活动数组里一个 `null` /
   `{day: 5}` 就能让 `addActivity` 抛异常，外层 catch 把今天这笔正常记录也一起丢了；AI 跑批的
   `results` 里一个缺 `raw` 的元素会让整批作废。规矩：跨边界先过 `normalizeActivity` /
   `normalizeAiResults` 这类守卫，返回「好数据 + 丢弃数」；`localStorage.getItem` 本身也要走
   `reader/storage.ts` 的 `readRaw`（隐私模式下 getItem 会抛）。
20. **语言点旧键会「占住」同名单词**。早期 usage 笔记拿笔记里的英文词当 lemma（如 `mantra`），
   于是同名单词被当成「用法」、手动加词永远合并进去。规矩：`repairLanguageKinds` 先把旧笔记的
   lemma/id 改成整条文本键（并按句重映射 `articleEntries`），**再去重**；顺序反了会在去重时把
   「笔记 + 单词」合并掉。迁移测试要同时断言「笔记改名」和「同名单词能新建」。
21. **批量动作不能各自拿渲染时的旧词库连跑**。一键「挑词 / 补齐 / 例句 / 校正 / 混淆」如果同时调用
   各按钮的回调，后一个 `persist` 会覆盖前一个（闭包里还是旧 `library`）。规矩：每步读
   `libraryRef.current`，上一步 persist 后同步更新；例句放在校正原形之前（否则旧词形对不上）；
   按钮用 `busy` 防重入。测试用可更新的假 ref + persist，断言调用顺序和最终库不丢步骤。
22. **待选词提交必须带来源，不能默认成「手动」**。`commitBatch` 过去只传 `origin`，AI 自动标词 /
   离线词典挑词整批提交后全变「手动」，用户以为自己点过。规矩：`BatchItem.via` 从产生处一路带到
   `markWord`（手动点选 `manual`、词典 `dict`、AI `ai`、听写 `auto`）；旧待选没有 `via` 时提交记
   `batch`。**不要按加入时间反推来源**：旧条目没有 `via` 就显示「旧数据」，不猜是 AI / 词典 / 手动。
   来源合法值只在 `core/vocabVia.ts`（`isVocabVia`），localStorage 读回先过守卫。
23. **易混项来源也要在写入边界标**。`VocabItem.confusables` 有两个写入方：AI 混淆项任务
    （`core/aiApply.ts`）和离线词典（`useDictTools.confuseFromDict`），过去没有来源字段，
    界面分不出。规矩：`applyConfusables` 必须显式传 `'ai' | 'dict'`；旧数据没有
    `confusablesSource` 就不显示来源，不按内容/时间猜。合法值与标签只在
    `core/vocabConfusables.ts`（`isVocabConfusableSource`），备份 / localStorage 读回先过守卫。
24. **词条核心字段要逐字段记来源，不要一条 `status` 管全部**。音标 / 词性 / 中文释义 / 英英释义
    可能来自 AI、离线词典或手动；过去 `status === 'edited'` 会把整条锁死，AI 补不了没动过的字段。
    规矩：写入边界给 `fieldSources[字段]`（`ai` / `dict` / `manual`）；`editItem` 只给实际改过的字段标
    `manual`；AI 覆盖判断统一走 `isFieldLocked`，旧数据没有 `fieldSources` 时保持整条锁。
    词典只填空，因此只跳过 `fieldSources[字段] === 'manual'`（用户手动清空的不再补）。
    备份 / localStorage 的 `fieldSources` 先过 `core/vocabFields.ts` 的清洗。
25. **「暂停」别和「归零」挤在同一个计时 effect 里**。加暂停时顺手把 `paused` 塞进 deps，
    一开卡内编辑 effect 就重跑、顺手 `setCardSeconds(0)`：计时归零、锤炼阈值跟着倒退，
    保存后从 0 重新「烫」。规矩：`useStudyTimers` 里拆成两个 effect ——
    **换卡 / 换轮才归零**（deps 不含 `paused`），**跑表看 `paused`**；暂停前先把未落盘秒数补记，
    暂停期间不推进锤炼阈值、不计学习时长。测试钉住「暂停 10 秒计时不变、恢复后接着走」。
26. **「忘记」不再封顶：练到用户自己说认识 / 模糊为止**（2026-10-21 改版）。
    旧规则「每卡每轮最多 3 次」会在第 3 次之后把一直记不住的词放过，等于替用户决定「可以了」。
    规矩：`planExtra` 只对「忘记了」追加到队尾，**不限次数**；「认识 / 模糊」都是收尾，不再追加
    （模糊本身就是「有印象但没把握」的终点）。代价是用户一直点忘记时这一轮做不完——停不停由用户
    决定（切下一个 / 结束），程序不替他跳过；复习侧靠 `again → relearn` 把它排进下次复习队列最前。
    别再引入「到上限就跳过」的逻辑；要改先改 `core/vocab/extra` 与那组测试。
27. **`repetitions === 0` 不等于「新词」**。评「忘记」/ 拼错都会把它归零；如果队列还按它筛，
    「记住过又忘」的词会从复习队列消失（`buildReviewQueue` 过去要求 `repetitions > 0`），
    还会重新占每日新词配额。规矩：新词只看 `isFresh`（reps 0 + interval 0 + due null + 非重学），
    学过与否看 `hasReviewHistory`，重学看 `ReviewState.relearn`。答错后走复习队列最前，
    不再走「新学习」。
28. **拼写题不能用词形还原兜底，判错也不能给第二次输入**。过去 `isCorrect` 对 `ran` / `run`
    做 lemma 兜底，拼写题里「ran」被判对，于是「拼错 → 不认识」永远触发不了；
    锤炼里的拼写还会留着输入框让人反复试，等于把考试变成抄写。规矩：
    `STRICT_SPELLING`（spell / ear / define）只认拼写本身；拼错只判一次，由
    `markSpellingMiss` 写 again + `relearn` + 「不认识」，会话把词重排并**锁住下一题 / 退出**，
    确认后才继续；重学卡先看词、再揭示、再强制锤炼，不直接进拼写题。
    不要用组件本地 state 判对错（`spellingMatches` 是唯一口径）。
29. **选「忘记了」就是确实忘了，直接落库，不弹二次确认**（2026-10-24 改）。早期版本里，
    释义关 / 锤炼刚考过词义，用户紧接着点「忘记了」会先停在确认条（确实忘了 → again；其实记得 → hard），
    理由是「两个信号矛盾」。实测这步太冗余——用户点忘记已是明确表态，多一步确认反而打断节奏。
    现在直接按 again 落库（repetitions 归零、进入重学），不偷改分、也不弹窗。
    `markUnknown`（「不认识」标签）仍是另一条显式动作，与评分分开。
30. **`<p>` 里塞 `<div>` 会让 React 刷屏，而且跨组件才看得出来**（2026-10-23）。
    语言点由 `LanguageLines` / `LangPhrases` 渲染，当时用的是 `<div className="lang-line">`，
    而它被挂在正文段落的 `<p className="para">` 下面 —— 单看任何一个文件都合法，
    合起来就是非法嵌套，console 里一串
    `validateDOMNesting(...): <div> cannot appear as a descendant of <p>`；
    真机上浏览器还会按容错规则**提前闭合 `<p>`**，把后面的结构挪位。
    规矩：会进 `<p>` 的组件一律用 `<span>` + CSS 拿回块级外观（`.lang-line` 的 `display:block` 就是这么来的）。
    两道闸：门禁 **R8**（`tool/check_architecture.mjs`，跨组件静态扫「`<p>` 里引用的组件渲染树有没有块级标签」）
    + `src/reader/panels/domNesting.test.tsx`（直接量渲染后的 DOM，不依赖 React 的 dev 警告）。
    **别用 `console.error` 断言 `validateDOMNesting`**：那条警告按 (childTag, ancestorTag) 全局去重，
    同文件里前面用例触发过，后面就永远绿。
31. **降级链的 bug 会把主路径一起带崩**（2026-10-23）。阅读页点任意一句，`/api/tts` 全 502：
    `tts failed: listPiperVoices is not defined`。而 Edge TTS 本身是好的（单独探针 1.9 秒出 14KB）。
    原因在 `tts-core.mjs` 的 `synthWithFallbacks`：兜底候选写在循环头里
    `for (const attempt of [target, ...fallbackTargets(target)])` —— 数组在**尝试 Edge 之前**就展开，
    于是兜底代码里一个笔误（`listLocalVoices` 写成没导入的 `listPiperVoices`）每次都先抛
    ReferenceError，主路径根本没机会跑；错误还被外层 catch 成 502，看起来像「TTS 服务挂了」。
    规矩：**兜底候选等主目标真的失败之后再解析**，且解析失败只丢兜底（`console.warn` 出来），
    不许影响主路径。`tools/tts-core.test.mjs` 已钉住 `localFallbackTargets` 不抛异常 + 候选形状合法。
    排查口径：TTS 502 先看响应正文里的 `tts failed: ...`，那是真实异常消息，别只看状态码。
32. **改后端入口文件名要连「已安装的服务单元」一起改**（2026-10-26）。服务突然起不来，
   `node server/status.ts` 只说「端口 5173 无响应」，看不出原因；`systemctl --user status` 才是真相：
   `ExecStart=.../server/watchdog-cli.js`，日志每 2 秒一条 `Cannot find module`（restart counter 一路涨）。
   根因是后端 `.js → .ts` 迁移只改了 Windows 的 `.cmd` / VBS 和 systemd 模板，
   **Linux 的 `启动服务.sh` / `停止服务.sh` 还写着 `server/status.js`、`server/stop.js`、`server/silent-start.js`**；
   而 `~/.config/systemd/user/shadowing-reader.service` 是迁移前生成的，模板改了它不会自己更新。
   规矩：入口文件改名（迁移 / 重命名）时，两套启动脚本 + 模板 + **已安装单元**四个落点一起改，
   装过自启的机器要重跑 `./安装开机自启.sh`。现在 `启动服务.sh` 会先读单元里的 `ExecStart`，
   目标文件不存在就按当前模板自动重装，避免再出现「无休止重启但没人知道为什么」。
   排查口径：服务「没启动」先看 `systemctl --user status`（ExecStart / 退出码）和
   `journalctl --user -u shadowing-reader.service -n 50`，别只信 `status.ts` 的端口探测。
33. **「盖在面板上的弹层」不能只占 URL 的同一个 `panel` 格**（2026-10-26）。速读里点「语言点」，
   界面直接跳回阅读主界面：语言点编辑器打开时把地址从 `/p/speed` 换成 `/p/lang`，
   `useRoutedPanels` 按「URL 里写的面板」把速读关掉了（`lang` 是 flow，布尔面板全置 false）。
   可它明明是 `.lang-editor-overlay` 居中弹层、`useSpeedReadSession` 还专门用 `langEditorOpen`
   屏蔽速读快捷键 —— 设计上就该叠在速读上面。
   规矩：**浮层和整页会话分开**。浮层（`OVERLAY_FLOWS`，目前只有 `lang`）走
   `/p/<布尔面板>/<浮层>`，`ReaderRoute` 里是 `panel` + `overlay` 两格：
   打开保留底下那层、关闭 replace 回它、浏览器返回只关浮层。测试钉在
   `route.test.ts`（解析/构造）、`useRoutedFlows.test.tsx`（push/replace/返回/回落）、
   `route.panels.test.tsx`（`/p/speed/lang` 下速读仍然开着）。
34. **TTS「降级期」不能把兜底引擎一起跳过**（2026-10-27）。Edge 偶发连不上时控制台报
   `GET /api/tts?... 502`，而 Piper 明明装着、上一句还能出声。两个独立缺陷叠在一起：
   - `synthWithFallbacks` 里主引擎在冷却期（`edgeDownUntil`）时只 `continue` 跳过，
     而 Piper 候选只在「主引擎失败」的 `catch` 里入队 → 冷却期内每个**新**句子直接跳到循环末尾，
     抛 `tts failed`，**2 毫秒**就 502（缓存里已有兜底文件的句子仍能 200，所以看起来「偶发」）。
     现在主引擎冷却时由 `planAttempts`（纯函数）直接给出兜底队列；主引擎正常时仍保持惰性解析，
     不许回退成 §3-31 那种「兜底 bug 把主路径带崩」。
   - 兜底 `.local.wav` 刚写完时 Edge 冷却可能刚好到期，`pickAudio` 不再认这份兜底文件，
     外层抛 `tts produced no audio` 也是 502。现在 `synthWithFallbacks` 直接返回本次落盘的
     `{ file, ext }`，不再让调用方二次按冷却期猜文件。
   排查口径：502 先看响应正文（`tts failed: ...` / `tts produced no audio`）；冷却期行为可以直接
   `HTTPS_PROXY=http://127.0.0.1:1` 起探针连续要三个新句子验证。
   Edge 本身偶发失败多与 `HTTPS_PROXY` 指向的本机代理有关（`node-edge-tts` 握手没有连接超时，
   卡住时只能靠 `SYNTH_TIMEOUT_MS` 兜），缓存目录里 `.mp3.local.wav` 多于 `.mp3` 就是信号。
35. **D老师小课堂：AI 结果不能写错文章，重新生成不能清进度**（2026-10-27）。
   AI 任务带 `articleKey`，应用前校验；用户切文章后结果对不上就提示「文章已切换，未应用」。
   金句课内容 `SavedArticle.golden` 与每句进度 `LearningData.goldenDrills` 分两条线：
   重新生成只换内容，进度按 `drillKey = 句子 + 目标` 匹配，内容变了旧记录失效但不删除。
   统计默认**按句独立**（同一词块在多句各算一次）；「本课去重」是显式开关，只影响取目标/计数。
   SQLite v9 加 `golden_drill_records`；`v7` 迁移里 `saveDerivedBaseline` 会读整份学习记录，
   所以 v7 块必须先把 v8/v9 表建好，否则老库打开报 `no such table`。
   AI 目标必须逐字出现在原句；编造/重叠/重复的片段在 `normalizeGoldenTargets` 丢弃。
   测试钉住：`core/golden` / `goldenProgress` / `goldenAi` / `useGoldenDrill` / `exportApi` 的
   “旧备份不冲掉金句课”“AI 只返回部分句子”“去重开关可关”“首答错重练不降级已掌握”。
36. **等元素出现 ≠ 等原生事件监听挂上**（2026-10-28）。`FishLayer` 的 `wheel` 监听挂在
   `url` 就绪后的 effect 里；测试只 `waitFor(img)` 时，并行门禁下偶尔第一次滚轮被吞
   （单独跑必过，全量跑连续两次 `expected 76 to be greater than 76`）。
   事件型断言要写成 `await waitFor(() => { fireEvent.wheel(...); expect(结果) })`，
   别只等元素渲染出来就立刻派发原生事件。
37. **会话快照写 localStorage 会把「用例之间」串起来**（2026-10-29）。`useGoldenSession` 把
   「人走到哪一步」写进本机快照，`openGolden()` 再读回来恢复视图。`useGoldenDrill.test.tsx`
   没装假 storage，上一条用例停在 `drill` / `summary`，下一条 `openGolden()` 一开就不是 `home`，
   于是「没完成遣词造句不让进逆向回顾」按声明顺序必红——**单跑那一条又是绿的，看起来像 flaky**。
   规矩：**只要被测代码会读写 localStorage，就在文件里 `installFakeStorage()`**（`beforeEach` 装、
   `afterEach` 还原，见 `src/reader/testStorage.ts`）；只写 `// @vitest-environment jsdom` 不够，
   jsdom 的 storage 在同一文件的所有用例之间是共享的。
38. **`absolute` 悬浮卡会撑大滚动区，列表最后几条一 hover 就跳/闪**（2026-10-31）。
   现象：学习历史鼠标移到最后 1–4 条记录上，列表上下抖、卡片闪。根因：卡片是列表行的
   `position:absolute` 子元素，出现在视口底部时把滚动高度撑大，滚动条出现/消失改变可用宽度，
   行位移后鼠标离开又收起，形成循环。
   规矩：悬浮卡用 `position:fixed` + 视口坐标（不参与布局），靠近底部时 `translateY(-100%)` 向上翻，
   加 `pointer-events:none`，滚动/改窗口大小时直接收起；别再改回 `absolute` + `:hover` 显示。
   历史行和错因行共用 `WritingHoverCard`，改一处两边生效。
39. **服务端测试里不能静态 `import 'node:sqlite'`**（2026-11-06）。
   现象：`server/sqliteStore.test.ts` 写 `import { DatabaseSync } from 'node:sqlite'`，
   `vitest` 报 `Error: Failed to load url sqlite (resolved id: sqlite). Does the file exist?`
   根因：vite 的解析在这个入口下把 `node:` 前缀丢了，当成普通包名找。
   规矩：测试里也走 `createRequire(import.meta.url)('node:sqlite')` 拿构造函数，
   类型用 `import type { DatabaseSync as SqliteDatabase } from 'node:sqlite'`；与
   `server/sqliteStore.ts:65-75` 的写法保持一致。顺带：`tsconfig.server.json` 吃不下 `src/` 的模块
   （NodeNext 要求显式扩展名、lib 只有 ES2022），服务端测试别 import 前端常量，
   两边共用的白名单用**契约测试**盯（`server/learningContract.test.ts`）。
40. **别用 PowerShell 文本往返改仓库里的中文源码**（2026-11-06）。
   `Get-Content -Raw` + `Set-Content` 会把 UTF-8 当 ANSI 读回，中文变 `鏈嶅姟绔`，行结构也会被合并。
   规矩：改 `.ts / .md` 只用编辑器（或 read + edit），保持 UTF-8 无 BOM；pwsh 只用来跑命令、查状态。
41. **没有范句的写作题别硬塞一个假 `model`**（2026-11-07）。`GoldenExamItem.model` 是必填字段，
   但拷打造句本来就没有要模仿的句子；若拿「run（跑）」拼一个塞进 `model`，批改提示词会变成
   「范句：run（跑）」，AI 会以为要仿写这串东西。现在 `buildWritingFeedbackPrompt` 在 `model`
   为空时只输出「要求用上」，题面自己说明用哪些词；新增没有范句的写作题照这个口径，
   别在视图里另拼一份提示词。
42. **「只对新库生效」的迁移 DDL 等于没写**（2026-11-23）。`answer_events` 的唯一索引写在 v7 的
   `CREATE TABLE` 旁边，但老库 `user_version` 早就越过 7，那条 `CREATE UNIQUE INDEX IF NOT EXISTS`
   从来没跑过；`INSERT OR IGNORE` 于是变成纯追加，1209 条事件被写成 48 万条。
   规矩：① 老库要修的东西放**新的 schema 版本**（v14 先去重再建索引），并在迁移后断言索引存在；
   ② append-only 表必须有唯一约束，否则 `OR IGNORE` 不起作用；
   ③ 整库级的活（`quick_check` / `VACUUM` / 每日备份）**不许在请求路径同步跑**（node:sqlite 是同步 API），
   一律走 `server/sqliteMaintenance.ts` 的 worker；首个请求只做必须同步的 schema 迁移。
43. **「写完回读整库」是看不见的性能坑**（2026-12-04）。保存 / 删除 / 改名 / 导入之后都写
   `setSaved((await repo.list()) ?? [])`，1,033 篇时每存一次就把整库过一遍，界面像卡住。
   规矩：单篇写路径一律 `setSaved((prev) => applySavedPatch(prev, { upsert: [a] }))`（`src/core/savedList.ts`），
   只有**整库级**操作（备份覆盖/合并导入）才允许全量刷新。另外改这块有两个容易写错的口径：
   ① `orderSavedArticles` 必须与 `repo.list()` 同序（`updatedAt` 倒序 → title → id），
   **不是** `articleOrder` 的「组名字母序、单篇最后、组内 createdAt 旧→新」（那是阅读顺序）；
   ② 新文章的 `createdAt` 要在 `save()` **之前**定，老数据缺它就留空让仓储沿用库里的 `created_at`，
   别拿 `new Date()` 盖掉建立时间。改动后至少跑 `useReaderDoc.test.tsx` / `useArticleImport.test.tsx` /
   `exportApi.test.ts` / `savedList.test.ts`，其中前两个各有一条断言「`repo.list` 没被调用」。
44. **目录分页之后，标题搜索不能留在客户端做**（2026-12-04）。`ArticlePicker` 原来是在本地
   `saved` 数组上 `filter(title.includes(q))`。分页一上，`saved` 只有当前书的第一页（100 条），
   本地过滤等于「只在已加载的几十篇里搜」—— 标题明明在库里，用户却搜不到，而且**不报错**。
   规矩：搜索词发给服务端（`?q=`），SQL 里 `title LIKE ? ESCAPE '\'`，通配符 `%` `_` `\` 必须先转义
   （`server/articlePaging.ts` 的 `likePattern`），否则搜 `100%` 会命中整库。
   两个容易漏的点：① 游标要按「范围 + 搜索词」分开存（`catalogKey`），否则在搜索结果上点
   「加载更多」会拿搜索的游标去翻全量；② 搜索词要**去抖**（250ms），清空要**立即生效**。
   改动后跑 `useArticleBootstrap.test.tsx` / `ArticlePicker.test.tsx` / `server/sqliteStore.paging.test.ts`。
45. **「删除本篇数据」不能只清 localStorage 再走 `savePartial`**（2026-12-29）。`answer_events` /
   `back_translation_records` / `golden_drill_records` / `writing_error_progress` 在服务端是
   append-only / 只 upsert，前端把条目滤掉后同步不会删 SQLite 的行，刷新又「复活」。规矩：删学习记录要
   有明确的 `POST /api/store/learning/purge-article`（按 `articleIds` + 被整条删掉的 `itemIds` 直接
   DELETE，删前拍 `before-purge-article` 快照），本地 setter 同步清理；文章 / 词库的归属键统一用
   `core/articlePackage.ts` 的 `articlePackageAliases`，引用同时匹配 `articleId` 和 `fileName`。
   测试钉住：`core/articleReset.test.ts`、`useArticleDataReset.test.tsx`、
   `server/sqliteLearning.purge.test.ts`、`server/storeApi.test.ts`、`ReaderApp.integration.test.tsx`。
46. **管线批量处理/词库缓存/保存回退的坑**（2027-01-01）。`stage-dict-batch` 和 `stage-advance` 现在会在
   同一进程里跨篇复用内存词库与 compact 基线（`new/ai-pipeline/lib.ts` 用 `/vocab/meta` 的 `updatedAt`
   校验，`saveLibrarySmart` 成功后更新缓存、409 清缓存；`stage-dict-batch` 整批只在 409 时重载并重试一次）。
   几个容易踩的点：① `stage-dict-batch` 的 `enrichWithDict` 只喂新增/缺口条目的子集再按原索引合并，
   `dictLemmaPairs`/`dictConfusables` 只扫本批未查过的引用（`WeakSet`），别把整库 28k 条反复查；
   ② 磁盘/进程缓存不能只信内存，必须让 `/vocab/meta` 校验或准备 409 重试；③ 多篇 `stage-advance`
   批次输出用 `@@ADVANCE_BEGIN/END` 包裹，解析必须处理崩溃留下的不完整 block（daily 回退单篇
   `runAdvance` 走原有重试）；④ `saveModeOfLine` 不能把 `save=delta-not` 当成 delta；
   整库回退时 `lib.ts` 打 `WARN saveMode=put`，daily 末尾输出 `保存统计` 并告警 `put>0`。
   测试钉住：`src/core/vocab/delta.test.ts`、`src/core/dictEnrich.test.ts`、
   `server/vocabDelta.test.ts`、`new/ai-pipeline/pipeline.test.mjs`（`node --test` 11 项）。

## 四、人工用例（自动化覆盖不到的，登记在此）

| 场景 | 步骤 | 通过标准 |
|---|---|---|
| A4 打印 | 侧栏「🖨 打印 / 导出…」→ 选内容/范围/分组 → A4 打印 | 新窗口版式正确（3 栏、词组带类型小标）、打印后条目变「已打印」 |
| 离线词库/例句 | 装好 `public/ecdict.tsv` / `tatoeba-en.tsv` 后刷新 | 生词卡自动有音标/释义/离线例句；控制台无报错 |
| 离线词典一键处理 | 侧栏「选词·分析」→ 📖 离线词典 → ⚡ 一键处理 | 依次完成挑词 / 补齐 / 例句 / 校正 / 混淆；处理中按钮禁用；最终词库保留全部步骤结果，不互相覆盖 |
| 速读悬浮释义 | 速读里悬浮已收录的词 | 显示释义；未开「选词模式」时点词有提示（不是静默） |
| 语言点自动收藏 | 跑一次「语言点」AI 任务并粘回 → 刷新 | 侧栏「语言点」页签出现词组/习语/用法；删掉一条后刷新**不会**自己回来 |
| IndexedDB 持久化 | 加几个生词 → 刷新 → 换文章再回来 | 词库在；来源文章/句子正确 |
| 离线 TTS（Kokoro） | `npm install` 后跑 `./tools/install-kokoro.sh`；Windows 跑 `powershell -ExecutionPolicy Bypass -File tools\install-kokoro.ps1`（HF 直连失败加 `-Proxy http://127.0.0.1:7897` 走 Clash Verge），模型默认落到 `<repo>/.kokoro/model`（也可用 `KOKORO_MODEL_DIR` 指定；`voices/*.bin` 随 `kokoro-js` 包）→ 重启服务 → 刷新 → 音色选「离线 · 本地语音」里的 Kokoro → 读本句。装完先看 `GET /api/tts/engines` 的 `local.reason` 是否 `ok`，以及 `voices` 里有没有 `local:kokoro-*`；Windows 有 GPU 时看服务启动日志出现 `[tts] Kokoro 使用 DirectML 加速`，首次读本句应接近 Piper（本机 5 秒句子约 1.8 秒，短句约 0.8 秒；无 GPU/驱动不支持会自动回退 CPU，可用 `KOKORO_DEVICE=cpu` 强制对比；改过 `.kokoro/dml-model` 补丁版本后首次会重建缓存） | 有声、不联网、比 Piper 自然；DML 与 CPU 听感一致、无高频金属声；无逐词高亮可接受（点词退化为「截取该词到句尾」播放，不整句重来）；切回 Edge 后恢复 |
| 离线 TTS（Piper，旧引擎） | Linux：跑 `./tools/install-piper.sh`；Windows：`piper.exe` 放 `%LOCALAPPDATA%\piper\`、模型放 `%LOCALAPPDATA%\piper\voices\`（或 `PIPER_BIN` / `PIPER_VOICES_DIR` 指定）→ 重启服务 → 刷新 → 音色选「离线 · 本地语音」里的 Piper → 读本句。装完先看 `GET /api/tts/engines` 的 `local.reason` 是不是 `ok` | 有声、不联网、明显比系统机器人音自然；无逐词高亮可接受；切回 Edge 后恢复 |
| 本地引擎失败 → 浏览器语音 | 临时改空模型目录（Kokoro：`KOKORO_MODEL_DIR=/tmp/empty`；Piper：`PIPER_VOICES_DIR=/tmp/empty`，另一引擎也临时不可用）重启 → 刷新 → 手动选对应离线音色 → 读本句 | 退回浏览器语音，不报 502；控制台提示本地离线语音失败 |
| TTS 自动兜底 | 让 Edge 不可用（断网 / 代理坏）→ 读本句 | 仍出声（依次尝试 Kokoro → Piper → 浏览器语音）；约 20 秒后自动回头重试 Edge（本地引擎失败各自冷却 60 秒） |
| Chromium 浏览器语音兜底 | 装 `speech-dispatcher` 后重启 Chromium → 停服务 → 读本句 | 浏览器语音有声；控制台无 `speechSynthesis` 报错 |
| SQLite 主存 / 迁移 | 先在有旧 IndexedDB 数据的浏览器打开新版 → 刷新 → 查 `data/xueba.db` | 词库/文章迁到 SQLite；刷新后仍是同一份；停服务后页面仍能读 IndexedDB 兜底 |
| SQLite 导出 | 浏览器打开 `http://localhost:5173/api/store/db` 或 `/api/store/export?download=1` | 下载 `.db` / JSON；`sqlite3 data/xueba.db '.tables'` 能看到 `vocab`、`articles`、`words`、`article_sentences`、`lang_points` |
| 完整 JSON 备份 | 侧栏「导出全部（备份）」→ 清空 localStorage 或换浏览器 → 「导入备份」 | 复述、每天背过的词、略读标记、按篇/题型统计也恢复；同一份备份「合并导入」两次：第二次按文件指纹直接跳过并提示（不同备份仍按天累加学习时长/活动） |
| 文章包跨机迁移 | A 机：打开一篇已保存的文章（跑过 AI / 标过词）→ 打印 / 导出 → 范围「本篇」→ 🗂 文章包 JSON；B 机：侧栏「合并导入」选这个文件 | 文章正文与 AI 翻译 / 语法 / 语言点都在；这篇的生词、按篇收录、练习 / 错题 / 写作 / 回译 / 复述 / 读完也回来；用「导入备份（覆盖）」选文章包会被拒绝并提示改用合并导入 |
| 删除本篇文章数据 | 打开一篇有翻译 / 语言点 / 金句 / 本篇生词 / 学习记录的已保存文章 → 顶栏「删除本篇文章数据」→ 3 秒内再点「确认删除本篇文章数据」→ 刷新并查库 | 文章只剩正文（句子默认态、无翻译/语法/语言点/金句）；词库中这一篇的按篇收录与引用消失、仅属于本篇的词条删除、共享词条别篇语境保留；练习/错题/读完/写作/回译/复述/略读/题型/答题事件/金句进度/错因状态与每日学词/目标块进度中本篇数据消失；其他文章与全局活动统计不动；两点确认超时自动取消 |
| 生词浏览页范围 / 筛选 | 侧栏「全部生词」或「本篇生词」→ 切范围 / 类型 / 搜词 / 多选日期（热力图 13/26/52 周或列表，近 7/30 天快捷）/ 状态 → 点 Anki / A4 | 列表和计数跟着变；本篇默认不含已掌握、显示篇内编号；批量导出只含当前筛选结果；本篇 / 选篇 A4 按篇出行、分组标题带篇内条数，打印后只刷新对应篇的「已打印」；刷新或复制地址仍回到同一组筛选，返回键不逐步经过每次输入；搜索写 URL 有 250ms 防抖；「待复习」跨过到期点约一分钟内自动出现 |
| 生词浏览页深链接 | 把带 `?kind=word&q=...&days=...&status=due` 的地址贴到新标签页 / 无痕窗口 | query 被解析成同一组筛选；坏值 / 不存在的日期回落到默认，不白屏 |
| 每篇生词独立 | 词库里先有几篇生词 → 新建/打开一篇没标过词的文章 | 侧栏「生词本 · 本篇」为空、正文没有编号/高亮；总词库里有的 the / is / are 不自动进来 |
| 按篇编号 / 删除 | 同一篇依次加 3 个词→删中间一个→重新打开 | 编号按加入顺序 1..n，删除后紧凑重排；删词只从本篇消失，全库/别的篇仍保留 |
| 按篇打印 | 两个不同篇都收同一个词 → 分别 A4（本篇） | 各自打印自己的清单与编号；打印后只影响当前篇的「已打印」状态 |
| 录音配额满 | 用 DevTools 把站点存储配额限制到很小 → 在速读复读里录一条 | 出现「录音保存失败…旧录音已保留」；上一句旧录音仍能回放；控制台无 unhandled rejection |
| 开麦瞬间中止 | 复读连续跟读点空格后，在麦克风授权/开麦返回前再按一次空格 | 最终不录音、不生成录音，麦克风指示关闭；再按空格能正常开新一轮 |
| 新词配额跨结算点 | 把系统时间调到 03:59，打开阅读页并加入新词 → 等到 04:00（或调时间触发） | `newToday` 当场归零；刷新后仍是新学习日的 0 |
| 写入失败自动补写 | 停掉后端服务 → 答几题（localStorage 有记录）→ 重新启动服务，**不刷新页面** → 等约 5–10 秒 → 查 SQLite | `data/xueba.db` 的 `practice_records` 等表补上新记录；`localStorage` 的 `reader:learningDirty` 被清掉 |
| schema 迁移备份 | 用旧版本创建的 `data/xueba.db` 启动新版 | 启动日志有「迁移前备份」；`data/backups/xueba-v<旧版本>-*.db` 存在，保留最近 5 份；同次启动还会生成当天 `xueba-daily-*.db`（保留 7 天） |
| 备份损坏自愈 | 停服务 → 把当天 `data/backups/xueba-daily-*.db` 覆盖成任意文本 → 重启 | 日志出现「当天备份校验失败，重新生成」；备份文件恢复为可 `quick_check` 的正常库 |
| 速读 · 语言点输入框 | 非护眼深色主题 → 速读 → `＋ 语言点` → 在「结构 / 语法」里输入 | 输入文字与光标清晰可读（深底浅字）；切护眼主题后为白底深字 |
| 速读 · 打开/关闭语言点 | 速读任意一句 → 顶栏「语言点」→ 保存或取消 → 浏览器返回一次再重进 | 弹层盖在速读上、底下速读不消失；地址是 `/p/speed/lang`；关闭后回到原来那一句（不是阅读主界面）；返回键先关语言点、再关速读；刷新 `/p/speed/lang` 不白屏 |
| 学习记录「重建并核对」 | 侧栏「统计」→ 底部「重建并核对」 | 服务在跑：提示「核对一致」或列出差异项（只读，不改本地）；服务没起：提示重建失败，页面数据不变 |
| 回译训练 / 存档 | 顶栏「🔁 回译」→ 选一句写英文 → AI 批改（没 key 时复制提示词、粘回 JSON）→ 退出重进/刷新 → 历史 | 提交前不显示原句；批改后有分数、原文对照、专名不计分提示；记录（中文/答案/原句/批改）重启后仍在，文章删了也能在「全部」历史回看 |
| 旧地址兼容 | 浏览器打开 `/reader.html#/a/<slug>`（收藏夹里的老链接） | 地址栏 `replaceState` 成 `/reader/a/<slug>`，文章正常打开；普通路径不被改写 |
| dev SPA 回落 | dev server 跑着时（5174）：`curl -s -o /dev/null -w '%{http_code} %{content_type}' http://localhost:5174/reader`；再试 `/reader/a/x`、`/assets/nope.js`、`/reader/missing.js` | `/reader` 与 `/reader/a/x` 返回 `200 text/html`；两个带扩展名的缺失资源返回 `404`（不能回落成 HTML） |
| D老师小课堂 · 完整闭环 | 打开一篇有译文/语言点的文章 → 顶栏「🖋 D老师小课堂」→ 选金句 → 填空 → 拼句 → 小结 → 本句仿写 → 逆向回顾（先默写，再故意点「看答案」） | 每一步有即时反馈；首答全对才算掌握；直接看答案不算掌握；进度刷新后还在；总结页可导出 Markdown |
| D老师小课堂 · AI 金句课 | 点「AI 生成本课」或跑一次 `D指导指导指导` | 本篇没有金句课时生成；生成后 D指导 不再排这一项；文案显示 D老师小课堂；切到别的文章后旧结果不会写进新文章 |
| D老师小课堂 · 旧备份 | 用没有 `golden` / `goldenDrills` 的旧备份做「合并导入」 | 现有金句课和进度保留；文章正文/词库正常合并；不报错 |
| D老师小课堂 · 去重开关 | 选金句 → 打开「本课去重」→ 换一门课再回来 | 同一目标只在第一句练；关掉后目标恢复；统计按去重口径变化 |
| D老师小课堂 · 待回顾 / 去仿写 | 掌握至少一句后隔天打开课程页；总结页点「去仿写」 | 首页出现「待回顾（N 句）」，只过已掌握且今天没回顾的句子；仿写页范句是金句、`mustUse` 带本课词块 |
| D老师小课堂 · 重练不降级 | 已掌握一句 → 点「再练一次本句」→ 故意首答错 | 本轮不算掌握，但历史「已掌握」不被抹掉；记录仍可待回顾 |
| D老师小课堂 · 细碎填空 | 选含 `keep up with` 的句子 → 开始练习 | 先出现 `keep up [with]`，本组正确后进入 `keep [up with]`，再进入整块；本组正确后「检查」禁用、自动聚焦下一组第一个空；检查出错会聚焦第一个错的空；拼句仍是语言点块 |
| D老师小课堂 · 填空大小写 | 填空输入 `FOR EVERY DAY` / 全小写 | 都判对；大小写、首尾标点差异不影响 |
| D老师小课堂 · 语言点全量 | 用带多个 phrases/idioms/collocations/usage 的句子生成本地课；再跑一次 AI 合并 | 本地语言点不被固定 6 个截断；短句目标少、长句最多 20；AI 只补不覆盖；usage 全进小结，非逐字语法进 pattern/tense/note |
| D老师小课堂 · 快捷键 | 填空按 Enter；拼句按 Enter / X / S；回顾按 Ctrl+Enter / H / X / E；按 Esc | 按钮有 kbd 提示；输入框里 R/Q/E/S/X 不抢输入，Enter 提交，Esc 退出 |
| D老师小课堂 · 整句渐进 | 选一句有多个语言点的句子 → 本课设置保持「整句渐进」→ 开始填空 | 先走语言点细碎轮，再出现「一个词」轮、全部目标词轮，最后一轮是整句（长句只挖目标所在分句）；关掉「整句渐进」后只剩语言点轮；拼句不受影响 |
| D老师小课堂 · 每句仿写 | 完成一句的填空 + 拼句 + 小结 → 看小结页；按 Enter 或点「开始本句仿写」 | 进入「本句仿写」步骤，题面用当前句的句型/译文/词块；不写英文时「下一句/进入逆向回顾」禁用；写完后可 AI 批改或粘贴批改 JSON；批改记录 `source='goldenSentence'` 且带 `sentenceId`，普通仿写历史不混入；再次进入本句仿写时答案清空 |
| D老师小课堂 · 仿写考试解锁 | 完成 5 句遣词造句（填空/拼句/小结）→ 回课程页；再在设置里勾「10 句后再考」 | 5 句时「仿写考试」可点；勾 10 后变灰并显示当前完成数；考试页给中文提示 + 目标结构，不提前显示范句；交卷/AI 批改后成绩进仿写历史，刷新后还在 |
| D老师小课堂 · 仿写考试 AI | 已完成至少 5 句 → 仿写考试页点「AI 重新出题」/「复制出题提示词」；作答后点「提交 AI 批改」或粘贴批改 JSON | 有 AI 服务时直接出题/批改；没配置时复制提示词，粘贴坏 JSON 只报错不落库；AI 编造的句子 id 或范句对不上的题被丢弃；批改记录 `source='goldenExam'`，普通仿写历史不受影响 |
| D老师小课堂 · 错因复习 | 到期卡点「现在考我」；再试「随机考」「全部考」；答完按 Enter；勾「练过的不练」和「对的不练」；本地检查后点「AI 批改（记入学习历史）」 | 三个入口都只取当前「本篇/全库 + 时间范围」的 must-fix 卡；到期只取到期，随机最多 20 张，全部不看到期但仍跳过已暂停；Enter 进入下一张/本轮结果，下一张的输入框自动聚焦；「练过的不练」滤掉 `reviews > 0` / `lastAt`，「对的不练」滤掉 `lastCorrect` / `streak`，上次答错的仍保留；AI 记录 `source='goldenError'` 出现在学习历史，坏 JSON 只提示不落库；该记录不反哺错因汇总 |
| **D老师小课堂 · AI 结果粘贴框**（2026-11-03 新增） | 本句仿写 / 语言点造句 / 错因订正 / 仿写考试各看一次：不点复制时框是否收起；点「复制批改提示词」→ 看对应框展开；粘坏 JSON 点「应用」→ 框保持展开、输入还在；粘对 JSON 点「应用」→ 框收起且上方出现批改；本句仿写再点「按批改意见再写一稿」重复一遍 | 只有手动复制提示词（或没配 AI 时按钮改成复制）才展开；AI 直连批改成功不展开、不收起；应用成功才收起，失败不关闭；各题各自独立，不串框；第 2 稿流程与首稿一致 |
| **记忆 / 词块拷打造句**（2026-11-07 新增，2026-11-08 改为逐题） | 精读面板点「记忆拷打」/「词块拷打」→ 看完预习页 → 考完 → 结算页「用学过的内容造句」：本轮考了几个词 / 词块就出几题，点上方标签逐题切换；每题写 1 句 → 提交 AI 批改；没配 AI 时点「复制批改提示词」→ 粘回 JSON；刷新结算页再写一轮；点「查看造句历史」→ 切「全库」/来源（普通仿写 / 奶牛工棚 / 拷打造句）→ 点记录看详情 → 清空 | **一个考试内容一道题**：题面只出现当前这一个词 / 词块和中文，`mustUse` 只有一个，不会把多个词混进同一句；切到别的题再切回来，之前写的草稿还在；每题的批改记录 `source='drillSentence'`、`sentenceId` 各自独立，进仿写历史（普通历史不混入金句课）；刷新后 `drill` 从快照恢复、造句区还在；粘贴坏 JSON 只报错不落库；结算页历史默认「本篇 + 拷打造句」，全库/来源切换计数正确，清空只清当前筛选且保留金句课记录 |
| **D老师奶牛工棚 · 三种模式**（2026-11-05 新增） | 顶栏「D老师小课堂」右边点「D老师🐄 奶牛工棚」→ 依次试 全脂（不写主题，开/关“带本机词块”）/ 脱脂奶（写主题，开/关“带本机词块”）/ 风味酸奶（粘中文原文 + 英文参考）→ 写第一稿 → 批改 → 按意见重写并批改 → 下一题；再试不配 AI key 的复制/粘回路径 | 全脂不填主题也能出题；脱脂奶空主题会拦住；关掉“带本机词块”时两种都只出主题句、不显示目标块配置，打开后目标块配置出现且题目包只从候选 id 里选；风味酸奶在本机按句拆、参考译文批改前不显示；第一稿提交后带词块模式显示目标块命中，纯主题 / 风味酸奶按各自 rubric 批改；未重写不能进下一题；两稿都进 `writingHistory` 且 `source='production'`；刷新/合并导入后历史仍在；坏 JSON 只报错、不覆盖草稿 |
| **D老师奶牛工棚 · 草稿 / 暂停 / 跳过**（2026-11-05 新增） | 写半句 → 点「暂停」→ 刷新 → 回到工棚；再试「跳过这题」 | 刷新后题号、题干、草稿、批改、命中都回来；暂停不丢草稿；跳过会写一条「跳过（未提交）」留档（0/0、无批改），进历史但不计入真实产出，最后一题跳过后进入收工页 |
| **D老师奶牛工棚 · 风味酸奶对齐**（2026-11-05 新增） | 粘 3 句对照 → 拆句预览 → 合并 / 拆开 / 上移 / 删除 / 加一对 → 换英→中 → 开「整段连写」→ 开始 | 预览可编辑且不丢内容；合并/拆分后编号重排；英→中时输入输出语言标签正确；参考译文批改前不显示；最后多一道整段题 |
| **D老师奶牛工棚 · 历史 / 进度 / 题型**（2026-11-05 新增） | 完成两轮不同主题 → 打开「历史」（地址带 `?ph=1`）→ 切文章/模式、搜主题、点目标块、点「显示更多」、导出；复制地址刷新；再试范围「到期 / 薄弱 / 最近 / 用错过 / 匹配主题」、难度 B1/B2/C1、挖空和词序题型 | 历史筛选写入 `pm/pa/pt`、目标块详情写入 `ptk`，刷新地址能还原；旧记录标「旧记录」；目标块详情有历次命中；导出 Markdown 能打开；到期/新目标/薄弱分开显示，计划入口优先 due，单组 due 最多 6 个；范围回退时有提示；挖空能逐格填、词序能点词块拼句，翻译模式不展示 model；AI 少题/重复目标块会重试或报错，不静默接收 |
| **D老师奶牛工棚 · 计划 / 错因 / 追问 / 备份**（2026-11-05 新增） | 让目标块到期 → 看顶栏工棚按钮角标、今日计划提示和「去奶牛工棚」是否自动开一组；批改出 must-fix → 去金句课错因复习看新卡；批改后追问一句；开两个标签页写同一篇草稿；导出整库备份 → 另一浏览器覆盖/合并导入 | 角标/计划区分到期/新/薄弱；计划入口自动切 `due` 并开始（单组 ≤6 个）；错因卡新增和内容更新都生效；追问能返回中文解释；两个标签页草稿互相同步、取较新；备份带草稿，导入后能恢复（合并取较新） |
| **D老师奶牛工棚 · 进度表 / 旧记录**（2026-11-05 新增） | 完成一稿 → 看 `production_progress` / `reader:productionProgress` 有行；刷新后到期数一致；用旧版备份导入无 `sessionId` 的产出稿 | 进度行 attempts/hits/due 正确；新增 attempts 只叠加不翻倍；删掉历史后孤儿行被清掉；旧记录自动补 `sessionId`、`reader:productionLegacyBackup` 留有原历史、`reader:productionLegacyReport` 有归组报告，选草料页能看到明细；历史里不再拆成单稿 |
| **D老师奶牛工棚 · 语音输入**（2026-11-05 新增） | 用 Chrome / Edge（支持 Web Speech API）打开工棚 → 写答案时点「🎙 语音写答案」，允许麦克风后说一句英文；再在追问框点「🎙 语音提问」说中文；换 Firefox 看按钮是否隐藏 | 识别结果只追加最终句，不把半句写进输入框；停止后按钮复位；拒绝权限只提示、不覆盖已有答案；不支持的浏览器不显示按钮，仍可正常打字 |
| D老师小课堂 · 全库金句本 | 课程页「全库金句本」→ 搜索 / 切待掌握 / 已掌握 / 待回顾 → 导出 Markdown / Anki / 打印金句本 | 只出现有 golden 的文章；筛选与搜索即时生效；导出文件能打开，Anki CSV 三列，A4 两栏不缺句 |
| **背单词 · 两列布局 / 编辑表单**（2026-10-30 新增） | 进背单词 → 看工具条在左栏、卡片 + 「下一词」同屏 → 点「✎ 编辑」→ 768px 与 900px 高各看一次 | 两种高度下按钮都不被顶出屏幕、右栏不用滚就能到「下一词」；编辑时卡片让高、右栏可滚，「保存 / 取消」常驻右栏底部（sticky），不用 Tab 摸黑找 |
| **背单词 · 判完停卡三屏**（2026-10-30 新增） | ① 学习模式选错释义 → 点「继续」；② 复习模式按「忘记了」；③ 判完等「下一词」时按 R（释义题 / 看答案高亮页 / 停卡页各按一次） | ①② 都先露出单词卡，不被锤炼当场接管（判完的卡不再过门禁）；③ 三个屏按 R 都出声；拼写未判卷、光标在输入框时不抢 R |
| **背单词 · 认识先看释义再跳词**（2026-12-17 新增） | 复习模式按 `1`（认识）→ 看释义是否出现、约 0.8s 后是否自动换下一词；再按一次 `1`，停留中按空格；最后拿一张重学卡按 `1` | 释义清晰出现且到点自动推进；空格可提前进下一张且不会连跳两张；重学卡按 `1` 仍先弹锤炼补考，不被停留卡住、不跳过补考落库 |
| **背单词 · 组末拼写**（2026-10-30 新增） | 学完一组（默认 20 词，`reader:studyGroupSize` 可调）→ 进组末拼写 → 故意拼错一个 → 按空格确认 → 照原文重打 | 拼错显示英文原文；输入非空即隐藏原文；重打不改判定（仍算错、进重学）；拼完自动回到队列的下一组，不重复拼同一组 |
| **背单词 · 重学重练进度**（2026-12-01 新增） | 复习时把两个词点「忘记了」→ 结算页点「重练忘记的 N 个」→ 看卡片上方 → 重练里再点「忘记了」；再从考试拼错点「从头重学」看一次 | 卡片上方出现「♻️ 重学重练 · 第 X / Y 个 · 还剩 N 个」和进度条；加练卡追加后总数跟着涨（不出现「还剩 0」但下面还有卡）；普通新学 / 复习轮不出现这条（左栏 x/y 照旧）；考试「从头重学」单词显示 1 / 1「最后一个」 |
| **背单词 · 普通复习轮的重学提示**（2026-12-01 新增） | 让一个词进重学（拼错 / 答「忘记了」）→ 回「复习」开一轮普通队列（不是「重练忘记的」）→ 看卡片上方；再把这个重学词连答两次「认识」 | 出现一句「♻️ 本轮有 N 个词在重学 · 还剩 M 个 · 答对两次才退出重学」；**没有进度条**；数字是**实时**的——连答两次认识退出重学后，N 和 M 跟着变小（不是冻结值）；整轮点「重练忘记的」进入 `retrying` 队列时，这句让位给带「还剩」的进度条，两者不同时出现 |
| **速读 · 复读**（2026-11-22 新增） | 速读顶栏点「🎧 复读」→ 右侧控制列播放标准音 / 调语速 / 循环 → 点录音读一句 → 回放 → 再录一次同一句 → 开连续跟读走一整句（含句中停顿） | 打开后计时与「读本句」让位，译文与语言点常显；录音读完静音约 2.5 秒自动停；**重录后回放的是新录音**（时长/时间跟着变）；连续跟读回放完自动下一句；关闭复读后速读恢复原样；刷新回到速读（复读默认关） |
| **听说写 · 一轮闭环**（2026-10-30 新增） | 听写（故意漏写几个词）→ 理解题 → 仿写第一稿与第二稿 → 语言点显示 → 写作历史翻到第 2 页 | 漏写词被标出且能加入待选；理解题判分正确、按篇保存；第二稿能带上一轮问题重练；语言点三处（正文/速读/日志）一致；历史「显示更多」翻页不卡、刷新后仍在 |
| **手机同步 · 局域网单向拉取**（2026-12-21 新增） | 电脑连手机热点 → 启动常驻服务（`启动服务.cmd`）→ 网页侧栏展开「手机同步（同一热点 / Wi-Fi）」看地址和配对码（或 `npm run lan:info` / `同步信息.cmd`）→ 手机「设置 → 备份 → 从电脑同步」填地址 + 配对码拉取；再试填错配对码 / 停服务 / 手机先产生一条新记录后再拉；切热点后点面板「刷新」确认地址更新 | 正确时电脑的词库 / 文章 / 学习记录合并进手机，手机原有记录保留，电脑库不被改；错配对码提示「配对码不对」；停服务提示连不上电脑；同一内容重复拉提示没有新变化；面板显示真实 Wi-Fi 网卡与虚拟网卡名，换网络后刷新能看到新 IP；Windows 防火墙未放行时手机连不上；主服务 5173 仍只监听 127.0.0.1 |

## 五、已经就绪的层 / 还差什么

**已就绪**：纯逻辑单测（`src/core/*.test.ts`）+ **钩子接线测试**（`src/reader/hooks/*.test.tsx`）
+ **集成测试**（`src/reader/ReaderApp.integration.test.tsx`：假仓储挂载，自动补全只写一次、语言点粘回不重不漏）
+ **组件测试**（`src/reader/panels/*.test.tsx`：`ExportPanel`（内容×范围×动作交给打印的条目与标题）、
`SideVocab`（生词/语言点两个页签、打印只交当前页签）、`LangPointList`（分组/来源句/两步删除）；
`ReaderShell`/`ReaderArticle` 钉三个 slot 的顺序与编辑态；`SessionHost`（六类会话面板按状态互斥渲染）；
`ReaderSidebarHost`（假 API → 断言五组面板 props 的映射、会话按钮顺序）；
`ReaderToolbarHost`（整包映射 / 朗读选中句 / 分组设置 / 不可见时不渲染）；
`StudyDrill`（强制锤炼选词义键盘）、`SpeedReadSentence`（阅读/揭示/拷打三态）、`SpeedReadBasket`（清单增删与结算））。
**会话 hook 已有**：`useQuizSession`（出题/判分/错题/卸载定时器）、`useDictation`（整句/判分/错题/卸载）、
`useSpeaking`（服务端起播/回退/停声）、`useAiPack`（status 探测/空待办/导出/坏结果）、
`exportApi`（导入覆盖/坏文件/合并幂等/打印拦截）、`useBatchQueue`（坏数据守卫/按 lemma 去重/按文章持久化）、
`usePregenerate`（缓存命中/只补缺/取消/换音色失效）、`useArticleBootstrap`（迁移失败不挡列表/目录失败标记）、
`useReaderDerived`（派生统计簇：会话/背词/到期/候选/待选过滤，固定 `now` 钉住输出）、
`useVocabEdits`（批量直入 / 手动加词 / 词组入库 / 移出：坏输入、去重、连续写不覆盖）、
`aiTasks`（语言点 / 漏词重问的提示词复制：无文章、剪贴板失败、问过范围）、
`usePasteApply`（单任务应用 / 工作包统一入口：空输入、成功清空、失败保留、语言点自动识别）。
`useLearningData` 的复述 / 略读动作（空白与无文章不记、按时间删、来回切）、
`useMistakeActions`（三类错题重练 + 包围战：空错题提示、按类型过滤、40 词上限）、
`useVocabMode`（选词模式：计时、切走暂停、关闭记会话、卸载清计时器；假计时器）、
`useArticleDerived`（本篇归属 / 略读 / 掌握度 / 工作流 / 产出看板：只算当前文章）、
`useReaderViewData`（就绪清单 / 学习日志 / 打印 lemma 索引 / 文章测验数）、
`useArticleWorkspace`（文档动作组装 / 新建导入态 / 语言点编辑写回）、
`useSessionServices`（会话转发 / 启动互斥 / 错题重练 / 选词计时）、
`useAiServices`（AI 待办推导 / 工作包 / 粘回路由）、
`useArticleUiActions`（Alt 复制 / 两步删除 / 逐词高亮 / 点句朗读 / 离线例句）、
`useSelection`（点句 toggle / A-D 循环 / 待选去重计数 / mark 走唯一写入口 / 来源定位回填）、
`useAiPack` 的跑批轮询（error 立即停 / 失联 30s 判错 / 取消打断 / 卸载清定时器；假计时器）、
`useToast`（自动消失 / 连续 flash 不被旧 timer 清掉 / 卸载清定时器）、
`useLearningRebuild`（重建一致 / 差异只报不改 / 服务不可用 / 仓储没实现 / 异常后可重试 / 连点只发一次）。
TTS 逐词时间对齐在 `core/ttsTiming`（归一化对齐 / 缺词兜底 / 多余忽略），服务端时间戳/预热请求在
`adapters/ttsCache`（URL 编码 / 非 2xx / 空数组 / 坏 JSON 一律降级为不高亮），连字符词典在 `core/dictionary`。
视图层 `ReaderScreen` 只留外壳，三个槽位在 `screen/*Zone`（纯映射，不单测；由 `ReaderApp.integration.test.tsx` 覆盖条件渲染）。
组件宿主：`ReaderSidebarHost`（10 条）、`ReaderToolbarHost`（6 条）、`ReaderOverlaysHost`（6 条：开关路由 / props 转发 / 全部生词工具栏）。
列表无障碍：`VocabList`（7 条：卡片/表格视图的动作按钮都带词条名、两步删除换标签、回调不变）、
`LangPointList`（改/删带条目名）、`SpeedReadBasket`（移出带词）、`ReaderShell`（toast 的 `role=status` + `aria-live`）。

组件/钩子测试的三个坑（都踩过了，照着做）：
1. 默认环境是 `node`（快）；要测 React 就在**文件第一行**写 `// @vitest-environment jsdom`。
2. jsdom 的 `localStorage` **取不到**（不透明来源会被 vitest 跳过），Node 26 又自带一个**只读**的全局
   `localStorage`，直接赋值会静默失败 —— 一律用 `src/reader/testStorage.ts` 的 `installFakeStorage()`
   （defineProperty 覆盖 + 测完还原）。
3. 钩子/面板依赖 IO 时**注入假实现**（`persist` / `libraryRef` / `onPrint` 这类回调），别真的开 IndexedDB、
   别真的调 TTS/打印。

**还差**（2026-10-20 盘点）：

> **2026-10-29 复核**：hook 已拆到 117 个（`src/reader/hooks/use*.ts*`），其中 **39 个没有同名测试**，
> 多数靠父 hook 的集成测试兜底（`useQuizSession` / `useStudySession` / `useGoldenDrill` / `useDictation` 等）。
> 拆新 hook 时先问一句「这条规则能不能先在 `core/` 写单测」，别只靠父层覆盖；
> 下面的 55/55 是 2026-10-20 的口径，已经不是现状。

- **hooks 55 / 55 有测试**：本轮补齐 `useDictionary` / `useTtsEngines` / `useDocVocabSets` / `useDictTools` /
  `useArticleImport` / `useReaderDoc` / `useListening` / `useWriting` / `useQuickSession` / `useSelection`；
  `useSpeaking` 拆成「播放」`useTtsPlayback`（5 条）+「预热」`useTtsPrefetch`（5 条），
  播放层再拆 `useTtsMedia`（媒体元素 / 一次播放）+ 普通函数 `browserSpeech`，连播与点词 seek 留在 facade；facade 原有 8 条接线测试不动；
  速读的选词/入库/本页清单抽到 `useSpeedReadWords`（8 条）、会话状态机抽到 `useSpeedReadSession`（12 条），
  面板 `SpeedReadPanel` 只留渲染（597 → 260 行）。
  背单词拆成 `useStudyPool`（设置/候选池，3 条）+ `useStudyTimers`（计时/落盘/暂停停表/暂停补记，5 条）+
  `useStudyCardEdit`（卡内编辑/两步删除，3 条）；`StudyPanel` 再拆 `StudyToolbar` / `StudyEditForm` / `StudyRoundDone`
  （512 → 369 行，子组件 3 + 2 + 2 条）。
  加练上限与编辑暂停计时落在 `core/vocab/extra`（9：每卡 3 次 / 模糊只一次 / 过门禁不追加 / 重练只一次 / 循环收敛）
  + `useStudySession`（9：导航 / 门禁 / 牌组 / 朗读 / 加练 3 次封顶 / 重练跨轮计数 / 编辑暂停 10 秒不动表），
  `StudyRoundDone` 钉住「重练过就不再给按钮」。
- **阅读页装配层（`ReaderApp`）拆完也全有测试**：`useReaderPrefs`（8：18 个本机偏好默认值 / 写回原键 / 脏值兜底 /
  `newToday` 跨天归零 / 页面开着跨 04:00 定时归零）、`useArticleVocabView`（10：本篇生词两条口径 / 编号 / 打印口径 / 空文章不炸）、
  `useIntensiveActions`（6：阶段→工具、拷打→题型两张表，语法走文章级）、`useModifierKeys`（5：Ctrl/Meta/Alt 按下松开 + 失焦清）、
  `useStorageQuotaToast`（4：提示一次 / 5 秒节流 / 卸载不提示）、`useQueueAutoSpeak`（7：听力题与听写逐句，越界不念）。
- **tools 脚本有同名测试（2026-10-24）**：`ai-core`（跑批 / 取消 / HTTP 起跑）、`spa-route`（dev 回落）、
  `ai-pack`（工作包解析）、`ai-agent`（结果抠 JSON / 路径 / Windows 引号）、`tts-core`（降级链）。
  薄包装 `vite-*-endpoint` 与 `build-*.mjs` 数据脚本仍靠手测。
- **阅读页滚动进度与速读游标（2026-10-20 第三批）**：`core/scrollProgress`（12：比例夹取 / 脏值回顶部 /
  像素↔比例 / 可滚区间为 0 不算 NaN）、`state/scrollPrefs`（10：内存优先于 localStorage / 按文章分开 /
  重开后回落硬存 / 空 docKey 不建键 / 写失败不抛）、`hooks/useReadingScroll`（9：恢复到位 / trailing 节流只写最后一笔 /
  滚回顶部也记 / 卸载与换篇会结清）。正文签名单独立成 `core/docSignature`（5 条：同正文同签名 / 不同正文不撞 / `ab|c ≠ a|bc` / 空正文稳定），
  速读那边 `core/speedRead` 的 `speedCursorKey` 补 2 条（标识相同、正文不同 → 键不同），`useSpeedReadSession` 补 5 条
  （停在最后一句退出清零 / 读完退出清零 / 读到中间退出保留 / 同标识换正文从第一句开始且成绩清空 / 换回原篇回原位）。
  这条 hook 用「假滚动元素」测：jsdom 不做布局，`scrollHeight` 恒为 0，会被「可滚区间 0」的守卫挡掉。
- **背单词「学习新词」四选项（2026-10-22 第一批）**：`core/vocab/learnStep`（13：看答案 / 选错 = again /
  首次选对 = hard / 第二次起 = good / 词库不足 fallback / 停留常量 > 0 / 次数脏值按 0 /
  判不认识归零 / 写库只改一条且 0 时摘字段 / 次数没变不白写 / 找不到词原样返回）、
  `core/vocab/meaningOptions`（6：4 条且只有一个正确 / 干扰项不含正确释义 / 顺序稳定 /
  正确项下标 / 词库不足返回空 + -1 / 无释义不出题）、`useStudySession` 补 5 条
  （看答案判不认识且不自动跳 / 选对记次数并进单词卡 / 选错停住等「继续」/ 判完空格 = 下一词不二次评分 /
  词库不足不出题）、`hooks/useStudyLearnStep`（8：学习模式新词才出关 / 复习模式与重学词不抢 /
  词库不足或没在背不出题 / 看答案停留可打断（fake timers）/ 选对直接进卡 / 选错等「继续」/
  判过不再重复判定 / reset 清定时器）。
  **改了一条旧用例**：原「复习门禁」用的是新词，现在新词在学习模式走四选项，
  门禁用例改用「学过但排期后又忘」（有 due、repetitions 0）的词 + `mode: 'review'`。
  **拆了 hook**：`useStudySession` 到 800 行上限被门禁拦住，学习模式这一关的状态机
  拆到 `hooks/useStudyLearnStep`（落库仍回调主 hook 的 `applyGrade`，避免两个写入方）。
- **背单词「组末拼写测试」（2026-10-22 第二批）**：`core/vocab/review` 补 4 条（`groupEndOf`：size≤0 不分组 /
  小数 floor / 越界封顶 total / 普通切组）、`hooks/useStudySpellingRound`（6：begin 建序列 /
  逐词拼对推进 + 全拼完 onDone 一次 / 大小写空格不算错 / 拼错 onMiss 一次并显示原文 /
  重打再错不改判定、照原文打对才放行 / begin 与 reset 清状态）、
  `useStudySession` 的旧「E 到完成页」用例改为「组末先拼写，拼完才进完成页」。
  **拆了 hook**：正面拼错的卡面拆到 `useStudySpellGate`、组末序列拆到 `useStudySpellingRound`
  （落库都经回调回主 hook，一个写入方）；锤炼板拼错与正面拼写共用同一条判定路径（归一化一致）。
  **踩坑**：`advance` 曾在 `setIndex` 的 updater 里嵌套 `setWords` + `onDone`（→ 主 hook 再 `setIndex`），
  React 渲染期嵌套更新在 jsdom 下只报一个被 sourcemap 吞掉的神秘错误（`column must be >= 0`）——
  **updater 必须纯**：先用当前值算好下一步，再分头更新，最后才回调。
- **背单词「锤炼门禁 + 两列布局」（2026-10-22 第四批）**：`core/vocab/drill`（5：没在背 / 拼错判定 /
  释义关不锤炼、超时触发、重学卡摊开释义触发、已判停卡两者都不抢）、
  `hooks/useStudySession.drill.test`（3：学习选错释义 → 点「继续」要见到单词卡 / 复习判「忘记了」停卡看答案 /
  下一条重学卡摊开释义才锤炼）、`StudyPanel` 补 2 条（工具条只能在自己的左栏、拼错页空格提示）。
  **踩坑 1**：锤炼是**评分门禁**，判完停在卡上的卡不能再门禁一次——学习模式选错释义判 again 后，
  这个词当场成了 `isRelearning`，点「继续（看单词卡）」的同一帧就命中「重学摊释义 → 锤炼」分支，
  单词卡一帧都没露；复习模式按「忘记了」同样。
  **踩坑 2**：grid 行高默认 `auto` 会被内容撑开，`flex: 1 / min-height: 0` 全白写，
  按钮照样被顶出屏幕；要显式 `grid-template-rows: minmax(0, 1fr)` 才锁得住一屏。
  **踩坑 3**：夹具 `Harness` 的 library 是静态的，判完 again 不会真的变成 `isRelearning`——
  要测这条路径得用回灌版（`onPersist` → `setLibrary`，见 `useStudySession.drill.test` 里的 `Live`）。
  **踩坑 4**：`R`（朗读）原来写在最后那条「普通卡」分支里，前面 5 个状态分支全是 `return`——
  学习模式判完停在 `learnGraded`（几乎是常态）时按 R 毫无反应。**全局动作要放在状态分支之前**，
  只保留「拼写未判卷（防剧透）」「光标在输入框里」两个例外；补了 2 条用例（判完停卡能读 / 释义题能读且拼写判卷前不读）。
- **背单词「复习三键 + 快捷键」（2026-10-22 第三批）**：`core/vocab/reviewStep`（7：认识/easy 直接推进 /
  模糊不落库只摊卡 / 忘记立刻 again 停卡 / 模糊两个出口 / 一次只写一次库）、
  `hooks/useStudyReviewStep`（10：复习模式才给三键 / 学习模式与门禁占住时不给 /
  认识推进 / 模糊摊卡 / 忘记停卡 / 模糊→下一词=hard / 模糊→记错了=again / 判过不重复写库 /
  模糊待定时不叠判定 / reset 复原）、`hooks/useStudyStarts`（6：新学习只取新词 / 复习只取到期 /
  空队列给提示 / 本篇全部忽略配额 / 从头重学标 retrying / 拼错未确认不许重开 + 空牌组只提示）、
  `useStudySession` 补 9 条（复习三键落库与推进 / 复习模式也有组末拼写 / 空格只是看一眼释义 /
  H=看答案且与 A/D 不冲突 / U=不认识 / M=记错了）、`StudyPanel` 补 4 条（三键不用翻面 /
  点卡不偷看 / 模糊两个出口 / 判完只等下一词且不给「不认识」二次写库）。
  **拆了两个模块**：键盘映射搬到 `hooks/useStudyHotkeys`（`useStudySession` 一度涨到 831 行）、
  「背哪些词」搬到 `hooks/useStudyStarts`。
  **踩坑**：复习模式判完停卡时，「下一词」必须走 `choose('next')`（写 hard + 推进），
  不能走 `forward()`——后者只切卡不落库，模糊那一次就悄悄丢了。
- **词形只做屈折还原，派生词不改名（2026-10-22 词性/释义错位批）**：`vocab/word` 补 4 条
  （`canRewriteTo`：屈折放行 / 否定前缀派生不放行 / 其它派生后缀不放行 / 短语与空串不放行）、
  `vocab/analysis` 补 5 条（`applyPosAnalysis` 遇到 `unchallenged → challenge` 只记笔记不改名 /
  真屈折照旧改名 / 释义被换掉时词性跟着换 / 释义变了但 AI 没给词性就清掉旧的 / 释义没变只补空）、
  `aiApply` 补 1 条（原形校正拒绝派生词并在回执里点名）、`dictEnrich` 补 1 条（已有释义时不补词性）、
  `ecdict` 补 4 条（`glossForPos` 按词性挑释义行）。
  **为什么**：`-ing/-ed 辨析` 拿 AI 给的「原形」直接改词条 `word`，而 AI 把加前缀造出来的**另一个词**
  当词形变化（`unchallenged → challenge`）——改名不动释义，于是 `challenge` 卡上挂着
  `a. 未引起争论的`（用户 2026-10-22 报的四个词就是这样）。同一批还修了「词性来自词典首义、
  释义来自 AI 语境义」的错配（`consort` 卡上的「n. 交往；厮混」）：释义换来源时词性必须跟着换，
  词典也只在同批补释义时才补词性。存量脏数据用 `tool/audit-vocab.mjs` 体检 + `--fix` 回改
  （证据是 `note` 里的 `[辨析] <原词形>`，以及英英以 `to …` 开头却标成名/形的词条）。
- **词典词性只是占位，AI 看过语境就归 AI（2026-10-22 rival 案例）**：`vocab/analysis` 补 2 条
  （`fieldSources.partOfSpeech === 'dict'` 时，AI 重查给的词性即使**释义一字未变**也要覆盖
  `/ 手动改过的词性不被 AI 覆盖`），`analyzerPrompt` 补 1 条（查词提示词里写着「词性按上下文用法定」
  与「五样同属一个义项」）。**为什么**：`rival` 的义项早就是「与……匹敌」，但词典占位的 `n.`
  一直压着语境里的 `v.`——旧逻辑只在「释义变了」时才让词性跟换，重查多少次都改不回来。
- **义项一致性不能只靠各写入方自觉（2026-10-22 rival/term 案例）**：新增 `core/vocab/sense`
  补 9 条（`posClassOf` 认缩写/全称/并写、`posFromGloss` 认「n. 誓约」这类首标、
  `reconcileSense` 让词性跟释义首标走且不动 manual、`senseConflict` 认出两类矛盾）、
  `useApplyTaskResult.sense` 补 3 条（AI 给释义不给词性 → 词性留空 / AI 给词性就用 AI 的 /
  AI 没给释义时词性取词典同一行的标记），`analyzerPrompt` 补 1 条（提示词写明「五样同属一个义项」）。
  **为什么**：`term` 卡上是 `n. 把……称为……`、`rival` 卡上是 `n. 与……匹敌`——词性来自词典词头首义，
  释义来自 AI 的语境义，两个义项被拼在一张卡上。之前只在「释义变了」时才让词性跟换，
  所以重查多少次都改不回来。现在由 `tool/check_vocab_sense.mjs` 在 `npm run gates` 里守着。
- **卡内编辑只提交改过的字段（2026-10-22）**：`useStudyCardEdit` 补 2 条（只改释义时词性
  `fieldSources` 仍是 `dict` / 一个字没改不写库）。`editItem` 会把手上的每个字段都标成 `manual`，
  全都传一遍＝「点一次保存、整条卡锁死」，之后词典/AI 再也纠不了它（`dwarf` 卡的
  「n. 使相形见绌」就是这么冻住的）。
- **锤炼做完就退出去（2026-10-22）**：`vocab/drill` 补 1 条（`cleared: true` 时即便重学卡摊着释义也不拦）、
  `useStudySession.drill` 补 1 条端到端（重学卡摊释义 → `drillOn` 为真 → `clearDrill()` → 变假）、
  `StudyDrill` 补 2 条（最后一步「写搭配」答对只回调一次 `onDone` / 写错留在本步给参考）。
  **坑**：重学卡的 `relearnRevealed` 一旦摊开就一直为真，审完面板会原地重开——用户写完搭配
  正确也退不出去。超时那条有 `!drillCleared` 兜着，只有重学这条没有，所以「过没过」改由
  `shouldDrill` 的 `cleared` 统一兜。
- **判分的账本单独一个 hook（2026-10-22 优化批）**：`hooks/useStudyGrading`（8：评「忘记」写库 + 计数 + 计时 +
  记活动 + 进忘记账本 + 排到队尾 / 新词「今天已引入」只记一次 / 评「认识」不动忘记账本且不重排 /
  `resetLedger` 归零 / 拼错判 again 并返回「已排到队尾」/ 组末拼错只记账不重排 /
  标「不认识」打标签但不本轮重排 / 空账本也能 reset）。
  **为什么拆**：同一套账（写库 → 今日新词 → 计时 → 计数 → 重排 → 提示）原来在拼写判错、评分、
  标「不认识」、组末验收四处各写一遍，漏改一处就会静默不一致（比如今天的额度少扣一次）。
  `useStudySession` 769 → 699 行，仍是门禁阈值（800）内；剩下的是 9 个子 hook 的接线与 70 个返回字段。
- **跑批「点了没反应」与闭卷先学（2026-10-23）**：
  `core/aiTodos` 补 2 条（没有释义的都要补、只差音标的才看 `status`；例句/词组/语法标记按 30 分块）、
  `core/aiPackage` 补 1 条（35 个缺口 → 2 条任务，`countAiJobs` 与 `buildJobs` 数量一致）、
  `core/aiApply` 补 2 条（回执数**实际写入**的词条数；一行都对不上时 `next: null` 且点名）、
  `core/intensive` 补 1 条（词块进度按 `chunksAsked` 算，真没搭配的词不卡死阶段）、
  `core/output` 补 1 条（没批改的仿写不再按 70 分兜底）、
  `useQuizSession` 补 4 条（预习卡 → 开始才开考 / 取消 / 不传 warmup 直接考 / 卡片按题型给词块）、
  新增 `panels/DrillWarmup`（4：词块档给 chunks、记忆档给例句、两个按钮、空卡有说明）。
  **坑**：`pickExamples` 原来 `.slice(0, 30)`，缺口 90 个就变成「点十次还在补同一批」；
  回执原来拿 `rows.length` 当写入数，词形对不上也报「已加入 30 个词的例句」——回执必须数
  **引用变了的词条**，这一条以后照抄。
- **顶栏行数（2026-10-20 第五批）**：`core/toolbarRows`（8：默认 4 行 / 脏值回 4 / 字符串与数字都认 /
  每档行数等于档位 / 四组不丢不重不乱序 / 3、2 档的具体并法 / 统计组恒在最后一行 / 类名拼法）、
  `useReaderPrefs` 补 1 条（默认 4 行 / 改档存成字符串 `reader:toolbarRows` / 怪值回 4）、
  `ReaderToolbar` 补 2 条（4/3/2 档的行数与 `.tb-sep` 数量、合并后 `.tb-settings` 仍在最后一行；
  改 select 回调收到的是数字）、`ReaderToolbarHost` 夹具补 `display.toolbarRows`。
  「选中朗读」从视图行挪到「显示 ⚙」右边（用例断言它不再出现在视图行、且是最后一行的末项）。
  实测（mock 引真实 CSS + headless 量 `getBoundingClientRect`）：1080 视窗三档都在 ~190px（宽度被压住，合并行会折）；
  1366 起 3 行档 155px、2 行档要 1920 且 `auto` 才落到 108px —— 行数少了要更宽，窄屏靠 `flex-wrap` 折行兜底。
- **顶栏按钮区宽度（2026-10-20 第四批）**：`core/toolbarWidth`（7：四档识别 / 脏值回自适应 /
  `auto` 是 `fit-content` 不是写死像素 / 800 下限 / 固定档带视窗上限 / 任何档都不出 NaN）、
  `useReaderPrefs` 补 1 条（默认自适应 / 改档写进 `reader:toolbarWidth` / 怪值回自适应）、
  `ReaderToolbar` 补 1 条（`.tb-inner` 的 `style.width` 随档位变，改 select 走回调）、
  `ReaderToolbarHost` 夹具补 `display.toolbarWidth`。宽度规则不写在 CSS 里手算，避免「CSS 一套、JS 一套」。
- **AI / 考试三个大 hook 也拆干净了（2026-10-20 第二批）**：`core/aiApply`（16：六个表格型任务的解析 / 校验 / 回执，
  含「自己当自己的易混词」「词库里没有这个词」「AI 未返回」三类分支）、`core/quizPool`（13：范围 → 候选池、
  各范围题量、`unique` 开关下每词最多一题）、`adapters/aiRun`（8：起跑 / done / error / 没配 key /
  连续 20 次失联 / 取消后不再请求 / 定时器清干净）、`hooks/useQuizSettings`（5：默认值 / 坏 JSON 回默认 /
  文章级题型表混进词级题型只留文章级 / 写入落盘）。
  三个 hook 的原有测试一条没改：`useApplyTaskResult` 13、`useQuizSession` 8、`useAiPack` 10。
- **panels 35 / 35 有测试**：本轮补齐 `SpeedReadPanel` / `SidePick` / `StudyPanel` / `DictPanel` / `QuizPanel` /
  `IntensivePanel` / `GoalPanel` / `JournalPanel` / `ListeningPanel` / `WritingPanel` / `LanguageEditor` /
  `QuickPanel` / `QuizSetupPanel` / `StatsPanel` / `PlanPanel` / `Composer` / `SideOverview` / `SideMastery` /
  `LangPhrases` / `VocabBlocks` / `ReaderBody` / `ReaderSidebar` / `ReaderToolbar`（薄容器 `ReaderSidebar`
  用 stub 子面板只测页签接线）。`SidePick` 582 行拆成 `SidePickBatch` / `SidePickDictTools` / `SidePickAiPack`
  （3 + 2 + 6 条），原 10 条面板级测试继续覆盖整块接线。
- **adapters 有同名测试的按需补**：已覆盖 `dictionary` / `tatoeba` / `ttsCache` / `browserAudio` / `learningRepo` / `aiRun` /
  `hybridMode` / `vocabRepo` / `sqliteRepo` / `repeatTakeRepo`；`articleRepo` / `storeApi` 由
  `server/*.test.js` 间接覆盖；`browserAudio` 的测试用假 `Audio` / 假 `AudioContext`
  钉解码、录音归一化缓存与 `release` 回收，真实播放/麦克风仍走 §4。
- **`core/vocab` 已按职责拆分**：`word` / `merge` / `analysis` / `library` / `review` 各有同名测试，
  `vocab.test.ts` 只守住 facade 的 re-export 与跨模块流程；原 102 条测试按子模块搬走，未删减。
- **答题事件（v7）**：`core/answerEvents` 9 条（坏事件丢弃 / 上限 / 从事件重建活动与题型统计）；
  `sqliteStore` 钉住事件落库、迁移基线、`rebuildLearningDerived` 的「baseline + events」口径；
  三个会话 hook 各加一条「每题都追加事件」的接线断言。
- **复读（速读内）的纯规则测试**：`core/repeatCycle`（8：状态推进 / 乱序事件 / 循环档位文案）、
  `core/repeatTake`（6：id / 文本戳 / 下载文件名）、`adapters/repeatTakeRepo`（3：IndexedDB 覆盖 / 孤儿清理，`fake-indexeddb`）。
  UI 侧 `useRepeatSession`（5：空格播放 / 循环 / R 录音落库 / C 连读 / 关着不抢键）、
  `SpeedRepeatPanel`（6 条渲染与两步删除）、`SpeedReadPanel` 的复读接管用例。
  真实播放、录音响度仍走 §4 人工用例。
- **覆盖不到的（人工用例见 §4）**：A4 打印版式、TTS 发音、真实 IndexedDB 库、离线词典/例句文件。
- **覆盖率数字**：接 `@vitest/coverage-v8` 再看（先求「该测的层有测试」，再求百分比）。

## 六、执行

```bash
npm test                      # 全部（272 个文件 / ~2483 项，约 45 秒）
npx vitest run src/core/langPoints.test.ts   # 定向：开发循环用这个
npm run gates:fast            # 改动相关测试 + tsc + 静态门禁（开发循环）
npm run gates:core            # 只跑 core / adapters
npm run gates:ui              # 只跑 reader / ui / state
npm run gates:server          # 只跑 server / tools
npm run gates:static          # 只跑纯文本 / 上帝文件 / hook 体量 / 架构 / 词汇义项
npm run gates                 # 全量收尾门禁（提交前 / CI 必跑）
```

- **分层不是替代全量**：`gates:fast` 只看“改动的文件有没有同名测试”，
  共享 core / 类型改动可能影响 import 方；提交前仍必须跑 `npm run gates`。
- **别加 `--no-file-parallelism`**：全量 270 个文件串行要 ~10 分钟（jsdom 环境是大头），
  并行只要 **45 秒左右**。要限并发就 `--pool=forks --maxWorkers=4 --minWorkers=1`
  （只给 `--maxWorkers` 会和默认的 minForks 打架，报 `options.minThreads and options.maxThreads must not conflict`）。
- **`check_vocab_sense` / `audit-vocab` 读的词库来源**（2026-12-25 起）：优先读 schema v18 的
  `vocab_meta` + `vocab_items` 等规范化表；没有规范化表（旧 v17 库）才回退旧 `vocab.payload`
  （gzip BLOB 需先 `gunzip` 再 `JSON.parse`，直接 `String(payload)` 会得到一串逗号数字）。
- 机器是 **16GB 物理内存**（开发机），并发开满会互相挤；tsc 报
  `Fatal process out of memory: Zone` 是系统提交内存（物理 + 页面文件）见底，不是配置问题：
  等一会儿再跑，或 `--max-old-space-size=2048`。

32. **词库落盘是「合并写」，不是「点一下就写」**（2026-10-23）。`persist()` 只更新 state/ref，
    落盘推迟 300ms（连续操作合并成一次），最迟 1200ms 强制落一次，卸载/`visibilitychange`/`pagehide`
    时立即 flush；保存还串行排队（并发 save 会拿同一个 base 版本号，后一次必然 409）。
    测试要 `await waitFor(() => expect(saved).toHaveLength(1))`，**不能同步断言**；
    组合窗口相关的断言用导出的 `PERSIST_DELAY_MS` / `PERSIST_MAX_WAIT_MS`。
33. **整库数据别「parse 再 stringify」发出去**（2026-10-23）。`GET /vocab` 现在是
    「库里那段 JSON 原样拼进响应 + 按需 gzip」：16.3MB / 1.4s → 1.5MB / 0.46s。
    改这条读路径时注意两点：① 三张词库表的 payload 都是 **gzip BLOB**，读一律走 `unpackPayload`；
    ② 响应形状必须还是 `{ ok, value, updatedAt, count }`，前端 `vocabRepo` 只认这个。
    加新的大接口照抄 `sendBigJson`（`Content-Encoding: gzip` + `Vary`），别每次搬 16MB。
34. **整页会话只写 `useState` = 返回键直接回根页**（2026-10-23）。背单词 / 考试 / 快刷 / 听写 /
    听力 / 仿写 / 语言点编辑 / 新建文章这些「一打开占满正文」的界面，以前只是布尔/队列状态，
    地址栏不变；用户按返回键就退出阅读器，现场全丢。现在两类状态都进 URL：
    布尔面板走 `route.ts` 的 `useRoutedPanels`，整页会话走 `hooks/useRoutedFlows`。
    改这块时记住三条：① 点按钮打开要 **push**、页面内点退出要 **replace**；
    ② URL 回退时 `close()` 必须真能关（拼写判错之类不能把用户卡住）；
    ③ 深链接打开失败要回落文章页，且失败判定要再渲染一次（`bump()`）——
    只调 `open()` 不一定产生状态变化，不 re-render 就永远判不到失败。
    路由纯函数测试的期望路径都带 `/reader` 前缀（单入口后不再有 `basename`）。
    另外：阅读页 CSS 必须 `?inline` 注入/卸载，普通懒加载会把 `<link>` 永久留在 head；
    离开阅读页后阅读页的全局样式必须被移除（见 `ReaderRoot`），否则会盖住 `src/global.css`。
35. **打开文章不是改动，别让自动保存顶掉日期**（2026-10-24）。`useReaderDoc` 的自动落盘
    effect 依赖 `doc` / `savedId`，点一下文章列表就会触发；以前 900ms 后无条件写库，
    `updatedAt` 变新，列表里 10-01 建立的文章会变成「今天更新」。
    现在用 `core/articleMeta.articleFingerprint` 比对「已落盘版本」和当前编辑器内容，
    指纹相同就跳过；覆盖保存把原 `createdAt` 一起带上，服务端 `saveArticle` 在客户端没带时
    也沿用 `articles.created_at`。改自动保存 / 文章日期时，测试至少覆盖：
    打开不写库、真改才写、覆盖保存保留 `createdAt`。
36. **`server.fs.deny` 是“替换”不是“追加”**（2026-10-24）。手写 `['**/data/**']` 会把 Vite
    默认的 `.env` / `.env.*` / `*.{crt,pem}` 拒绝列表整体换掉，还会把根目录的
    `config.local.json`（`ai.apiKey` 就在里面）当静态文件吐给任意 localhost 页面。
    策略现在集中在 `server/privatePaths.ts` 的 `PRIVATE_FS_DENY`，由 `vite.config.ts` 引用；
    改它时保留 `**/config.local.json`、`**/.env*`、`**/*.{crt,pem}`、`**/data/**`。
    验收：`curl -H "Origin: http://localhost:9999" http://localhost:5173/config.local.json` 必须 403/404。
37. **只比 `Origin.host === Host` 防不住 DNS 重绑定**（2026-10-24）。把 `evil.com` 解析到
    127.0.0.1 后，浏览器发来的 Host 和 Origin 都是 `evil.com`，两者相等但页面不是本机。
    `server/sameOrigin.ts` 现在先要求 Host 的 hostname 属于 `localhost` / `127.0.0.1` / `[::1]`，
    再比较 Origin 与 Host；dev 插件和静态 `appServer` 共用这一层。补测试时同时断言
    “Host、Origin 都是 evil.test → 403”和“本机名 → 放行”，只测 Origin 不一致会漏掉重绑定。
38. **路由同步 effect 别把“返回”当成“首屏恢复”**（2026-10-24）。`/reader/a/<slug>` 按返回后
    `routeSlug` 变空，旧代码的“有文章但 URL 没它 → 补 URL”会立刻把文章 push 回去，
    返回键看起来像死循环。`useArticleRoute` 现在用上一次 URL 的 slug 判断
    `backToList = 有→无`：首屏空 URL 恢复文章仍 push，真正返回只清文章、不再导航。
    面板侧同一套语义：打开 `push`，页面内关闭 `replace`；包装 setter 必须支持
    `setStatsOpen(v => !v)`（按 `panelFlags(route.panel)` 求值），不能把函数当 truthy。
    测试要断言 `location.key` 不变 / `useNavigationType() === 'REPLACE'`，只看 pathname 抓不到重复 push。
39. **学习记录必须“先水合、后挂载”**（2026-10-24）。`ReaderRoot` 旧逻辑在本地有缓存时立刻挂
    `ReaderApp`、后台 `hydrateLearningFromServer()`；React state 已经用旧缓存初始化，服务端较新的
    记录只写进 localStorage，用户一改就整块盖回旧数据。现在无条件等水合（最多 3s）再挂，
    测试要覆盖“水合 pending 时不能出现 ReaderApp”“失败/超时仍能画”。学习记录的 localStorage
    键只在 `core/learning.ts` 的 `LEARNING_KEYS` 里写一次；新加字段时 `LEARNING_KEYS` 与
    `LearningData` 必须同步，`core/learning.test.ts` 会查两张表是否一一对应。
40. **IndexedDB 升级只建一半 store，功能会静默失效**（2026-10-24）。`shadowing-vocab` v1 只建了
    `library`，`snapshots` 不存在；`db.transaction('snapshots')` 同步抛 `NotFoundError`，被
    `save()` 的 try/catch 吞掉 —— 快照从来没写成过，`loadSnapshot()` 还从 `library` 里取，永远 null。
    改 store 时 `onupgradeneeded` 必须把**所有** store 建齐，并升 `DB_VERSION`；写事务等
    `oncomplete` 再 resolve（request success 早于提交）。测试用 `fake-indexeddb` 真开库，
    覆盖「新库两个 store」和「v1 旧库升级保留数据」。只 mock `indexedDB` 的 open 调用测不出来。
41. **读失败后的 `revision=null` 不是“没有版本”**（2026-10-24）。`HybridVocabRepo` 读 `/vocab` 失败时
    如果继续用 `null` 当 base 去 PUT，服务端会当成强制覆盖，本地旧镜像把别处的新词库抹掉。
    现在 `revisionKnown=false`，恢复后第一次写先补 `GET /vocab`：服务端有数据就按 409 冲突拒绝，
    只有空库才允许写。测试要模拟「读失败 → 30s 后服务恢复」，断言**没有发无 base 的 PUT**；
    同时覆盖 `useVocabLibrary` 保存失败后自动退避重试（1s 起）。
42. **“镜像写入时间新”不等于“本机有未同步改动”**（2026-10-24）。每次服务端保存成功也会写
    IndexedDB 镜像，镜像时间通常比 `/vocab.updatedAt` 晚几毫秒；拿它做本地优先的判据，会把
    另一台设备刚写入的词库当成旧版。现在只有**服务端写失败/服务不可用**落盘时才置
    `vocab:dirty`（v3 的 `meta` store），`load()` 看到脏标记才允许本机优先；正常镜像一律用服务端。
    测试要覆盖「正常镜像 → 用服务端」「确实脏 → 用本机」「保存成功 → 清脏」。
    真正两边都改过时目前仍会本机优先（会弹一次提示），合并/冲突选择是后续债务。
43. **取消跑批只 abort 本地轮询 = 服务端继续花额度**（2026-10-24）。`runJobs` 现在接收
    `AbortSignal`（每轮/每次请求前检查、退避等待可打断），`POST /api/ai/cancel` 真正停服务端。
    **启动窗口也要能取消**：runId 由客户端生成（`/api/ai/run?runId=`），服务端在 `readBody`
    之前就 `runs.set` 占位；取消请求先到则留墓碑（`cancelledRuns`），后到的启动直接判取消。
    取消了就 `keepalive: true` 发取消请求，并在 `finally` 里等它发完。测试要断言
    **取消后不再发新的模型请求**，且启动响应没回来时取消也能命中
    （`tools/ai-core.test.mjs` 的 `handleAiApi` 用例 + `adapters/aiRun.test.ts`）。
44. **句子原文别按词重复存**（2026-10-24）。同一个 `sentenceId` 会被 `source` /
    `contexts` / `articleEntries` 多处引用，每处各存一份 `sentenceText` 会多出几 MB。
    落盘统一走 `core/vocab/sentenceTexts` 的 `compactSentenceTexts`（收进
    `library.sentenceTexts`，键 = `articleId|fileName` + NUL + `sentenceId`），读出走
    `hydrateSentenceTexts` 补回。**同键文本不一致时不要合并**（可能改过正文），保留各自原文；
    `compact` 必须幂等，测试覆盖 source / contexts / articleEntries 三处和冲突分支。
45. **没有墓碑的“合并”会把删掉的词复活**（2026-10-24）。本机删了词、服务端还留着，
    只按 lemma 取并集就会把它并回来；整库二选一又会丢另一边的新增。现在删除写
    `library.tombstones`（`kind` + `key` + `at`），合并时按 `updatedAt` / `addedAt`
    与墓碑时间比较：比墓碑旧的删除，比墓碑新的保留（删完又加回来）。
    测试要覆盖「本机删 / 服务端有」「服务端删 / 本机有更新版本」「篇条目墓碑」
    「删全库连带清篇收录」；只测 `removeItem` 不测合并等于没测。
46. **新增学习记录 section 时，旧迁移会先读新表**（2026-10-26）。v7 的 `saveDerivedBaseline()`
    调 `loadLearning()`，而 `loadLearning()` 现在会读 v8 的 `back_translation_records`；
    如果只在 `version < 8` 里建表，从 v1–v6 升级时会在迁移中途报
    `no such table: back_translation_records`，`openStore()` 直接返回 null（整站回退 IndexedDB）。
    规矩：**任何“迁移中会读整份学习记录”的逻辑，必须先把新表建出来**（v7 块里先 `db.exec(SCHEMA_V8)`），
    并用「从 v1 空库升级到最新版」的测试兜住，而不是只测新库 `user_version`。

47. **单词被标成「用法」会从本篇消失，一键处理还会反复推它**（2026-10-26）。
    AI 语言点有时把单词写进 usage 栏；`langPointKeyAndKind` 曾把它标成 usage，而 `kindOf`
    只看 `kind`，导致 `conglomerate / reckon / scrap` 明明有 `articleEntries` 也不在
    「本篇生词」里；待选按「本篇单词集合」去重，又会把它们一遍遍推回来。规矩：
    **词形是单个英文单词时，类型必须按单词算**（`kindOf` 兜底 + `repairLanguageKinds`
    清掉旧 `kind` / `langPointId`）；`markWord` / `applyWordAnalysis` 命中同名单词时也要升级类型。
    测试要覆盖「带 `langPointId` 的脏数据也能修」和「查词结果应用后本篇可见」。

48. **可滚的 flex 卡片别用裸 `center`**（2026-10-26）。`.study-card` 同时有
    `display:flex` + `overflow:auto` + `justify-content:center`：内容（长英英释义 / 多条例句）
    比卡片高时，溢出的**上半截会被排到滚动起点之外**，滚不回来——`conglomerate` /
    `unacceptable` 的英文原文就是这么“溢出屏幕且看不见”的。规矩：可滚容器用
    `justify-content: safe center` / `align-items: safe center`（前面留一行裸 `center` 做旧浏览器兜底），
    或者改成「外层滚动 + 内层 `margin:auto`」；别让居中把溢出藏到负方向。

49. **外部脚本改词库前先让页面重新加载**（2026-10-26）。`data/xueba.db` 是页面内存的
    持久化副本：页面打开时加载整份词库，之后任何一次保存都会把**整份内存**写回。
    用 `tool/audit-vocab.mjs --fix --only=…` 修好 4 张词性/释义打架的卡，页面在
    18:13 的一次保存又把旧值覆盖回来，`gates:static` 复红。规矩：改库前先让用户
    F5 / 关标签页；脚本修完立刻 `node tool/check_vocab_sense.mjs` 验证，并提醒
    「刷新后再操作」，别在页面还开着旧数据时跟它抢写。

50. **仿写考试别另起一套成绩表**（2026-10-28）。考试题是课程内容（`GoldenLesson.exam`），
    成绩继续进 `WritingRecord`（`source='goldenExam'`），这样备份/合并/历史都自动兼容；
    新增字段必须可选，旧记录没有 `source` 仍按普通仿写处理。AI 回来的题只认
    `sentenceId` + 原句范句 + 原句里真实出现的 `mustUse`，坏条目丢弃而不是整场考试失败；
    `pruneGoldenLesson` 改正文后要同时清掉对不上的 `exam`，避免用户拿旧范句考新正文。
    每句末尾的单句仿写同理：题面不写回课程，成绩用 `source='goldenSentence'` + `sentenceId`；
    批改逻辑与整课考试共用 `useGoldenImitation`，不要再复制一份提示词/解析/存记录。
51. **换轮/换模式要清组末待办 ref**（2026-10-28）。`useStudySequence.load` 里只清 `spellingRound`
    不够：`pendingGroupEndRef` 留着上一组的组末下标，重置后一个迟到的 `finishGroup`
    仍会把新一轮的指针推到旧组末。重开会话时 state、拼写状态机、`pendingGroupEndRef`
    要一起清；`useStudySequence.test` 用「先进入组末 → load → finishGroup」锁住。
52. **逆向回顾判分要用回顾队列的当前句，不是学习页的 `index`**（2026-10-28）。
    `startRecall` / `startReview` 只重置 `recallIndex`，`index` 可能还停在最后一句；
    `checkRecall` / `revealRecall` 若用 `current` / `currentRecord`，答案会记到另一句。
    `useGoldenRecall` 统一按 `recallList[recallIndex]` 取原文、`drillKey` 和记录；
    `useGoldenDrill.test` 覆盖「index=最后一句、recallIndex=第一句」和待回顾第二句。
53. **导出/合并用的 setter 类型不要直接当内部写入口**（2026-10-28）。
    `LearningSetters` 只承诺「用一份新数组替换」，不包含 `Dispatch` 的 updater；而
    `useLearningActions` 里大量 `setX(prev => ...)` 需要 `LearningCollectionSetters`。
    两层类型分开：内部用 `Dispatch<SetStateAction<T>>`，导出/合并仍用值替换签名。
54. **整句填空的释义只挂在目标首词**（2026-10-28）。`buildClozeForWordIndexes` 里
    `hitWordIndex = -1` 表示这个词不在任何目标里；用 `<= 0` 判断会把 `targets[0].zh`
    贴到无关空，表现就是「填空含义漂移」。条件必须是 `hit && hitWordIndex === 0`，
    且 `target` 不要 fallback 到 `targets[0]`；`goldenDrill.test` 已钉住多个目标的整句轮。
55. **合并导入的句子原文共享表不能整表覆盖**（2026-10-29）。`library.sentenceTexts` 的键是
    `articleId\0sentenceId`，引用它的 `source` / `contexts` / `articleEntries` 里原文已被清空
    （见 `core/vocab/sentenceTexts.ts`）。两台机器上的同名文章被改过时，同一个键会指向不同句子：
    `mergeLibraries` 若按 `{...current, ...incoming}` 合并，本机那几个词条会突然显示另一台机器的句子
    （实测本机「Slavery's legacies」的 s034 / s051 会被换掉，影响 anomalous / conception / exemplar 三张卡）。
    规矩：同键不同文**本机优先**，新键照收；`mergeBackup.test` 已钉住这两条。
56. **文章身份不能因为「删掉保存」掉回标题**（2026-10-29）。`ReaderApp` 原来直接算
    `articleKey || savedId || articleTitle || '手动粘贴'`：点「确认删除保存」后 `savedId` 变 null，
    **同一篇正文**的身份立刻变成标题，自动收录（`useLibraryAutoFill`）就把这篇的语言点按标题又收了一遍
    ——实测 374 条孤儿按篇条目 + 445 条语境；再存回去时 `saved:${Date.now()}` 又会造出第三个 id。
    现在收口在 `hooks/useArticleIdentity`：按「正文签名 → 上次身份」记住，签名没变就沿用原 id
    （`reuseId` 让 `useArticleSave` 用同一个 id 存回），正文换了才允许回退标题；
    `useArticleIdentity.test` 钉住「删保存后同一篇不变身份 / 换正文才回退」。
57. **版本冲突不能“直接覆盖”，也不能“只停写”**（2026-10-29 / 2026-11-19 两次事故）。
    2026-10-29：`HybridVocabRepo.save` 撞 409 时只把 `revision` 换成服务端新版本号再抛错；
    自动补全下一次保存就带着新版本号把本页旧词库整库写上去（13:22:18 撞冲突、13:22:21 覆盖成功）。
    2026-11-19：改成“撞了只停写”后，本页改动只留在内存——页面继续显示、导出 JSON 也有，
    但刷新就回到服务端旧版（见 #73）。现在两头都堵：
    **第一次 409 → GET 服务端最新版并 `mergeLibrariesForSync` 合并，带新 base 重试一次**；
    仍冲突才进入只读，同时把本页这一版写本地并 `markDirty`，刷新后 `load` 还能合并回来。
    `vocabRepo.hybrid.test` 钉住「自动合并重写」「合并再次冲突 → 本地置脏 + 整页停写」两条。
58. **源码里别写字面量 NUL 字节，否则 git 把整个文件当二进制**（2026-10-30）。
    `useGoldenImitation.ts` 里拼去重键写成 `[a, b, c].join('^@')`（`^@` = 真的 NUL），
    运行时没问题，但 git 从此只显示 `Bin 5275 -> 8478 bytes`：**这个文件的 diff / blame 全部失效**，
    审查时看不见改了哪行（本轮是事后才发现的）。分隔符要写成转义串 `'\u0000'`。
    现在 `tool/check_text_files.mjs` 会扫 `src` / `server` / `tools` / `tool` / `docs`：
    命中 NUL 或非法 UTF-8（GBK 存盘）直接失败并给出 `文件:行号`，已进 `gates:static`。
 59. **批改记录的身份不能拿 `writing_records.id`**（2026-10-31）。学习记录同步会先清空再重插
    `writing_records`，自增 id 每次都变；错因卡 / 复习事件如果需要稳定身份，用
    `WritingRecord.recordKey`（`at + articleId + sentenceId + focus + round + 正文指纹`）或
    `rule|key`。旧批改只回填一次 v2，别再写「缺 version 也能分析」的第二套分支。
 60. **「加入本课」不要改 `sentences[].targets`**（2026-10-31）。`goldenDrillKey` 把 targets
    一起哈希，往 targets 里追加语言点会让现有 `GoldenDrillRecord` 全部对不上、进度归零。
    用户主动加的语言点放 `GoldenLesson.extraPoints`，只影响「语言点造句」的可选项；
    同句同英文去重，改正文 / 删句时随 `normalizeGoldenLesson` / `pruneGoldenLesson` 一起清掉。
 61. **新增学习表要在 v7 baseline 之前建**（2026-10-31）。`SCHEMA_V11` 的
    `writing_error_progress` 如果只放在 v11 分支，v7 迁移里的 `saveDerivedBaseline()`
    会先 `loadLearning()`，于是新库直接 `no such table: writing_error_progress`，`openStore` 返回 null。
    v7 分支要像 v8/v9 一样提前 `db.exec(SCHEMA_V11)`；v11 分支仍保留幂等创建。
 62. **金句子视图定位用 `recordKey`，不要用数组下标**（2026-10-31）。错因行/历史行会按
    `recordKey` 生成 `?gv=history&gr=…&gs=…&from=errors`；下标会随筛选/分页变化，时间戳也可能重复。
    路由 query 只由 `route.ts` 的 `parseGoldenQuery` / `goldenPanelPath` 构造；详情翻页用
    `replace`，避免历史栈无限增长。记录不存在时显示回退提示，不能停在空白详情。
 63. **Node 26 自带的 `localStorage` 会让 jsdom 组件测试拿到空实现**（2026-11-01）。
    直接 `window.localStorage.clear()` 报 `Cannot read properties of undefined`；这不是 jsdom 没开，
    而是 Node 26 的 `localStorage` 全局在没有 `--localstorage-file` 时就是不可用状态。
    `BackupHealth.test` 里用 `Object.defineProperty(window, 'localStorage', { value: fakeStorage() })`
    换内存版；**适配器读取 localStorage 一律走 `window.localStorage` + try/catch**，
    别在核心层碰浏览器 API。
 64. **重新启用退役表不能只靠 `CREATE TABLE IF NOT EXISTS`**（2026-11-01）。v12 重新启用
    `learning_snapshots` 时，老库里还躺着 v5 的同名表（`id` 主键 + `record_count` + 明文 payload）；
    `CREATE TABLE IF NOT EXISTS` 看到表名存在就直接跳过，第一次拍快照就 `no such column: bytes`。
    v12 迁移先按列判断，把老表改名成 `learning_snapshots_v5` 归档再建新表
    （`sqliteStore.test.ts` 已造 v11 老表钉住）。**任何“重新启用同名表”的迁移都要先 `PRAGMA table_info`。**
 65. **AI 结果只带篇内句号，切篇贴回会串写**（2026-11-01）。译文/语言点的结果形状是
    `[{id:"s001", ...}]`，旧逻辑只按 id 写回当前文章；在 A 篇复制提示词、切到 B 篇贴结果，
    就会把 A 的译文/语言点写进 B 的同号句子（Passé 的 s001/s002 被 Myanmar 篇覆盖，
    2026-10-31 13:40 那次 apply 只改了这两句）。现在 `createApplyTaskResult` 统一校验
    `meta.articleKey` 与当前 `articleKey`，不一致直接拒绝；金句原来的单独校验已合并到这一处。
    `createApplyTaskResult.test` 钉住「切篇拒绝 / 同篇写回 / 无 meta 兼容」。

66. **一次性迁移 effect 不能只靠 `changed` 防重**（2026-11-05）。父组件每次渲染都可能传新数组但内容相同；如果迁移里又 `setReport` 触发渲染、而测试/调用方的 `setRecords` 是 no-op，effect 会反复迁移，最后 OOM。现在用「待迁移记录指纹」ref 跳过重复内容，只有指纹变化才备份 + 归组 + 出报告。

67. **同一个地址的两个视图别各自 `useSearchParams`**（2026-11-06）。工棚主面板写 `?ph=1`、
   历史子视图写 `?pm/pa/pt/ptk`，两边都从自己的 `params` 快照整份重建 URL：
   主面板开历史时会把筛选抹掉，历史改筛选时又会把 `ph` 抹掉（`setParams(next)` 是整份替换，
   不是打补丁）。现在 query 的**解析和构造都只在 `route.ts`**（`parseProductionQuery` /
   `productionPanelPath`），面板只调 `onNavigate(state)`，写入方只有一个。
   判断标准：同一个 `<panel>` 下有两个以上组件要改 query，就必须先有 parse / build 纯函数 + 往返测试。

68. **整页会话互相切换，不能把被盖住的会话关掉、也不能让它继续抢键盘**（2026-11-08）。
    拷打里「从头重学」原来的写法是先 `closeSession()` 再开背单词：学完点「结束」只回到文章，
    原来的拷打进度全没了，再去精读点拷打就是新的一轮。现在考试用 `suspended` 挂起（队列 / 指针 /
    成绩都留着），背单词结束回调 `resumeFromRelearn()`；挂起期间计时停、考试快捷键注销、轮次结算
    不跑（最后一道题拼错时尤其要防在背单词界面后面偷偷记成绩 / 开鞭打轮）；`SessionHost` 只画
    最上面那一层。两个整页会话直接切换时 `useRoutedFlows` 用 **replace**，别在历史里留下已经关掉的
    会话——否则返回键会把旧会话重新开一轮。测试钉住：挂起不关卷、学完能回来、挂起时不结算 / 不吃键盘。

69. **拷打结算页的造句不能被「反复鞭打」自动跳走**（2026-11-08）。记忆 / 词块拷打 5 题错 1 题时，
    结算页已经画出 5 道造句，1.5 秒后 `useQuizCompletion` 的自动鞭打却把队列换成错题小轮：
    界面闪一下跳回那道错题，重练完只剩 1 道造句，其余 4 个没造过的内容丢了。
    现在拷打（`drill` 非空）**不自动鞭打**，把结算页留给造句；要重练由用户点「继续鞭打错题」。
    手动重练会把 `queue / results` 换成小轮，所以结算页的造句改用 `sentenceResults` /
    `sentenceQuestions`（本轮第一次答完时的整轮快照），重练后仍是原来的 5 道。
    普通考试没有造句页，自动鞭打保持原样。

70. **组末拼写不能 `begin([])` 后原地返回**（2026-11-11）。复习完成页按 Q 回看最后一词、或
    「重练忘记的」换成新队列时，`groupCursorRef` 可能还停在上一队的末尾；此时
    `queue.slice(cursor, end)` 是空数组。旧实现 `spellingRound.begin([])` 后直接 return，
    `index` 停在最后一张，用户每点一次「认识」就对同一个词再写一次 `reviewState`，
    间隔按 ease 连乘（指数级）。现在空数组直接跳到组末；`retryForgot` 另起队列时把组游标归零。
    `useStudySequence.test` 与 `useStudySession.review.test` 分别钉住回看 / 重练两条路。

71. **评分快捷键必须 `preventDefault`**（2026-11-11）。复习时按 1「认识」会立刻弹出
    重学补考 / 组末拼写的 `autoFocus` 输入框；旧实现只调 `actions.grade()` 不拦默认动作，
    浏览器随后的 keypress 会落在新输入框里，用户看到「按 1 认识了，输入框里多出个 1」。
    全局快捷键里凡是**会切换屏幕**的评分键都要先 `e.preventDefault()`；输入框内明确允许输入的键例外。
    （2026-12-17 起「认识」改为先停留约 0.8s 再推进，但「模糊 → 下一词」等仍会立刻换屏，规则不变。）

72. **文章目录不要按更新时间倒序**（2026-11-19）。已保存列表原来按 `updatedAt` 排，
    读一篇 / 改一个词就把它顶到最前：目录位置漂移，上一篇 / 下一篇也会跟着换对象。
    现在目录用 `core/articleOrder`（组名字母序、单篇最后、组内 createdAt 旧→新）；
    「最近打开」是选择器顶部的独立分组（`core/recentArticles` + `state/recentArticles`），
    **排序规则只能有一份**，下拉与翻页共用 `core/articleSequence`。

73. **「导出全部」是前端内存快照，不是 SQLite 落盘证明**（2026-11-19）。用户 11.17 先加生词、
    再跑 AI；11.19 备份里 `vocab.updated_at` 还停在 11-16 11:30，而那 14 篇的 `updated_at`
    是 11-17 13:22–14:24。说明**文章写成功了、词库没写成功**；22:27 导出的 JSON 里有生词，
    只是因为它序列化的是页面内存 / IndexedDB 当前值（这就是当时能救回来的原因）。
    当时 409 后只停写、不落本地，刷新后旧词库顶上来，再加上 `reader:langCollected`
    认为“已收过”，生词层看起来就没了。排查时别拿导出 JSON 反推 SQLite 状态，
    要看 `vocab.updated_at` 与文章 `updated_at` 是否同步。

74. **复读与速读同优先级，必须显式让键**（2026-11-22）。复读是速读里的模式，
    两个 hook 都注册在 priority 25；`hotkeys.ts` 的规则是「同优先级会同时收到事件」，
    不是「后者覆盖前者」。所以 `useSpeedReadSession` 在 `repeatOn` 时用
    `isRepeatHotkey` 提前 return，否则一次空格既播标准音又推进速读阶段。
    新增复读键（`reader/repeatKeys.ts`）时必须同步这条让键清单。

75. **复读关着时不要碰媒体/存储**（2026-11-22）。`useRepeatSession` 随速读面板常驻，
    默认是关的：播放器懒建（关着不 `new Audio()`）、`useRepeatTakes(enabled)` 不读 IndexedDB、
    `useRepeatRecorder(enabled)` 不枚举麦克风。否则每个速读测试都会多出异步 `setState`
    的 act 警告。另一个 jsdom 坑：`HTMLMediaElement.prototype.pause` 未实现，
    `BrowserPlayer.pause()` 现在只对**有 src** 的元素调 `pause`（没载过就没在播）。

76. **循环次数不能在重播路径上被重置**（2026-11-22）。`playRef` 原来既起播又设
    `loopLeft = loop`；`onEnd` 再调 `playRef` 就把计数重置回 N，「循环 3 遍」永远停不下来
    （测试里 3 遍变 4 遍）。现在拆成 `playRefOnce`（只播，不动计数）与 `playRef`
    （设计数再播），连续跟读的 ref 步也一样在 effect 内递归重播，不重置。

77. **同句重录，归一化缓存必须带 `createdAt`**（2026-11-22）。`BrowserPlayer.playTake`
    原来用 `take.id` 缓存缩放后的 WAV；复读的 id 是 `articleKey + sentenceId`，重录不变，
    于是「重录」后回放还是上一次的旧录音（用户报的 bug）。缓存 key 改成
    `id + createdAt`，并在 `browserAudio.test` 加「同 id、不同 createdAt 会重新解码」的用例。
    录音 UI 同时只留「录音」一个状态：每按一次覆盖上一次；A/B 与删除按钮移除
    （再录一遍就是最直接的删掉重来）。

78. **AI 易混项会把说明文字和复读写进词形字段**（2026-12-01）。用户报 `presume` 词卡「好多重复内容」：
    `confusables[0].word` 存了 32083 字符的 `presume 之外的 `（重复 2673 次）；同类脏值散落在
    NHS / Showtime / Top of the tree 等多篇（`X 之外的 Y` 84 条、`不可用，改用 Y` 20 条）。
    解析器原来只按 `|` / `;` 切分，不校验词形；加载迁移又对「结构看起来正常」的条目原样保留。
    现在统一走 `core/vocabConfusables.ts` 的 `cleanConfusableWord` / `sanitizeConfusables`：
    含中文说明时取最后一个英文 token，复读只剩原词则丢弃，限长 32 并去重；
    释义同样走 `cleanGloss`（词典条目常带 `\` 转义 / 多余空白）；
    `parseConfusables`、`applyConfusables`、`migrateLibrary` 三个入口都要过它。
    注意：词典生成的拼写近邻（ran / runs）默认**不按 lemma 过滤**，否则会改掉既有「一键混淆」行为；
    只有 AI 写入和加载清洗才按 lemma 丢弃原词自身。

79. **语言点的「词组 / 习语」栏会被 AI 塞进整段中文说明**（2026-12-01）。本地词库有一条
    `kind: phrase` 的词条，`word` 是 200+ 字中文讲解（“因为 such left-leaning cities as Portland
    是名词短语……”），旧规则却按 `normalizeWord` 抽出的英文片段做了 lemma，占住一个假词组键。
    现在 `core/langPoints.ts` 用 `isExplanationText` 统一判断：先拆「英文 — 中文」，只看词形部分，
    CJK ≥ 8 或带 `。！？；` 的词组 / 习语按「用法笔记」收（整条文本做键，不拆释义）；
    短模式（`a further + 数量`、`despite + 名词`）与「长中文释义的正常词组」仍算词组。
    `languagePointsOf`、`langPointKeyAndKind` 与加载迁移
    `repairLanguageKinds` 共用这一条口径；迁移会同时修 `lemma` / `id` / `langPointId`，
    并按篇条目跟着改名。

80. **写作闭环的「过关」不能靠 AI 说改好了**（2026-12-03）。第二稿批改让 AI 额外输出
    `checks[]`，但 `fixed` 必须逐字引用新稿里出现的句子；quote 不在新稿、或原样引用上一稿
    的错误片段，一律降成 `unknown`。AI 漏返回 / 返回坏 id 时由 `missingRevisionChecks`
    统一标待确认，**绝不默认过关**。过关判定只看 `nextWritingLoopAction`：目标全 fixed 才
    `next`；还有 remaining 且未到 3 稿 → `rewrite`；到上限 → `close`；有 unknown → `verify`。
    首稿没有目标问题（issues 为空）可以直接下一题，不再强制空改一稿。
    验收结果挂在 `feedback.verification` 里随 `writing_records` 存，不开新表；旧记录没有该字段
    仍按原批改展示。普通仿写也接同一闭环：首稿目标写进 `task_json.revisionTargets`，重写按钮
    只在有目标且未全 fixed 时出现；第二稿没验收结果给「重新批改这一稿」，不冒充过关。
    改这块时至少跑 `src/core/writingRevision.test.ts`、`useWriting.test.tsx`、
    `WritingPanel.test.tsx`、`useProductionAttempt.test.tsx` 和 `ProductionPanel.test.tsx`。

81. **段落结构 / 衔接只进 rubric，不进句子级错因**（2026-12-03）。段落级批改让 AI 额外输出
    `paragraphRubric`（主题 / 支撑 / 具体 / 组织与衔接 / 收束，各 1–3 分）；提示词明确禁止
    把这些写进 `issues`，否则 AI 会编出无法逐字定位的「段落问题」。五项必须齐全且为 1–3，
    缺项 / 越界整块丢弃并提示，不拿半套分数渲染；历史里的坏 `paragraphRubric` 由
    `normalizeWritingRecord` 清掉。是否启用由 `wantsParagraphRubric(task, answer)` 判断：
    任务明确写段落 / 短文 / 邮件，或文本至少两句且够长；单句仿写不硬套。
    改这块时至少跑 `src/core/writingRubric.test.ts`、`src/core/writing.test.ts` 和
    `WritingPanel.test.tsx`。

82. **性能债不会自己报错 —— 只有量才拦得住**（2026-12-04）。分页那轮（`docs/HANDOFF.md` #5–#8）
    连着踩了四次同一个形状：数据长大了、读取形状没变。最隐蔽的一次是目录分页之后
    **标题搜索还留在客户端**：`saved` 只剩当前书第一页，本地 `filter(title.includes(q))`
    等于「只在当前 100 条里搜」，**明明存在的文章被判成没搜到，且不报任何错**。
    所以规矩落在三处，别只写文档：
    - `docs/ARCHITECTURE.md` §三·十二 的设计期六条（目录/内容分开、投影、搜索跟着数据走、
      写只碰动过的那几条、`null` ≠ 空数组、全量入口唯一）；
    - **架构门禁 R10**：`src/reader/` 下出现 `ensureSavedFull(` 或 `.list()` 直接失败
      （白名单 `useArticleBootstrap` / `exportFiles` / `backupIO`）；
    - `AGENTS.md` 的「读写只碰需要的那一块」一节（开工前四问）。
    实施顺序也在 §三·十二：服务端纯函数 + 测试 → 契约测试钉两端口径 →
    adapter 可选方法 + 离线兜底 → 视图层一次删净旧调用点。顺序错了会返工。
    改这块时至少跑 `src/core/articleMetaPaging.test.ts`（含 `.contract`）、
    `src/core/articleDigest.test.ts`（含 `.contract`）、`server/sqliteStore.paging.test.ts`、
    `server/sqliteStore.digest.test.ts`、`src/core/savedList.test.ts`、
    `src/reader/hooks/useArticleBootstrap.test.tsx`、`useArticleProjection.test.tsx`
    和 `useReaderViewData.test.tsx`。

83. **hook 测试里 `renderHook` 回调内新建 ref = 永远拉不到数据**（2026-12-04）。
    `useArticleDigest` / `useArticleCatalog` / `useArticleProjection` 的 `articles` 参数在
    effect 依赖里；若写成 `renderHook(() => hook({ articles: { current: repo } }))`，
    每次 render 都是**新对象** → effect 无限 cleanup → `alive` 立刻被置 false →
    异步结果永远写不回 state。失败长相很误导：
    `expected undefined to deeply equal ['a','b']` / `expected null to deeply equal []` /
    `expected true to be false`（看着像 hook 逻辑错，实际是测试夹具错）。
    规矩：`const articles = refOf(repo)` 写在 `renderHook` **外面**，回调里只用这个稳定引用。
    同类坑：断言「已缓存不再请求」时**不要**写「最后一次调用是不带参数的那个」——
    不会发生第二次请求，应断言调用次数不变。

84. **性能「慢」先量再猜，别凭直觉归因**（2026-12-04）。目录翻页 / 标题搜索 90ms，
    我先写进交接文档的判断是「`title` 没索引、要上 FTS5」——**错了**。真实病因是
    `articles` 是宽表（1,033 篇 / 25MB / 6306 页），查询要的 `title` 等列不在索引里，
    SQLite 只能 `SCAN articles`，与 `LIKE` / `ORDER BY` 都无关。
    定位手法：**固定数据，只改 `SELECT` 的列**，看耗时跳变点（`SELECT id` 0.45ms vs
    `SELECT title` 92ms），再 `EXPLAIN QUERY PLAN` 确认是不是回表。
    规矩：
    - 加索引前**必须**先 `EXPLAIN QUERY PLAN`，看到 `SCAN xxx` + `USE TEMP B-TREE FOR ORDER BY`
      才说明索引没命中；
    - 表达式索引（如 `COALESCE(created_at, updated_at)`）**必须逐字复刻** ORDER BY 的写法，
      差一个空格都认不出；**改排序键 = 必须同步改索引**；
    - **性能断言盯查询计划，不盯毫秒**：毫秒随机器/页缓存抖动，计划稳（见
      `server/sqliteStore.catalogIndex.test.ts` —— 断言出现 `USING COVERING INDEX xxx` 且没有 `TEMP B-TREE`）。

85. **「已有索引还慢」= 索引没覆盖，或谓词列顺序反了**（2026-12-04，同一轮连撞两次）。
    v15 给目录建了索引，翻页仍要 17.7ms；v17 之前日志打开 120ms 里 40ms 卡在句子查询。
    两次都不是「缺索引」，而是**索引在、但查询没法只在索引里完成**：

    - **漏返回列**：v15 的 `idx_articles_catalog` 带了 `book` / `source_key`，却漏了目录行
      **要返回的** `created_at` / `updated_at` → 每行回表取 → 计划是 `USING INDEX` 不是
      `USING COVERING INDEX`。补齐后 17.7ms → **0.11ms**（160 倍）。
    - **谓词列顺序反了**：`EXISTS (SELECT 1 FROM lang_points lp WHERE lp.article_id = s.article_id
      AND lp.sentence_id = s.id)` 只有两个**单列**索引时，SQLite 只能挑一个用，回来还得核对另一列。
      复合索引必须把外层过滤条件那列（`article_id`）放首列，`(sentence_id, article_id)` 等于没建。

    规矩：
    - 看到「慢」，先 `EXPLAIN QUERY PLAN`；**看有没有 `COVERING` 这个词**，不要只看到索引名就收工；
    - 建复合索引时，列顺序 =
      **① 等值过滤的列（外层 `IN` / `=` 用的）→ ② `EXISTS`/`JOIN` 的关联列 → ③ 排序/范围列 →
      ④ `SELECT` 里还要返回的列**（④ 是给覆盖用的，别嫌长得丑）；
    - **断言里必须写 `COVERING`**：只断言 `USING INDEX idx_name` 会把回表状态也放过 ——
      v15 就是这么混过去的；
    - 同名索引改列**必须 `DROP` 再 `CREATE`**：`CREATE INDEX` 遇到同名会静默跳过，不会改列，
      所以老库永远拿不到新列，只能新开一个版本（v16）。

86. **复习「认识」的停留计时不能盖掉重学评分门禁**（2026-12-17）。认识现在要摊卡显示释义
    并停留 `REVIEW_GOOD_HOLD_MS`（800ms），但重学卡按 1 仍必须先过锤炼补考：`applyGrade`
    押后时返回 `false`，reviewStep 不能启动停留计时，也不能把 `graded` 置真——否则
    `drillReason` 的 `parked` 分支会把锤炼顶掉，卡停一下直接跳过补考推进。
    规矩：只有已落库（`judge` 返回 true）才启动计时；重学押后通过锤炼后由主 hook 立即落库推进
    （不留停留）。计时必须在 reset / 卸载 / `active=false` 时清掉，避免旧定时器推进新卡。

87. **Kokoro 离线模型不进仓库、也不进前端 bundle**（2026-12-17）。`kokoro-js` 只允许在
    `tools/tts-local.mjs` 里按需 `import('kokoro-js')`；模型文件（`model_quantized.onnx` 约 92MB）
    放 `<repo>/.kokoro/model`（gitignore；或 `KOKORO_MODEL_DIR`），布局必须是 Hugging Face 的
    `config.json` / `tokenizer.json` / `tokenizer_config.json` / `onnx/model_quantized.onnx`。
    服务端用 `KokoroTTS.from_pretrained(localDir, { dtype: 'q8', device })`，模型实例全局复用、
    合成串行排队（并发跑 ONNX 在 16GB 机器上会吃爆内存）；本地路径传 `from_pretrained` 时统一用 `/`，
    免得 Windows 反斜杠被当 URL 处理。模型没装时 `/api/tts/engines` 的 `local.reason` 给出
    `no-model-dir` / `no-models`，不能让它影响 Piper 或 Edge。降级链是 **Edge → Kokoro → Piper → 浏览器**；
    每种本地引擎各自 60 秒冷却（只记一个 `localDownUntil` 会让 Kokoro 失败后把 Piper 也一起禁掉），
    手动选本地音色失败时不跨引擎重试。

88. **Kokoro 在 CPU 上比 Piper 慢数倍，Windows 要走 DirectML + 启动预热**（2026-12-17）。
    实测本机 Ryzen 7 1700：Kokoro CPU 合成 5.4 秒的句子约 9 秒（RTF≈1.7），Piper 约 1.2 秒；
    官方 int8 ONNX 直接用 `device:'dml'` 会在 `/encoder/.../ConvTranspose` 报 `80070057`
    （DirectML 不支持那几个 group=512/1090 的 depthwise ConvTranspose）。`tools/kokoro-dml.mjs`
    把这类 stride=2/kernel=3/pad=1/out_pad=1 的节点改写成等价基础算子，**CPU 输出逐位一致**，
    DirectML 后同句约 1.8 秒（短句约 0.8 秒）；改写模型缓存在 `.kokoro/dml-model`，不要提交。
    两个坑：① DirectML 首次推理会编译内核，约多花 1~2 秒——必须在 `appServer.ts` 启动后
    后台 `warmKokoro()`，否则第一次点朗读仍会明显卡；`KOKORO_WARMUP=0` 可关闭，测试环境
    Vite 插件里已用 `VITEST` 跳过预热，别让 vitest 去加载 92MB 模型。② DML 初始化/预热失败
    必须自动回退 CPU（无 GPU、驱动不支持的机器），`KOKORO_DEVICE=cpu` 可强制 CPU 做对比；
    不要因为没有 GPU 就让 Kokoro 整体不可用。

89. **Kokoro DirectML 的「金属声」是 STFT 相位支路数值不稳定，不是 int8 量化错算**（2026-12-17）。
    症状：CPU 输出正常，DML 输出高频能量翻倍（同句 6kHz 以上能量占比约 0.09 vs CPU 0.044），
    听起来刺耳、发金属；换成 fp16 / 本地转 fp32 权重在 DML 上同样出现，因此不能归因于量化。
    定位：DML 与 CPU 的 `STFT` 算子本身误差仅约 `1.6e-7` RMS；问题来自上游激励信号的微小数值差，
    到手工 atan2 的 `Pow → Div → Atan → Greater/Where` 链后被放大——DC/Nyquist 等频点虚部理论为 0，
    CPU 与 DML 的浮点噪声符号相反，`Greater(imag, 0)` 选到相反象限，相位在 ±π 间整圈翻转（2π），
    再被下游噪声卷积放大成高频金属声。图级修复在 `tools/kokoro-dml.mjs`：先给 `Greater` 的虚部加
    微小正偏置（`imag > -0.001` 即走正侧），并把幅度 `< 0.005` 的近静音频点相位归零；同步升
    `KOKORO_DML_PATCH_VERSION` 让 `.kokoro/dml-model` 重建。验证口径：固定 feeds 跑 CPU vs DML，
    看最终波形 6kHz 以上能量占比/谱平坦度是否回到 CPU 量级，不能只看中间相位；补丁后本机 DML
    三项实测高频占比分别 0.042/0.033/0.013，与 CPU 的 0.048/0.037/0.014 一致，合成仍约 1–2 秒。
    排查时不要把中间张量相对误差直接当根因，先分清「算子算错」还是「上游微差穿过不连续分支」。
    别忘旧音频缓存：服务端 Kokoro 缓存 key 要带 `LOCAL_TTS_CACHE_VERSION`（`tools/tts-core.mjs`），
    前端 `/api/tts` URL 带 `TTS_AUDIO_REV`（`src/adapters/ttsCache.ts`，两处同步 +1），响应头对本地
    wav 返回 `Cache-Control: no-store`；否则磁盘旧 wav 或浏览器 7 天缓存会继续放旧的金属声。

90. **手机同步测试里 `http.Response('中文…', 200)` 会用 latin1 编码抛错**（2026-12-21）。
    `package:http` 的 `Response(String body, ...)` 默认按 latin1 编码 body，碰到中文直接抛
    `ArgumentError`；在 `MockClient` 回调里抛出去会被 `BackupSyncClient` 的「连不上电脑」
    兜底 catch 吞成人话，测试报错指向错误分支，很容易查歪。造带中文的假响应一律用
    `http.Response.bytes(utf8.encode(body), 200)`（或显式 `headers: {'content-type': ...; charset=utf-8'}`），
    别拿 `Response(String)` 赌字符集。

91. **不要以为 CDP 需要「安装」，也不要以为「没监听 = 没有浏览器」**（2026-12-25）。
    本机 Chrome/Edge 一直装着；CDP 不是一个包，只是 Chrome 的一个调试端口。起法：
    `chrome.exe --remote-debugging-port=9223 --user-data-dir=<临时profile> --headless=new --no-first-run
    --disable-gpu`，然后 `http://127.0.0.1:9223/json/list` 找 `type: 'page'` 的 target，
    用它的 `webSocketDebuggerUrl` 走 CDP（Node 原生 WebSocket 即可，无需 npm 包）。
    `GET http://127.0.0.1:9223/json/version` 能连上就说明端口活着。
    探针套路：先 `Page.navigate` 到 5173（生产服务读 `dist/`，**每次改完代码必须重新 `npm run build`**，
    否则测的还是旧包），再 `Runtime.evaluate` 注入 `PerformanceObserver({entryTypes:['longtask']})`
    + rAF 帧间隔记录，用 `Performance.getMetrics` 前后相减取 `TaskDuration` / `ScriptDuration` /
    `LayoutDuration` / `RecalcStyleCount`。
    **对比前后必须同机同 profile 各跑一遍**，且先重启/刷新页面避免旧 bundle 缓存
    （dist 的 content hash 变了就自然换文件）。实测口径参考 `docs/PERF-NOTES.md` §26：
    静止 5s 的 `ScriptDuration` 比输入瞬间更能暴露「根级 setState 每秒重画整页」这类问题
    ——它不打字也在烧 CPU，是这类回归唯一稳定的量化指标。
    另：`--headless=new` 的 Chrome 在有真实窗口时也可用，不会顶掉你的桌面浏览器；
    用完记得关掉，别常驻占资源。

92. **拼写输入卡顿要查「延迟落盘」而不是只盯输入框**（2026-12-25）。组末拼写 / 重学补考在
    评分后 300ms 会触发整库词库落盘：26MB 的同步 `compactSentenceTexts` + `JSON.stringify`
    + 字符串 `fetch` 会堵住键盘 500ms+，IndexedDB 镜像的 `structuredClone` 再堵 ~900ms；
    超时锤炼因为进入时没有新评分落盘所以不卡。修法见 `docs/PERF-NOTES.md` §27：
    压缩 / 序列化 / UTF-8 分片并在 `scheduler.postTask('background')` / `scheduler.yield()` 上让出，
    `fetch` 传 Blob、IDB 直接存整库 JSON Blob；CDP 复现口径是「进入拼写页后立刻以 10ms 间隔连打
    50 键」，看输入事件间隔与长任务（修前出现 300–760ms 空洞，修后最大 17ms）。

93. **本机镜像写入必须串行，且带格式标记**（2026-12-25）。在线保存成功后的镜像写入是
    fire-and-forget，若旧的 `writeLocalMirror` 还在写、期间又发生离线保存 `markDirty`，
    旧回调的 `clearDirty` 会把脏标记清掉（R-6）；现在 `HybridVocabRepo` 用 `mirrorQueue`
    串行执行镜像写入 + 清/置脏，并用代号防止旧任务清掉新脏标记。镜像记录加
    `format: 'vocab-blob-v1'`（读取兼容旧裸 Blob/对象，未知格式显式报错），回滚旧前端前
    先看 `docs/STORAGE.md` 的镜像回滚说明。

94. **外部 JSON 先过结构守卫，别直接 `JSON.parse(...) as VocabLibrary`**（2026-12-25）。
    本机镜像顶层可能是 `[]` / `null` / 缺 `items`（或坏条目混在里面），`migrateLibrary`
    会把非对象静默变成空库，等用户保存就真把词库清空。现在 `guardVocabLibrary` 对致命
    形状抛 `VocabLibraryFormatError`、坏条目过滤并让加载提示；`HybridVocabRepo` 在线时
    退回服务端版本并提示“本机词库镜像读取失败/损坏”。测试要断言顶层坏形状抛错、坏条目计数、
    合法老数据引用不变。

95. **词库增量保存 / IndexedDB op log / 快速启动的四个坑**（2026-12-25）。
    - **op log 记录是 `{ delta, count }`，不是裸 delta**：`IdbVocabRepo.load` 重放前先取 `.delta`
      （否则 `applyVocabDelta` 拿不到 `upserts/removes` 直接抛错，坏 op 被吞后评分像没写进本地镜像）；
      损坏的 op 忽略并提示，缺基础镜像时不应用日志；整库 `saveSerialized` / `save` / `clear` 必须
      在同一个事务里清空 `oplog` 并按需改 `meta` 的 `vocab:server-rev`。
    - **delta 不是所有保存都能走**：`diffVocabLibraries` 要求顺序不变、可选区块 presence 不变、
      无未知顶层字段、key 唯一非空；`shouldSendVocabDelta` 还限制改动条数（200 item / 500 操作，
      大库过半回退）。任一不满足必须回退整库 PUT，不要为了省流量硬造 delta。
    - **delta 失败也要有本地退路**：在线 PATCH 409 → 复用 `mergeAfterConflict` 整库合并重试一次；
      合并失败进入只读并追加本地 op + 清 revision + 标脏；离线/网络失败同路径。
      本地追加失败时退回整库 `serializeVocabPayload` + `preserveLocal`，保证改动不丢。
      注意区分「服务端可达但拒绝 / 没有 PATCH 路由（`StoreUnavailableError.status` 有值，回退整库 PUT）」
      和「网络不可达 / 超时（无 status，保留新增量离线）」——旧 5173 未重启时新前端也靠它不误判离线。
    - **R-8 快速启动只认「干净 + revision 一致」**：`load` 先 `isDirty()` 且本地存有
      `server-rev`，再请求 `/vocab/meta`；一致才读本地（基础 Blob + op log 重放）并跳过整库 GET。
      脏、版本不同、读失败、请求失败一律回退完整 `GET /vocab`，成功后经 `mirrorQueue` 后台
      `serializeVocabPayload` 补写基础镜像并记录新 revision（写完后 delta 才能继续走增量）。
      测试用 `src/adapters/vocabRepo.idb.test.ts`（fake-indexeddb v4/升级/坏 op）和
      `src/adapters/vocabRepo.hybrid.test.ts`（DeltaLocalFake：PATCH 体 / meta 快速路径 / 409 合并 /
      离线回放 / 顺序变化回退 PUT）覆盖；跨端字段清单由 `src/core/vocab/delta.contract.test.ts` 锁定。

96. **v17→v18 迁移测试要按真实库存 gzip BLOB，不能塞明文 JSON**（2026-12-25）。
    旧版 `vocab.payload` 虽然列类型是 TEXT，实际写入的是 `gzipSync` 后的 BLOB
    （真实库 15,936 条 / 约 2.8MB）；`migrateLegacyVocabToNormalized` 第一版直接
    `JSON.parse(String(row.payload))`，在真实库启动时抛
    `旧 payload 不是合法 JSON（Unexpected non-whitespace character after JSON at position 2）`，
    导致 `openStore` 返回 null、`/api/store/health` 报 SQLite 不可用。单测因为手工 INSERT 明文
    `JSON.stringify(lib)` 没暴露。修法：迁移先按 TEXT / `Uint8Array` 分支 `gunzip` 再解析；
    迁移测试用 `gzipSync(...)` 写入，并保留真实迁移备份副本演练过（15,936 items / 19,488 entries /
    5,033 sentenceTexts / 25 tombstones，约 3.2 秒）。

97. **批量匹配别在 items × rows 里嵌套 `find`（启动主线程卡死数分钟）**（2027-01-01）。
    现象：打开 `/reader/a/...` 后底部一直停在「已合并本机与服务端的词库改动，正在写回服务端」，
    所有按键/点击无响应，Chrome 提示页面无响应、F12 打不开，但任务管理器里 CPU 占用不高
    （单个同步长任务堵住主线程）。根因：`src/core/vocab/merge.ts` 的 `applyExamples` 对每个 item
    执行 `rows.find((r) => lemmaOf(r.word) === it.lemma || normalizeWord(r.word) === normalizeWord(it.word))`；
    自动补全（`useLibraryAutoFill` → `autoFillLibrary`）在离线 Tatoeba 就绪后一次传入 3,660 行
    （查了 14,695 次），词库涨到 26,350 条后是 O(items × rows) 且每次比较都做正则归一化。
    真实 SQLite 数据实测 500 条耗时 6,023ms，推算全量约 317 秒（~5.3 分钟）；小样本单测暴露不了。
    规矩：批量按 lemma / 词形匹配多行时先在 `indexRowsByMatch` 建双 Map（每个键只记行序第一条），
    再按两条候选里行号更小者取行——严格保持原 `rows.find`「第一条命中优先」语义
    （`applyExamples` / `applyPhrases` / `applyGrammarMarks` 共用）；回归测试用 3000×3000 钉住复杂度。
    修后实测：500 条 15ms（含建索引），真实 26,350 条全量 `autoFillLibrary` 约 106ms。

