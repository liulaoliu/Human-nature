# 性能踩坑记录

> 记录这个项目里**真实踩过**的性能坑，以及修法。每条都有「症状 → 根因 → 修法 → 教训」。
> 这些坑大多集中在精读页（`src/reader/ReaderApp.tsx`），因为它是交互最密、数据最多的地方。

---

## 1. O(N²) 藏在「数题」里：点考试卡 1 秒

- **症状**：点「考试」打开设置面板，要等 ~1 秒才出现；词库越大越久。
- **根因**：设置面板里直接写了一句 JSX：
  ```tsx
  当前范围可出 {buildQuizSet(quizPool).length} 题
  ```
  `buildQuizSet` 要**真的出题**——其中「词形辨析 / 看词选义」会为每个词条挑**形近干扰项**（要遍历整个词库），整体是 **O(N²)**。而这句在**每次渲染**都会跑。
- **修法**：把「大概能出多少题」和「真正出题」分开。新增廉价的 `countQuestions(items, kinds)`（只判断词条够不够出题，O(N)），设置面板用它；`buildQuizSet` 只在**点开始考试**时跑一次。
  - `src/core/quiz.ts: countQuestions`
- **教训**：
  1. **render 里不许放重活**，尤其是"顺带算个数量"。
  2. 计数的复杂度要和生成的复杂度**解耦**。

## 2. O(N × 句子数) 藏在「候选池过滤」里：每次评分都卡

- **症状**：背单词 / 快刷，点一下「认识 / 不认识」卡 ~1 秒；长文章尤其明显。
- **根因**：「本篇」范围的过滤写成了——
  ```ts
  library.items.filter(
    (it) => it.source?.fileName === articleIdentity ||
      doc.sentences.some((s) => wordSpans(s.text).some((w) => lemmaOf(w.text) === it.lemma))
  )
  ```
  对**每个词条**都把**整篇正文重新分词一遍**（`wordSpans` 走 `Intl.Segmenter`），整体 **O(N × 句子数)**。更糟的是：**每次评分都会改词库** → 触发这个 memo 重算。
- **修法**：预计算，把「与文档有关」和「与词库有关」的计算分开：
  - `sentenceLemmas`：每句的 lemma 集合（随 `doc` 变）；
  - `docLemmas`：全文 lemma 集合（随 `sentenceLemmas` 变）；
  - 「本篇」过滤 → `docLemmas.has(it.lemma)`，**O(N)**。
  - `vocabSids`（句子高亮）也改用 `sentenceLemmas`。
  - `src/reader/ReaderApp.tsx`（`sentenceLemmas` / `docLemmas` / `studyPoolFor` / `quizPool` / `vocabSids`）
- **教训**：
  1. **不要对每个条目重扫同一份大集合**——先把大集合索引成 `Set`/`Map`。
  2. 分清楚哪些派生计算**该随文档变**、哪些**该随词库变**；别让「改词库」触发「重扫文档」。

## 3. `import.meta.glob(eager, { query: '?url' })` 会把整目录打进 dist

- **症状**：`dist` 从 5MB 涨到 **49MB**；构建慢。
- **根因**：用
  ```ts
  const FISH = import.meta.glob('.../fish/*.{png,jpg,...}', { eager: true, query: '?url', import: 'default' })
  ```
  取装饰图 URL。`?url` 会把**每个匹配文件**都复制进 `dist/assets`（并哈希）。100 多张图 = 几十 MB。
- **修法**：**当静态资源由服务提供**，前端只拿「文件名清单」：
  - dev：Vite 插件中间件提供 `GET /fish`（清单）与 `GET /fish/<name>`；
  - static：`server/httpApp.ts` 同样处理；
  - 前端 `fetch('/fish/manifest.json')` → 随机取一个 → `<img src="/fish/<name>">`。
  - `tools/vite-fish-endpoint.mjs`、`server/httpApp.ts`、`src/reader/FishLayer.tsx`
- **教训**：
  1. **`import` 的资源会被打包；要"随便放多少都行"的素材，走静态目录 + 运行时 URL。**
  2. 素材放哪、怎么给，是**构建**问题，不是 **import** 问题。

## 4. 动画 GIF / 大图 吃 CPU

- **症状**：页面整体发滞，尤其某次刷新后一直在动。
- **根因**：装饰图随机命中 **2.9MB 的动画 GIF**，浏览器持续解码 + 合成 → 主线程/合成器忙。
- **修法**：鱼清单**排除 `.gif`**、只收 **≤600KB** 的图（不够再回退）。
  - `tools/vite-fish-endpoint.mjs`、`server/httpApp.ts`
- **教训**：装饰性素材要设**体积/格式上限**；动画素材慎用。

## 5. 后台服务跑错工作目录 → 页面全 404（且 status 误报）

- **症状**：服务"在跑"，但 `/reader` 全 404；`status.js` 却说"未运行"。
- **根因**：
  - `silent-start.vbs` 把当前目录设成 `server/`，`spawn` 链路**继承**这个 cwd → Vite 的 root 变成 `server/` → 找不到 `index.html`；
  - `status.js` 在 **dev 模式**探 `/api/status`（那是 **static 模式**才有的接口），所以误报未运行。
- **修法**：
  - spawn 子进程时**显式固定 `cwd = 项目根`**（`silent-start.js` / `watchdog.js` / `watchdog-cli.js`）；
  - `status.js` 在 dev 模式改为**探根路径**兜底。
- **教训**：
  1. **任何后台/守护进程都要显式指定工作目录**，别依赖继承。
  2. 运行状态探测要对**所有运行模式**都成立。

## 6. `autoFocus` 只在首次挂载生效

- **症状**：听写换到第二题起，输入框不聚焦了。
- **根因**：`autoFocus` 是"挂载时聚焦一次"；换题时 React **复用同一个 `<input>`**，不会重新聚焦。
- **修法**：用 `ref` + 监听"换题/检查状态"的 `useEffect` 手动 `focus()`。
  - `src/reader/ReaderApp.tsx`（听写焦点 effect）
- **教训**：需要"每次出现都聚焦"时，**用 ref + effect**，别信 `autoFocus`。

## 7. 声明顺序 / 暂时性死区（TDZ）

- **症状**：某个回调在运行期拿不到最新的 `speak` / `studyCard` / `dictCloze`，或 `useCallback` 的依赖数组里引用了后面才声明的变量 → 报错或拿旧值。
- **根因**：一个大组件里，`useCallback` 的依赖数组在**声明处**求值；若它引用后面才 `const` 的值，就会 TDZ。
- **修法**：用 `ref` 转发（`speakRef`、`dictClozeRef`、`libraryLemmasRef`），或把 hook 重排到依赖之后。
- **教训**：**大组件里 hook 的顺序本身就是一种隐式依赖**——这是往"拆组件/拆 hook"走的强烈信号。

## 8. 随机性写进 render 会抖

- **症状**：填空的挖空词、出题顺序每次渲染都变。
- **根因**：`pickBlankTargets` / `shuffleQuiz` 用 `Math.random()`，若直接写在 render 里，每次渲染结果都不同。
- **修法**：放进 `useMemo`（依赖固定），"一次生成、稳定复用"。
- **教训**：**任何带随机/时间的函数都必须收敛到一次性的派生计算里。**

## 9. 定时器 / 副作用没清理

