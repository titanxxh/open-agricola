# shared/session/ — 会话层

[English](session.md) | [中文](session_zh.md)

> 本文件是中文翻译镜像；[session.md](session.md) 是唯一权威版本。

`GameCore` 协调 `GameState`、`EngineStack`、历史、阶段推进、交互构造、撤销与响应。`phases/` 中的阶段函数是纯 helper，不是 mixin；所有协调都汇聚在 `GameCore`。

## 文件

```text
shared/session/
├── session-core.ts        GameCore 命令入口
├── serialization.ts       SerializedGameState 序列化
├── state-bootstrap.ts     初始状态构造
├── stats.ts               统计与日志
└── phases/
    ├── setup.ts
    ├── round.ts
    ├── harvest.ts
    └── draft.ts
```

## GameCore 入口

`GameCore` 持有 `state`、`engineStack`、带行动起点快照的步骤历史，以及终局计分缓存。`GameSession`（`server/game/authoritative-session.ts`）是薄包装，构造按视角过滤或调试用的 payload；它从不执行工坊代码（ADR 0052）。对服务端暴露的命令：

```text
takeAction(playerIndex, spaceId)
takeSpecialAction(playerIndex, cardId, actionId, payload?)
takeAnytimeAction(playerIndex, actionId)
resolveChoice(playerIndex, value, payload?)
commitSelectionChoice(playerIndex, payload)
resolveOrdinaryCardDrawChoice(playerIndex, choiceId, keepCardId)
performRoundEnd()
loadState(raw)
undoStep() / undoAction()
```

随时行动属于当前等待回应的座位（路由的 `waitingSeat`），即使暂定作用域未关闭也一样（#2207）。守卫生效期间关闭普通随时行动。只有正在安置自己动物的座位能按当前配方提交 `cook-reserve`，连锁效果也受随时行动的信息披露限制。

该座位还有未开始的必做步骤时，随时行动列表不提供含有声明 `producesProtectedObservation` 的行动的流程（目前只有 `draw-ordinary-cards`），`takeAnytimeAction` 也拒绝它们。结算对 `anytime` 命令和该座位在这次激活内的后续命令再做同一检查（只算激活之外的步骤）：产生受保护观察时恢复命令检查点并返回同样的拒绝，不记失败记忆、不追加 `continuation.restored`，也不提供结果演练（#2200）。测试：`anytime-observation-gate-session.test.ts`。

## 结果演练

命令返回 `protectedObservationRejected` 且首个受保护观察是已知候选随机时，`GameCore.getOutcomeRehearsalOffer` 向提交者提供从原待处理交互开始的私有分支。入口、候选顺序和可明确识别的强制续行名称只取决于首个抽签之前的信息。`startOutcomeRehearsal` 从命令前的检查点复制会话，把当前候选写入抽取缓存。`applyOutcomeRehearsalCommand` 将选择、anytime 行动或撤销绑定到行动者和当前结果演练 ID。过期或其他玩家的 ID 无法执行游戏命令。

只有行动者能收到假设交互。权威 Core 保留真实的随机计数、事件、日志和失败记忆，对手和观战者仍看到普通等待。分支和路径只存在内存里，私有会话游标和 Replay Step 都不记录这些数据，因此假设命令使 Durable Room Commit 返回 `unchanged`。重启或迁移会清除分支。WebSocket 路由将入口和私有回复绑定到提交命令的连接和席位。断线或席位被替换后，两类 ID 都失效。全部候选通过后，路由将真实抽取和对应路径作为原命令的一条 Replay Step 持久化，再广播结算状态。见 `outcome-rehearsal.test.ts`。

所有相关强制续行都已受保证或完成，该候选即通过。玩家确认当前候选已通过后，才会开始下一个候选的演练。行动者遇到新的受保护观察或需要交接给其他玩家时，该候选失败，这也包括重放命令时出现第二次已知候选随机。玩家确认最后一个候选通过后，真实会话才抽签并自动执行抽中候选的路径。若某一步不一致，会话记一条 card warning，把控制权交还给玩家，回滚最早只能回到抽签之后。若初始命令本身出现偏差，恢复抽中候选的抽签后检查点，保留该命令的选择和已付费用。见 [ADR 0059](../adr/0059-publish-known-candidate-random-after-outcome-rehearsal.md)。

