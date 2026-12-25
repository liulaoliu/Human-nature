# Code Review · 2026-12-25 · 词库持久化（整库落盘 / 交接 T6）

## 一、基线

| 项 | 结果 |
|---|---|
| 仓库 / 分支 | `I:\Examples\Stutterer` · `main` |
| 审查基线 commit | `1b0a2ad`（`git pull --ff-only` 拉入 `31aad71..1b0a2ad`，共 4 个 commit：`36404fa` 多文件导入共时间戳、`e6b12a6` 词库整库落盘分片异步化、`8d3f257` PERF-NOTES §27 复盘、`1b0a2ad` HANDOFF + TODO T6） |
| 审查范围 | 本轮 4 个 commit 的改动 + 相关词库持久化链路现状（`save → 序列化 → 上传 → SQLite → IndexedDB 镜像/快照`）；只报不改 |
| 构建 | `npm run build` 通过（514 modules，产物 `assets/index-Br3r3hzv.js`） |
| 生产服务（5173） | 已停止并重启：PID `1444`；`/reader` 引用新产物；`GET /api/store/health` → `{"ok":true,"engine":"sqlite","version":17}`；`/api/status` 正常 |
| `npm run gates` | tsc -b、server typecheck、**390 个测试文件 / 3355 passed / 5 skipped**、上帝文件 / hook 体量 / 架构 R1–R10 均通过；**在 `check_vocab_sense` 失败（exit 1）**，原因是真实用户数据 `data/xueba.db` 里 1 条阻断性矛盾：`thrill [v.] a. 毛骨悚然的, 令人兴奋的, 令人发抖的`（另有 13 条 placeholder-pos 警告）。`npm run lint` 单独跑通过 |
| 数据体检（只读） | `node tool/audit-vocab.mjs` 另报 `poor-me ←应为→ poor-me's`（词形派生）和 54 张空卡；未改动任何用户数据 |
| 超限文件 | 本轮未新增超限文件（上帝文件 / hook 门禁通过） |
| 工作区 | 审查本身只新增本报告文件；未改代码、未提交、未推送 |

> 门禁不是代码不绿：390 个测试文件全过，lint 全过；唯一红项是 `tool/check_vocab_sense.mjs` 扫到用户真实词库里的坏数据。确认后可 `node tool/audit-vocab.mjs --fix`（会改 `data/xueba.db`，建议先备份），属数据修复，不属本次代码审查。

## 二、结论

**本轮止血方向正确、实现干净**：整库压缩 / JSON 序列化 / UTF-8 编码都拆成 4ms 预算的异步分片，交给 `fetch` 的是 `Blob`，在线启动也先看 `isDirty()` 避免白读 26MB 镜像；`36404fa` 共用批内时间戳也把目录排序 flake 钉死了。

但**结构性优化空间仍在主链路**：每次评分仍走「整库序列化 → 上传 ~28MB → 服务端整库 `JSON.stringify` + gzip + 解析上一版 + 全量投影 + 写主表与快照」——这正是 TODO T6 已登记的根治项，本轮止血只把客户端主线程卡顿移走，没有减少单次落盘的数据量和服务端阻塞。下一轮优先按 HANDOFF 2026-12-25 §五做 **delta 协议 + 服务端按 item 存储（schema v18）**；动手前先补镜子路径测试、清理双实现漂移风险、处理 Blob 镜像对旧前端的兼容与滚动快照放大。

## 三、问题表