- **症状**：听写"答对自动下一句"、考试"自动下一句"在退出/切模式后仍触发，出现乱跳。
- **根因**：`setTimeout` 没在 `next/close/切模式/卸载` 时清掉。
- **修法**：统一的 `clearAdvance()`，在相关入口都调用，并在卸载 effect 里兜底。
- **教训**：**每个定时器都要有明确的"谁负责清理"。**

## 10. 数据放哪，是有讲究的

- **词库 / 录音** → **IndexedDB**（大数据、异步、不能塞进 localStorage）。
- **偏好 / 统计 / 草稿 / 错题本** → **localStorage**（小、同步读、首屏要用）。
- **IndexedDB 按 origin 隔离** → 端口一变（origin 变）数据就"看不见"了。所以服务**端口锁死 5173**。
- **教训**：先想清楚"这份数据多大、谁读、要不要首屏同步拿"，再选存储。

---

## 11. 首屏资源：两张大图和 JSZip 都进了阅读页 chunk（2026-11-01）

- **症状**：`npm run build` 报 `ReaderRoot` 655 kB（gzip 226 kB）超过 500 kB；`dist/assets` 里两张立绘 `big.png` 1.1 MB、`GinShinImapct.png` 1.3 MB。
- **根因**：
  1. 立绘原图 1024 / 1104 px，页面只显示 112–132 px，PNG 没压缩；
  2. `useArticleImport` 顶层 `import { extractEpub, extractPdfText } from '../importers'`，把 JSZip（~100 kB）拉进了阅读页首屏，而 PDF / EPUB 导入是低频动作。
- **修法**：
  1. 用 `@napi-rs/canvas` 把两张立绘缩到 384 px、转 WebP（quality 82）：2.41 MB → 58 kB；
  2. `useArticleImport` 里改成 `await import('../importers')`，只在真正选 PDF / EPUB 时加载（独立 100 kB chunk）。
- **结果**：`ReaderRoot` 805.9 → 655.7 kB（gzip 257.7 → 226.1 kB），图片请求少 2.35 MB。500 kB 警告仍在：剩下的都是阅读页应用代码；把金句模块拆成 manualChunk 会撞上 `golden ↔ writingErrorReview` 的真实循环依赖（Rollup 直接报 `Circular chunk`），所以没有硬拆。
- **教训**：**低频功能的重依赖不要顶层 import**；静态图片按显示尺寸出图，别把 1 MB 原图直接扔进 `assets/`。

---

## 12. 答题事件重复 400 倍 + 整库维护卡在请求路径：网页「打不开」（2026-11-23）

- **症状**：打开阅读页越来越慢，最后干脆打不开（`curl http://127.0.0.1:5173/` 也超时）；
  dev server 进程一直是 `D` 状态、`read_bytes` 蹭蹭涨，磁盘 20MB/s 左右。
- **根因（两条，叠加放大）**：
  1. **`answer_events` 每次同步都在重复追加**。它设计成 append-only（`INSERT OR IGNORE`、永不清表），
     去重全靠 v7 里的唯一索引 `idx_answer_events_key`——但那条 DDL 只对**新建库**生效，
     老库 `user_version` 早已越过 7，索引一直不存在（`sqlite_master` 里只有两个普通索引）。
     结果：1209 条真事件被写成 **484895 条**（301k 条集中在一天，一次同步多一轮），
     表 + 两个索引 82MB，占整个 135MB 库的 2/3。
  2. **`GET /api/store/learning` 把所有事件一次性回给浏览器**（约 69MB JSON），
     前端 `storeRequest` 只等 2 秒，必然超时退回 IndexedDB——每次打开都白传、白解析。
  3. `openStore` 在**首个 /api/store 请求**里同步跑 `PRAGMA quick_check`（扫全库）
     + `VACUUM INTO` 当日备份（再写 128MB）+ 校验备份（再扫 128MB）。node:sqlite 是同步 API，
     事件循环一堵，连 `GET /` 都排队——这就是「打不开」。
- **修法**：
  1. **v14 迁移**（`SCHEMA_V14`）：先去重（同内容留最早一条）再补唯一索引；
     `question_id` 可空，按 `COALESCE(question_id,'')` 比，NULL 不参与唯一性。
     实测 484895 → 1209 条，整库 135MB → 54MB。
  2. 服务端回客户端只带最近 `ANSWER_EVENT_CLIENT_CAP`（5000，和前端 `ANSWER_EVENT_CAP` 一致）；
     导出 / 重建派生统计仍然读全量。
  3. 完整检查 / 快照整理 / `VACUUM` / 每日备份全部挪进 **worker 线程**（`server/sqliteMaintenance.ts`），
     首个请求只做必须同步的 schema 迁移；备份多了 `.verified` 侧标（大小 + mtime），
     文件没换过就不再重复 `quick_check`。
- **教训**：
  1. **「只对新库生效」的 DDL 等于没写**——写迁移就要考虑老库，并在迁移后断言索引存在。
  2. **append-only 表必须有唯一约束**，否则 `OR IGNORE` 是句废话，每次同步都是全量重插。
  3. **同步 IO 不许出现在请求路径上**：node:sqlite 没有异步 API，整库级别的活一律进 worker。
  4. 回给浏览器的数据要有**上限**（前端缓存多少就传多少），别把审计表当索引表全量吐出去。

---

## 13. 拼写输入每敲一个字重画整个阅读页（2026-11-24）

- **症状**：背单词的拼写环节（正面拼写 / 组末拼写）打字发滞，拼错后重新拼写更明显；词库越大越卡。
- **根因**：输入值是会话状态（`useStudySession` → `ReaderApp` 根部）。每敲一个字符都让
  `ReaderApp` 重渲染，而阅读页船体没有 `React.memo`：右侧栏五个面板（含整本生词表）
  + 工具栏 + 所有覆盖层都跟着重渲染。组末拼写同理——`roundInput` 存在
  `useStudySpellingRound` 里，一样抬到了根部。拼错后又 `persist` 换了一次 `library` 引用，
  重渲染的兄弟面板更“重”，所以感觉尤其卡。
- **实测**（jsdom，300 词库，review + spelling）：输入一个字符 → `SideVocab` / `StudyPanel` 各重渲染 1 次，
  单键 ~18ms；修复后 0 次、~3ms。
- **修法**：输入草稿留在叶子组件（`StudyCardView` / `StudySpellingRound` 的本地 `useState`），
  底部「检查」按钮通过 `draftRef` 读同一个草稿；只在提交时把值交给会话判卷
  （`checkSpelling(typed)` / `round.check(typed)`）。判定、落库、状态机仍在 hook 里。
- **教训**：**高频输入状态不要放在渲染树顶端**；如果它只服务于一个输入框，就留在输入框组件里。
  根组件上的任何 `useState` 都会重渲染整棵子树——这个项目又没有 `React.memo` 兜底。

---

## 14. 首屏 883KB：会话面板其实没打开（2026-12-03）

- **症状**：`npm run build` 报 `ReaderRoot` **882.93 kB** 超过 500 kB；点开阅读页要等整组背词 / 考试 / 写作面板下载完，虽然用户可能只是看文章。
- **根因**：
  1. `ReaderBodyZone` 顶层 `import SessionHost`，而 `SessionHost` 又静态 import 了所有会话面板；即使 `sessionActive` 为 false，这组代码也在首屏 chunk 里。
  2. `GoldenPanel`（金句课）和 `Composer`（新建文章）同样顶层 import，只在用户点开时才用。
  3. React、`src/core` 和阅读页 UI 混在入口/业务 chunk 里，改一次 UI 就要重下整包。