`server/__tests__/outcome-rehearsal-session.test.ts` 验证结果演练路径，`server/game/__tests__/room-committer-private-cursor.test.ts` 验证持久化边界。

## 农场选择的只读费用查询

`quoteFenceSelection(playerIndex, requestKey, payload)` 将草稿绑定到当前 Interaction Player 和围栏等待步骤，复用结算使用的几何费用 hook、贡献、季节与策略计算。尚未闭合的边可以有费用，但不会因此变为合法提交。查询保持 state、cursor、历史与事件不变。

房间客户端通过带座位校验和当前 Room 版本的只读 WebSocket 查询调用；传输层拒绝新快照之后到达的旧回复，调用方还须丢弃草稿或交互变化后的回复。HTTP 沙盒和浏览器本地 worker 提供相同查询。查询不授权提交；普通命令仍须按实时状态校验与结算。

测试：`server/__tests__/fence-selection-quote-session.test.ts`、`server/connection/__tests__/fence-selection-quote.test.ts`。

## 统一的 SessionResponse

`harvest-requirements.ts` 复用结算使用的喂养、供暖查询，投影下次收获的食物需求及可选燃料需求。待生效或正在生效的跳过收获标记对应零需求。投影沿用当前家庭、房屋和已打出卡牌；若收获在后续回合，现有新生儿按成人计算，季节仅在独立副本上推进。序列化向所有视角提供这个只读展示字段，恢复时移除。它不预测未来行动，也不推进引擎。测试：`server/game/__tests__/harvest-requirements.test.ts`。

```ts
type SessionResponse = {
  ok: boolean
  state: GameState
  interaction: InteractionState
  historyLength: number
  hasActionStartSnapshot: boolean
  scores?: PlayerScoreSummary[]
  actionAvailability?: Record<string, boolean>
  cardAvailability?: Record<string, boolean>
  error?: string
}
```

- Session 测试直接断言这一结构；WebSocket 路径通过 `GameSession.buildSyncPayload()` 序列化并按视角过滤。
- `waiting-seats.ts` 为实时 `sync-payload.ts` 和已提交的大厅摘要派生 Waiting Seat。轮抽只包含当前有牌包需要选择的已占座位，父母选择包含尚未提交的座位；普通进行局取引擎栈顶帧所有者，包括交接确认帧，无帧时回退到工作轮转玩家。该投影独立于 Interaction Player。等待房间、单人开局选牌与结束局没有待行动座位。测试：`shared/session/__tests__/waiting-seats.test.ts`、`server/__tests__/lobby-my-rooms.test.ts`、`server/game/__tests__/authoritative-session-sync-payload.test.ts`。
- 每个修改命令结算一次（[ADR 0015](../adr/0015-provisional-cross-player-continuation-resolution.md)）。不带 `durableTransition` 的 `ok:false` 恢复完整的命令检查点，包括历史与行动起点信息，不落库也不广播。非法输入不记失败。违反守卫或受保护观察规则时，系统持久化恢复结果并记住失败命令，防止泄露或重抽。
- 义务拥有者交出控制权后，私有游标保留首次交接的命令检查点。若另一个座位的应答才启动联动格的前置链，系统仍能回到原玩家可改选的位置。守卫、换手警告和结果演练共用宿主探测与完成判定。撤销时恢复历史项引用的整组作用域及守卫，引用缺失时报错。未获保证的宿主受阻时，系统丢弃未发布的抽牌，恢复检查点并记住失败命令。所有可枚举的应答均失败、本座没有撤销且未发布新信息时，系统可以回滚。作用域外已接受的操作导致后续阻塞时返回 `ok:true` 与 `engine-blocked`，由玩家显式撤销。
- 命令因强制续行守卫或受保护观察被拒时，`SessionResponse.error` 返回 `continuation.restored` 事件的原因。提交者的提示和公共日志用同一个语言键翻译该原因。
- 每次出现 `confirm-player-switch` 时，若交出方自己的必做后续仍未受保证，交出方会看到警告。Session 根据当前暂定范围生成提示，恢复存档中的切换确认帧时也如此。其他视角仍显示普通交接。
- 失败记忆比较规则状态时排除恢复与完成的记账事件（`continuation.restored`、`anytime.completed`）。完成反应产生的状态变化和领域事实仍能重新开放失败命令；仅完成无效果的 anytime flow 不会。