| 编号 | 严重度 | 维度 | 文件:行号 | 问题 | 修法 |
|---|---|---|---|---|---|
| R-1 | P2 | A 架构 / E 工程 | `src/adapters/vocabRepo.ts:504-510`、`src/adapters/vocabRepo.ts:525-534`、`server/sqliteStore.ts:427-481` | **主线瓶颈未除（T6）**：每次评分仍 `serializeVocabPayload(整库)` 并 `PUT /vocab` 上传 ~28MB；服务端 `saveVocab` 仍 `JSON.stringify(lib)`（429）+ 与上一版解压字符串全量比较 + `gzipAsync`（451）+ 事务内再解压解析 `prevLib` + 写 `vocab` 主行与 `vocab_snapshots`（472-480）+ `rebuildVocabProjection(db, lib, prevLib)`（481）。客户端不卡了，但服务端单次写仍 ~1.4–1.9s，网络与写放大不变。 | 按 `docs/HANDOFF.md` 2026-12-25 §五 落地方案：新增 `PATCH /api/store/vocab/delta`（`baseUpdatedAt` + upserts/removes，409 冲突走现有合并）；服务端 schema v18 拆 `vocab_items` 等按 item 表，单条 delta 只 UPDATE 一行并做单条投影更新；`GET /vocab` 仍组装完整对象；导入/备份/迁移/冲突兜底保留整库 PUT。验收见下「重构路线」阶段 1–2。 |
| R-2 | P2 | B 数据 | `src/adapters/vocabRepo.ts:249-255`、`src/adapters/vocabRepo.ts:497-502`、`docs/HANDOFF.md:75-77` | **IndexedDB 镜像格式变更的向下兼容**：`writeLocalMirror` 现在把整库 `Blob` 直接 `put` 到 `library` 键（旧版存的是带 `items` 的对象）。旧前端（未刷新的旧标签页、或回滚到 `31aad71` 之前版本）`load()` 直接把 Blob 交给 `hydrateSentenceTexts(value ?? createLibrary())`，拿不到 `items` 会报错；服务端不可用 / 降级回 IndexedDB 兜底时旧页面读不了这份离线镜像。`docs/STORAGE.md:74-76` 只写了新代码能读旧对象，没写旧代码不能读新 Blob。 | 在 `STORAGE.md` 明确「Blob 镜像只保证向前读；回滚/旧标签页需先刷新或先导出一份 JSON 备份」；给 `IdbVocabRepo` 镜像记录加显式格式版本/标记（或独立 store 键存 Blob，`library` 键继续放可兼容对象 / 至少在 Blob 上打 `type` 或元数据）；评估让 `saveSerialized` 在成本可接受时同时保留最小对象壳，或要求发布流程升级后提示刷新旧标签页；补「旧版 load 遇到 Blob」失败路径测试 / 回滚演练清单。 |
| R-3 | P2 | C 测试 | `src/adapters/vocabRepo.hybrid.test.ts:36` 等处、`src/adapters/vocabRepo.ts:497-502`、`src/adapters/vocabRepo.ts:419-439` | **生产镜像路径没有被测到**：`HybridVocabRepo` 的测试全部注入 `MemoryVocabRepo`，它没有 `saveSerialized`，所以 `writeLocalMirror` 永远走 `this.local.save(payload.compact)` 兜底分支；生产用的 `saveSerialized(payload.blob, …)` 分支、以及 `load()` 在 `isDirty()===false` 时**跳过解析本地 26MB 镜像**的优化，都没有针对 `HybridVocabRepo` 的断言（`vocabRepo.idb.test.ts:103` 只单独测了 `IdbVocabRepo.saveSerialized`）。另外 `vocabRepo.ts:539-547` 的异步镜像失败分支也没有测试。 | 给 `HybridVocabRepo` 测试加一个带 `saveSerialized` spy 的本地假仓储（或直接 `IdbVocabRepo` + fake-indexeddb）：断言在线保存调用 `saveSerialized` 且收到 Blob；断言 `isDirty()===false` 时 `local.load()` 未被调用（避免回归到每次启动解析 26MB）；断言镜像写失败不影响保存成功返回、`isDirty()===true` 时仍会读本地合并。 |
| R-4 | P2 | D 口径 / C 测试 | `src/core/vocab/sentenceTexts.ts:105-131` 与 `:147-211`、`src/adapters/vocabPayload.ts:56-148`、`src/adapters/vocabPayload.test.ts:34-58`、`src/core/vocab/sentenceTexts.test.ts:97-131` | **同一规则两份实现 + 差分覆盖偏薄**：`compactSentenceTexts`（同步）与 `compactSentenceTextsAsync` 各自重写「收集共享句 → 冲突剔除 → 未引用清理 → stripRef 映射」全流程，后续改一处容易漂移；`serializeVocabPayload` 手写了一套 JSON 遍历器（数组/记录/根对象 + `JSON.stringify` 叶节点），目前只用 2 条词条的固定样例对比过同步 `JSON.stringify`，没有覆盖引号/转义/Unicode/代理对/`undefined`/`null`/空数组/空对象/嵌套 `sentenceTexts`/冲突条目等边界；异步测试只固定 4 个 case。 | 优先把共享步骤抽成两边复用的核心（或让同步版复用同一套小函数，避免逻辑复制）；补 **differential / property 测试**：随机生成多组词库（含冲突、孤立共享表、空库、特殊字符、非 ASCII），断言 `compactSentenceTextsAsync(lib)` 深等于 `compactSentenceTexts(lib)`，且 `await payload.blob.text()` 严格等于 `JSON.stringify(compactSentenceTexts(lib))`；`budgetMs:0` 与分段让出一致性各钉一条。 |
| R-5 | P2 | B 数据 / E 工程 | `src/adapters/vocabRepo.ts:24`、`:159-199`、`:249-255`、`server/sqliteStore.ts:474-480` | **每次保存都写双份，滚动快照放大存储**：客户端每次 `saveSerialized` 写主镜像 Blob + 追加一版完整快照，`SNAP_KEEP = 5` 且「历史最大的一版」永不淘汰，最坏保留 **6 版快照 + 1 份主镜像 ≈ 7 × ~27MB ≈ 190MB**（逻辑体积），而 300ms 防抖意味着每连续评分都触发；服务端同样每次 `saveVocab` 写主表 + `vocab_snapshots` 各一份 gzip payload（复制同一 `packed`，WAL 写放大 ~2×）。快照频率与保存频率绑定、没有节流。 | 快照改为**周期性/阈值触发**（例如距上次快照 ≥ N 分钟或 ≥ M 次保存才追加，显式导入/恢复/离开前强制），主镜像保持每次更新；服务端快照同策略（或 T6 阶段改为「周期整库快照 + 增量 op 日志」）；补「连续 20 次保存只增长 ≤ K 版快照」单测；清理/配额策略写进 `docs/STORAGE.md`。 |
| R-6 | P2 | E 工程 / B 数据 | `src/adapters/vocabRepo.ts:539-547`、`src/adapters/vocabRepo.ts:616-623` | **在线镜像与离线标脏的竞态（窄窗口）**：在线保存成功后 `writeLocalMirror(payload)` 是 fire-and-forget，完成后才 `clearDirty()`；`save()` 此时已 resolve，`vocabSaver` 串行队列会立刻放行下一次保存。若下一次保存正好赶在服务端不可用 → `preserveLocal` 写新镜像并 `markDirty()`，而前一次保存的异步镜像 `.then` 随后才执行 `clearDirty()`，就会把「存在未同步新镜像」的脏标记误清；下次在线启动 `load()` 看到不脏 → 直接用服务端旧版，离线那次改动丢失。 | 给镜像写入加**代数/序号守卫**（每次 `markDirty`/`save` 递增局部 writeGen，`clearDirty` 只在代数未变时执行），或把镜像写 + 清标记纳入 `vocabSaver` 的串行链（`save()` 不提前 resolve 镜像写，或单独串行 promise 队列保证顺序）；补「在线保存镜像未完成时触发离线保存」的并发测试。 |
| R-7 | P3 | B 数据 / G 安全边界 | `src/adapters/vocabRepo.ts:45-57`、`src/adapters/vocabRepo.ts:238-255` | **本地镜像读取不做运行时 shape 校验**：`parseStoredLibrary` 直接 `JSON.parse(await value.text()) as VocabLibrary` 后交给 `hydrateSentenceTexts`；若 IndexedDB 里是旧版本/半截/手工改坏的 JSON，或 shape 不符，会在后续访问 `items` 等字段时炸出难定位错误（当前靠外层 `catch` 回退服务端，但错误被吞、无法提示数据损坏）。与「外部输入一律走 core 解析/守卫并返回丢弃原因」的约定不完全一致。 | 在 `core/` 加轻量 `parseVocabLibrary(json)` 守卫（校验 `items` 为数组及关键字段类型，返回 `{ value, dropped }` 或 throw 可识别错误），`parseStoredLibrary` / 备份导入共用；形状坏时回退服务端并在界面提示「本机镜像损坏已忽略」；补坏 JSON/缺字段/字段类型错测试。 |
| R-8 | P3 | E 工程 | `src/adapters/vocabRepo.ts:367-377`、`src/adapters/storeApi.ts:156-163` | **启动仍全量下载并主线程解析 ~28MB**：`loadServerRevision` 走 `storeRequest('/vocab')`，`storeApi` 最终 `await res.json()` 在主线程解析整库 JSON（即使 `isDirty()===false` 不读本地镜像，这一步仍在）；词库不变时也没有 `ETag` / `If-None-Match`，每次刷新都传一遍。先测量再决定是否本轮做。 | 先记录 `GET /vocab` 传输体积与 `res.json()` 耗时（Performance 面板 / CDP）；短期可加 HTTP 压缩与 `ETag`/304 或让 `/vocab` 支持 `?meta=1` 只取 `updatedAt` 与计数（本地干净且版本相同则跳过整库下载——需要本地存一份 revision）；中期随 T6 的 delta/按 item 协议一起改造启动加载。 |

