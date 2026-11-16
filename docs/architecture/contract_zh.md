# shared/contract/ — 协议层

[English](contract.md) | [中文](contract_zh.md)

> 本文件是中文翻译镜像；[contract.md](contract.md) 是唯一权威版本。

本 module 集中存放前端、后端与沙盒共用的数据形状，不含规则代码。前端主 bundle 只能读取 `shared/contract/`、`shared/i18n/`、`shared/domain/` 和以 manifest 为后端的 `client/services/card-meta`。

## 关键文件

| 文件 | 内容 |
|---|---|
| `contract/types.ts` | `GameState`、`PlayerState`、`ActionSpace`、`Resource`、`InteractionState`、`InteractionRequest`、`ActionDefinition` |
| `contract/workshop.ts` | 工坊 Design Draft、Workspace 与生成候选的前后端协议 |
| `contract/protocol/ws.ts` | `ClientCommand`、`ServerEvent`、`RoomSummary` |
| `contract/room-access.ts` | 活动 Room 准入策略与玩家搜索的展示身份 |
| `contract/game-creation.ts` | 已接受的单人创建配置及浏览器可用校验，持久化记录与本人响应读取共用 |
| `contract/game-variants.ts` | 存在依赖关系的 Game Variant 创建选项的规范化 |
| `contract/protocol/game.ts` | `GameSyncPayload`、`StateUpdateEnvelope`、`StateUpdateCause`、`ActionDetailEffects` |
| `contract/protocol/app-location.ts` | 公开应用入口与前端构建身份，包含正式/预发布通道及目标 |
| `contract/cards.ts` | `CardDefinition`，公开卡牌形状 |
| `contract/prompt-keys.ts` | 作为 i18n 锚点的 `PromptKey` 枚举 |
| `contract/state-constants.ts` | 不含规则代码的行动格与版图常量 |
| `contract/seasonal-adjustments.ts` | 类型明确的季节身份与有符号的实际结算调整 |
| `session/serialization.ts` | `SerializedGameState`、`serializeState`、`rehydrateState` |

## GameState：领域真相

部分字段：

```ts
{
  round, currentPlayerIndex, gameOver,
  players: PlayerState[],
  actionSpaces: ActionSpaceState[],   // { id, resources, takenBy }
  log: LogEntry[],
  events: GameEvent[],
  nextEventSeq: number,
  publicEventArchive: PublicEventArchivePacket[],
  nextPublicEventArchivePacketSeq: number,
  roundActionOrder: (string|null)[],
  gameSeed: number | string,          // Explicit Seed | wide seed, never sent to viewers
  availableMajorImprovements: string[],
  futureMeeples, pendingFutureMeeples,
  completedFeedingPhases: number,
}
```

- `actionSpaces[*].takenBy` 是 `WorkerRef[]`。卡牌创建的联动占用附加 `synthetic: { kind: 'linked-occupancy', sourceCard, linkedWorkerId }`，清理时读取语义 metadata，不读其他卡的 ID。食客的引用带有 `guest: true`，工人 ID 为 `guest:<n>`。
- `spend-worker` 把卡上人员放到不可交互的 `card-worker:<sourceCard>` holder，由 `shared/domain/card-worker-space.ts` 的纯工厂创建。其 WorkerRef 在归家清理前都是放置事实，即使来源卡离开已打出区域也是如此；恢复时从代码重建 holder 定义，不接受存储的回调。
- `completedFeedingPhases` 是共享事实，卡牌读取它，不各自维护计数。
- `farm.animalMoved.newlyPlacedOnFarmyard` 统计新安置到实体农场区域的待安置动物。玩家自己的卡牌区域带 `farmPosition`，或其汇总容量标记了 `farmyardBacked`，都计入放置事实。`addFarmyardSpaceState(..., eventSink)` 把向实体田地增加的货物记为 `resource.moved`。卡牌逻辑田地仍是独立位置。

**事件与日志。**

