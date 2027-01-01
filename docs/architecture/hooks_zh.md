# Hook、阶段分发与 listener 纯度

[English](hooks.md) | [中文](hooks_zh.md)

> 本文件是中文翻译镜像；[hooks.md](hooks.md) 是唯一权威版本。

行动定义见 [shared/actions/](actions_zh.md)。

## Hook 系统

- 每个 `GameCore` 拥有并重建运行时的 `actionHooks: ActionHookRegistry`，它不进入保存状态或游标。分发、可用性、费用和规则查询显式接收它，没有进程默认值。上下文必须声明 `actionHooks`，只有无规则查询的纯调用才用 `undefined`。
- `CardRegistry` 也没有进程默认值：同步 `withCtx` 作用域在嵌套或异常后恢复绑定，未绑定的查找直接失败。自定义代码 adapter 剥离 `actionHooks`。

```text
isDoable                 修改行动是否可执行
computeReplace           替换整个行动
computeCosts             调整费用，包括围栏与卡牌购买折扣
computeArgs              对未声明 authoritativeChoiceOptions 或 getBaseChoiceOptions 的行动，每个新 value 只追加 extraOptions 中的第一项
computeChoiceCandidates  在准入校验前为改良或使用 getBaseChoiceOptions 的行动追加候选
computeExchanges         注入运行时 CardExchange
before / immediatelyAfter / after
anytime                  注册额外的 anytime 行动
```