## 四、重构路线（每步可独立提交、可构建可测）

### 阶段 0：护栏与测试（低风险，先做）

- **补测试**：R-3 的 `HybridVocabRepo` 生产镜像路径 / 干净加载跳过本地读取 / 镜像失败分支；R-4 的同步↔异步、手写序列化↔`JSON.stringify` 差分与边界用例。
- **修竞态**：R-6 的 `clearDirty` 代数守卫或镜像写串行化。
- **快照节流**：R-5 客户端快照按时间/次数阈值落，补增长测试。
- **兼容说明**：R-2 在 `docs/STORAGE.md` / `docs/HANDOFF.md` 写清 Blob 镜像回滚注意，补旧版读取失败用例。
- 验收：新增测试全绿；`npm run gates` 绿（需先处理用户数据里的 `thrill`，见「人工验证」）；无协议/数据结构变化。

### 阶段 1：服务端 v18 + delta 协议契约（按 HANDOFF §五）

- 先写短设计/迁移清单（表结构、迁移前自动备份、回滚点、`GET /vocab` 组装口径、快照策略）。
- schema v18：`vocab_items` + `vocab_article_entries` / `vocab_sentence_texts` / `vocab_tombstones` / `vocab_meta`（至少 items 按 id 存储）；迁移幂等并与 `user_version` 同事务；迁移前自动备份。
- 新增 `PATCH /api/store/vocab/delta`（`baseUpdatedAt` + upserts/removes/articleEntries/sentenceTexts；不匹配 409）；单条 delta 只写一行 + 单条投影更新；整库 `PUT /vocab` 仍保留给导入/备份/迁移/冲突兜底，写入结果与 delta 同口径。
- 契约测试：delta 与整库 PUT 最终 `GET /vocab` 深等；409、导入/导出、`/api/store/db`、`/vocab/snapshots` 恢复、`/vocab/if-empty` 均覆盖。
- 验收：单条评分请求体 KB 级、服务端单次保存只写单条 item（不再整库 parse/stringify/gzip），schema v17→v18 迁移与备份测试通过。