测试：`server/__tests__/{authoritative-command-settlement,rejected-pending-input,failed-command-restore-session}.test.ts`。

原生 `ActionDefinition.projectInteractionRequest` 与卡牌投影 hook 从当前权威状态刷新 pending 请求，不执行效果，原生投影接收保存的 params 与行动格，可随请求一起更新 prompt。这样已有合法 anytime 兑换后的支付资格保持准确，恢复的建房也可刷新失效的未支付报价而不重跑效果。测试：`server/__tests__/fixed-room-prices-recovery.test.ts`。单人 Moor 准备使用原生 `onMoorSoloPreparation` 续行，先于回合开始 hook；选择注解与完整引擎游标随 Session 恢复。测试：`server/__tests__/standard-solo-moor-session.test.ts`。

## 轮转、额外回合与供应人物

撤销历史只属于一个座位（[ADR 0070](../adr/0070-undo-history-belongs-to-one-seat.md)）。`pushHistory` 为每个条目记录 `seat`：交互玩家，没有待处理交互时为当前玩家，即房间路由接受命令的座位。`undoTarget` 是唯一的撤销判定：游戏结束后拒绝；`pendingUndoBoundary` 已设置时以 `cannot undo past boundary` 拒绝；顶部条目属于其他座位时以 `no history to undo` 或 `no action snapshot` 拒绝。只有 Session 封存历史：工作阶段开始、确认下一玩家、回合结束、翻开回合行动牌和已演练的抽取时封存；命令结束后交互玩家变了也封存；`pushHistory` 在压入其他座位的条目前也先封存。仅 `engine-blocked` 和义务尚未满足的行动前随时操作窗口沿用顶部条目的座位。该座位决定撤销权和新条目的归属。若行动已满足，补费窗口按正常交接规则封存上一座位的历史。受保护观察的上报在对发出命令的玩家是新信息时设置 `pendingUndoBoundary`：随机结果一律算，隐藏信息在 `knownToPlayerIds` 不含该玩家时算；命令没有玩家时每次上报都算。这条规则只在 `GameCore.reportProtectedObservation`；lint 拒绝 `shared/session/` 之外对该 flag 的写入。下一次 `pushHistory` 先封存更早的历史，再捕获仍带该 flag 的快照，然后清除 flag；因此逐步撤回最多回到揭示后的第一个提示，并在那里重新设置 flag。测试：`server/__tests__/{undo-seat-model-session,disclosure-undo-session,harvest-undo-boundary-session,undo-judgment-session}.test.ts`。

首次写入前，`appendCommandEntryHistory` 复用命令检查点中已隔离的引擎游标和可直接存盘的状态分支。命令中途出现额外回合提示等情况时，按当时的状态另存快照。

标准单人对局只有一名实际参与者。新局资源初始化给该玩家零食物；共同基础行动定义接纳一人并沿用两人基础行动盘，Forest 每轮补充两木。发牌、规则查询和结算仍读取真实人数一。普通行动沿用现有确认与撤销边界，最后一次放人也在确认后才进入回家或收获。测试：`server/__tests__/standard-solo-core-session.test.ts`。

**额外回合**（[ADR 0001](../adr/0001-a92-adoptive-pull-model-extra-turn-hook.md)、[ADR 0008](../adr/0008-node-parallel-reaction-dispatch.md)）：

