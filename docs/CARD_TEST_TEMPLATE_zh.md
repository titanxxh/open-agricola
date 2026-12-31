# 卡牌测试模板

[English](CARD_TEST_TEMPLATE.md) | [中文](CARD_TEST_TEMPLATE_zh.md)

> 本文件是中文翻译镜像；[CARD_TEST_TEMPLATE.md](CARD_TEST_TEMPLATE.md) 是唯一权威版本。

## 1. 目的

本文档用于约定 Open Agricola 中“新增或修改一张卡牌实现”时的标准测试写法。

核心原则：

- 机械规则用静态门禁，简单即时效果用直接行为测试，高风险流程站在 `GameSession` 边界测试
- 测试必须断言真实行为，不验证导出存在或对象形状
- Session 断言以服务端返回的 `state`、`interaction`、`state.log`、`scores` 为主
- 前端渲染、控件展示、界面截图，单独作为渲染测试或 E2E 测试处理

换句话说：

- 卡牌效果是否正确，主要看后端状态有没有正确变化
- 页面有没有正确显示，主要看前端渲染测试和 E2E

## 2. 适用范围

该模板适用于：

- 职业卡
- 小改良卡
- 大改良附带的卡牌效果
- 行动触发型被动卡
- 回合阶段触发型卡
- 会引入等待交互、follow-up action、额外选择、延迟效果的卡
- `shared/cards/community/` 下的社区卡：它们是原生 Card Source 模块，测试方式相同

卡牌所需机制与范例测试见[写卡指南](CARD_AUTHORING_zh.md)。不适用于：

- 纯样式改动
- 纯文案翻译改动
- 与卡牌无关的通用 UI 组件测试
- 工坊生成工具本身的验收（模型往返），它有单独的本地流程

## 3. 测试分层约定

选择能证明规则的最小测试层，禁止统一生成只验证导出、定义存在或对象形状的 smoke test。

### 3.1 静态门禁

可机械判断、无需运行游戏的约束放在 CI 静态门禁。例如 listener 返回 `costs` 时必须在同一对象中提供 `costAttribution`。门禁不替代卡牌行为测试。

### 3.2 直接行为测试

简单即时效果可以直接调用卡牌公开的 effect / listener，断言返回的 `ActionFlow`、资源 delta、来源卡和不触发分支。仅当效果不经过支付求解、选择 / pending、阶段延迟、跨玩家或多步 flow 时使用。调用 listener handler 时使用 `shared/cards/__tests__/listener-purity-guard.ts` 的 `invokeListenerHandlerUnderGuard` 或 `guardedListener`，而不是直接 `registration.handler(ctx)`，让直接测试同时证明 handler 只读状态并返回副本；`executeCardListener` 与所有 `GameSession` 路径由 Vitest setup 自动加 guard。

### 3.3 Session 测试

支付、选择 / pending、延迟效果、跨玩家、多步 flow，以及依赖实际 action candidate / payment pipeline 的卡牌必须使用 `GameSession`。直接调用 `takeAction()`、`resolveChoice()`、`commitSelectionChoice()` 等公开命令，断言：

- `state`
- `interaction`
- `state.log`
- `scores`

### 3.4 前端渲染测试

这是辅助测试层。

目标：

- 验证某份服务端状态被正确渲染
- 验证按钮是否可见、控件是否禁用、日志是否显示

输入：

- 固定 `stateUpdate`
- 固定 `GameApiResponse`
- 固定 `SerializedGameState`

### 3.5 E2E 测试

这是链路验证层。

目标：

- 验证浏览器界面与多人实时同步主路径真的打通
- 验证关键交互在真实页面中可以完成

说明：

- E2E 不应承担主要规则断言职责
- E2E 重点验证“能不能操作”和“多个窗口是否同步”

## 4. 每张卡必须提供的测试信息

当你为一张卡编写测试说明时，必须明确写出下面这些信息。

### 4.1 基本信息