- `events` 是公开的结构化规则事件流。后端规则写 `GameEvent`；mapper 派生文本日志、通知、高亮、动画、审计与 Replay。`log` 是缓存，不是规则来源，只有具名缓存边界写入（`appendImmediateEvents()`、`GameCore.flushEngineLog()`），由 `pnpm run check:direct-session-log` 强制。
- 每个公开 `GameEvent['type']` 都登记在 `shared/events/event-mapping-policy.ts`，按消费者标记为已映射、条件映射或刻意静默。新增事件类型时同时补 policy、mapper fixture 和文档。`eventsToLogEntries()` 不写通用兜底行。
- 结算事件以类型明确的 `SeasonalAdjustment` 单独记录季节事实，不写卡牌统计。`action.accumulated.resources` 保留净增量；受影响的事件另保留 `normalResources` 与实际、有符号的季节差值，包括最终为零的结算。原事件只生成一条含说明的日志；notification 和资源动画仍只使用净资源。见 [ADR 0034](../adr/0034-seasonal-adjustments-belong-to-settlement-events.md)。
- `buildLogPresentationPlan()` 是 Action Log 关系的唯一来源（`rows`、`consumedEvents`、`suppressedEvents`）；客户端不从名字、数量或卡牌 ID 推断关系。喂食转换行消费对应的兑换事实。围栏建造通过共用 `paymentId` 消费其实际付款，把建造数、付款及季节调整保留在同一行；不从相邻事实猜补缺失付款。
- `EventStore` 为每个新事件分配不透明的 `occurrenceId`，在快照、rebase、取消和投影中保持不变。派生日志行携带 `LogEntry.sourceEvent = { occurrenceId, rowIndex }`；缓存匹配使用它加日志 key，没有这些字段的旧记录保留按参数计数匹配。
- 购卡把 `PaymentInfo.publicPayment` 带入 `card.played.payment`，其 `paymentId` 与对应的 `resource.paid` 事件共享；免费打出携带显式空收据。
- 季节赠送在原有 `resource.moved` 或 `farm.stableBuilt` 结果及派生的 `ActionDetailParts` 上携带 `seasonalGrant: { season }`。实际数量取自所属事实；展示不从当前季节反推来源，也不把季节当成卡牌。
- 季节费用解释属于 `resource.paid.seasonalAdjustments` 及公开收据，有符号的实际成本变化随 `ActionDetailParts` 或原购买行传递（[ADR 0034](../adr/0034-seasonal-adjustments-belong-to-settlement-events.md)）。只有选中的成本候选为购买提供调整。mapper 和客户端保留最终支付为零的事实，不猜补旧历史归因，也不把季节写入卡牌统计。测试：`server/__tests__/{seasonal-fence-payment,seasonal-major-payment}-session.test.ts`、`client/components/board/__tests__/seasonal-payment-log.test.tsx`。
- `farm.animalBred.animals` 记录任何来源出生中成功安置的新生动物（[ADR 0034](../adr/0034-seasonal-adjustments-belong-to-settlement-events.md)）。结算这次出生的动物重排改写该事实，并重新生成它所拥有的日志行；没有新生动物被安置时不显示出生行。季节和卡牌出生保留一条带记录来源的结果行；收获出生保留汇总行。出生事件身份确定日志关联，在撤销、恢复及 Replay 中保持一致。测试：`server/__tests__/{through-the-seasons-spring,breeding-without-room-precheck}-session.test.ts`。
- `harvest.heated.seasonalWaiver` 在玩家的供暖结算事实中冻结季节、正常需求和实际豁免需求。豁免不增加支付或生病事实；正常需求为零时不声称存在季节收益。
- typed-flat 犁地通过 `farm.fieldPlowed.payment` 结算，不另产生 `resource.paid`。收据把实际资源与季节费用调整带入同一操作明细，与田地数量共同展示。测试：`server/__tests__/seasonal-plow-payment-session.test.ts`、`client/components/board/__tests__/seasonal-plow-log.test.tsx`。
- `publicEventArchive` 是只追加的 metadata：`publicEvents.committed` 与 `publicEvents.canceled` 包，写入前校验。规则和 listener 从不读取它。运行时 `publicEventCancellations` 只是恢复响应的 metadata，与归档一样按视角过滤和重映射；重连与 `getState` 从不重放它们。
- 只有 `visibility: 'public'` 的事件进入 `GameState.events`。`privateEvents` 是按视角同步私有提示和手牌 / 选秀变化的层，从不进入 Replay 或规则。

**种子与视角投影。** Game Seed 只在服务端可见（[ADR 0020](../adr/0020-game-seed-is-server-private-and-unguessable.md)）；`shared/utils/rng.ts` 负责宽种子与指定种子。`filterSerializedStateForPlayer` 接收 `visiblePlayerIds: readonly string[]`，空集合表示观众。只有集合内座位的手牌、声明为私有的卡牌状态、当前轮抽包、父母卡选择和私有抽牌候选可见。其他座位手牌中某张卡的事件和日志，在它离开该手牌前不发送；其余事件、归档包和取消记录的编号（`id`、`seq`）重新排列，如同未发送的事件从未提交过，因此不会因跳号暴露这张卡。同理，其他公开标识也不按事件计数：`useId` 按行动格使用次数计数。它对所有视角删除 `gameSeed`，并把每张未翻开的轮次卡返回为 `null`，包括 `roundActionOrder` 和安排在该卡上的货物的 `actionId`（卡牌效果可通过公开的 `action.revealed` 事件提前翻开）。实时同步、Bug Report 证据与 Replay 座位视角共用此投影。开发房间的 `dev-viewer` 同步保留轮次卡顺序，但仍删除种子；`debug` 是热座房间和开发房间未遮蔽读取用的完整状态。