- **修法**：
  1. `SessionHost` / `GoldenPanel` / `Composer` 改 `lazy()`；`SessionHost` 用纯函数 `hasActiveSession()` 判定，没有会话时**不挂载**，所以连 chunk 都不请求。
  2. `vite.config.ts` 加 `manualChunks`：React 归 `vendor-react`，`src/core` 归 `app-core`；`pdfjs` / `jszip` 仍按需加载，不塞进首屏。
  3. `hasActiveSession()` 单独放 `src/reader/screen/sessionActive.ts` 并单测，避免「面板条件」和「是否加载」两份判断走偏。
- **结果**：`ReaderRoot` **882.93 → 452.70 kB**；`SessionHost` 93.58 kB、`GoldenPanel` 53.62 kB、`Composer` 1.99 kB 变成按需 chunk。首屏 4 个 JS chunk 共约 **923 kB / gzip 321 kB**（原入口 + ReaderRoot 约 1066 kB），500 kB 警告消失；React 与 core 的哈希不再随阅读页 UI 改动。
- **教训**：
  1. 路由级 `lazy()` 只解决「没进这个页面」，解决不了「进了页面但没打开这个功能」；**大功能块要条件挂载 + `lazy()`**。
  2. 稳定域（React / `core`）和易变 UI 分开 chunk，缓存收益比继续硬拆业务组件更实际。
  3. 纯判定抽到函数并单测，别让「是否渲染」和「渲染谁」各写一套条件。

---

## 15. 首屏先等文章「对账」：66 篇时多等 1.5–2 秒（2026-12-03）

- **症状**：打开阅读页到正文出现约 5–6 秒；文章越多越慢。
- **根因**：`useArticleBootstrap` 启动时先 `await reconcile()`（拉整库文章 + 逐篇写 IndexedDB 镜像），
  再 `await list()`。而 `list()` 才是「恢复上次文章 / 建立文章索引」的门禁，
  首屏被对账挡在后面；66 篇 / 3.9MB 时，本地镜像为空的一次启动实测多等约 1.5–2 秒。
  对账本身只修本地镜像，列表合并规则已经能显示本地较新版本和待删除墓碑，不需要挡在列表前。
- **修法**：`list()` 先走；`reconcile()` 放到列表完成后的 `requestIdleCallback`（无此 API 时 `setTimeout(0)`），
  并在卸载时取消。列表失败仍按原逻辑提示，对账失败只 warn。
- **实测**（Chrome headless，dev，66 篇 / 词库 14k）：
  本地镜像为空：正文可见 **3341ms → 1427ms**；本地镜像已就绪：**3096ms → 1629ms**。
- **教训**：启动链上要分清「门禁」和「后台修复」——**能晚点做的数据修复，别放在首屏 await 链里**；
  但后台任务仍要保证顺序和清理，不能把错误吞成静默空库。

---

## 16. 首屏 render 里扫全库：正文画出来之前先算了日志 / 打印 / 语言点（2026-12-03）

- **症状**：上一轮把对账挪走后，正文可见已降到 1.4–1.6 秒，但正文出现前后仍有一串 200ms+ 的长任务；
  打开「学习日志 / 打印 / 生词浏览」才需要的全库派生，和正文在同一次 render 里算。
- **根因**：
  1. `useReaderViewData` 每次 `saved`/词库变化都无条件 `journalDays` / `buildJournalDay` /
     `journalSummary` / `exportArticles`，把 66 篇文章甚至每句正文扫好几遍，面板关着也照算。
  2. `useLibraryAutoFill` 在 **render 阶段**用 `useMemo` 扫已保存文章的语言点；它和正文恢复抢同一次首屏渲染。
  3. `useDictionary` / Tatoeba 在挂载时就开始拉 9MB / 6.6MB，正文还没上屏就先占网络和主线程。
- **修法**：
  1. 日志 / 打印 / 生词浏览传真实面板开关；没打开时返回空数据（热力图仍只依赖轻量活动记录）。
  2. 语言点素材收集移到 effect，并由 `enabled: !!doc` 控制：正文提交/绘制之后才扫，不再占首屏 render。
  3. 离线词典与 Tatoeba 同样等正文挂载后再按空闲加载；词库自动补全仍只保留**一个**写入口。
- **实测**（Chrome headless，dev，66 篇 / 词库 14k，单次）：
  正文可见约 **1.4s**；正文出现后的长任务从 6–8 段降到 4 段，日志 / 打印 / 词典 / Tatoeba
  都推迟到正文之后，首屏不再和这些可选资产抢主线程。
- **教训**：**只有打开面板才需要的全库派生，不要在首屏 render 里预计算**；
  `useMemo` 只是缓存，不会把计算挪出关键路径；要挪出 render 就用 effect（或显式调度），
  并用真实 UI 开关做门禁，别用「默认算一下反正可能用到」。

---

## 17. 首屏数据要等 React 挂载才开始请求（2026-12-03）

- **症状**：模块图还在下载/解析时页面只有骨架；等 React 挂载后才发 `/api/store/learning`，
  学习的 1MB 又排到首屏门禁里。
- **根因**：所有数据请求都写在 React effect 里，请求起点被模块下载、路由懒加载、首屏 render 推到 ~0.7–1.1s；
  模块解析和数据请求本来可以并行。
- **修法**：`index.html` 在模块脚本之前预取 **`/health` + `/learning`** 两条轻量请求；
  `storeApi` 的 `storeHealth` / `storeRequest` 按完整路径消费一次预取，失败自动回退正常 fetch。
  预取不改变原有超时语义：调用方有 signal 时用 `awaitWithSignal` 竞争。
- **实测**（Chrome headless，dev）：`/learning` 起点从 ~0.7–1.1s 提前到 ~0.03–0.4s，挂载后直接可用。
  **没有预取 `/articles`**：3.9MB 会和 390 个 dev 模块请求抢 HTTP 连接，实测 `articleMs` 反而
  从 ~1.4s 退到 ~2.0s；去掉后回到 0.9–1.3s。词库 20MB+ 同理不预取。
- **教训**：**预取只预取小数据 / 元数据**；大响应要等模块图和高优先级资源让路，否则只是把网络争抢提前。
  预取的键必须和适配层实际请求路径一致，否则会静默变成两次请求。

---

## 18. Lighthouse 20 → 59：gzip、复用文章列表、去掉假懒加载（2026-12-03）

- **背景**：Lighthouse 12 默认移动端（4x CPU + 慢 4G）测 prod 5173，最初 **20 分**：
  TBT 12.6s、LCP 8.4s、CLS 0.85、总传输 11.5MB。