- `cardId`
- 卡牌名称
- 卡牌类型：职业 / 小改良 / 大改良附带效果
- 触发时机，listener 阶段按 [ADR 0033](adr/0033-card-listener-timing-follows-project-semantics.md)，从 OA 自身的生命周期和 Reaction Window 语义选择：
  - `before`：断言奖励在同一次宿主行动内可用，例如用于支付该行动或使其可执行。
  - `immediatelyAfter` / `after`：断言与同一完成点其他反应的先后；所有 `immediatelyAfter` 反应先于普通 `after` 完成。
  - 同窗来源：断言玩家自选顺序，以及另一个来源提供所需资源后的重新判断。预期来自卡牌要求和 OA 语义，不来自参考实现的回调名称或先后。
- 生效对象：自己 / 对手 / 任意玩家
- 是否会产生等待交互
- 是否会修改 `cardStates`

### 4.2 测试目标

至少写清楚：

- 这张卡的正向效果是什么
- 这张卡在什么前置条件下会触发
- 这张卡在什么情况下不应触发
- 这张卡是否会写日志
- 这张卡是否会改变后续 action / flow / interaction
- 选择静态门禁、直接行为测试或 Session 测试中的哪一层，以及原因

### 4.3 初始状态准备

选择 Session 测试时，测试说明必须明确：

- 从一局新的 2 人游戏开始
- 当前测试玩家是谁
- 当前回合是多少
- 玩家拥有哪些资源
- 玩家已经打出了哪些卡
- 玩家手里还有哪些卡
- 行动格占用情况
- 农场版图状态
- 是否需要预先设置 `cardStates`

构造 Session 前先选择夹具（§5.2）。构造函数就可能产生开局交互，构造后再替换手牌无法隔离工作阶段测试。工作阶段夹具在加载前固定所有玩家的手牌；无关手牌用 `['__test_placeholder__']`，因为空数组会被 `normalizeState` 重新发牌。开局测试保留真实发牌，显式断言产生的阶段和交互。

### 4.4 同时机多卡反应

如果卡牌属于 action reaction listener、harvest field stage card-effect、before-end card-effect 或 extra-turn provider，且同一时机可能与另一张卡同时触发，测试必须覆盖 `trigger-select`：

- 构造至少两张同一时机可触发的卡
- 断言 `interaction` 展示的是可选择的来源卡，而不是直接按打出区顺序执行
- 分别选择不同来源卡，断言后续 flow、状态、日志和剩余 trigger 的重算符合预期
- 覆盖 `undoStep` 或 `undoAction` 后重新派生同一 trigger-select 的场景
- 同时机来源遵循座位的自动结算设置（[ADR 0055](adr/0055-same-timing-sources-resolve-by-a-seat-setting.md)）。要逐个选择顺序时，用 `server/__tests__/_helpers/trigger-select.ts` 的 `orderReactionsManually(state)` 或 `withManualReactionOrder(options)` 关掉它；同时覆盖缺省情况：独立来源先结算，只剩一个必选来源时不再询问

### 4.5 按卡牌能力选择 Session 用例

只选适用于该卡的行。先核对可用选项，再提交命令。检查拒绝后状态、交互和分数不变时，可用 `server/__tests__/_helpers/session-assertions.ts` 的 `assertRejectedUnchanged`。