**持久化形状。** `SerializedGameState` 是公开的网络与 Replay 表示，其 `engineStack` 永远为空。`PersistedSessionSnapshot` 保存权威 `state`、公开 `frame` 和服务端私有的 `sessionCursor`（引擎恢复数据、历史、暂定续行 metadata），后者从不发给任何视角。同步版本和连接不属于 `GameState`。

**Played Card Chronology。** 快照玩家通过 `playedCardChronology` 按展示顺序提供带类型的卡牌 key。序列化在应用 History Window 之前，从完整有效的 `card.played` 和 `card.swappedWithBoard` 历史提取当前在场牌最近一次入场。是否在场以当前已打出区为准；牌上状态变化与能力触发不改变顺序。实时各视角和 Replay Board 读取同一投影。权威 rehydration 移除该字段，撤销与恢复后从有效历史重新生成。开发或测试预置且没有入场事件的牌保留在未定时前缀中，该前缀不能证明时间顺序。父母卡保持独立区域。测试：`server/__tests__/played-card-chronology-session.test.ts`、`e2e-tests/played-card-chronology.spec.ts`。

测试：`shared/events/__tests__/{event-mapping-policy,log-mapper}.test.ts`、`shared/session/__tests__/{serialization-filter,serialization-visible-seats,serialization-archive-projection}.test.ts`、`server/__tests__/hand-card-state-privacy-session.test.ts`。

## PlayerState 按职责划分