- **三刀**：
  1. **`/articles`、`/learning` 也走 `sendBigJson` gzip**（原来只有 `/vocab` 压）。
     3.9MB 文章列表 → 约 1.07MB，1MB 学习记录 → 约 189KB；总传输 11.5MB → 5.4MB。
  2. **启动对账复用 `list()` 刚拿到的服务端文章列表**（10 秒 TTL），不再在首屏后立刻
     重拉一遍 3.9MB；总传输再降到 4.2MB。
  3. **去掉两处假懒加载**：
     - `ReaderRoot` 是唯一页面，路由 `lazy()` 只多一层「入口 JS → ReaderRoot chunk」瀑布；
     - `Composer` 只有 2KB，懒加载让空页先出现空 main，等 chunk 回来再撑开 846px，
       直接把右侧栏从上面顶下去——这是 CLS 0.85 的主因。
     `SessionHost` / `GoldenPanel` / PDF.js 仍然按需加载。
- **实测**（同一台机器、同一份 66 篇文章 + 14k 词库）：
  - gzip 后：**20 → 31 分**，TBT 12.6s → 1.54s，LCP 8.4s → 4.7s；
  - 复用列表：**33 分**，传输 4.18MB；
  - 去掉假懒加载：**59 分**，CLS **0.848 → 0**，LCP 4.3s → 4.0s，TBT 1.18s。
- **教训**：
  1. JSON 接口也要看 `Content-Encoding`；压缩是 Lighthouse 移动端最大的一刀。
  2. 「只有一个页面」的路由懒加载没有收益，只会制造瀑布。
  3. **小到 2KB 的组件不要懒加载**：省不下首包，反而会因为晚到造成布局跳动。
  4. 复用启动链上刚拿到的数据，但要有短 TTL；不能把「启动瞬间的旧版本」长期当真相。

---

## 19. 1033 篇后的首屏：目录元数据化，正文按需取（2026-12-03）

- **症状**：导入 13 期 The Economist 后，已保存文章 1033 篇；`GET /articles` 明文 24.9MB / gzip 4.15MB，
  首屏从 66 篇时的 ~0.5s 退到 ~1.4s。
- **修法**：
  1. 新增 `GET /articles/meta`：只查 `articles` 表的 `id/title/book/source_key/created_at/updated_at`，
     不读 payload；1033 条约 **222KB 明文 / 40KB gzip**。
  2. 启动只取目录元数据 + `reader:last` 那一篇的完整正文（`GET /articles/:id`），
     其余文章先用「元数据占位」渲染目录。
  3. 全量正文不再在启动时拉；只有打开学习日志 / 打印 / 全库浏览 / 导出备份时
     才通过 `ensureSavedFull()` 懒加载，并顺手对账。
  4. 文章选择器、按书筛选、上一篇/下一篇都只看元数据；点哪篇才拉哪篇正文。
- **实测**（prod 5173，1033 篇）：
  - 首屏正文：**1433ms → 约 0.5–0.6s**；
  - 启动网络：不再出现 `/api/store/articles`，只有 `/articles/meta`（40KB gzip）+ 单篇正文（约 24KB）；
- **注意**：这是「目录/正文分层」的第一步，元数据仍然一次返回全量；文章/书数量继续到十万级时，
  下一步必须把 `/articles/meta` 改成按 `book` + cursor 分页，并给书目录单独做 `/books` 分页。
  当前 `ensureSavedFull()` 仍会在打开日志/导出时拉全量正文，这是有意的过渡，不是最终形态。
- **教训**：**目录和正文是两种数据**；首屏只该要目录。不要把“压缩整库”当成“分页”。

---

## 20. 目录按书 + 游标分页（2026-12-03 同日第二轮）

- **背景**：上一节留下的债 —— `/articles/meta` 一次吐 1033 条（40KB gzip）。40KB 现在没问题，
  但书/文章到十万级就又会爆；而且「全部」这个范围本身没有上界。
- **修法**：
  1. `GET /books` → `GROUP BY book` 一次算出书目录 + 每本文章数（不读 payload）。
  2. `GET /articles/meta?book=&cursor=&limit=`：keyset 分页，排序键
     `COALESCE(created_at, updated_at) → title → id`，`LIMIT limit+1` 判 `hasMore`。
  3. 首屏只拉「当前选中书的第一页」；选择器底部「加载更多 ↓」按游标往后翻。
  4. 老服务端没有分页接口 → 自动退回全量 `GET /articles`（不会空目录，只是回到旧行为）。
- **关键选择**：
  - **keyset 不是 OFFSET**：边读边写（导入新文章）时 OFFSET 会重复/漏条。
  - **游标带 `title` 和 `id`**：只带时间不够，同一秒导入的一批文章会互相盖章。
  - **坏游标服务端回 400、客户端回 null**：服务端是契约，不能悄悄给错页；
    客户端是用户界面，白屏比给第一页更糟。
- **还没解决**（2026-12-04 后续已全部处理，保留原文作为当时状态）：
  ~~`ensureSavedFull()`（日志 / 打印 / 全库浏览 / 导出）仍拉全量正文~~（→ §23 投影，
  只剩导出用全量）；~~选择器没有服务端标题搜索~~（→ §22）；
  选择器仍没有虚拟滚动；「全部」范围是按 at→title→id 混排，不按书分组。
- **教训**：**分页要在最靠近数据的地方做**。客户端算 `pageMeta` 只是给离线兜底的，
  在线的正确性必须由 SQL 的 keyset 保证；两边口径要用契约测试钉死，否则游标串一漂就静默错页。

---

## 21. 写一篇不再回读整库（2026-12-04）

- **背景**：上一节把「读」改成了分页，但「写」没改 —— 存一篇文章、删一篇文章、改个标题、
  新建/导入几篇，收尾都是 `(await repo.list()) ?? []` 拉全量再 `setSaved(list)`。
  1,033 篇时这等于每次保存都把整库正文再过一遍；文章越多越像卡住。
- **修法**：
  1. `src/core/savedList.ts`：`applySavedPatch(list, { upsert?, remove? })` 只并动过的那几条，
     顺序仍由 `orderSavedArticles` 统一（`updatedAt` 倒序 → title → id，**与 `repo.list()` 同序**）。
  2. `setSaved` 放宽成 `SavedListUpdate`（数组或 updater），单篇写路径一律
     `setSaved((prev) => applySavedPatch(prev, { upsert: [article] }))`。
  3. `useArticleImport` 三个导入路径把刚 `save()` 过的 article 收集成数组，一次 patch 进去。
- **关键选择**：
  - **排序口径要对着 `repo.list()` 抄，不是对着 `articleOrder`**：目录阅读顺序是
    「组名字母序、单篇最后、组内 createdAt 旧→新」，那是读的顺序；`saved` 这份 state 是
    「已保存清单」，沿用仓储的 `updatedAt` 倒序，否则保存一篇文章会被挪到列表另一个位置。
  - **新文章的建立时间在写之前就定下来**：`createdAt = createdAtRef.current ?? (savedId ? undefined : now)`。
    老数据缺 `createdAt` 时留空，让仓储/服务端沿用库里已有的 `created_at`，别拿「现在」盖掉。
  - **`backupIO` 的覆盖/合并导入保持全量刷新**：那是整库级、会跨页跨书的操作，
    局部 patch 反而会漏（导入的文章可能落在别的书、别的页）。
- **教训**：**读写要一起改**。只把读改成分页，写还在回读整库，规模一上来照样卡；
  而且「写完整库刷新」比「读一次」更隐蔽——它藏在保存成功的回调里，没人觉得那是性能问题。

---

## 22. 目录标题搜索从客户端挪到服务端（2026-12-04）