| 能力 | 场景 | 预期结果 |
|---|---|---|
| 行动前付费 | 带 G031 和 4 木材，用 D170 围一块牧场。 | D170 的卡主需要 2 食物。其他玩家需要 3 食物，只有 2 食物时不得进入。 |
| 具名行动 | 通过家庭增长行动触发 E113。分别接受和拒绝 H127 的额外孩子。 | 两种情况都只获得 1 蔬菜。 |
| 弃置 | 分别允许和禁止 D107 弃置陶土。 | 弃置不触发支付奖励。禁止弃置时不提供选项。 |
| 动态菜单 | 在 CWM074 选择时用随时行动分割牧场。在 CWM045 选择时用随时行动建完最后一个马厩。 | CWM074 可选新牧场。CWM045 只可停止，拒绝失效答案且状态不变。 |
| 额外放人 | 分别预览放置最后一名家庭成员、Guest 和供应区人物。 | 排除正在放置的人。放置供应区人物后，在家的家庭成员仍可用。 |
| 用格与归还 | 使用第二个行动格并归还货物。分别测试重复收取和单独取货。 | 预览和事件都指向第二格。重复收取触发用格反应，保留已归还的货物。单独取货不触发用格反应。 |
| 农场建造 | 锁定唯一合法格，再解除锁定。另测库存耗尽的情况。 | 无合法格或库存不足时禁止建造。两项都满足时允许建造。 |
| 免费栅栏 | 用 A170 围首个需要 4 根栅栏的牧场。木材为零，E074 分别存有 3 根或 5 根栅栏。 | 只有 3 根时拒绝。存有 5 根时选择消耗 4 根，不扣木材。E074 还剩 1 根。 |
| 打出时的强制效果 | 玩家已有 5 根普通栅栏。先让 C001 最多重建 4 根。再允许重建 6 根并安置全部动物。 | 首次拒绝出牌，不扣费、不传牌、不拆栏。第二次允许出牌。 |
| 田地限制 | 给 D115 一块空卡田和一个不算田的种植格。 | 只能选卡田及其允许的作物。 |
| 可选效果只有一个目标 | 只有一块田和一种作物时，分别接受和拒绝 D115。 | 接受后直接播种。拒绝后种子留在库存中。 |
| 行动上限 | 分别提交卡牌允许的最大数量和超出上限 1 个的数量。 | 接受上限值。即使资源充足，也拒绝超量提交。 |
| 每次行动减费 | 用每次行动减费一次的卡建多根栅栏。 | 只减费一次。核对准入、报价和实付是否一致。 |
| 混养牧场 | 让允许混养的两种动物占满共享容量。再尝试多放 1 只。 | 核对每种动物的数量。拒绝超量安置。 |

## 5. 推荐的后端入口清单

Session 卡牌测试优先使用后端边界驱动。房间规则主链路走 WebSocket；HTTP `game-router` 只用于 dev / sandbox / 测试辅助；Session 测试直接调用 `GameSession`。

### 5.1 三种推荐驱动方式

按从轻到重排序：

1. **通过公共测试夹具（§5.2）创建 `GameSession`，直接调用方法**；测试构造或快照加载行为本身时才直接使用构造函数
   - 不经网络，跑得最快；最适合"卡牌效果是否触发、状态怎么变"这类断言
   - 入口方法见 §5.3
2. **通过 `server/connection/room-router.ts` 驱动内存房间**
   - 当需要验证多窗口同步、`stateUpdate` 广播、断线重连时使用
   - 复用 `server/connection/__tests__/room-router.test.ts` 的 `RoomRegistry`、`Broadcaster`、内存 persistence 与 `dispatch` 组合
3. **Playwright E2E（`e2e-tests/*.spec.ts`）**
   - 仅在需要验证浏览器 UI 主路径或多窗口同步时用；规则断言不放在这层

### 5.2 状态准备方式

Session 的公开命令和查询自行绑定规则。不要为 Session 场景或整个文件安装官方卡牌注册表夹具，否则会掩盖公开入口未自行绑定 owner 的问题。测试直接查询某个 Session 的规则时，只对该查询使用 `session.withCtx(() => ...)`。注入 effect 和 listener 也在同一 owner 作用域内注册。

读取官方卡牌规则的独立直接行为测试，显式调用 `shared/cards/__tests__/card-environment.ts` 的 `installOfficialCardRegistry()`；夹具每项测试前安装独立注册表，结束后恢复原环境。混合测试文件只在独立直接查询周围绑定官方注册表。验证缺少环境的测试不得使用夹具。测试 setup 不得安装进程级规则默认值。 `pnpm check:test-rule-environments` 拒绝 server 或混合 Session 测试中的整文件注册表夹具、生命周期 hook 发布非空注册表，以及显式 async 临时 scope。此静态门禁不能证明任意 helper 别名或 thenable 的 owner 传播。

行动执行与查询上下文对象必须显式包含 `actionHooks`。验证某个 Session 时传入 `session.actionHooks`，独立通用规则测试使用测试自有的 `ActionHookRegistry`。不查询通用规则的纯调用可显式填写 `actionHooks: undefined`，不能把它当作规则消费者的回退值。该字段不替代临时卡牌环境。

新 Session 场景使用 `server/__tests__/_helpers/session-fixtures.ts`。两个 helper 均默认 2 人，初始断言失败会释放 Session；成功返回的 Session 由调用方在使用后释放。