- `contributeExtraTurn?: (state, player) => ActionFlow | void` 是 `CardEffect` hook，由 `shared/session/phases/round.ts` 的轮转显式消费，`runCardEffectHook` 不会执行它。
- `collectExtraTurnContributions()` 是唯一来源；`hasPendingExtraTurn()` 据此判断，`collectExtraTurnFlow()` 构造交互。它汇集卡牌 provider 和通过 `registerExtraTurnProvider()` 注册的 provider（见下文食客）。每个贡献带有自己的计数键、是否可在所有者还有人未放时使用，以及与其他机会并列时提供的 leaf。三个门禁把待处理的额外回合视为资格：`nextSeatedPlayerIdx`、`roundWorkComplete` 与轮转跳过循环。
- 准备阶段结束后，Session 在工作阶段入口检查 `roundWorkComplete`。如果所有座位都已无人可放，也没有额外回合，即使本轮放人次数为零，也执行 `onAllWorkersPlaced` 并进入回家阶段。
- `startPendingExtraTurnIfAny(core)` 是唯一注入路径，工作阶段入口、确认下一玩家的轮转、加载状态、撤销恢复，以及不属于任何回合的流程结束时（空闲工作回合中的随时操作）共用，且只在当前座位的空栈中注入。它的历史条目带有 `turnOffer` 标记：恢复该条目只会让同一个机会再次出现，所以在未动过的机会上逐步撤回会撤回它之前的那一步，但不会越过撤回边界。带 `extraTurnBeforeWorkers: true` 的 provider 与普通放人及合法的沼泽特殊行动并列出现；其余 provider 在普通工人用完后才运行。供应类 provider 只有在普通工人用完后才能放弃；选择普通放人会保留之后的机会，除非该卡要求占用第一个回合，此时它在 `onEndTurn` 中消耗该机会。待处理的普通抽牌会推迟注入。
- 可重复的 provider 可定义 `countExtraTurns`。跳过与强制消耗按贡献的计数键（卡牌 ID 或食客 ID）计入 `PlayerState` 字段，`countPendingExtraTurns()` 复用 provider 聚合，而不用玩家级计数器；只有在必须自动推进时，非交互回退才按稳定卡序消耗一个来源。
- `onBeforePlayerTurn` 返回 `{ skipTurn: true }` 时，轮转在该玩家回合开始前跳过他。
- Snake Opening（单座位时忽略）让每位玩家以 3 食物开局。第 1 轮中，`nextWorkRotationIdx()` 在工作轮转第一次要越过本轮工作顺序起点时反转，发出 `snakeOpening.reversed`，并在该工作阶段内保持反向；反向轮转从刚行动的座位开始，该座位会先被再次考虑；其他顺序使用正向 helper。

**供应人物：**

- 供应放人使用 `place-farmer` 加 `actionContext.workerSource: { kind: 'supply', disposition, workerId? }`。执行时在显示目标前锁定一个有限的工人 ID；提交、事件、联动占用、移动与撤销都保留它。卡牌驱动的放人在当前 Turn Scope 中记录人员行动身份。
- `inactiveWorkersInSupply()` 排除预留、待放置、临时人物与已移除 token；`availableWorkers()` 包括召回的临时人物，而家庭人数、住房、喂食与计分只用永久成员。
- `returnSupplyWorkers()` 在所有 `onBeforeReturnHome` 之后、`onStartReturnHome` 之前执行，移除该 ID 的所有位置并按处置方式处理；被召回或移动的人物保留其处置方式，没有到期归还轮次的预留在归家后仍然保留。此前 `recordReturnHomePlacements()` 在 `__roundPlacement__` 中记录最终位置；归家效果读取 `getReturnHomePlacements()` 或 `getReturningPersonPlacements()`（排除合成占位与已移除人物），从不读实时占用。
- 预留与放置机会是两回事；预留卡在其声明的时机释放预留（例如在目标轮的 StartOfTurn 树中）。供应机会使用普通的当前步骤准入：已接受但没有合法目标的使用会阻塞，直到显式撤销，没有未来目标预检或退款。
- 额外住房到期时先清除其容量；住房不足时只永久移除稳定家庭顺序中的第一名活动成员（`removedFromSupply`、清除引用、发出 `to=removed` 的 `worker.returned`）。

测试：`server/__tests__/{supply-workers-session,snake-opening-session}.test.ts`。

**食客**（[ADR 0050](../adr/0050-rules-code-does-not-assume-one-card-edition.md)）：

