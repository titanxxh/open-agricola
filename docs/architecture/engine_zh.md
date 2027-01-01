# shared/engine/ — 节点树引擎

[English](engine.md) | [中文](engine_zh.md)

> 本文件是中文翻译镜像；[engine.md](engine.md) 是唯一权威版本。

节点树是唯一的状态机：引擎游标决定等待什么输入，不存在 `PendingAction` union。

## 文件

```text
shared/engine/
├── engine.ts              Engine 类
├── engine-stack.ts        EngineStack 子流程帧栈
├── engine-resolve.ts      resolveChoice 路径
├── engine-proceed.ts      step 与推进路径
├── dispatcher.ts          Hook 与 listener 分发
├── tree.ts                节点树构造
├── registry.ts            ActionDefinition 注册与查找
├── log-store.ts           缓冲日志
├── types.ts               EngineContext、EngineFrame、EngineStackCursor
└── nodes/
    ├── base.ts            BaseNode 与共享 metadata / pending 状态
    ├── action-node.ts     原子行动 leaf
    ├── sequence-node.ts
    ├── parallel-node.ts
    ├── xor-node.ts
    └── or-node.ts
```

## 节点类型

- 领域 `ActionFlow` 遵循参考实现的节点代数，只暴露 `leaf`、`seq`、`parallel`、`xor`、`or`。`optional`、`promptKey`、`sourceCard`、`choiceLabel*` 与 `targetPlayerId` 是 metadata，不是节点类型；运行时专用节点从不进入卡牌 flow。
- 运行时树有五种具体节点：`ActionNode`、`SequenceNode`、`ParallelNode`、`XorNode`、`OrNode`。跨玩家归属、可选状态、触发选择、listener 激活与 pending 状态通过节点 metadata、内部 leaf、pending envelope 和帧状态表达，不用包装节点。
- `InternalActionChild.targetPlayerId` 可显式指定后续内部动作的执行者；缺省沿用宿主。宿主付款与反应顺序不受影响，cursor 保留子节点 owner。
- `targetPlayerId` 编译为目标子树上的 `ownerPlayerId`；显式指定的子节点 owner 优先。所有动态插入路径都携带当前有效 owner，游标持久化 owner，不从 `currentPlayerIndex` 推断。`injectBeforeFlows()` 只排出当前玩家拥有的节点，其他节点交回 Session driver。
- `XorNode` 保存 `selectedChildId` 并只走完该分支；被 OR/XOR 直接选中的 leaf 保存 `selectedBranchChoice`。该 leaf 未发出自身请求就完成时，其尾随反应以此为 `choice`；发出自身请求的 leaf 以提交的值完成。被选中的序列分支的第一个 leaf 在选择时执行并返回 flow 时，该 flow 插在 leaf 之后、分支后续兄弟节点之前；它的尾随反应仍排在 XOR 之后。`ParallelNode(mode='trigger-select')` 实现反应选择（[Listener 纯度](hooks_zh.md#listener-纯度)）；`resolveAfterSelection` 让它只选一次。
- **自动结算**（[ADR 0055](../adr/0055-same-timing-sources-resolve-by-a-seat-setting.md)、`trigger-auto-resolve.ts`）：子项为卡牌激活时，选择器在首次求值时冻结选择者的 `preferences.autoResolveIndependentReactions`（缺省为开），并保存在游标里。开时，第一个适用、必选且独立的子项（`independent-reaction.ts`）先于玩家排序执行；只剩一个适用的必选子项时，无论开关都直接执行。flow 只含记账 `special-effect` leaf 的子项也不受开关影响：它最先执行，并退出这次选择。普通 `after` 窗口刚打开时，若多个来源中只有一个适用且可选，可用完整预览直接确认。固定费用与后续犁田或打职业一起展示。确认后再选田格或职业。跳过不会激活来源。已经开始排序的窗口保留 [卡, Pass]。自带 anytime 窗口且仍有休眠子项的选择器只自动执行这种记账子项。额外回合提供者和注入的窗口从不自动结算。测试：`server/__tests__/{reaction-auto-resolve,start-harvest-reaction-window}-session.test.ts`、`shared/engine/__tests__/independent-reaction.test.ts`。
- 共享 metadata：`ownerPlayerId`；`optional` / `optionalActive` / `optionalPromptKey`（XOR 与 OR 保留直接的 `__skip__`）；`mandatory`，`afterHostCommit` 子节点与动态返回的 flow 递归继承，之后无法执行的 leaf 向 Session 报告必做动作受阻；`selectedChildId`；`pending: PendingEnvelope | null`。
- `bindSpaceBeforeGroups` 将普通放人、额外放人、移人和联动行动格关联到各自的前置监听器。只有前置监听器已执行或正在等待选择触发顺序时，换手才纳入这次使用。旧游标按同一顺序组内后续的行动格匹配，有 `useId` 时还要核对该标识。
- 发布新信息前，探测每个宿主时，在副本上扣除同一玩家在其前置链中已承诺的固定付款。未选的可选分支不计入，真实状态不变。见[行动](actions_zh.md#effect-与内部行动)。
- `continuation-host.ts` 区分稳定的宿主标识 `hostId` 和当前节点标识 `nodeId`。展开、替换和选择 OR/XOR 分支时，按执行顺序把宿主交给首个必做入口。排在前面的可选步骤不会解除义务，同级的其他必做动作各自保留身份。OR 菜单的“完成”选项、探测和宿主继承共用 `OrNode.canFinish()`。出现“完成”后，玩家主动选择的新分支有自己的义务。父子关系由前置监听器显式绑定。探测、阻塞、复制和恢复都沿用同一宿主。旧节点缺少 `continuationHostId` 时使用自身标识。见 [ADR 0015](../adr/0015-provisional-cross-player-continuation-resolution.md)。
- `primary-body-nodes.ts` 与 `completion-runtime.ts` 为 Action Space Use 和 Moor Special Action 复用主体归属与完成 gate。每个 scope 在普通 sequence 节点上保留独立领域帧。支付、提交、必须的 onBuy 与动物整理先于最终 gate 完成。只有未开始的终点反应移入这些 gate，较早完成的动作保留原时点。嵌套 scope 和反应效果保留自己的身份与收据。归属、冻结来源和进度跨展开、替换、复制与游标恢复保留。见 [ADR 0031](../adr/0031-explicit-action-space-use-subscriptions.md)、[ADR 0032](../adr/0032-unified-moor-special-action-lifecycle.md) 和 [hooks](hooks.md)。
- 完成反应只携带普通 `reactionPhase`；原生 listener 没有独立 settlement 模式或游标字段。选中反应及其后代先结清，再返回原 trigger-select 窗口。flow leaf 可声明 `completionBarrier`，该字段随私有游标保存。单人 Moor 留牌使用这条独立 barrier，在弃留结算前暂缓终点 after 反应。`effect-source.ts` 在返回 flow 中传递实际行动格商品来源，不从卡牌归因推断来源。回归测试：`server/__tests__/{space-reaction-settlement,standard-solo-moor}-session.test.ts`。
- leaf 返回的每个请求都会打开 pending envelope，其选项来自 `interactionRequestChoices()`；提交后才执行完成反应。`InteractionRequest` 是协议形状，不是节点。
- 注入的 anytime 序列完成后，引擎标记被打断的 pending envelope。下次回到该宿主时，Session 把 `afterAnytime` 传给行动的 `projectInteractionRequest`，只传一次。读取与撤销保留已发出的提示。投影按有效玩家的当前状态和已存输入推导选项、上限与目标，保留先前的回答、隐藏信息和随机结果。校验也需要新目标时用 `actionContextWrite`。不得重放 `execute` 来刷新提示。
- `refreshPendingOptions()` 先于该投影执行，处理引擎负责的三类菜单。OR 和 XOR 按首次展示时的规则重算未完成的分支。新付得起的选项会出现，失效的选项会禁用。已打开的可选菜单保留跳过选项。`getBaseChoiceOptions` 菜单只启用当前付得起的选项，提交的值也必须仍在其中。先付款、后提交的宿主会重新报价：宿主用 `committedChoice` 说明已选目标，引擎重复它的费用 hook 与 `resolveChoice`，再替换未付的价格和延后的结果。只有 `resolveChoice` 仅构建付款、不改状态时，才能声明 `committedChoice`。目标不再可选时，全部付款都禁用，直到撤销或另一次 anytime 行动让它重新可选。测试：`server/__tests__/anytime-stale-resource.test.ts`。
- anytime 序列结束前，被打断的提示重新成为续行宿主（[ADR 0015](../adr/0015-provisional-cross-player-continuation-resolution.md)）。`interruptedPrompts()` 列出这些宿主：已开始的行动、必须回答的分支菜单和义务尚未满足的 before-action anytime 窗口。Session 按恢复后的样子检查每个提示，随后放回原来发出的提示。`hasNoAnswer()` 按启用的选项、目标或物资判断请求；`canStillStart()` 判断农场选择、分支菜单和窗口。测试：`server/__tests__/interrupted-step-recovery-session.test.ts`。
- `before` 反应 leaf 可返回按命名空间和来源组织的 `beforeHostContributions`；引擎通过 `continuationParentHostNodeId` 把它们写入尚未开始的宿主 `actionContext`。没有有效 before 宿主的贡献会失败，同一来源重复贡献时替换原条目。它们随宿主经历 pending、恢复与撤销，嵌套或另行授予的行动不继承它们。


## Engine 公开 API

`Engine` 向 `GameCore` 暴露一个小 interface：

- `step(ctx)`：推进到下一个未解决的节点，遇到 pending 输入停止。
- `resolveChoice(value, ctx, payload?)`：提供玩家输入并继续。
- `peekPendingEnvelope()`：当前 `PendingEnvelope`，或 null。
- `getPendingBlockedAnytimeIds()`：未完成 pending 请求的限制，包括挂起的决策；Session 策略跨帧合并这些限制，不会开放已关闭的窗口。
- `peekPendingHost()`：承载该 envelope 的节点，用于查找 `sourceCard`、`actionContext` 与 owner。
- `injectBeforeFlows(flows, ctx?)`：插入 hook flow。
- `refreshPendingOptions(ctx)`：anytime 行动后，为被打断的付款重新报价，并返回引擎负责的菜单当前可选的选项；由行动的投影决定时返回 undefined。
- `snapshot()` / `restore(snapshot)`：序列化与重建节点树，包括节点状态、pending envelope、owner、可选与触发 metadata。
- `describe()` / `describeFlow()`：纯描述（[ActionChoiceOption 与预览](contract_zh.md#actionchoiceoption-与预览)）。

`GameCore.engineDeps()` 与每次引擎 `proceed` 共用 `syncDynamicActionSpaces()`，为执行目录中缺少定义的棋盘格补注册；卡牌只通过公开机制创建格子，从不触碰 Session 注册表。缺少定义是内部不变量错误，会回滚权威命令。

测试：`shared/engine/__tests__/{engine,engine-flow,tree-selected-branch,restore-regressions,optional-node-context,resolve-choice-continuations,space-use-clone,moor-completion-clone}.test.ts`。

修改回调在 `execute`、显式 `resolveChoice` 和单选项自动处理时均收到 `completedTransactionEvents`，包含 Session 尚未刷出的已完成事实。该共享读取上下文不替代当前宿主自身的收据。`continuation-events.ts` 另将直接发出的事实记录为 `ActionNode.ownActionEvents`，并传入 activation 帧；汇总完成收据保持不变。直接收据固定 execute/resolve/commit 发出的事实，跨请求、返回 flow、内部子动作、克隆、pending、恢复和撤销保留，不吸收子动作事实。没有此字段的旧保留帧继续使用原先捕获的收据；恢复不改写已接受历史，也不重新匹配已固定来源。回归测试：`shared/engine/__tests__/{event-transaction,resource-acquisition-scope}.test.ts`。

Continue 窗口（[blocked 恢复](hooks_zh.md#当前步骤准入与-blocked-恢复)）的提示会提交当前事务。`EventStore` 保留这些事件，存档与恢复后仍在，所以 Continue 之后 `isAlreadySatisfied` 仍能读到它们。下一次没有打开窗口的提交会释放它们。

交接可能在宿主开始前提交事件。`isAlreadySatisfied` 也读取本宿主 `before` 步骤记录的事件。引擎合并当前事件和保留事件，按事件 ID 去重。因此，响应者拒绝后，原玩家仍保留本次行动已犁的田。交接后事务为空，不能据此认定原玩家放弃兑换。标记为 `alreadySatisfied` 的补费窗口沿用正常交接规则。原玩家可撤销自己的兑换。

宿主已满足义务但缺少费用时，补费窗口保留无法启动的替换候选。私有游标用 `resolvedReplacement.deferredAlternatives` 保存候选的流程、来源和监听器守卫。玩家点「继续」后，引擎按当前资源复查原候选。已选分支保持不变。

受守卫保护的旧菜单可能只剩一个先写使用标记的选项。若同一监听器已改为先执行原行动，`retained-replacement.ts` 可恢复补费窗口。玩家若已接受选项，须先主动撤销。

## EngineStack

`engine-stack.ts` 中的 `EngineStack` 持有 `EngineFrame[]`：

```ts
type EngineFrame = {
  engine: Engine
  source: SubFlowReason
  ownerPlayerIndex: number
  spaceId?: string
  stageResume?: StageResume
  reason: SubFlowReason
}
```

- API 为 `push`、`pop`、`current`、`depth`、`peekPendingEnvelope`、`peekPendingHost` 与 `toCursor`。`push` / `pop` 创建与离开嵌套 frame（子流程与确认）；hook 与 anytime flow 通过 `Engine.injectBeforeFlows()` 进入当前 frame，农场行动的 `farm-select` 请求作为 pending envelope 留在当前 frame 的行动节点上。任何代码都不直接修改 `pending`。
- 喂食或供暖帧在 `harvestSettlementResume` 中保留带类型的付款续行，跨越反应选择和动物整理。后续喂食机会继承该续行，供暖在批次结束后结算，结算关闭后才消费续行。
- `EngineStackCursor` 序列化到 `PersistedSessionSnapshot.sessionCursor.engineStackCursor`；公开与 Replay 的 `SerializedGameState.engineStack` 保持为空。
- 撤销历史保存整个栈的独立游标（每一帧、帧身份、原因、阶段续行、交接来源玩家与延迟切换）；`undoStep()` / `undoAction()` 重建它而不推进。
- `SubFlowKind` 为 `choice`、`animal-reorg`、`confirm-next-player`、`confirm-player-switch`、`feed`、`farm-select`、`selection` 或 `card-draft`。`post-reap-anytime` 等合成窗口同时出现在 `SubFlowReason` 与 `PendingSyntheticKind`。

测试：`shared/engine/__tests__/engine-stack.test.ts`。