### 阶段 2：客户端 delta + IndexedDB 按 item 镜像

- `VocabRepoPort` 增加可选 `saveDelta?(delta)`；评分/编辑路径只传变更条目（`vocabSaver`/`useStudyGrading` 等），冲突仍走 `mergeLibrariesForSync` 后重放 delta 或回退整库 PUT。
- IndexedDB 镜像改按 item 写 + 本地脏队列/op log（离线可重放），`library` 整库 Blob 降级为整库兜底/迁移来源；旧 Blob 首次启动自动迁移并保留一份。
- `serializeVocabPayload` 继续服务整库 PUT 入口；删掉评分路径的整库自动保存。
- 验收：主线程无 26MB 序列化/`structuredClone`；CDP 复跑「进入组末拼写立刻 50 键连打」最大间隔正常；离线评分→恢复在线能合并上传；跨设备 409 合并；手机同步仍正常。

### 阶段 3：收尾与启动优化

- 评估 R-8：`GET /vocab` 的压缩/`ETag`/元数据接口，决定是否做增量启动加载。
- 更新 `docs/ARCHITECTURE.md`、`docs/STORAGE.md`、`docs/PERF-NOTES.md`，把 `TODO.md` T6 勾掉或改写为已完成；清理 `docs/HANDOFF.md` 交接项。

## 五、人工验证（自动化覆盖不到）

1. **真实 5173 服务**：刷新旧标签页拿到 `assets/index-Br3r3hzv.js`；进文章 → 背单词 → 组末拼写 / 重学补考刚进入时快速连打 50 键，无卡顿；评分后立即退出/刷新，改动仍在（SQLite + IndexedDB 镜像）。
2. **词库数据体检**：确认 `data/xueba.db` 里 `thrill` 的释义/词性、`poor-me` 派生词形、54 张空卡是否要修；先备份再 `node tool/audit-vocab.mjs --fix`，然后重跑 `npm run gates` 确认全绿。
3. **IndexedDB 镜像 / 快照**：用 `node tools/inspect-idb.mjs --snapshots` 等确认新 Blob 镜像与快照可读、条数正确；停掉 5173 模拟离线评分再启动，确认未同步改动被合并上传（脏标记不丢）。
4. **回滚演练（R-2）**：在保留 Blob 镜像的浏览器上切回 `31aad71` 之前的前端，确认旧页面在服务不可用时读取镜像的实际表现，把结论写进 `docs/STORAGE.md` / 发布回滚清单。
5. **存储增长（R-5）**：连续评分 20 次后观察 IndexedDB 与 `data/xueba.db`（含 WAL/snapshots）增长是否受控；导入一份大词库备份后确认快照条数不爆炸。
6. **导入与多端**：多文件导入一批文章，确认目录排序稳定、时间戳一致；恢复快照、导出备份再导入、另一台设备同步/冲突提示均正常。
7. **服务健康**：`node server/status.ts`、`GET /api/store/health`（v17，升级后应为 v18）、`GET /reader` 资源版本一致。