- 食客是 `player.guests` 中的 `GuestRecord`（`shared/domain/guests.ts`）：`id`（`guest:<n>`，从不占用工人槽位）、`sourceCardId`、`round`、可选的 `where` 与 `dispatched`。家庭人数、家庭成员 token 上限、住房、喂食与计分只读 `workers`。记录属于玩家：没有任何逻辑询问来源卡是否仍在场，也没有规则读取本局的卡牌版本。
- `shared/cards/helpers/guest-flow.ts` 提供原生食客流程。`grantGuestLeaf()` 指定回合和放置范围。`grantImmediateGuestLeaf()` 授予一名在同一流程内按普通放人规则派遣的食客，放弃或无合法目标时作废。食客本身没有时机：需要在其他时刻派遣食客的卡，从那个时刻的 hook 发起放置，可用 `grantImmediateGuestLeaf()` 或定时规则操作 `guest-placement`（例如 `onAllWorkersPlaced`，或经 `timedExtraTurnResolution()` 用于 `contributeExtraTurn`）。该操作派遣一名食客，或按来源卡 `countFact` 记录的数量派遣，所以在那个时刻之前打出两次的卡保留两名食客。
- `shared/actions/guest-turns.ts` 在所有者该回合的任一工作回合提供每名有合法行动格的本回合食客，与普通放人并列。所有者没有家庭成员可放时可以放弃，食客随即作废。额外回合用于派遣食客的卡声明 `extraTurnGuest: { where }`，其贡献标记为 `guest`。强制消耗（`consumePendingExtraTurns()`）不消耗任何食客机会。牌文问剩余人数、最后一人或是否都已放完时读 `peopleLeftToPlace()`：在家的家庭成员，加上仍有合法行动格的已授予食客和派遣食客的额外回合（`hasPendingGuestPlacement()` 只问后者）。它收集食客机会时不计算其它额外回合，所以卡牌自己的额外回合也能问它。
- `state.workEndWindowRound` 记录 `onAllWorkersPlaced` 窗口已开始的回合。此后不再有工作回合，所以此时起授予的本回合食客立即派遣，或放弃后作废。
- 派遣是带 `workerSource: { kind: 'guest', guestId }` 的 `place-farmer`。`shared/actions/helpers/placement-person.ts` 通过与供应人物相同的 `PlacementPerson` seam 解析它。派遣占用行动格并推进人员放置序号。由轮转或授予它的卡派遣时，这次用格属于食客本人（`PlacementPerson.ownsUse`）：用格和行动格的行动都不带卡牌来源，与家庭成员的普通回合相同。卡牌的“再放一人”（带来源卡、未指定人员的 `place-farmer`）和 `spend-worker` 在有食客可去时先问放谁：家庭成员或每名可派食客，只有一个候选时直接放。这样的用格保留该卡为来源，与放家庭成员时相同。`addWorkerRef()` 在食客被放置或移动到的任何位置都把引用标为 `guest: true`。
- 食客站在哪里以版面为准，与家庭成员相同。食客只能派遣一次：被效果召回的食客本回合不再派遣，返家时离场。
- 返家时食客的引用随其他行动格一起清空，且不列入 `worker.returned`。随后 `returnGuests()` 移除所有到期回合的记录，并把从未派遣的记录作为 `guest.voided` 报告。来源卡传入隐藏手牌后，食客的公开授予、派遣和作废仍然可见。

测试：`server/__tests__/{guest-mechanism-session,classic-animal-farm-session,immediate-guest-cards-session}.test.ts`、`shared/domain/__tests__/guests.test.ts`。旧版食客卡与修订版卡同局：`server/__tests__/guest-mixed-edition-session.test.ts`。

## Turn Scope 与行动执行作用域

轮转机会、Turn Scope 与行动执行作用域是三种独立的生命周期。“在你的回合”与“同一回合”读取 Turn Scope；“实际建造 / 犁 / 播了什么”读取当前行动已提交的回执。