- **背景**：分页做完后，`ArticlePicker` 的搜索框还是本地 `saved.filter(a => a.title.includes(q))`。
  可 `saved` 现在只有当前书的第一页 —— 用户搜一个明明在库里的标题，结果是「没搜到匹配的文章」，
  **没有任何报错**。这是分页引入的新哑故障：功能在，但只在已加载的那 100 条里生效。
- **修法**：
  1. `GET /articles/meta` 加 `q`：`title LIKE ? ESCAPE '\'`，与 `book` / `cursor` 可叠加。
  2. `server/articlePaging.ts` 的 `likePattern` 把 `%` `_` `\` 转义成字面量。
  3. `useArticleBootstrap` 持搜索词，250ms 去抖后发请求；`catalogKey(scope, q)` 让
     「书 + 搜索词」各用一份游标；`ArticlePicker` 改成受控（`query` / `onQueryChange`）。
- **关键选择**：
  - **搜索必须跟着数据走**：分页把数据切碎了，过滤也得放到切片的那一侧（服务端）。
    客户端过滤只在「拿全了」的前提下成立，这个前提已经没了。
  - **通配符转义不是小事**：`LIKE` 里 `%` 是通配符，不转义的话搜 `100%` 会命中整库 ——
    用户看到的是「搜什么都出来」，比搜不到更难排查。
  - **游标要按「范围 + 搜索词」分开**：否则搜索结果翻页会拿搜索的游标去翻全量，
    表现为「加载更多之后混进一堆不相干的文章」。
  - **去抖 250ms，清空立刻生效**：敲字时的请求既慢又浪费；但删掉搜索词还要等一次
    往返就明显迟钝了。
- **还没解决**：选择器仍无虚拟滚动 —— 搜索结果上限是「一页 100 条 + 手动加载更多」，
  上千条命中时渲染仍会慢。
  ~~服务端也没有 `LIKE` 的索引（`title` 上没建索引，十万级要靠 FTS5）~~
  → **已纠正**：v15 / v16 补了 `idx_articles_catalog`，搜索实测 0.30ms（见 §24）。
  `LIKE '%词%'` 的前缀通配符仍用不上 B 树，**正文搜索 / 十万级仍要 FTS5**（`TODO.md` T2）。

---

## 23. 日志 / 打印 / 浏览不再拉整库正文（2026-12-04）

- **背景**：分页把首屏和目录都治了，但 `ReaderApp` 里还有一个 effect：
  `if (journalOpen || exportOpen || browseAll || browseArticle) void ensureSavedFull()`。
  也就是说——**打开学习日志、打印面板、全库浏览，就会把 1,033 篇的整份 payload 拉下来**。
  实测 `articles.payload` 合计 **23.7MB**。
- **先量再改**（临时脚本读 `data/xueba.db`，用完删）：

  | 数据 | 行数 / 体积 |
  |---|---|
  | `articles` | 1,033 篇，payload 合计 **23.7MB** |
  | `article_sentences` | 52,385 句，正文合计 **5.48MB** |
  | `lang_points` | 3,293 条（其中 `at` 非空 **1,908** 条，涉及 39 篇） |
  | `lang_point_terms` | 14,407 条 |
  | **投影实际体量（量过）** | **2.09MB**（句子 JSON 414KB + 语言点 JSON 1,679KB + 结构 48KB） |

  **第一版把这个数估成 0.44MB，实测 2.09MB —— 差 4.7 倍。** 当时只统计了「有 `at` 的句子文本
  （19.3 万字符）+ 有 `at` 的部分词条（24.6 万字符）」，漏掉了三样东西：整句 `text` 是全文
  而不是只有带语言点的那几个词、`lang_point_terms` 是**全部** 14,407 条、
  以及 JSON 的键名/引号/括号开销（句子部分 JSON 414KB vs 文本 344KB）。
  仍然比整库 payload 23.7MB 小 **11.3 倍**，债是还清了，但「差一个数量级」的说法要照着真数字说。

  日志只需要「带语言点的那几句」，一条 translation / audio / reviewState 都不读；
  打印索引和词库浏览更省 —— 只要 `id` / 标题 / 别名（**222KB 明文 / 40KB gzip**），
  按篇归属在词库自带的 `articleEntries` 里，正文一条都不用。
- **修法**：
  1. `GET /articles/digest`（新）：只回「有语言点的文章 + 其中有语言点的句子 + 语言点七字段」。
     SQL 先用 `WHERE EXISTS (SELECT 1 FROM lang_points …)` 筛文章，再按这页的 id 分三次查
     `article_sentences` / `lang_points` / `lang_point_terms`。
  2. `core/articleDigest.ts`：客户端同构实现（离线兜底 + `toJournalArticles` 形状转换），
     `parseDigestLimit` / 游标口径由 `articleDigest.contract.test.ts` 与服务端钉死。
  3. `useArticleProjection`：`digest`（日志 / 自动补全）+ `catalog`（打印 / 浏览）
     + `fullEnabled`（只有导出才 `ensureSavedFull()`），三者由调用方按 URL 面板状态开关。
  4. `useReaderViewData` 吃 `digest` / `catalog`，日志与打印索引都不再需要整份正文。
- **关键选择**：
  - **两步 SQL 不做 JOIN**：一篇几十句、每句又几条语言点，JOIN 行数翻几倍，
    `LIMIT` 要按「篇」数就很别扭；先取一页文章 id，再按 id 查三次更直白也更稳定。
  - **先筛 `EXISTS lang_points`**：没语言点的文章对日志零贡献，放进页里只会挤掉有用的那几篇。
  - **`null` 与空数组分开**：`null` = 还没拉到（调用方回退当前页），
    空数组 = 全库真的没有。混用会让「全库确实没语言点」被当成「没加载」而回退成全量。
  - **投影按面板开关触发，拉过就不重拉**：否则每次关掉再打开都重扫一遍。
  - **门禁 R10 兜住**：`src/reader/` 下出现 `ensureSavedFull(` 或 `.list()` 直接失败，
    白名单只有 `useArticleBootstrap`（定义 + 老服务端兜底）、`exportFiles`（导出）、
    `backupIO`（整库导入）。这类退化不报错，只能靠门禁。
- **还没解决**：`HybridArticleRepo.list()` 仍是「老服务端 / 离线」的全量兜底路径；
  导出备份 / 导出文章包仍然要整份正文（本来就该要）；选择器虚拟滚动与 FTS5 仍在债上。

---

## 24. 目录查询 90ms → 0.4ms：宽表扫描与覆盖索引（2026-12-04 同日第三轮）

**症状**：目录翻页和标题搜索在 1,033 篇上各要 **90ms**。上一轮我以为「搜索慢是因为
`title` 没索引 / 没有 FTS5」，**这个判断是错的**。

**定位手法（比猜有用）**：固定表和数据，只改 `SELECT` 的列，看耗时跳变点。

| 语句 | 耗时 | 查询计划 |
|---|---|---|
| `SELECT id FROM articles` | 0.45ms | `SCAN articles USING COVERING INDEX sqlite_autoindex_articles_1` |
| `SELECT title FROM articles` | **92.2ms** | `SCAN articles` |
| `SELECT id, title FROM articles` | **92.3ms** | `SCAN articles` |
| `WHERE title LIKE '%zzz%'`（0 命中） | **91.8ms** | `SCAN articles` |
| `WHERE LENGTH(title) > 0`（不 LIKE） | **90.7ms** | `SCAN articles` |

→ 拿到 `title` 就 90ms，与 `LIKE`、`ORDER BY` 全都无关。**因为 `articles` 是
一行装整份 payload 的宽表（25.0MB / 6306 页），任何非索引列都要回表读数据页。**

**修法**：`SCHEMA_V15` 建表达式索引（0.13MB）
```sql
CREATE INDEX IF NOT EXISTS idx_articles_catalog ON articles(
  COALESCE(created_at, updated_at), title, id, book, source_key
);
```
真实库副本实测：目录第一页 92.1 → **17.5ms**；第 2 页 keyset 91.7 → **17.8ms**；
标题搜索 90.2 → **0.4ms**。迁移 1.6s，库 94.4 → 94.5MB。

**但 17.5ms 不是终点 —— v16 才是。** 只看上面的数字会以为「17ms 已经是索引的极限」，
其实那是**回表**的价钱：v15 的索引里没有 `created_at` / `updated_at`，而目录行**要返回**它们，
于是每命中一行都得回数据页取这两列。查询计划当时是 `SCAN articles USING INDEX`（有索引但仍回表），
不是 `USING COVERING INDEX`。v16 先 `DROP` 再重建同名索引、把这两列追加进去：

```sql
DROP INDEX IF EXISTS idx_articles_catalog;
CREATE INDEX idx_articles_catalog ON articles(
  COALESCE(created_at, updated_at), title, id, book, source_key, created_at, updated_at
);
```

| 查询 | 无索引 | v15（`USING INDEX`，回表） | v16（`USING COVERING INDEX`） |
|---|---|---|---|
| 目录第一页 | 92.1ms | 17.5ms | **0.11ms** |
| 目录第 2 页（keyset） | 91.7ms | 17.8ms | **0.13ms** |
| 标题搜索 `%econom%` | 90.2ms | 0.4ms | **0.30ms** |

索引 0.13MB → 0.18MB —— **多花 0.05MB 换 160 倍**。

**四个关键选择**
- **表达式索引必须逐字复刻排序键**：`COALESCE(created_at, updated_at)` 一旦和
  `server/articlePaging.ts` 的 `META_ORDER_KEY` 写法不一致，SQLite 认不出来，
  立刻退回 `USE TEMP B-TREE FOR ORDER BY`。**改排序键 = 必须同步改索引 + 改测试。**
- **索引必须把 SELECT 要返回的列全带上**：`book` / `source_key` 带了，`created_at` /
  `updated_at` 漏了 —— 就这一处遗漏让 0.11ms 变成 17.7ms。**「能不能只用索引」是二值的，
  少一列就整体作废**，不存在「差不多」。
- **重建同名索引必须显式 `DROP`**：`CREATE INDEX` 遇到已存在的同名索引会直接跳过，
  **不会改列**。所以 v16 是 `DROP` + `CREATE`，不是 `IF NOT EXISTS`。这也是为什么不能直接把
  新列写进 v15 —— 已经跑过 v15 的库拿不到新列。
- **测试盯查询计划，不盯毫秒**：`server/sqliteStore.catalogIndex.test.ts` 断言计划里出现
  **`USING COVERING INDEX idx_articles_catalog`** 且没有 `TEMP B-TREE`。注意断言里必须有
  `COVERING` —— 只写 `USING INDEX` 的话，v15 那种回表状态也会通过（我们就是这么放过它的）。
  毫秒数随机器和页缓存抖动，计划不会 —— 这是「性能断言」唯一稳得住的形式。

**没解决的**：`title LIKE '%词%'` 的前缀通配符仍然用不上 B 树，快是因为只扫索引页
（0.18MB）而不是数据页（25MB），**不等于有了全文索引**。正文搜索 / 十万级仍要 FTS5
（`TODO.md` T2，触发条件 > 2 万篇）。

**教训**：**「慢」先量再猜。** 我上一轮凭直觉把 90ms 归因到「没索引、没 FTS5」，
结果建 FTS5 的计划其实是浪费 —— 真正的病是宽表回表。一行 `EXPLAIN QUERY PLAN` 就能省掉
一次错误的重构。

---

## 25. 日志打开的 120ms：`EXISTS` 的索引列顺序（2026-12-04 同日第四轮）

**症状**：目录已经做到 0.1ms 了，但点开「学习日志」还要 **120.6ms**。1,033 篇里只有
**63 篇**有语言点、3,122 句、3,293 条语言点、14,407 条词条。
**定位手法**：同一份 payload 分四段计时（篇目录 / 句子 / 语言点 / 词条）+ JSON + gzip。

| 段 | 耗时 | 行数 |
|---|---|---|
| 篇目录（`EXISTS lang_points`） | 15.0ms | 63 |
| **句子（`EXISTS lang_points` 按 `article_id + sentence_id`）** | **40.1ms** | 3,122 |
| 语言点（按 `article_id IN`） | 11.4ms | 3,293 |
| 词条（按 `lang_point_id IN`） | 46.5ms | 14,407 |
| `JSON.stringify` | 7.6ms | — |
| gzip | 67.8ms | — |

**病根**：句子那段查的是
```sql
SELECT s.id, s.text FROM article_sentences s WHERE s.article_id IN (...)
  AND EXISTS (SELECT 1 FROM lang_points lp
              WHERE lp.article_id = s.article_id AND lp.sentence_id = s.id)
```
`lang_points` 上只有 `idx_lang_points_sentence(sentence_id)` 和 `idx_lang_points_article(article_id)`
**两个单列索引**。`EXISTS` 只能挑一个用：按 `sentence_id` 找回来之后，还得回表核对
`lp.article_id = s.article_id` 成不成立 —— 计划是 `USING INDEX`（回表），40ms。

**修法**：`SCHEMA_V17` 建一个**把两个谓词列按查询顺序排好的**复合索引
```sql
CREATE INDEX IF NOT EXISTS idx_lang_points_article_sentence ON lang_points(
  article_id, sentence_id, ordinal, id, source, structure, grammar, at
);
```
计划变成 `USING COVERING INDEX`，句子段 40.1 → **15.0ms**；末尾那几个列顺带让紧接的语言点查询
也免回表（11.4 → 9.9ms）。**整份投影的 SQL + 映射 120.6 → 81.2ms**，索引 1.15MB，建它 17ms。

**但这 81.2ms 不是终点，剩下的账要摊开看**（否则下次又会以为「加了索引就该快」）：
篇目录 0.2 + 句子 15.0 + 语言点 8.6 + **词条 32.5** + JSON 7.5 ≈ 64ms，行映射约 17ms。
**词条段现在是最大一块，见下面「刻意没优化的」那一节。**

**HTTP 层另外还有约 50ms**：`limit=200` 的响应体 **2159KB**，gzip 之后 642KB，
首次压缩 66ms，之后靠 `contentKey`（内容 sha1）缓存命中。连打 8 次实测
180 → 144 → 138 → 143 → 133 → 121 → 146 → 131ms，body 三次 sha1 完全一致 ——
缓存在工作，剩下的就是这个量级。


**三个关键选择**
- **`article_id` 必须在前、`sentence_id` 在后**：这里两个谓词都是等值比较，B 树只用得上
  前缀。查询外层已经按 `article_id IN (...)` 过滤了一批文章，`EXISTS` 是「给定文章找句子」，
  所以先 `article_id` 能直接落到连续区间。**换成 `(sentence_id, article_id)` 就等于没改** ——
  那正是原来那条单列索引的处境。
- **索引列要覆盖 `EXISTS` 和后续 SELECT 用到的全部列**：`source` / `structure` / `grammar` /
  `at` 是紧接着语言点查询要返回的。不带上就只省了句子那次回表，语言点那次照旧 11ms。
- **测试仍然只盯计划**：`server/sqliteStore.digestIndex.test.ts` 断言
  `USING COVERING INDEX idx_lang_points_article_sentence` 且无 `TEMP B-TREE`，
  另加一条「从 v16 升级到 v17」的迁移用例（先 `DROP INDEX` + `PRAGMA user_version = 16`，
  `ensureSchema` 之后计划必须变覆盖）。

**刻意没优化的：词条那 30–47ms。** `lang_point_terms` 要按 `lang_point_id IN (3293 个 id)` 取
14,407 行 —— 但 **14,407/14,407，结果就是整张表**。也就是说这几十毫秒里有大量索引 seek 是白做的。
（同一段多次实测在 32–47ms 之间浮动，取决于页缓存冷热；取最差值当上界。）
把能想到的都试了一遍（都在真实库副本上量过）：

| 方案 | 耗时 | 结论 |
|---|---|---|
| 现状 `IN (3293 个 id)` + `ORDER BY` | 33–47ms | — |
| 去掉 `ORDER BY` 全表扫 | 16ms | 但顺序就不保证了，JS 侧还得重排 |
| 按 `article_id` 前缀范围扫（63 段 `OR`） | 59ms | 优化器放弃索引、退成 `SCAN`，**更慢** |
| 临时表 JOIN | 118ms | **更差** |
| `group_concat` 按 `(lp, kind)` 预聚合 | 46ms | 行数减半但没省时间（14,407 → 7,158 行） |
| 给 `lang_point_terms` 加 `article_id` 冗余列 + 索引 | **21.8ms** | 回填 54ms、索引 +1.8MB，**只赚 12ms** |

最后一项能治本，但要动表结构、动投影写入、动离线兜底，**换 12ms 不值得**。
记在 `TODO.md` T5，触发条件是词条规模再涨一个量级（比如 > 5 万条）或投影超过 200ms。

**教训**：**索引不是「有就行」，列顺序和覆盖范围都是硬约束。** 这一轮两条索引（v16、v17）
都是同一个病：**索引在，但没让查询「只在索引里完成」** —— 一次是漏了返回列，一次是谓词列顺序。
两次的症状都是「慢 20–40 倍」，两次的修法都不改一行 SQL。所以：
**看到「已有索引还慢」，第一件事是 `EXPLAIN QUERY PLAN` 看有没有 `COVERING`。**


---

## 26. 背单词秒表每秒把整棵阅读页重画一遍（2026-12-25）

- **症状**：背单词拼写输入还是偶尔发滞——比 #13 的「每敲一个字重画整页」轻得多，
  但打字时每秒都有一拍迟顿，像被谁按了一下。
- **根因**：两只计时表（`cardSeconds` / `liveSeconds`）是 `useStudyTimers` 里的 `useState`，
  挂在 `useStudyTimers` → `useStudySession` → `useSessionServices` → `ReaderApp` 根部。
  每秒两次 `setState` 都会让 `ReaderApp` 重渲染，阅读页没有 `React.memo` 兜底，
  正文、右侧栏、工具条全都跟着重画——**即使没在输入、只是停在卡片上也在跳**。
  另外 `useStudySession` 每次渲染都重算 `studyCardView`（`library.items.find`）和
  `relearnProgress`（每次重建整库 `Map`），`canQuizMeaning` 每次重建全库释义 `Set`，
  进一步放大了这次每秒重渲染的代价。
- **修法**：秒表搬出 React state，做成 `src/reader/studyTimerStore.ts` 的外部 store
  （`subscribe` / `getSnapshot` / `tick` / `resetCard` / `resetRound` / `markFlushed`）；
  `useStudyTimers` 只负责 interval 与落盘，返回 `{ timers }`。
  只有真正显示秒数的叶子通过 `useSyncExternalStore` 订阅：
  - `StudyPanelFromModel` 订阅整个快照，把 `cardSeconds/liveSeconds/grandSeconds` 喂给模型；
  - `useStudyAnswering` 只订阅「是否超时」这一个布尔（`rawTimedOut = …`），
    秒数跳变不触发它重渲染。
  累计时长拆成「已落盘 `baseGrandSeconds`（ReaderApp 派生）+ 未落盘 `unflushedSeconds`（面板订阅）」。
  `relearnProgress` / `studyCardView` 加 `useMemo`，`canLearnQuiz` 加 `useMemo`。
- **教训**：**每秒跳动的状态不要放渲染树顶端**，与 #13 同一条：根组件的任何 `useState`
  都是整棵子树的成本；秒表用外部 store + 叶子订阅，而不是把整个页面跟着秒针走。
- 口径未变：换卡单卡归零、换轮两只表清零、暂停（卡内编辑）两只表都停、每 15s 落盘、
  暂停/退出补余数——`useStudyTimers.test.tsx` 与 `studyTimerStore.test.ts` 钉住。
- **CDP 实测（Chrome 159 headless，9223 端口，`/reader/p/study`，同机同 profile）**：
  静止 5 秒（不输入，就在卡片上）时旧构建 `TaskDuration` 150.7ms / `ScriptDuration` 100ms
  → 新构建 54.3ms / 9.7ms，`RecalcStyleCount` 1 → 0。
  连打 60 个键（50ms 间隔，跨 >3 个秒表 tick）时 `ScriptDuration` 134.6ms → 43.1ms，
  按键到两帧延迟 p95 37.2ms → 36.1ms、max 47.2ms → 38.6ms，长任务均 0。
  → 秒表不再驱动整页重渲染；按键延迟的大头不在秒表，而在输入本身（见 #13）。

---

## 27. 拼写输入「第一下快打就卡」：300ms 后的后台整库落盘堵住了主线程（2026-12-25）

- **症状**：背单词时，三个拼写入口里 **组末拼写 / 重学补考** 刚进入时快速打字，
  会「按了好几个键输入框纹丝不动」，删除也不是线性；**超时锤炼**没有这个问题。
  等 1 秒再打基本不出现；同一个词删光重打也不会再卡（只发生在这个词第一次输入附近）。
- **根因**：不是输入框本身，是 **学习评分后的整库自动落盘撞上了输入**：
  1. `vocabSaver.persist` 在评分后 300ms 触发 `flush`，把 **16,713 词条 / 26.7MB** 的整库
     `compactSentenceTexts`（CPU profile 单次 **242ms** self）+ `JSON.stringify`（**322–463ms**）
     + 字符串体 `fetch`（同步编码 **140ms**）全跑在主线程；
  2. 服务端写成功后，IndexedDB 镜像又用 `structuredClone` 写整库对象，实测 **901–1011ms**；
  3. 组末拼写进入前刚评完最后一张学习卡、重学补考进入前刚点过评分/继续，300ms 定时器
     恰好落在用户开始打字时；超时锤炼进入时没有新的评分落盘，所以不卡；等 1 秒让 flush
     跑完，或同一个词删光再打（flush 已完成），自然不复现。
- **CDP 实测（隔离 5190 端口 + 数据库副本 + 临时 profile，16,713 词 / 26.66MB JSON）**：
  从学习卡点选项 → 下一词进入组末拼写 → 立刻以 10ms 间隔连打 50 个键。
  - 修前：`compactSentenceTexts` 242ms / `save` 397ms CPU self，16ms 采样定时器出现 **430ms** 空洞；
    输入事件相对进入组末拼写的时间戳出现 **294–761ms 空洞**，30+ 个键挤在 40ms 内一次冒出。
  - 修后（同机同流程）：50 个键 8→495ms 落进输入框，**最大间隔 17ms、>50ms 间隔 0 个**，
    打字期间无长任务；两个自动保存串行成功（PUT 200，28.3MB Blob），无 409。
- **修法**：
  1. `core/vocab/sentenceTexts.ts` 新增 `compactSentenceTextsAsync`：与同步版结果完全一致
     （单测逐例比对），按 4ms 预算分片让出主线程；
  2. `adapters/vocabPayload.ts`：分片 JSON 序列化 + 每 64KB 分片 `TextEncoder.encode`
     成 `Uint8Array`，最后 `new Blob(parts)`（实测仅 15ms；**不要** `new Blob([26MB 字符串])`
     或 `fetch(..., { body: string })`，分别同步 122ms / 140ms）；
  3. 让出方式用 `scheduler.yield()` / `scheduler.postTask(..., { priority: 'background' })`，
     兜底 `setTimeout(0)`。踩过的两个坑：
     - `new Response(stream).blob()` 的 `ReadableStream.pull` 在微任务里连续跑，会把
       `TextEncoder.encode` 500ms 连成一整段，输入事件照样被饿死；
     - `MessageChannel` 连续 post 任务会饿死 `setInterval` / 定时器（16ms 采样间隔出现 693ms 空洞），
       `postTask('background')` 才同时让输入、定时器、渲染都有机会跑；
  4. `fetch` 改传 Blob（同步开销 1–2ms）；`IdbVocabRepo.saveSerialized(blob, { count })`
     直接把整库 JSON Blob 存进 IndexedDB（Blob structured-clone 31ms 而不是对象 926ms），
     快照存 `{ value, count }`（兼容旧对象快照）；`HybridVocabRepo.load` 先问 `isDirty()`
     再决定要不要解析本地 Blob，正常在线加载不白读 26MB。
- **为什么之前没早发现**：
  1. 前面两次优化（#13 每次按键重画整页、#26 秒表每秒根级重画）都只盯「输入/渲染」路径，
     **没把评分后的延迟落盘算进输入热路径**；#26 甚至把结论写成了「按键延迟大头不在秒表，
     在输入本身」——这个判断是错的，漏了 300ms 定时器触发的时间相关性；
  2. 单测/集成测试的词库只有几条到几百条，`compactSentenceTexts` + `JSON.stringify` 不到 1ms，
     没有大词库保存测例，也没有「刚评分完马上打字」的时序用例；
  3. CDP 实验当时只看静止 5s 和连打 60 键的 `ScriptDuration`/平均延迟，落盘刚好没落在采样窗口里，
     且只看平均/总量不看**逐键间隔分布**，漏掉了 300–700ms 的尾部尖刺。
- **遗留下的债 / 更好的根治方案**：
  - 本轮做的是**止血**：把 26MB 整库落盘挪出主线程并分片，输入不卡了，但服务端仍要接收
    28MB/次、解析/落库约 1.4–1.9s，CPU 总账和 HTTP 负载没消失。
  - **首选根治：增量保存 + 服务端规范化存储**。新增 `PATCH /api/store/vocab/delta`
    （或按 item 的 CAS 更新）：评分通常只改一个 item 的 `reviewState/tags/updatedAt`，
    客户端只提交变更条目（几 KB）+ `X-Vocab-Base`，服务端在 `vocab_items` 表或常驻快照上
    原子改一行并只更新对应快照；409 沿用现有冲突合并。本地 IndexedDB 镜像也改成按 item 写、
    快照按周期/版本而非每次整库复制；导入/导出/备份仍走整库接口。这样一次评分从 28MB/1.5s
    降到 KB 级，才会把 CPU、磁盘和服务端成本一起降下来。
  - **中期替代：按 item 缓存序列化片段**。大部分 item 引用在评分后不变，用 `WeakMap` 按 item
    缓存 compact 后的 JSON / UTF-8 片段，保存只重编码变化的那一条；`new Blob(parts)` 由片段拼，
    能把主线程 CPU 从 ~700ms 压到几十 ms，但网络/服务端仍是整库。
  - **独立持久化 Worker** 可以配合上述方案做异步编码/上传；但**不能只把 26MB 对象直接
    `postMessage` 给 Worker**——实测 `structuredClone` 要 900–1000ms 主线程，反而更卡；
    Worker 方案必须用增量 patch 或转移紧凑字节，才有意义。
  - **输入期间延后落盘**（聚焦/最近按键时不 flush，blur/退出/空闲再写）只能当保险丝；
    依赖 pagehide 兜底有崩溃丢数据风险，不能替代增量保存。
  - **服务端压缩/流式上传** 只省网络和内存，不解决客户端全量序列化；增量保存落地后优先级更低。
  - **本轮为什么不直接上增量**：要动服务端表结构/接口、本地镜像格式、冲突合并、导出/备份和
    同步契约测试，是跨存储协议的迁移；先止血保正确性，增量保存应单独按数据协议改造来做。
- **后续落地（2026-12-25 当天同轮完成）**：上述首选根治已实现 —— 服务端 schema v18 规范化表 +
  `PATCH /api/store/vocab/delta` + `/vocab/meta`/ETag（`179f302`），客户端 `core/vocab/delta.ts`
  diff/阈值、IndexedDB v4 `oplog`、`HybridVocabRepo` 增量保存与 R-8 启动快速路径（见
  `docs/STORAGE.md` / `docs/TESTING.md` #95）；常规评分不再整库序列化/上传。真实库迁移与服务重启
  待确认后验证，详见 `docs/reviews/2026-12-25-vocab-persist.md` §六。
- **教训**：**延迟执行的自动保存 ≠ 不卡输入**——只要它最终回主线程做随词库规模增长的
  同步全量序列化，迟早会撞上用户正在输入的那 300ms；把大对象交给 `structuredClone`/`fetch body`
  之前先量同步开销，真正要保证的是「每次长任务都短且会让出」。另外，**性能验证必须带
  「大库 + 真实操作时序」并看尾延迟/逐键间隔**，不能只跑小数据单测或平均 CPU。

---

## 一句话总结

> **交互热路径上，绝不允许出现随「词库规模 × 文档规模」增长的计算；派生计算要分层（随文档变 / 随词库变），大集合先索引成 `Set`/`Map`；重资产走静态服务，不进 bundle。**

（后续若再出现卡顿，排查顺序：① 打开 DevTools Performance 录一段，看长任务在哪；② 全局搜 `render 里调用的函数` / `.some(` / `.filter(` 嵌在 `map` 里 / `import.meta.glob`。）