- 身份：`id`、`name`、`color`
- 经济：`resources`、`familySize`、`workersAvailable`、`rooms`、`houseType`
- 农场：含多个 `CropStack[]` 的 `fields`、`roomTiles`、`stableTiles`、`fenceSegments`、`canals`、`fruitTrees`、`pastures`、Moor 的 `farmTerrain`（顶层 `kind` 与可选 `covered`）、`farmyardExtensions`、`farmyardSpaceStates`
- 动物：`houseAnimals`（按房间位置安置）、`stableAnimals`、`newbornCount`
- 已打出卡牌：`improvements`、`minorPlayed`、`occupationPlayed`
- 手牌：`minorHand`、`occupationHand`
- 持续效果：`majorEffects`、`activeModifiers`
- Supply token：`supplyTokensConsumed` 记录永久消耗的围栏或马厩组件；剩余上限由 helper 计算
- 卡牌局部状态：`cardStates`（[cardStates 中的局部状态](cards_zh.md#cardstates-中的局部状态)）
- 工人身份：`workers: Worker[]`，五个固定槽 `'1'..'5'`；`isActive` / `isNewborn` 描述永久家庭成员，可选 `supplyUse` 记录预留、待放置或临时放置的供应人物及其处置方式
- 食客：可选的 `guests: GuestRecord[]`，独立于工人槽位，首次授予前不存在，所以保留对局无需迁移（[轮转、额外回合与供应人物](session_zh.md#轮转额外回合与供应人物)）

`PlayerState.fields` 存放 Farmyard Field（底层作物堆在前）。面向卡牌的规则使用 Logical Field seam（[Card Field 与 Logical Field seam](cards_zh.md#card-field-与-logical-field-seam)）；只有几何与占用规则才请求 Farmyard Field。

## ClientCommand

```ts
type ClientCommand = (
  | { type: 'auth'; token }
  | { type: 'createRoom'; maxPlayers?, access?: RoomAccess, name?, customCardIds?, enableCommunityDeck?,
      enableParentCards?, draftParents?, enableThroughTheSeasons?,
      enableFarmersOfTheMoor?, enableMoorBalanceRules?, allowIncompleteFarmersOfTheMoorMinorDeal?,
      enableSnakeOpening?, draftMode?, draftPoolSize? }
  | { type: 'joinRoom'; roomId; intent?: 'join' | 'resume'; requestedPlayerIndex?; name? }
  | { type: 'dissolveRoom' }
  | { type: 'proposeGameEnd'; intent: 'end' | 'rematch' }
  | { type: 'respondGameEnd'; proposalId: string; agree: boolean }
  | { type: 'withdrawGameEnd'; proposalId: string }
  | { type: 'getGameEndProposal' }
  | { type: 'getState' }
  | { type: 'action'; spaceId }
  | { type: 'choice'; value; payload? }
  | { type: 'anytime'; actionId }
  | { type: 'commitSelection'; playerIndex; payload: {
      cancel?, positions?, cardIds?, resourceCounts?, resourceBatchExchange?,
      edges?, palisadeEdges?, fenceSources?, rooms?, stables?, specialStable?, tile?, crops?
    } }
  | { type: 'roundEnd' }
  | { type: 'undoStep' } | { type: 'undoAction' }
  | { type: 'newGame'; seed? } | { type: 'loadGame'; state }
  | { type: 'devSetResources' | 'devSetRound' | 'devDrawCard' | 'devPlayCard' | 'devCreatePasture'; ... }
  | { type: 'draftSubmit'; playerId; pick }
) & { requestId? }
```

- `newGame.seed` 只在开发房间生效，其他房间忽略它并抽取宽种子。`loadGame` 与 `dev*` 命令在开发房间之外被拒绝。
- 没有单独的 `reorg`、`feed`、`nextPlayer` 或 `confirmPlayerSwitch` 命令：所有等待形态都经 `choice` 提交，`payload` 由 `InteractionRequest.kind` 决定。
- `commitSelection` 只用于结构化的定向选择：`interactionSubmitChannel()`（`shared/session/interaction-command-policy.ts`）把 `farm-select`、`selection`（farm-position、occupation-hand）、`resource-quantity-select` 与 `resource-batch-exchange-select` 路由到它。职业手牌选择必须是声明上限内无重复的手牌子集，在任何效果或随机观察之前校验。farm-position 可使用服务端校验的 `validPositionGroups`；携带 `sourceCard` / `cardFieldSlot` / `groupKey` 的位置按组计数，由后端规范化。
- HTTP、Room WebSocket 与浏览器本地沙盒在进入 session 前用 `parseCommitSelectionPayload()`（`shared/contract/protocol/commit-selection.ts`）解析 payload；未知或格式错误的字段使命令以 `invalid payload` 被拒绝。围栏报价用 `parseFenceSelectionPayload()` 做相同的围栏字段校验，同样拒绝未知字段。测试：`shared/contract/__tests__/commit-selection.test.ts`、`server/connection/__tests__/fence-selection-quote.test.ts`。
- Game Variant 开关（`enableParentCards` / `draftParents`、`enableThroughTheSeasons`、`enableFarmersOfTheMoor` / `enableMoorBalanceRules`、`enableSnakeOpening`）是 Room 选项，跨 `newGame` 与重启保留；`draftParents: false` 时直接给每位玩家一组父母，不进入 `parent-selection`。Moor 与 balance 两项均为布尔 `true` 时才启用平衡规则，其余或缺省值规范化为 `false`。
- `RoomAccess` 默认公开，也可指定稳定账号 ID 的邀请名单。邀请只允许加入活动 Room，不分配座位，也不改变完赛 Replay 的公开权限。`RoomSummary.access` 只暴露模式，不暴露邀请名单。
- `customCardIds` 为已保存的配置保留，必须为空：对局只加载已合入的社区卡，由 `enableCommunityDeck` 发牌（ADR 0052）。

## ServerEvent 与 StateUpdateEnvelope

`StateUpdateEnvelope.connectedPlayerIndexes` 独立于持久游戏状态和 Replay 传输实时座位在线信息，完整快照及既有加入／断开事件更新它。连接状态不决定轮抽是否可选牌。轮抽提交除 Room 输入窗口身份外，还携带 `opportunityKey`。

`setPlayerColor { color }` 是需认证、记入命令账本的候场命令，不接受客户端指定座位。它只修改调用者颜色，持久化后才发布，不生成 Replay Step。

`setPlayerPreferences { playerIndex, preferences }` 在进行中的对局里修改一个座位的设置（[ADR 0055](../adr/0055-same-timing-sources-resolve-by-a-seat-setting.md)）。与 `commitSelection` 一样，只能指定连接所控制的座位。它是一个 Replay Step（`cause: 'preferences'`），但不进入撤销历史，撤销也不会把它改回去；HTTP 沙盒使用 `POST /api/game/preferences`。

`confirmPlayerColor` 无 payload，只有 `roomJoined` 与 `roomWaiting` 中 `colorConfirmationPlayerIndex` 指定的座位可用它启动已满员的普通 Room。服务端提交初始 Frame 与确认回执后才发布。先到的座位可在候场时继续选色，但不能替最后入场者确认。

候场事件携带权威玩家状态中的 `playerColors`；名单包含 `connected`，玩家断线后仍显示其保留座位和姓名。

```ts
type ServerEvent =
  | StateUpdateEnvelope
  | { type: 'error'; error; requestId? }
  | { type: 'authOk'; userId; username }
  | { type: 'roomCreated' | 'gameStarted'
      | 'playerJoined' | 'playerDisconnected' | 'roomDissolved'; ... }
  | { type: 'roomJoined'; roomId; playerIndex; status; players; maxPlayers; playerColors }
  | { type: 'roomWaiting'; roomId; players; maxPlayers; playerColors }

type StateUpdateEnvelope = {
  type: 'stateUpdate'
  roomId: string
  version: number
  sync: 'snapshot'
  cause: StateUpdateCause
  requestId?: string
  payload: GameSyncPayload
  emittedAt: number
}

type GameSyncPayload = {
  state: SerializedGameState
  interaction: ClientInteractionState
  privateEvents?: PrivateGameEvent[]
  waitingSeatIndexes?: number[]
  scores: PlayerScoreSummary[] | null
  pastureCapacities?: Record<string, Record<string, number>>
  historyLength: number
  hasActionStartSnapshot: boolean
  ok: boolean
  actionAvailability?: Record<string, boolean>
  cardAvailability?: Record<string, boolean>
  error?: string
  cardWarnings?: string[]
  customCardDefs?: CustomCardDef[]
}
```

- `history-reuse-v1` 仅用于已声明支持它的 WebSocket 连接。连续版本的同一房间、相同视角分支、三条投影流的累积哈希、长度、操作组、翻页游标与玩家姓名均匹配时，服务端可用 `sync: 'history-reference'` 发送 `baseVersion` 和 `branchId`，省去 `payload.historyWindow` 与状态中的 `log`、`events`、`publicEventArchive`。其余字段仍按本次视角生成。撤销、调试、单发快照与重连使用完整快照。客户端只使用同一连接上紧邻的上一版，先核对房间、版本和分支，再还原为 `sync: 'snapshot'` 交给订阅者。缺少匹配基线时断开重连，通过原有恢复流程取得完整快照和待处理命令回执。
- `stateUpdate`、`roomWaiting`、`gameStarted`、`playerJoined`、`playerDisconnected` 与 `roomDissolved` 是广播；`roomCreated`、`roomJoined`、`authOk` 与请求错误是单播。
- `error.code='room_capacity_reached'` 后使用 WebSocket close 1013，让客户端重新发现容量后再重试已过期或不可用的准入。
- 每个广播的状态、私有提示、`privateEvents`、行动格与卡牌可用性和事件撤销使用同一组可见座位。两种可用性都依赖当前玩家的手牌，因此只发给能看到该手牌的视角。提示的接收者在集合内时可见，其他视角收到 `private-prompt` 遮蔽。历史游标绑定到可见集合，与集合顺序无关。不带 `X-Viewer-Player` 的 HTTP 沙盒保留不过滤的开发流程；带上它时使用相同的视角过滤与座位守卫。
- 参与者的房间握手与 `RoomViewer` 分别携带 `controlledPlayerIndexes` 和 `visiblePlayerIds`；省略数组表示主座位。它们表达连接权限与私密展示，不是账号 ID 或规则状态。房间 envelope 只向拥有交互座位的连接授予命令与 anytime 能力；在线状态覆盖全部自有座位。
- `cardWarnings` 只出现在 HTTP 调试与沙盒 payload。HTTP 信封携带 `gameInstanceId`，加载状态后轮换；它既不是授权也不是模型输入。
- `waitingSeatIndexes` 是权威 Waiting Seat 投影，独立于视角和 Interaction Player。大厅 `MyActiveRoom` 暴露 `waiting_player_indexes`、`owned_player_indexes` 与 `hotseat`；归属标记和提醒匹配任一自有待行动座位，不授予命令权限。省略归属数组时回退到主座位。见 [session](session.md#unified-sessionresponse)。
- 私有 `outcomeRehearsalUpdate` 入口可以点明抽签前已知的必做行动。请求绑定行动座位、版本和入口或演练 ID。只有真实结算更新房间状态。重连时丢弃演练请求。见 [ADR 0059](../adr/0059-publish-known-candidate-random-after-outcome-rehearsal.md)。
- 托管写入携带 `commandContext`（scope、稳定命令 ID、Room ID、期望的已提交版本）；同时进行的选秀与父母选择共用一个 input-window ID。路由先解析持久回执再判断新鲜度，拒绝同一身份下内容不同的命令，并把结果随 Room transaction 持久化。回执只含结果标识与哈希，仅对其发起者可见。`requestId` 只关联一次交换。

## InteractionState：前端渲染权威

```ts
type InteractionState =
  | { stateId: 'idle';  allowedCommands; anytimeActions }
  | { stateId: 'wait';  allowedCommands; anytimeActions;
      playerIndex; spaceId?; promptKey?; promptParams?; sourceCard?;
      request: InteractionRequest; ...accessor compatibility fields }
  | { stateId: 'gameover'; allowedCommands; anytimeActions; winners?; scores? }
```

`InteractionRequest` 是以 `kind` 区分的和类型：

| kind | Payload 形状 |
|---|---|
| `choice` | `{ options: ActionChoiceOption[], multiSelect?: { valuePrefix, minSelections, maxSelections } }` |
| `farm-select` | `{ farmOwnerPlayerId?: string, farm: InteractionFarmSelection, options? }` 建房时，可达空格和行动明确规定的数量上限决定 `maxSelections`。服务端在提交时按所选格数校验费用。 |
| `selection` | `{ selection: { selectionType: 'farm-position'\|'occupation-hand', ... } }` |
| `animal-reorg` | `{ zones: InteractionAnimalReorgZone[] }` |
| `feed` | `{ remaining; foodUsed; feedQueue? }` |
| `confirm-next-player` | `{ nextPlayerIndex }` |
| `confirm-player-switch` | `{ fromPlayerIndex; toPlayerIndex }` |
| `card-draft` | `{ draft: DraftView }` |

前端按钮使用 `allowedCommands` 中的 `InteractionCommand`：

```text
takeAction | resolveChoice | commitSelection | takeAnytimeAction | undoStep | undoAction
```

- WebSocket `ClientCommand.type` 与 `InteractionCommand` 不一一对应；前端只按 `allowedCommands` 判断能做什么，在线命令规范化为 `choice`、`commitSelection`、`action` 等协议名。
- `shared/session/interaction-state-adapter.ts` 是服务端投影 seam。`GameCore.buildInteraction()` 传入当前状态、`EngineStack`、anytime、撤销与计分快照，以及一个 `projectPendingRequest(...)`；请求 payload 的构造都在它背后。`redactInteractionForViewer` 只消费已派生的 `InteractionState`。
- 每个新交互都显式暴露命令与选项，并由后端校验。改良选择值是裸 `cardId`；支付选项保留 `pay:*` 命名空间。不使用编码过的选择捷径，也不由前端裁定。
- 原生卡牌效果可实现 `CardEffect.projectInteractionRequest(state, player, request, actionId)`，这是限定于自身 pending 行动的纯查询。Session 以实际的 pending 所有者调用它，在展示、权威命令和单选推进之前刷新选项可用性与数量上限。它保留提示 metadata、已接受的决定、缓存的随机观察与进度，从不重跑执行、支付、抽牌或日志。
- `emit-choice` 的 `multiSelect` 提供独立候选，其值非空且不含逗号；客户端提交 `valuePrefix + values.join(',')`。通用校验在任何卡牌 hook 之前拒绝未知、禁用或重复的候选以及超出当前上下限的数量，结构化前缀准入也不能绕过它。`minSelections: 0` 允许空子集；多选总是需要显式确认。
- 关于接收者手牌中可见卡牌的私有选择可设置 `promptParams.cardId`；非接收者收到不含该 ID 的 `private-prompt`。遮蔽提示还会移除隐藏手牌的来源及其提示键；已公开打出卡牌的来源仍保留。前端从不读取 `cardStates`。

测试：`shared/engine/__tests__/pending-validation.test.ts`、`shared/session/__tests__/{interaction-state-adapter,interaction-command-policy}.test.ts`、`server/__tests__/rejected-pending-input.test.ts`。

## ActionChoiceOption 与预览

```ts
type ActionChoiceOption = {
  value: string
  labelKey: string
  labelParams?: Record<string, unknown>
  sourceCard?: string
  effectPreview?: ResourceExchangePreview | PaymentPreview | TextPreview
  descriptionPreview?: ActionDescription | ActionDescriptionGroup
}
```

Choice Preview 由共享的可执行规则计划派生（[ADR 0024](../adr/0024-choice-previews-use-shared-rule-plans.md)）；卡牌不加展示回调。

- `effectPreview` 的类型包括 `resourceExchange`、`payment`、`text`、`resourceMovement`、`futureSchedule`、`futureOffers`、`actionSpace`、`cardScore` 和 `fieldContents`，完整集合见 `shared/contract/types.ts` 中的 `ChoiceEffectPreview` union。它们由纯查询 `ActionDefinition.previewEffect` 产生。未来请求与执行共用 `normalizeFutureSchedule`（目标过滤、前缀、条件、费用、房间类型）。`seq(pay, gain[, bonus-vp])` 的预览自动聚合，手写的 pay 与 gain leaf 也一样。
- `descriptionPreview` 递归描述 flow（`ChoiceDescriptionPreview`）：顺序、互斥与可兼选择、并行顺序、可选性和执行者。`Engine.describe()` 读取可执行 flow 而不推进；`Engine.describeFlow()` 描述独立计划；不透明的原生行动提供纯 `ActionDefinition.flowFactory`，执行也调用它。基础描述不含玩家 modifier，并保留所有条件分支；延后的数量在到期前保留其公式。
- 改良和职业行动预览最多展开两个最终候选卡选项。超过两个时使用 `cardSelection` 简述，保留卡牌类型与限制。其 `types` 允许主要/小改良组合，或单独选择职业。真正的选卡和支付请求仍保留完整选项及预览；支付方案数不计入此阈值。`shared/actions/effects/{improvement,occupation}.ts` 的生产端共用 `helpers/card-choice.ts` 中的阈值，也适用于嵌套预览。职业候选不超过两个时，仍合并相同的支付预览。
- 可见选项文字来自 `descriptionPreview` 与 `effectPreview`；`choiceLabelKey` 只用于语义覆盖。`special-effect` 从 `params.kind` 提供语义描述，纯展示同步不出现在描述中。
- 只有一个子项的组显示为该子项，并保留组的可选性。阶段激活（`activate-card-effect`）以卡名命名，描述该卡 hook 返回的计划；预演在分离的副本上进行，与触发选择相同。
- 触发选择的选项只有来自卡牌的子项才带 `sourceCard`。不来自卡牌的子项（例如注入的兑换）无法开始时不出现。触发选项以动作命名（`接收`）时，客户端在前面加卡名。测试：`classic-round-start-trigger-session.test.ts`。
- 预览描述的是声明的效果，不保证未来条件成立。连续且相同的未来条目合并，其他条目按顺序分别显示。
- 当前交互选项使用 Interaction Player 与权威支付求解器，包括数量上限与替代支付来源。
- 农场格选择携带 `ActionChoiceOption.target`（执行者、逻辑田、位置、Card Field 槽）与 `targetCard`；客户端渲染这些事实并提交不透明的值。
- `collectScheduledEffectPreviews()` 把计划领取、offer、定时规则和义务投影为 `ScheduledEffectPreview`（轮次、阶段、来源、描述、重复次数）。分组只影响展示；按玩家过滤会去除隐藏来源与未翻开的行动身份；rehydrate 会剥离这些投影，它们在并入快照 Frame 前先经过 JSON 边界。

测试：`shared/actions/__tests__/future-schedule-preview.test.ts`、`server/__tests__/anytime-description-session.test.ts`、`server/__tests__/improvement-description-session.test.ts`、`server/__tests__/occupation-action-preview-session.test.ts`。

## LogEntry

`LogEntry { key, params, playerId? }` 携带 i18n key 与参数，按当前语言渲染。开局条目可带稳定的 `playerId`，座位显示名变化时按身份刷新。

没有名称、符合 `card_<CardId>_<action>` 约定的行动显示为该卡的效果，已记录的行也一样；卡牌由自己的行动触发时不再重复。公共事件提示用卡名和行动格名，不用 ID。测试：`ActionLog.test.tsx`、`card-action-id.test.ts`、`public-event-presentation.test.ts`。

放置与它收取的货物按人员落下的行动格命名，不用 `place-farmer` 等包装行动。卡牌通过 `spend-worker` 放人上牌时，日志从 `worker.useCompleted` 读取目标卡牌和玩家本轮的放人序号。把已经放置的工人移到牌上时，行动明细记录原行动格、目标卡牌和工人 ID，放人序号保持不变。卡牌将工人从行动格召回家中时，回家事件记录具体工人及其原行动格。回合结束时的统一回家仍按批次记录。以上记录沿用放人、行动明细和回家的日志键，旧房间固定的回放查看器也能将每次操作显示为一行。合成子流程（`__subflow:*`，例如访客回合）不追加 Session 行动明细行，其叶子按自身事件记录。测试：`log-mapper.test.ts`、`classic-guest-session.test.ts`。


## Beta 资格

`/api/auth/me` 返回最新的 `betaAccess` 和 `isAdmin` 账号状态。迁移 036 保存授予记录，管理员从 `ADMIN_USERS` 派生。资格不进入 GameState、Room 快照、Replay 或结果存档。main 将其用于预发布入口和管理员授予控件。[ADR 0042](../adr/0042-experimental-feature-availability.md) 保留早期 main 内开放及后续替代决策。

## 预发布身份

预发布本地会话仅使用不透明 host-only Cookie。交接重试要求 Cookie/会话回执匹配完整回调哈希，并复用原返回路径和绝对到期时间；其他会话 Cookie 不足以证明交接。格式错误返回 400 无效交接，已知失效返回 403 访问过期，无法确认时返回 503 访问暂停。Beta 变化通知只将资格标记为待重新确认，不证明已撤销，也不覆盖已确认的来源、会话或账号失效。`prerelease-runtime.ts` 将浏览器请求与 WebSocket 协议绑定到编译时应用 SHA 和当前页面固定的数据代次。外部主体不持有本地凭据。环境门禁先于参与者、旁观及归档细权限；公开 Viewer 程序不授予数据读取权。来源登录或资格失效只停止访问，不推进或移除对局。账号删除沿用既有删除/匿名化政策，本地清理完成后才确认回执。

`prerelease-identity.ts` 拥有 version-1 目标/代次/身份状态和绝对 30 秒、来源、七天期限。消费者匹配 owner 数据代次，grant 不用于正式登录。正式 HTTPS 配置有效时，已认证入口 GET 可省略 `Origin`；显式来源和交接 POST 必须匹配该正式来源。`prerelease-identity-lifecycle.ts` 拥有关闭/开放/退役代次及不可变 owner 回执；只有正式管理员可确认已验证的清除，旧 grant 不恢复。恢复审计以已知保留身份建立无登录权限的新关联；开放时复核当前删除事实和不足 30 秒的原生 view 清单证据。测试：`server/__tests__/{prerelease-authority,prerelease-retirement,auth-routes}.test.ts`。

## 客户端能力

`shared/contract/client-capabilities.ts` 负责解析能力声明。`getCommandScope.clientCapabilities` 为当前 WebSocket 声明支持；省略字段保留该 socket 声明，重连后的新 socket 重新声明。HTTP 每次请求发送 `X-Open-Agricola-Client-Capabilities`，CORS 预检允许该 header。普通请求可省略声明，也可使用空声明或未知 token；未知 token 不授予能力。`Broadcaster` 持有私有 socket WeakMap。声明不进入 GameState、Room 快照、Replay 或账号记录。

命令 scope 和持久 receipt 独立于能力声明。要求刷新时，transport 先结算未完成的持久 receipt，再停止重试；不撤销认证，也不重新执行已确认命令。测试：`experimental-feature-transport.test.ts`、`gameTransport-reconnect.test.ts` 和 `auth-routes.test.ts` 的 CORS 用例。部署重叠边界见 [HOW_TO_DEPLOY](../HOW_TO_DEPLOY.md#supported-browser-and-backend-overlap)。

私有 Replay 桥（`protocol/replay-bridge.ts`）仅允许 manifest、checkpoint Segment、准确 Anchor、本局图片和单帧 Evidence。上下文绑定临时 nonce、环境／目标、应用 SHA、数据代次、room、Viewer hash、schema 与模式，不携带登录或远程读取凭证。请求限制并发／字节数并使用单调 ID，取消与关闭会退役在途工作。`replay-viewer-build.ts` 统一解析不可变 manifest 及桥／schema 声明；旧公开 Build 仍有效，但不能用于 pre。测试：`replay-bridge.test.ts`、`publish-replay-viewer.test.ts`。

预发布 `team.ts` 定义Team/Multihand配置、座位分队和四种计分；`team-room.ts` 分离账号等待成员与规则座位。`teamRoomWaiting` 不含账号ID，host开局固定座位归属。等待期 `setTeam` 仅可移入有容量的队伍；只有房主能用 `swapMemberId` 明确交换两名Team成员。两人分组与命令receipt原子持久化，容量和账号归属不变。Multihand仍自动认领整队。共享可见集合不扩大命令权。测试：`team-network.test.ts`、`TeamWaitingRoom.test.tsx`。

`marketplace.ts` 定义有界物资转移及 `marketplace-select` 请求；每种物资固定一个赠与者、接收者和同种税费。它复用 `commitSelection`，receive事件分别记录赠与者和接收者。