| 规则情形 | 轮转机会 | Turn Scope | 行动执行作用域 |
|---|---|---|---|
| 轮转选出的普通放人或沼泽特殊行动 | 消耗当前机会 | 开启新作用域 | 每个完整规则行动一个 |
| 贡献的额外回合 | 开启额外机会 | 开启新作用域 | 每个完整规则行动一个 |
| 经 `move-farmer-to-space` 的工人移动（每名移动的工人） | 无新机会 | 每名移动的工人开启新作用域 | 每个完整规则行动一个 |
| 仍属于当前回合的即时规则行动 | 无新机会 | 继承当前作用域 | 开启新作用域 |
| 不算回合的阶段或 anytime 规则行动 | 无新机会 | 无 | 开启新作用域 |
| 单纯的获得、支付、选择或 listener 激活 | 无新机会 | 若存在则继承 | 留在外层作用域 |

- Turn Scope 在放人、沼泽特殊行动或卡牌驱动的行动格使用之前开始，覆盖该回合的每个规则行动、尾随效果、必需的整理和回合结束 hook，之后清除活动快照。显式的 after-turn 发动只保留捕获的身份，不重新开启作用域或快照。移动工人产生的回合把普通人员行动的触发身份传给这些 hook，并在选择下一名工人前关闭。
- 执行“在你的回合”效果需要 owner 的活动作用域；普通放人准入显式提供只读的 `turnScopeProjection`，投影即将开启的作用域，子级可执行性检查继承该投影；真实执行和当前流程查询不从轮转座位推测它。
- 同一回合的多个规则行动共享 Turn Scope，各用独立的行动作用域。按行动的建造数量读取该宿主的回执。
- `recordActionSnapshot()` 开启有类型的 `turnConstruction` 事实，由 `endTurnScope()` 清除。成功的农场提交记录建过的不同棚棋子、最后一次建房的材质和普通围栏建造。返还、翻修、序列化及撤销均保留或恢复对应作用域的事实，不从布局净差推断建造；卡牌 helper 区分“建过棚”的布尔条件和不同棋子的数量门槛。
- Anytime 接受时捕获当前 Turn token；只有原玩家交棒窗口能捕获刚结束的 token，否则显式标为 before-turn/outside-turn。空栈的新玩家不继承 `lastToken`；回合前形成的资格等下一真实 Turn 结束。后代继承冻结的归属，每 Turn 的消费者据此判定，不从后来的状态猜测。
- 同一人物的 `jumpLeaf` 跳转与不放人的 `viaCardJump` 使用留在外围 Turn Scope（如有）中；只有 `move-farmer-to-space` 用 `turn-scope` begin / end 包住每次移动。
- `actionContext.trueAction` 只表示一个效果对 listener 而言是否算作执行了具名行动；它不开启回合，也不开启行动作用域。
- **人员放置序号**按 Work Placement Chronology 中的正常人员放置计数：同一工人移动不推进；正常放置临时或召回的人物会推进。`isCurrentActionSecondPersonPlacement()` 优先使用当前上下文的 `placedWorkerId`。
- `recordRoundPlacement()` 从该顺序返回临时 `PersonUseReceipt`，包含实际 worker ID 与序号；搬迁不返回。普通放人将它冻结在可序列化的行动帧中，卡牌授予的放人将它保留在结果中，直到既有整格 `place-farmer.after` 续行。仅在卡上使用人员时，在成功修改处发出 `worker.useCompleted`，使其反应先于后续同级奖励完成。各边界保留自己的完成时点，不维护持久的使用计数。测试：`server/__tests__/person-use-completion-session.test.ts`。

测试：`server/__tests__/{person-placement-order-session,move-farmer-before-placement-session}.test.ts`。

## 逐玩家喂养结算

供暖预估使用 `computeHeatingRequirement()` 的 `discountTiming: 'upcoming-harvest'` 模式，结算沿用既有默认模式。卡牌的纯查询 `computeHarvestHeatingRoomDiscount` 与田地阶段共用计算。已记录的折扣和 `heatingRoomDiscountRound` 保留该次收获的结果，之后动物数量变化不影响它；旧喂养、繁殖阶段存档沿用已存折扣。此原生查询不在工坊 hook 准入清单内。测试：`server/__tests__/harvest-heating-discount-session.test.ts`。

`shared/actions/helpers/harvest-feeding-requirement.ts` 统一计算喂养需求：实际参与者为一人时成人每人三食，其他人数每人两食；新生儿每人一食。现有卡牌 modifier 在此基数上叠加，然后才提供报价或结算。测试：`shared/actions/helpers/__tests__/harvest-feeding-requirement.test.ts`、`server/__tests__/standard-solo-core-session.test.ts`。