- `ActionHookContext` 为 `{ actionHooks, state, player, space, actionId, phase, result?, choice?, doable? }`；执行期 `ActionMutationContext.eventSink` 记录事件。`ActionHookResult`（`shared/actions/hooks.ts`）为 `{ doable?, actionId?, extraData?, extraOptions?, extraExchanges?, followUpActions?, flow?, costs?, trades?, bonuses?, paymentResourceProviders?, costAttribution?, reserveResources?, sourceCard?, countCardUse?, labelKey?, labelParams?, decline?, alternativeFlow? }`。`extraExchanges` 注入运行时兑换，`countCardUse` 控制启用计数，`labelKey` / `labelParams` 为这次贡献命名；`computeReplace` 结果带 `decline` + `alternativeFlow` 时，该流程作为原行动旁的备选项提供，而不是替换原行动。顶层 `flow.sourceCard` 会复制给缺少来源的子 leaf。
- Card listener 默认只匹配已打出卡牌；只有显式 `zones` 才扫描手牌。匹配结果携带 `ownerCardId` / `ownerCardZone`。手牌 listener 同样保持纯函数，按视角序列化时隐藏从隐藏手牌派生的全部信息。
- `listener-contract.ts` 统一规定订阅目标和阶段。每条注册只能选择显式 `actions`、`actionSpaces`（`before`、`immediatelyAfter`、`after`、`isDoable` 或 `computeReplace`）、已提交 host 的 `events`（仅 `after`）或 `globalQuery: true`（仅 `isDoable`），且阶段非空。`actionSpaces` 接受非空棋盘格 ID 数组或显式 `'all'`；handler 可筛选格子类别，无需枚举所有卡牌创建的格子。棋盘格 ID 是筛选数据，不是行动订阅身份。`anytime`、`compute-exchanges` 和 `heating` 是显式查询身份。全部注册入口复制并冻结筛选条件，包括 retained timed listener 和工坊 overlay；clone/merge 和 getter 不能改变订阅。架构门禁以相同契约检查完整展开的 `ALL_CARD_IMPLS`，工坊 Card Source 原样使用该契约。
- 原生 `previousIds` 解析保留游标中的旧 activation ID（当前 ID 优先），不新增订阅；这些数组会被复制并冻结。
- Listener `scope` 为 `player`、`opponent` 或 `any`。匹配按 listener ID 枚举；尾随节点按 owner 分组（全局、当前玩家、其他玩家），组内按打出顺序稳定排序。反应 listener 进入 trigger-select；compute / query listener 确定性聚合。
- 行动格使用反应选择 `actionSpaces`；规则动作保留 `actions`，包括订阅 `place-farmer` 的人员放置规则。显式用格上下文标识实际进入、查询和整格替换。内部规则动作即使带相同 `space` 或 `targetSpaceId`，也不会打开用格窗口。见 [ADR 0031](../adr/0031-explicit-action-space-use-subscriptions.md)。
- `before` 在合法目标确定后、费用前运行。`space-use-nodes.ts` 用引擎 sequence 包住一次完整用格，分为主体和完成阶段。普通放人、额外放人、搬迁和无人员用格进入此边界；只放人不执行目标的效果不进入。主体包括支付、选择、替换后代和强制子流程。只有主体事件进入本次用格收据；反应奖励及嵌套用格保留各自身份。
- 已接受用格的历史与工作阶段资格见[领域事实](domain_zh.md#行动格使用事实)。
- 主体最后一步完成时，空间反应和已捕获的规则反应共用既有 owner/trigger-select 调度：所有 `immediatelyAfter` 完成后才进入普通 `after`。多步主体内较早完成的规则动作保留既有顺序。`space-use-runtime.ts` 分别在每个阶段入口捕获空间来源，因此立即反应可为随后 after 阶段引入新来源，但不会重放较早的规则反应。阶段内已捕获来源保持固定，handler 读取实时状态。scope 元数据和收据保存在私有引擎游标，跨 pending、恢复和撤销保留。
- 完成反应使用普通阶段，不另设 listener settlement 模式。同窗来源共用 owner/trigger-select 调度。选中来源及其新引出的反应先结清，再返回原窗口，剩余来源按实时状态重新判断。反应奖励保留自己的收据，不为强制排序而继承主体归属。阶段优先级用于同一完成边界内的同级反应。
- 真实行动格主体以 `actionContext.sourceLocation` 标记行动格来源，卡牌提供的格也一样；进入前的检查改设 `enteredSpaceId`。静态展开和选择后返回的 flow 保留此商品来源；授予用格的卡仍以 `sourceCard` 单独归因。反应、onBuy 和替代奖励保留卡牌来源。明确重复原格选项时可保留原格来源。`resource.moved.from` 是取得商品的权威事实，共享格上下文和主体归属都不能证明商品来自行动格。
- 取得反应使用 `collect` / `gain` 的 after，不使用整格完成点。`hasActionSpaceAcquisition()` 读取直接的 `ownActionEvents`；独立拿取各有窗口。见 [actions](actions_zh.md)。
- 卡牌阶段按 [ADR 0033](../adr/0033-card-listener-timing-follows-project-semantics.md)，由 OA 自身的生命周期和 Reaction Window 语义决定。牌面、官方裁定和已记录的 Project Rule Interpretation 确定资源可用时点与先后要求。参考实现的回调名称、先后和流程嵌套不决定 OA 阶段。同窗来源使用玩家选择和实时重新判断。`before` 奖励在同一次宿主内可用。是否参与准入和实际触发时点分开判断。
- Reap 在移除作物后捕获 listener 来源。`shared/actions/helpers/reap-listener.ts` 只规划按 owner 分组的 `activate-card`，不提前执行 handler。全部逐作物立即反应完成后，才进入一次普通 after 批次。批次收据保留 `reapedCropAmounts` 和 harvest/private-field trigger；激活时读取实时状态，收据跨 pending 和恢复保留。自然收获没有外层 Reap 行动节点，由 helper 负责 after 批次。显式 `reap` 行动只由引擎完成点分发普通 after，并返回相同收据，即使它返回立即反应 flow。空收获不创建手动批次。测试：`server/__tests__/{card-timing-after-order-session,reap-completion-session,private-field-phase-session}.test.ts`。
- Moor before 发现保留全部匹配来源，不调用 handler。它与规则反应共用 owner 和打出顺序规划；只捕获一个来源时直接展开。多来源分组在首次进入 owner 时只自动进入唯一适用的强制来源；可选来源保留 Pass，休眠来源保留供后续重新判断。before 不携带提交快照。
- Moor Special Action 订阅使用 `actions: ['moor-action']`，仅允许 `before` / `after`。原生 `CardListenerContext.moorAction` 保留具体行动、行动者、特殊行动牌、payload 和 after 结果。activation 参数和完成帧跨预览与恢复保留这些事实。listener 预览和执行均从这些事实重建具体 Moor space，普通子行动不通过 `actionContext` 继承它们。具体 ID 仍用于执行和事件来源，共同契约拒绝将其作为订阅目标。apply leaf 单独保留授予卡的 `sourceCard`，不会将它当作所用特殊行动牌身份。
- Moor Special Action 以自己的领域帧复用同一主体完成调度。after 来源在基础行动提交后、改良、onBuy 与动物后续前固定。帧保留事件 listener、owner/card/zone、具体行动、payload、原始收据与触发快照。handler 在最终 gate 读取实时状态，后续打出的卡不加入本窗口。终点规则反应在共同 owner 分组中保留自己的快照与收据。选中反应先完成自身后续，再提供下个来源。不合成用格或放工。见 [ADR 0032](../adr/0032-unified-moor-special-action-lifecycle.md) 与 `server/__tests__/moor-completion-window-session.test.ts`。
- 真实 `place-farmer` wrapper 保留自己的规则动作完成点，包括带工人和无工人的 jump。顶层放置和 `place-farmer-on-space` 没有该 wrapper，由 scope 仅将放置动作订阅加入共同 after 池。原生 scope 调度信息防止额外放置重复完成。移动不创建放置回调，合成完成点不重派主体事件订阅。每回合限次使用既有 Turn Scope 身份，不依赖某条反应最后被选择。
- `events` 订阅匹配已捕获的宿主 `actionEvents`，不匹配无关 transaction 事实，复用既有 after owner/trigger-select。事件不另建完成边界。返回 flow 的收据可包含后代，因此这不是逐事件 exactly-once 投递。

**事件是规则事实的来源。** `EventStore` 为每个公开行动或内部 leaf 开启 transaction，只在成功时提交（失败、取消、回滚和跳过都不追加），按 `state.nextEventSeq` 重新编号，校验可见性、JSON 安全、大小与已知字段，并追加 `publicEvents.committed` 包。`state.log` 是事件 mapper 派生的 UI 缓存。Listener 读取 `transactionEvents` / `eventQuery`，资源事实不读未提交的全局 `state.events` 或 `context.result`。

- 取得数量阈值在返还后仍读取宿主的完整取得回执。
- 农场修改事件（`farm.fieldPlowed`、`farm.roomBuilt`、`farm.stableBuilt`、`farm.fenceBuilt`）携带 `newlyUsedTiles`，在修改前后、尾随反应之前捕获。围栏提交还携带 `newlyEnclosedPastureTiles`。每个共同农场操作都为新增已用坐标发出 `farm.spacesUsed`；封锁状态修改使用同一事实。地形操作还发出包含层变化和新田的 `farm.terrainChanged`。计划领取的房间同样发出 `farm.roomBuilt`。
- 建房、建厩、犁地、围栏和地形的行动结果在原宿主完成点保留 `farmOperations`。结果与同一宿主的 `actionEvents` 一起经过支付子流程和持久化等待；嵌套行动各自持有结果，父行动不重新交付子操作。反应复用现有 owner/phase trigger-select，操作内部不另设 dispatcher。见 `server/__tests__/farm-operation-session.test.ts`。
- 地形消费者使用 `getActionTerrainOperations()`，先读取原结果收据，再回退到事件，避免返回 flow 的 sibling 将嵌套子操作当作父操作变化。Moor 特殊行动的延迟反应序列化自身捕获的地形事实。已用格消费者订阅 `farm.spacesUsed`，通过 `getActionNewlyUsedTiles()` 优先读取原结果收据，只回退到本宿主已提交的 `actionEvents`；围栏范围使用 `getNewlyEnclosedPastureTiles()`，均按玩家过滤；不从后来的几何重建差异，不保存行动前缓存，也不回退到更大的 Turn 范围。
- 印刷的围栏数量与触发只计算普通 `type='fence'` 段（`hasOrdinaryFenceBuiltEvent()`）。
- 动物兑换经 exchange / trade 路径扣减，使已安置动物保持同步。按 trade 的资源门槛使用 `immediatelyAfter.trade-applied` 与 `extraData.preResources`。

**触发帧。** 宿主提交时，在 `afterHostCommitListeners` 前冻结 `transactionEvents`、`actionEvents`、`triggerSnapshot` 和尾随来源/顺序。续行复用帧，不重新匹配或检查卡牌区。只有 immediate/after 上下文提供 `triggerSnapshot`：提交时各玩家的 occupation/minor/major/improvement/played 列表。“第 N 张”查询读取它，边界门禁拒绝读取实时长度。`activate-card` 持久化该帧。返回 flow 的反应跨提交扩展 `preservedTransactionEvents` / `preservedActionEvents`，`ownActionEvents` 则保留直接发出的事实。见 [engine](engine_zh.md)。

- 费用预览（`previewComputeCosts`）在查询纯度契约下求值 `computeCosts`，不克隆状态。

测试：`shared/engine/__tests__/{event-transaction,trigger-snapshot,hook-dispatch,continuation-event-scopes}.test.ts`、`shared/actions/effects/__tests__/farm-action-events.test.ts`、`shared/cards/__tests__/card-listener-zones.test.ts`。

### 公开 `ActionNode` 执行顺序

`computeReplace → before → strict isDoable → computeCosts → execute → immediatelyAfter → after`

1. `computeReplace` 最先执行，此前 `actionContext.targetSpaceId` 已解析出 `context.space`。只改 `actionId` 时，后续所有阶段沿用新 ID。
2. 每个匹配的 `decline + alternativeFlow` 贡献一棵完整子树。`buildReplacementChoiceNode()` 在原行动的可选提示前插入普通 XOR，并设 `requiresExplicitChoice=true`，即使只有一个替换也等待玩家选择；原分支保留其可选性，提供菜单时任何分支的 `before` 都不执行。选中的分支重新进入本管线，跳过自身 producer 以及从外层替换继承的所有 producer 守卫；原分支携带 `checkedReplaceAction`，只有分发器解读它。`resolvedReplacement` 让决定跨恢复保持；放人或移动授予新机会时重置 producer 守卫。
3. `before` listener 编译为原 leaf 之前的 `activate-card` leaf，按 owner 进入 trigger-select。使用前资格在实际使用行动格时收集一次（`collectBeforeActionSpaceUseFlows`）；`requiresNewPlacement` 排除工人移动。
4. Strict `isDoable` 读取真实 `before` 修改后的状态：基础 `canBeExecutedByPlayer`、费用预览、hook 与 listener 的 `isDoable`。失败时，只有已接受的必选续行可以通过 `isAlreadySatisfied` 按同一 transaction 中先前的事实结算，此时本体与尾随 listener 不执行。[卡牌候选准入](actions_zh.md#effect-与内部行动)还对每张候选派发 `isDoable`。
5. `computeCosts` 填充 `executionContext.costs`、`costTrades`、`costBonuses`、`paymentResourceProviders` 与 `costAttribution`。
6. 执行本体（`getBaseChoiceOptions` 或 `execute()`）；`resolveChoice` 继续前重新校验可执行性与费用。
7. `immediatelyAfter` 与 `after` 从冻结的触发帧执行（[Hook 系统](#hook-系统)）。内部 `activate-card` 绕过本管线，把返回的 flow 交还引擎。

复合行动在展开前完成替换选择并保留延迟展开标记，子行动随后各自做替换决定（[ADR 0027](../adr/0027-composite-actions-use-existing-replacement-selection.md)）。`EngineTree.insertBefore()` / `insertAfter()` 保留父级 OR/XOR 的选择。直接 `cancel` 受保护原子行动（`plow`、`sow`、`construct`、`stables`、`fence`、`reorganize`、`selection`）会被可恢复地拒绝；可选性来自 `optional` metadata 与 `__skip__`，撤销来自历史。

测试：`server/__tests__/action-replacement-session.test.ts`、`server/__tests__/space-use-boundaries-session.test.ts`、`server/__tests__/space-use-listener-lifecycle-session.test.ts`、`shared/engine/__tests__/engine-pipeline.test.ts`、`shared/actions/__tests__/flow-replacement-admission.test.ts`。

### 当前步骤准入与 blocked 恢复

可用性与权威入口共用 `GameCore.applyIsDoableCheck()` 和 flow 准入 helper；普通放人与卡牌授予放人共用 `isPlacementActionDoableInFlowContext()`。见 [ADR 0015](../adr/0015-provisional-cross-player-continuation-resolution.md)。

- 默认情况下，当前原子步骤可执行，或适用的 `before` 能开始，行动即可开始。SEQ 检查下一步，OR/XOR 检查任一分支入口。支付、动物容量和围栏几何仍是原子检查。准入不保证能完成。
- `beforeAdmission: 'triggerOnly'` 让准入查询跳过该监听。`'afterCollect'` 要求单个 `collect` 步骤可执行、指定来源格且领取者是行动者。查询只在来源格与行动者的资源副本上转移物资，屏蔽本次监听后复查宿主。两种策略都保留实际的 `before` 触发时点。
- 查询不消耗资源、激活、事件或私有游标，也不使用可用性缓存。
- `originalActionCondition` 是原分支的结构条件：空累积格不能被固定或附加收益重新开放，明确的替换仍有资格。
- 卡牌创建的行动格默认使用 Strict Action Entry；标准复合行动格显式 opt-in（[ADR 0018](../adr/0018-future-schedule-and-authoritative-action-entry.md)）。
- 递归 key 包含已消费的替换 producer ID，同名替代可以推进，无进展的循环会终止。
- 已接受的根与必选续行把义务传到复合后代；显式可选节点在接受前仍可跳过。XOR 选中可选子节点即视为接受，子节点不再重复询问。不可用的必选节点进入 `engine-blocked`，保留已发生的效果，等待 `undoStep` / `undoAction`。非法输入恢复命令检查点并保留交互；已发出菜单中过期的选项被可恢复地拒绝。
- 本体开始前，如果必选宿主不能开始，或已满足的宿主只缺支付，并且有合法的 anytime 行动（丢弃货物和整理动物除外），就提供 Continue 窗口。宿主能开始之前，Continue 不可点；例外见 [ADR 0015](../adr/0015-provisional-cross-player-continuation-resolution.md)。

测试：`server/__tests__/{anytime-admission-session,empty-accumulation-admission-session,moor-admission-deep-session}.test.ts`。

### Pay-child 不变量

- `pay` 是内部结算 child。公开宿主行动负责业务修改、事件与完成。禁止的形态：`seq:[pay, apply-*]`、顶层 `apply-*` effect、`PlayerState` 支付草稿或任何跨行动支付槽。
- `beforeHostListeners`、`afterHostCommitListeners` 与 `afterHostListeners` 编码每个宿主的支付位置。翻修、改良、职业、建房、围栏和马厩的强制支付在尾随效果之前结算，反应不能花掉仍欠宿主的资源。
- 改良与职业的 `onBuy` 在 `afterHostCommitListeners` 中执行：支付完成、宿主提交卡牌、执行 `onBuy`，再进入尾随反应。一次性自身打出收益放在 `onBuy`；打出的卡不匹配自身的 `occupation` / `improvement` 尾随反应，但仍计入触发快照。“打出某卡后”的效果监听已提交的宿主，不监听其 `pay` child。
- `shared/actions/helpers/improvement-purchase-lifecycle.ts` 负责购买支付后的提交（返还卡、传牌、`card.played` / `card.passed`、手牌变更）。`params.allowedPurchases` 约束所有候选来源；`purchaseActionCardId` 把本次购买节点来源传入 `onBuy`；`playedFromHand` 在手牌变化前冻结。
- 必选的 `afterHostCommit` 续行及其返回或注入的一切保持必选；不可执行的后代进入 blocked，使用普通撤销。listener 上的 `mandatory: true` 即使没有触发菜单也会传播。
- `animal-reorg` 请求把整理交给 Session 子流程，宿主保留自己的反应：`before` 一次，子流程结束后 `immediatelyAfter` / `after` 各一次。
- `activate-card-effect` 从内部结果表读取 `paymentInfo`，执行 `onBuy` 或阶段 hook；阶段激活携带 owner、target 与阶段 metadata。

测试：`shared/actions/effects/__tests__/pay-child-context.test.ts`、`shared/engine/__tests__/internal-children.test.ts`、`server/__tests__/action-hook-continuations-session.test.ts`。

## 阶段 hook

```text
准备阶段: onBeforeStartOfTurn → 增轮 / action.revealed → onAfterRevealAction → onPreparation
  → 累积格补充 → onRoundStart（StartOfTurn）→ onEndPreparation → onBeforeWork → onWorkStart → work.started
工作:    PlaceFarmer → 各原子行动 → onEndTurn → allWorkersUsed → onAllWorkersPlaced
回家:    onBeforeReturnHome → work.ended → 归还临时人员
  → onStartReturnHome → onReturnHome → 归还普通人员 → onAfterReturnHome
回合结束: onRoundEnd → onAfterRoundEnd
收获（第 4/7/9/11/13/14 轮）:
  onBeforeHarvest → harvestPrepWindow → onStartHarvest
  → onStartHarvestFieldPhase → onHarvestFieldPhase → reap [dispatch 'reap'] → reap reaction parallel
    → onAfterReap → onEndHarvestFieldPhase → onHarvest
  → postReapAnytimeWindow → onStartHarvestFeedingPhase → onHarvestFeedingPhase
    → feed → onEndHarvestFeedingPhase
  → breed → onEndHarvest → onAfterHarvest
终局前: 第 14 轮 onAfterRoundEnd 完成后，不进入第 15 轮准备窗口，
  onBeforeEndGame → preScoringWindow → gameover
```

阶段 hook 返回 `ActionFlow`，通过 `EngineStack` 作为可恢复子流程运行。**Stage Dispatch**（[ADR 0008](../adr/0008-node-parallel-reaction-dispatch.md)）覆盖所有阶段窗口：

- 除回合结束外，每个窗口从起始玩家开始顺时针冻结玩家顺序，并在每名玩家进入时，按持牌、手牌启用的 hook 与纯 `stageEligibility` 查询捕获一棵固定的 `activate-card-effect` 来源树。来源发现从不按当前支付能力过滤。
- 单个来源直接展开；多个来源进入 `ParallelNode(mode='trigger-select')`。每次选择后，handler、支付与必选 / Pass 状态按实时克隆预览重算。已完成的来源不重放；窗口内打出的卡只参加后续窗口。
- 窗口上下文、玩家顺序与树游标保存在 `stageResume`；恢复时不重扫牌区，也不重读已变化的标记。
- 嵌套可选分支保留兑换机会，不削弱必选根。`requiresExplicitChoice` 在实时兑换可能提供资金时保持购买选择开放。
- 阶段完成时，未安置动物先嵌套现有 `reorganize` flow，再恢复帧。
- 阶段子流程的私有事件保留到最外层响应。

各窗口的不变量：

- **准备阶段**：`onRoundStart` 即 StartOfTurn；`onBeforeStartOfTurn` 在轮次增加前执行并收到 `nextRound`；揭牌上下文保留实际 `actionId` / `roundSlot`。工作顺序（`roundFirstPlayerId`）在 StartOfTurn 之前冻结。`startFirstRoundAfterSetup()` 是新局的唯一入口：bootstrap 不提前累积，加载工作阶段状态也不重新准备。
- **StartOfTurn**：回合开始激活、计划领取、付款门控的 offer 和计划行动共用一棵玩家树。到期的普通货物按玩家合并为一次 `receive`，保留各条目来源且不触发 Gain；带 `roomType` 或 `actionContext.resourceCondition` 的条目各自单独一次 `receive`，保留自身的领取条件与依赖；`futureMeeple.resolved` 只在实际领取后提交。
- **未来计划**（[ADR 0018](../adr/0018-future-schedule-and-authoritative-action-entry.md)）：Exact Future Target 保留目标轮，超出 `current round < target <= 14` 时丢弃；Future Prefix 保留仍存在的连续后缀。一次性的未来 offer 使用 `scheduled-offer` 行动与 `cardStates[cardId].extraData.scheduledOffers`，不用资源 token。卡牌排未来 token，不自写 `targetRound` 状态机。
- **回合结束**：普通轮转与卡牌驱动的 Turn 共用 `buildEndTurnReactionFlow()` 的同一棵冻结来源树；窗口完成时关闭 Turn Scope 一次。卡牌以既有 Turn 身份记录每 Turn 一次的凭据。
- **工作阶段结束**：没有进行中的 Turn；`roundPhase` 仍是 `'work'`。
- **收获前**：在收获跳过生效前冻结玩家顺序；所有玩家都参与。
- **跳过整个收获**：在 `onBeforeHarvest` 之后生效；若在收获开始窗口内决定，则在该窗口结束后生效。生效后，该轮之后的每个收获步骤、阶段 hook 和 listener 都排除该玩家。
- **收获准备**：`harvestPrepWindow` 依据 `preHarvestGoodsWanted` / `preHarvestGoodsWantedBeforeReap` / `maySkipHarvestFieldPhase` metadata，只提供可支付、有次数限制且能产出所需货物的 Harvest 兑换。使用次数按来源和轮次记录。
- **田间阶段**：其窗口（含收割后窗口）还排除跳过田间和繁殖阶段的玩家。
- **收割**：`reap` 是内部行动。完整收获使用 `trigger: { phase: 'harvest' }`；私人田间阶段收割不写收获摘要。`computeHarvestCount()` 返回带 `sources` / `tags` / `scope` / `extraCrops` 的数量，只能通过 `registerHarvestCountModifier()` 修改。逐作物 `reap` 事件汇入一个 parallel flow，之后才进入 `onAfterReap`。
- **收割后 anytime**：按收获顺序、在计算喂食之前提供；每个 flow 后重建。
- **喂食**：`computeHarvestFeedingRequirement()` 只能通过 `registerHarvestFeedingRequirementModifier()` 修改。feed 请求携带权威兑换目录（[Anytime 窗口策略](actions_zh.md#anytime-窗口策略)）；`handleFeedResolved()` 在任何修改前校验完整的有序计划。
- **繁殖**：`getBreedThreshold()` 取已打出卡中最小的阈值；`computeHarvestBreedOrderPriority()` 只调整繁殖顺序。
- **收获摘要**是规则事实：`harvestReapSummary`（作物、位置、数量应用）与 `harvestBreedSummary`（安置后结算的新生动物）保留到 `onAfterHarvest`；卡牌通过 `getHarvestOutcome()` 组合它们。
- **终局前**：`onBeforeEndGame` 中 `beforeEndGameScope` 为 `allPlayers` 的卡是每个 target 的来源；`handHooks` 不支持它。随后 `preScoringWindow` 逐玩家提供 `preScoring: true` 或 `'only'` 的 anytime listener，结束后才写 `gameOver`。`'only'` 在菜单和执行准入处排除较早窗口；`true` 保留普通阶段可用性。计分前花费使用显式 flow；Scoring Reserve 不扣真实资源。
- **`onBeforePlayerTurn`** 是唯一的 non-flow hook：只做 skip-control，返回 `{ skipTurn?: true } | void`，从不返回 `ActionFlow`，也不产生 pending。
- **定时规则**：`CardEffect.timedRules` 声明闭合的 `TimedRule` / `RuleBody`，由原生注册编译进既有 hook；`timed-rules.ts` 不查询运行时注册表。执行期公式来自 `rule-queries.ts`。

测试：`server/__tests__/{preparation-windows-session,before-harvest-reaction-dispatch-session,stage-animal-settlement-session,parallel-trigger-multi-session,stage-window-dispatch-session}.test.ts`、`server/__tests__/stage-hook-flow.test.ts`、`shared/actions/__tests__/future-meeples-entries.test.ts`、`shared/cards/__tests__/printed-timing-hooks.test.ts`。

## Listener 纯度

`CardListenerRegistration.handler` 在分发、预览和可执行性检查期间构造 flow，保持状态不变。

- `canStartBefore` 直接把当前上下文交给监听函数和返回流程的准入检查。两者都必须只读。查询不执行流程。
- handler 可以读取状态与事件，返回 `ActionHookResult`、`ActionFlow`、费用、可执行性或选项。每次修改，包括写自身 `cardStates[cardId]`，都是返回的 leaf（`gain`、`pay`、`special-effect`、`exchange` 或可复用的内部行动）。
- 规则动作、用格、放人和 Moor 反应的来源发现均构造普通内部 `activate-card` leaf，携带 listener、卡牌、事件、owner 和触发玩家。用格和放人来源合并到同一个 owner 分组；具体格与用格类型跨选择和恢复保留。发现时固定匹配来源，不求值 handler。激活读取实时状态，返回效果时才给 owner 卡计次，`countCardUse: false` 除外；查询与空结果不计次。pending 保留完成状态，撤销恢复计数。
- **门禁**：所有会分发 listener 的 Vitest project 都安装 `shared/cards/__tests__/listener-purity-guard.ts`，为每次调用提供深层只读 Proxy，任何写入或返回实时引用都会失败。`pnpm run check:card-impl-boundaries` 静态拒绝所有已解析 handler 与 `deriveCardCostCandidate` 中对 context 的显式写入。没有豁免清单。
- **Trigger-select**（`ParallelNode`）负责 select、pass、mandatory 与 independent 语义，没有 listener 专用节点。结构暂不适用的 child 本轮隐藏，sibling 执行后重新评估；适用但付不起的 child 保持可见并禁用。`mandatory: true` 只在必选 child 适用且可执行时禁用 Pass。Card listener 的适用性只来自返回结果；阶段卡牌效果仍在克隆上预览。自动结算见 [engine](engine_zh.md)。
- 全部 `before` 反应使用已捕获的 `activate-card` 来源和 owner/trigger-select 调度。handler 在选中时读取实时状态，休眠 sibling 保留供重新判断，可选反应保留 Pass。用格和放人 before 保留原 flow 的义务：非可选返回 flow 禁用 Pass，可选根仍可跳过。未指定目标的返回效果在用格和放人 before 中归行动者，在其他反应中归持卡人；选序和计次归持卡人。新卡不回填已捕获窗口。规则动作可达性放宽在 `skipBeforeTriggers` 下让开；Pass 带该标记检查真实宿主和行动者，再检查通用替换回退。用格准入保留 ADR 0033 的当前步骤策略。
- 烹饪奖励按每次 `trade-applied` 实付的货物数量计算。标有 `exchangesUseCookery` 的食谱需要另有烹饪设施。
- **逐配方分发**：`trade-applied` 执行确定性 `seq` / `parallel` flow 中的非可选 `special-effect` 与 `gain` leaf（`executeImmediateSpecialEffectFlows()`）。完整喂食批次使用普通 `exchange` 反应，支付与交互 flow 完成后才恢复喂食结算。
- **Owner 与切换**：owner 与触发玩家显式传递；跨玩家确认由运行时负责；每当交互玩家换成其他玩家，Session 就封存撤销历史（[ADR 0070](../adr/0070-undo-history-belongs-to-one-seat.md)）。`confirm-player-switch` 由交出控制的玩家提交。阶段效果派发中，交出控制的玩家是 `stage-hook` 帧携带的交接来源玩家；其他玩家作选择前由它确认。没有交接来源或交给其他玩家整理动物时直接交接。阶段帧结束时不把控制交回其所有者，交回普通流程时也不新增确认。
- 命令结算期间暂存受保护观察。作用域、守卫和失败记忆写入私有会话游标（[ADR 0015](../adr/0015-provisional-cross-player-continuation-resolution.md)）。只有 `rollAndCacheCardPick` 为[结果演练](session_zh.md#结果演练)上报行动者已知的候选。
- 不要给 `CardListenerRegistration` 增加 `order` 字段；稳定的回退顺序来自 `playOrderIndex`。

测试：`shared/cards/__tests__/listener-purity-guard.test.ts`、`shared/cards/__tests__/listener-purity-wave*.test.ts`、`server/__tests__/authoritative-command-settlement.test.ts`、`server/__tests__/stage-hook-player-switch-boundary.test.ts`。