| Helper | 契约 |
|---|---|
| `createOpeningSession({ seed, options?, customCards?, expected })` | 执行真实构造与开局生命周期。必须提供有限数值 seed 或显式 `'random'`。必须填写 `expected.phase`、`expected.roundPhase`、`expected.interaction.stateId`；可额外检查等待请求的 `kind`、`playerIndex` 和完整 `hands`。不会清空手牌或消费 pending。 |
| `createWorkSession({ seed?, options?, customCards?, configure? })` | 创建新状态，把所有手牌固定为占位符，执行 `configure(state)`，再加载 Session 并重建 modifier。默认 seed 42。断言 `playing` / `work` / `idle` 和配置后的手牌未变。拒绝空手牌、轮抽和父母开局设置。跳过开局效果，不能证明第一回合生命周期正确。 |

数值 seed 模式还会将独立的普通牌堆与父母选择随机流固定为 42，可通过 `options` 显式覆盖。随机开局测试必须写 `seed: 'random'`；不改变生产环境随机性。目标手牌、已打出卡牌、资源等前置条件放在 `configure` 中，于加载前准备：

```ts
const session = createWorkSession({
  configure: state => {
    state.players[0].occupationHand = ['E096_Elder']
    state.players[0].resources.food = 3
  },
}) // playing / work / idle：可进行普通职业行动

const opening = createOpeningSession({
  seed: 12,
  options: { deckIds: ['E'] },
  expected: {
    phase: 'playing', roundPhase: 'preparation',
    interaction: { stateId: 'wait', kind: 'choice', playerIndex: 0 },
  },
}) // 保留 Elder 的真实第一回合选择
```

开局回归通过公开命令推进轮抽、父母选择和开局选择，继续行动前检查 `state` 与 `interaction`，不要用 `loadState` 抹掉意外的 wait。可用 `assertSessionFixture(session, expected)` 在开局命令后再次检查契约。完整示例见 `first-round-start-session.test.ts` 和 `session-fixtures.test.ts`。

`server/__tests__/_helpers/session-assertions.ts` 提供共享的 Session 检查：`assertRejectedUnchanged` 要求被拒绝的命令在返回值和 live 会话中都不改变 `state`、`interaction` 与 `scores`；`confirmNext`、`getChoiceOptions` 用于推进等待；`undoRuleSnapshot` 和 `assertUndoRestored` 用于比较撤销结果。需要保留失败现场时，在 suite 中调用 `server/__tests__/_helpers/scenario-evidence.ts` 的 `createScenarioEvidence(import.meta.url)`，用 `track(session)` 登记每个会话，用 `record(label, value)` 冻结中间数据。helper 负责释放已登记的会话，仅在测试失败时写出有界现场。`AGRICOLA_TEST_DIAGNOSTIC=1` 会同时写出成功诊断，`AGRICOLA_TEST_EVIDENCE_DIR` 指定 Git 外目录（默认系统临时目录）。同一 suite 内的 concurrent 测试会被拒绝。

观测 `GameState` 原值的副本使用 `shared/session/history-streams` 的 `captureStateWithHistory`。`normalizeState` 是显式开局归一化器，可能掩盖返回值差异；`cloneState` 和 `cloneStateWithHistory` 保留已有对局数据，但会挂接可执行定义。观测预期使用纯捕获，这三个 helper 只用于构造交给真实 `GameSession` / `GameCore` 加载的状态。撤销预期必须在命令前从 live Session 或纯观测副本捕获。live 返回的状态还带有纯副本不含的可执行行动格定义，因此与副本比较前，live 一侧也要先纯捕获。`check:test-state-copies` 在测试中禁止使用这三个归一化 helper，例外只有 `new GameSession({ … })` 的 `state` 和测试这些 helper 本身的文件。

恢复、容纳区及输入拒绝回归（ADR 0028/0029、#1257）选择 Session 测试：先通过真实购卡把职业或小改手牌打空，再撤销后续行动；returned/live 快照必须保留空手牌及原始可选字段表示，普通新局发牌和非空手牌对照单独验证。输入拒绝在每步前后比较完整 state、interaction、scores 和可执行 undo 元数据，并连续拒绝后再合法重试，检查历史或效果是否累积。已接受强制续行的阻塞、需要持久化记忆的 guard violation 分别作对照，失败响应本身不证明输入拒绝。扩容动物区必须确认真实布局，通过公开分区查询回读持久数量，并完成正常交接；只检查 capacity 或资源总数不足以证明安置正确。支付、容量变化及快照恢复继续保留逐容纳区数量。