`computeHarvestFeedingOrderPriority()` 只调整喂食队列，数值较高者较晚，相同数值保持正常收获玩家顺序。队列在喂食阶段 hook 后冻结，并在 pending / 恢复时保留；田间和繁殖顺序不变。测试：`server/__tests__/classic-slaughterhouse-session.test.ts`。

`handleFeedResolved()` 按先前提供和当前可用的配方校验整批兑换，再将等待帧的引擎换为 Exchange 流程。`harvestSettlementResume` 保存剩余需求、已付食物、兑换成本、玩家队列和 `opportunityBaseline`。基线记录提交时能暂停结算的随时行动和仅按配方兑换后的预计库存。反应和动物安置结束后再支付剩余食物、补乞讨和供暖。只有出现新的可暂停行动，或反应使某项库存超出基线，才重开喂养。旧存档缺少基线时，有可暂停行动就重开。否则自动结算。读档和撤销同时恢复续行与引擎游标，避免重复兑换或扣款。

`startHeatingOrContinue()` 在各参与玩家的喂养续行结束后结算其供暖。`shared/moor/heating.ts` 的 `computeHeatingRequirementBeforeSeason()` 先按房屋材质、卡牌定义及收获效果中的正数 `heatingRoomDiscount`，以及生效的木材转燃料折扣降低住宅燃料需求。住宅需求最低为零，应用最低的 `heatingFuelCap` 后，再加上负数房间调整对应的燃料。卡牌顺序不影响结果。普通查询随后应用季节。夏季正常需求大于零时，通过原有 `harvest.heated` 事实记录豁免，不打开支付交互。查询读取玩家当前卡牌状态，不修改季节来重建假设支付。测试：`server/__tests__/season-heating-log-session.test.ts`。

重开喂养后可使用反应奖励或发动卡牌。再次兑换会累计同一笔付款的转换成本。提交空批次结束付款。

卡牌在 `blockedAnytimeInteractionKinds` 中列出 `feed` 或 `heating` 时，对应付款帧还在栈中，付款人就不能发动这项能力，包括中途的反应和动物安置。该限制不影响付款前的窗口和其他玩家。

测试见 `server/__tests__/{exchange-batch-session,harvest-session,harvest-feed-conversion-listener-session,moor-harvest-payment-and-animals-session}.test.ts`。

`handleHeatingResolved()` 与喂养共用已提供目录、实时目录校验和 Exchange 批次执行器。带类型的 `harvestSettlementResume` 在反应和动物整理期间保存所选燃料支付与已转换木材，随后由 `finishHeatingSettlement()` 一次结算支付和生病。`shared/domain/heating-payment.ts` 根据服务端报价投影需求和支付边界，供权威结算与交换中心共用。木材转换先由普通兑换记入燃料库存，再由供暖支付。供暖期间的随时行动和卡牌来源见[游戏变体](shared-other_zh.md#游戏变体)。测试：`server/__tests__/heating-exchange-session.test.ts`。

## Card Edition 与发牌

`state-bootstrap.ts` 按对局的 Card Edition 发普通卡（[ADR 0049](../adr/0049-classic-card-edition-behind-a-switch.md)）。`InitialStateOptions.cardEdition: 'classic'` 加上 `classicDeckIds` 开出一局旧版对局：建局时用 `normalizeClassicDeckIds()` 规范化牌组，并把 `cardEdition` 和 `classicDeckIds` 写入 `GameState`。修订版对局两个字段都不写，缺省即修订版，因此保留中的对局无需迁移。`dealHands()` 随后只从这些牌组的合格卡（`getEligibleClassicCardIds()`）中发牌；修订版牌组 ID 和 community 牌组都不会加入，工坊卡照常加入。普通发牌、轮抽、兜底牌堆和旧存档的 `normalizeState()` 重建都按对局自己的版本，不回落到修订版 A–E。这两个字段在序列化和重新水合后保持不变。它们只用于开局、发牌池和显示：规则代码不读它们，两个版本的卡同局时仍须正确（[ADR 0050](../adr/0050-rules-code-does-not-assume-one-card-edition.md)）。旧存档重建测试：`shared/session/__tests__/classic-legacy-rebuild.test.ts`。

`classic-deal-pool.ts` 中的 `getClassicDealShortfall(options)` 是旧版对局的建局检查。每个座位每种类型需要 7 张，轮抽时为每个座位一包 `draftPoolSize` 张（`shared/contract/card-edition.ts` 的 `classicCardsNeededPerType()`），且只计旧版合格卡。卡池不足时返回 `ClassicPoolShortfall`，含错误码 `classic_pool_insufficient`、所需与合格张数以及牌组。准入传入房间的 `maxPlayers`。手牌不会缩减，修订版卡也不会补缺：旧版 `dealHands()` 以同一 shortfall 抛出 `ClassicPoolInsufficientError`。测试：`server/__tests__/classic-deal-session.test.ts`。

`card-edition-admission.ts` 负责建房、再来一局以及 HTTP 或浏览器沙盒的建局准入。准入默认使用 `CLASSIC_EDITION_ENABLED`，测试可以注入开或关。开关用于新局。关闭时已有对局仍可加载、继续、重连和回放。房间元数据和开局事实保留卡牌版本与旧版牌组。工坊保存作者的设置，在启动沙盒时检查卡池。测试见 `classic-edition-room.test.ts`、`privacy-http.test.ts`、`workshop-api.test.ts` 和 `client/local-sandbox/__tests__/local-core.test.ts`。

工坊的 HTTP 对局通过 `POST /api/game/reset-sandbox` 重新开始当前对局，复用已接受的设置。重开会检查卡牌版本准入，初始化成功后才替换当前对局。测试见 `http-sandbox-instance.test.ts`。

## 快照数据与可执行规则恢复

见 [ADR 0028](../adr/0028-session-recovery-preserves-authoritative-snapshot-data.md)。新局创建负责初始发牌。加载或恢复 Session 时保留现有的空手牌、已存的卡牌身份、缺失的可选规则字段、动物安置与历史；从不重新发牌，非法的必需输入会被拒绝，而不是转成新局。`rehydrateState()` 只解码数据；所属 Core 随后重建已知的可执行定义与引擎游标，不替换捕获的数据。撤销、命令检查点、暂定检查点与进程恢复共用这一契约。

明确的格式迁移在普通恢复前执行，并保留对局语义。持久化状态或私有游标变化遵循[保留对局升级策略](../HOW_TO_DEPLOY.md#compatibility-of-retained-games)，验证恢复后的真实命令、快照发布和重连。

旧版存档缺少普通抽牌堆时，`restoreSessionState()` 用存档中的种子与所选牌组重建剩余卡池。手牌、已打出的卡、待处理选择和轮抽牌包均以存档为准。如果已完成的抽牌选择或超额轮抽丢弃了身份未知的卡，恢复会拒绝重建缺失的牌堆。见 `server/__tests__/classic-deal-session.test.ts`。

`restoreSessionState()` 在重建规则前，通过 `shared/draft/legacy-draft.ts` 转换保留的全局轮次轮抽状态，快照发布与大厅存档摘要共用这项转换。权威状态使用逐座位 inbox；迁移对局的新 Replay Frame 同时保留其固定 Viewer 需要的字段，实时视角过滤会删除这些别名。不改写历史 Frame、哈希、游标历史或命令回执。测试：`server/__tests__/legacy-draft-recovery-session.test.ts`、`server/game/__tests__/room-committer.test.ts`。

ADR 0026 明确规定的普通宠物位置是安置数据的例外。Core 恢复规则或命令检查点后，把已有普通宠物移到合法房间，不改变动物总量，也不发出新安置事件。未完成的动物重整区域根据恢复后的状态重新投影。

多余动物烹饪配方在每次构建重整请求时按实时规则派生，恢复后的重整无需持久化来源即可提供。 [ADR 0069](../adr/0069-cook-surplus-animals-in-any-reorganization.md)

测试：`server/__tests__/session-recovery-data.test.ts`、`server/__tests__/room-animal-holders-session.test.ts`。