许多单卡 Session 文件末尾有 `describe('ae-negative-…')` 块：它们是 A–E 负向规则审计的场景，按原文搬入所测卡牌的测试文件。共享准备代码位于 `server/__tests__/_helpers/audit/<源文件>.ts` 和 `server/__tests__/_helpers/negative-rule-audit.ts`。它们是普通回归测试；规则改动改变其断言的行为时，同步修改这些场景。探针文件仅在 `AGRICOLA_TEST_DIAGNOSTIC=1` 时写出。带记录观测值的 `assertRuleOutcome` 表示暂缓的规则问题，目前只有 C131 N3 使用：它断言当前蔬菜结果 `0`，此前的期望值 `1` 仍在 [#1175](https://github.com/titanxxh/open-agricola/issues/1175)、[#1181](https://github.com/titanxxh/open-agricola/issues/1181) 中讨论。`AGRICOLA_NEGATIVE_RAW=1` 改为断言规则期望值。

不要假设存在 `POST /api/game/dev/*`。当前可用的状态预设方式有：

- **`GameSession.loadState(state)`** —— 加载一份 `SerializedGameState`（`shared/session/serialization.ts`）
- **WS `devSetResources` / `devSetRound` / `devDrawCard` / `devPlayCard` / `devCreatePasture`** —— 在 dev 房间里按需调整
- **直接在 GameSession 实例上 mutate**（仅限单测，不要在跨网络场景使用）：
  - 改 `session.state.players[i].resources`
  - `session.state.players[i].minorPlayed.push(CARD_ID)`
  - `session.state.actionSpaces[k].takenBy.push({ playerId, workerId })`

### 5.3 GameSession 主入口（最常用）

| 方法 | 对应的 `interaction.allowedCommands` 名 | 对应 WS `type` | 用途 |
|---|---|---|---|
| `takeAction(playerIndex, spaceId)` | `takeAction` | `action` | 放工人 / 触发主行动 |
| `takeAnytimeAction(playerIndex, actionId)` | `takeAnytimeAction` | `anytime` | 触发 anytime 卡牌效果 |
| `resolveChoice(playerIndex, value, payload?)` | `resolveChoice` | `choice` | 回应 `interaction.stateId === 'wait'` 下的 choice / confirm / feed / animal-reorg |
| `commitSelectionChoice(playerIndex, payload)` | `commitSelection` | `commitSelection` | 围栏 / 房间 / 马厩 / 犁地 / 播种 / farm-position / occupation-hand / resource selection 提交 |
| `performRoundEnd()` | — | `roundEnd` | 推进回合（一般由引擎自动触发） |
| `undoStep()` / `undoAction()` | `undoStep` / `undoAction` | `undoStep` / `undoAction` | 单步 / 整动作回退 |

> **协议名 vs 引擎名**：WS `ClientCommand.type` 与 `interaction.allowedCommands` 字符串并不完全相同（详见 [InteractionState](architecture/contract_zh.md#interactionstate前端渲染权威)）。测试里如果直接调 `GameSession`，用左一列；如果走 WS，用右一列。

### 5.4 WebSocket 命令（若走房间路径）

以 `shared/contract/protocol/ws.ts` 中 `ClientCommand` 定义为准。常用：

- `createRoom` / `joinRoom` / `dissolveRoom`
- `getState`
- `action` / `choice` / `anytime`
- `roundEnd`
- `commitSelection`
- `undoStep` / `undoAction`
- `newGame` / `loadGame`
- `devSetResources` / `devSetRound` / `devDrawCard` / `devPlayCard` / `devCreatePasture`

服务端事件（`ServerEvent`）主要看 `stateUpdate.payload`（包含 `state` / `interaction` / `scores` 等；日志在 `state.log`），其它握手事件不在卡牌规则断言的关心范围内。

## 6. 每一步必须断言哪些字段

对于卡牌测试，建议每次关键交互后都断言下面几类字段。

### 6.1 玩家状态

- `state.players[n].resources`
- `state.players[n].minorPlayed` / `occupationPlayed` / `improvements`
- `getPlayedCardKeys(state.players[n])`（聚合上述三类）
- `state.players[n].cardStates[CARD_ID]?.{ flagged, counters, extraData, stack, ... }`
- `state.players[n].workers`（Worker 身份模型，每个槽含 `id` / `isActive` / `isNewborn`）
- `familySize(player)` / `workersAvailable(state, player)` / `workersAtHome(state, player)`（`shared/domain/player.ts` helper，**不是字段**——直接读 `player.workers` 数组得到的是含 supply slot 的全部槽位，必须走 helper 才能得到游戏意义上的"家庭人数 / 在家可用人数"）
- `state.players[n].fields` / `pastures` / `stableTiles` / `roomTiles`
- `state.players[n].fenceSegments`（`FenceSegment[]` 数组）
- `getFenceCount(player)` / `getPalisadeCount(player)`（fence 计数 helper）
- `countFields(player)` / `countOccupations(player)`（聚合自有 + 卡牌虚拟身份；用于 prereq）

### 6.2 全局状态

- `state.currentPlayerIndex`
- `state.round`
- `state.gameOver`
- `state.availableMajorImprovements`
- `state.actionSpaces[*].takenBy`（**`WorkerRef[]`**——元素是 `{ playerId, workerId }`，不是单个 playerId）
- `state.actionSpaces[*].resources`
- `state.actionSpaces[*].players`（行动格的人数过滤，`createActionSpaces(playerCount?)` 按此字段筛）

### 6.3 交互状态

`InteractionState` 是前端交互真相：

- `interaction.stateId`：`idle` / `wait` / `gameover`
- `interaction.playerIndex`（`wait`）：当前需要响应的玩家
- `interaction.sourceCard`（`wait`）：触发本次交互的来源卡 id
- `interaction.request.kind`（`wait`）：`choice` / `farm-select` / `selection` / `animal-reorg` / `feed` / `confirm-next-player` / `confirm-player-switch` 等具体请求
- `interaction.allowedCommands`：当前 player 允许调用的引擎命令名白名单（不在白名单里的会被拒）
- `interaction.request.options`（choice 模式）：候选项数组
- `interaction.request.farm`（farm-select 模式）：farmType + payload schema
- `interaction.request.selection`（selection 模式）：选择类型与候选项
- `interaction.promptKey` / `promptParams`：i18n key 与参数

### 6.4 日志与分数

- `log[0].key`
- `log[0].params`
- 是否新增了目标日志（避免误触发别的 listener 也写了日志）
- `resp.scores`（WS 路径为 `stateUpdate.payload.scores`）

## 7. 卡牌测试模板

下面这份模板是每张卡测试说明都应该遵循的结构。

---

## 卡牌测试说明模板

### A. 卡牌信息

- `cardId`: `CARD_ID`
- 名称：`CARD_NAME`
- 类型：职业 / 小改良 / 大改良附带效果
- 触发时机：`TRIGGER_TIMING`（hook phase 或 listener `actions` + `phases`）
- 生效范围：自己 / 对手 / 任意玩家（对应 `registerCardListener` 的 `scope`）
- 是否产生等待交互：是 / 否（若是，说明 `interaction.request.kind`）
- 是否写 `cardStates`：是 / 否（若是，列出 `flagged` / `counters` / `extraData` / `stack` 的 key）
- 是否声明 `handHooks`：是 / 否（在手牌时也触发的 hook 列表，例如 `E096_Elder` 和 `F118_ParquetSetter`）
- 是否需要透传 `sourceCard`：是 / 否（卡牌触发的 choice / farm-select / selection 应在 `interaction` 里带 `sourceCard`）

### B. 测试目标

- 验证 `EXPECTED_PRIMARY_EFFECT`
- 验证 `EXPECTED_NEGATIVE_CASE`
- 验证 `EXPECTED_LOG_BEHAVIOR`
- 验证 `EXPECTED_PENDING_BEHAVIOR`

### C. 初始状态准备

#### C.1 开局

1. 真实开局用 `createOpeningSession`，预设工作阶段场景用 `createWorkSession`（§5.2）。均默认 2 人，3/4 人传 `options: { playerCount }`。
2. 写明预期阶段、交互、手牌与人数。工作阶段前置条件在加载前配置；开局测试保留并完成真实开局选择。

#### C.2 设置当前玩家 / 推进到目标阶段

1. 推 `state.currentPlayerIndex = X`，或者用 `takeAction` 把无关玩家先消耗掉
2. 如需直接跳到指定回合：`state.round = R`，再按需调一次 `performRoundEnd()` 让阶段一致

#### C.3 设置资源

直接 mutate `state.players[X].resources`，例如：

```ts
state.players[0].resources = {
  ...state.players[0].resources,
  food: 0,
}
```

如果走 WS，则发 `devSetResources` 命令。

#### C.4 设置卡牌

- 单测：`state.players[X].minorPlayed.push(CARD_ID)` 或 `occupationPlayed.push(...)` / `improvements.push(...)`
- 如果需要触发 `onBuy`，通过 `takeAction` 走真实购买路径
- 走 WS：`devPlayCard` / `devDrawCard`

#### C.5 设置版图 / 行动格 / 特殊前置条件

按需要补充：

- 行动格占用：`state.actionSpaces[k].takenBy.push({ playerId: state.players[X].id, workerId: state.players[X].workers[i].id })`
- 圈地 / 田地 / 马厩 / 房间：直接 mutate `pastures` / `fields` / `stableTiles` / `roomTiles`，或调 `commitSelectionChoice` 走真实路径
- 预置 `cardStates`：`state.players[X].cardStates[CARD_ID] = { flagged: true, counters: {...}, extraData: {...} }`
- 预设回合 / 阶段：`state.round = R` + `performRoundEnd()`

#### C.6 Reading global `completedFeedingPhases` in tests

`state.completedFeedingPhases` 是全局收获计数（A148_Woolgrower / B086_TruffleSearcher 等"按已完成 feeding +1 容量"卡牌从此字段读取）。Session 测试无需跑完整收获 phase；直接在 setup 阶段覆盖即可：

```ts
const session = createWorkSession({
  seed: SEED,
  configure: state => {
    state.completedFeedingPhases = 3
    state.players[0].occupationPlayed.push('A148_Woolgrower')
  },
})
// 之后 onComputeAnimalZones(player, zones, state) 读到 cap = 3
```

如果测试要验证"feeding phase 真正 +1"，通过 `performRoundEnd()` 和后续 `resolveChoice()` 跑完整收获流程，再断言 `session.state.completedFeedingPhases` 单调递增。

### D. 测试步骤

#### D.1 步骤 1：触发主动作

```ts
const resp = session.takeAction(X, 'ACTION_ID')
```

断言：

- `resp.ok === true` （或对负向用例断言 `false` + `resp.error`）
- `resp.state.players[X].resources`
- `resp.state.players[X].cardStates[CARD_ID]`
- `resp.state.actionSpaces[*].takenBy`
- `resp.interaction`
- `resp.state.log`

#### D.2 步骤 2：如果产生等待交互，则按 request kind 提交

先断言 `interaction.stateId === 'wait'`，再按 `interaction.request.kind` 调对应方法：

- `choice`：`session.resolveChoice(X, 'CHOICE_VALUE')`
- `animal-reorg`：`session.resolveChoice(X, 'confirm', interaction.request.zones)`
- `feed`：`session.resolveChoice(X, 'confirm', { selections: [...] })`
- `confirm-next-player`：`session.resolveChoice(interaction.request.nextPlayerIndex, 'confirm')`
- `confirm-player-switch`：`session.resolveChoice(interaction.request.fromPlayerIndex, 'confirm')`（由交出控制的玩家确认）
- `farm-select` / `selection`：`session.commitSelectionChoice(X, payload)`

断言：

- `interaction.stateId` 是否回到 `idle` 或进入下一个 `wait`
- `state.players[X].resources` / `cardStates`
- `state.log`

#### D.3 步骤 3：回合结束

按需调用：

- `performRoundEnd()`（一般引擎自动触发，测试里手动调用主要用于断言"回合结束 hook 是否触发"）

每一步都要记录：

- 请求参数
- 响应中的 `interaction`
- 响应中的关键状态变化
- 新增日志

### E. 必须断言的状态变化

请逐项写清：

- 哪个玩家的哪些资源变化
- 哪个行动格状态变化
- 是否新增 / 移除某张卡
- `cardStates[cardId]` 如何变化
- `interaction` 如何变化
- `log` 增加了哪些条目

### F. 日志断言

至少断言：

- 日志 `key`
- 日志 `params`
- 是否包含 `cardId`
- 是否包含资源变化
- 是否出现不应该出现的日志

### G. 负向测试

至少补充一个负向测试：

- 前置条件不足时，不应触发卡牌效果
- 错误玩家操作时，状态不应变化
- 选择非法值时，应返回错误或保持原状态
- 行动不匹配时，不应触发该卡

### H. 渲染测试

这一部分单独处理，不与规则测试混在一起。

应验证：

- 前端是否展示正确的按钮 / 提示 / 日志
- 当前玩家与非当前玩家是否正确区分为可交互 / 只读
- 如果有 `wait` interaction，对应控件是否正确显示

### I. E2E 测试

如果该卡会影响多人同步主路径，还要补一条 E2E：

1. 两个窗口加入同一房间
2. 玩家 A 触发该卡效果
3. 玩家 B 自动收到最新状态
4. 两端界面一致显示变化结果

---

## 8. 推荐的断言顺序

每一步推荐按下面顺序断言：

1. `resp.ok`
2. `resp.interaction`
3. `resp.state.currentPlayerIndex`
4. `resp.state.players[targetPlayerIndex]`
5. `resp.state.actionSpaces`
6. `resp.state.log[0]`
7. `resp.scores`

这样做的好处是：

- 先确认命令成功与否
- 再确认交互阶段是否正确
- 再确认状态变化
- 最后确认日志和分数等附加结果

## 9. 推荐的测试文件拆分

建议每张卡至少考虑下面几类测试文件（命名以仓库现状为准）：

- `shared/cards/__tests__/CARD_ID.test.ts`
  - 简单即时效果的直接行为测试；直接调公开 effect / listener 并断言真实 flow / delta，不写定义存在性 smoke

- `server/__tests__/CARD_ID-session.test.ts`
  - 支付、选择 / pending、延迟、跨玩家和多步 flow 的 `GameSession` 集成测试

- `e2e-tests/CARD_ID.spec.ts`
  - Playwright，只在需要验证真实 UI / 多窗口同步时增加（如 `e2e-tests/card-play-lifecycle.spec.ts`）

并不是每张卡都必须三层都写满，但至少要满足：

- 规则正确性由直接行为或 Session 测试覆盖，机械规则另有静态门禁
- 复杂 UI 交互有渲染或 E2E 覆盖

## 10. 一个最小示例

下面给一个最小化模板示例，实际写测试说明时请把占位符替换成真实内容。

```ts
// server/__tests__/CXX_SomeCard-session.test.ts
import { describe, it, expect } from 'vitest'
import { createWorkSession } from './_helpers/session-fixtures'

describe('CXX_SomeCard', () => {
  it('使用 fishing 时给玩家额外 1 食物', () => {
    const session = createWorkSession({
      configure: state => {
        state.players[0].resources.wood = 0
        state.players[0].resources.food = 0
        state.players[0].minorPlayed.push('CXX_SomeCard')
      },
    })

    const resp = session.takeAction(0, 'fishing')

    expect(resp.ok).toBe(true)
    expect(resp.state.players[0].resources.food).toBe(EXPECTED_FOOD)
    expect(resp.state.players[0].cardStates.CXX_SomeCard).toBeDefined()
    expect(['idle', 'wait']).toContain(resp.interaction.stateId)
    expect(resp.state.log[0].key).toBe('EXPECTED_LOG_KEY')
  })

  it('未打出该卡时 fishing 不触发额外效果（负向）', () => {
    const session = createWorkSession({
      configure: state => { state.players[0].resources.food = 0 },
    })

    const resp = session.takeAction(0, 'fishing')

    expect(resp.ok).toBe(true)
    expect(resp.state.players[0].resources.food).toBe(BASE_FISHING_FOOD)
  })
})
```

## 11. 与架构文档的关系

本模板是 [`docs/architecture/testing_zh.md`](architecture/testing_zh.md) 中测试分层策略的具体落地版本。

对应关系如下：

- 架构文档负责说明测试原则
- 本文档负责说明每张卡该如何写测试说明与测试用例

如果两者冲突，以架构文档中的系统边界原则为准，再更新本文档模板。
