# shared/domain/ — 领域聚合层

[English](domain.md) | [中文](domain_zh.md)

> 本文件是中文翻译镜像；[domain.md](domain.md) 是唯一权威版本。

派生视图与不变量检查放在这里。`PlayerState` 保持纯 JSON。玩家版图与农场查询（“这里能否犁地、播种或建造？”）经 `PlayerBoard`；其他领域谓词留在各自的聚合中，例如 `animal-zones.ts` 的 `canAccommodateAnimalTotals()`、`scoring-reserve.ts` 的 `canAddScoringReserve()` 与 `space.ts` 的 `canSpaceAcceptWorker()`。领域代码由主客户端、沙盒与服务端共用。

```text
shared/domain/
├── player-board.ts          PlayerBoard 与 playerBoard 工厂
├── farmyard.ts             农场规则校验与 normalizePlayerFarm
├── farmyard-interaction.ts farm-select 与 farm-position 的交互 payload 投影
├── farmyard-usage-core.ts  规范的已用 / 未用农场格
├── pasture.ts              派生的牧场面积、马厩数与基础容量
├── animal-zones.ts         动物区容量与容纳
├── animal-reorg.ts         动物重整自动补位
├── animal-payment.ts       动物支付顺序
├── animals.ts              动物模型
├── scoring.ts              计分与 PlayerScoreSummary
├── scoring-reserve.ts      终局 Scoring Reserve 的读取、汇总与计分副本扣减
├── farm.ts, field.ts, space.ts, farmyard-space-states.ts
└── index.ts
```

**PlayerBoard。** `PlayerBoard(player, state)` 暴露 `farmyard`（`canPlow`、`canSow`、`canBuildFence`、`canBuildRoom`、`canBuildStable` 等校验与查询）、`farmInteraction`（派生 `farm-select` / `farm-position` payload）与 `animals`（区域容量与容纳）。前端的农场草稿只消费服务端 payload。

**农场。**

- `farm-operations.ts` 将建房、建厩、犁地、围栏、牧场、地形、扩展、格子状态及作物方案提交到权威玩家状态。校验器只准备投影，由共同操作实际写入，包含移除厩和围栏。`FARM_LAYOUT_KEYS` 定义结构快照与写入边界；格子状态与扩展放置 helper 也经该 owner 提交，扩展初始地形和新增坐标为同一次操作。独立的 `FarmOperationResult` 捕获成功坐标及修改前后布局；新增已用格只包含操作前已存在的坐标。结果归属原行动宿主。游戏操作通过该宿主的事件 sink 为新增已用坐标发出 `farm.spacesUsed`；建局和恢复不派发反应。牧场转换续行可通过 `replacesTerrain` 携带原地形变化；操作将被替换坐标纳入临时已用基准，地形连续转牧场不会产生虚假的新增已用事实。独立的后续操作只读取当时几何。移除田地和房间（`remove-fields`、`remove-rooms`）发出带被退还坐标的 `farm.tilesRemoved`；`room-construction.ts` 的 `commitRoomRemoval()` 同时更新房间数，并把养在被退还房间里的动物移到其余空房间。卡牌标在该格上的东西由卡牌订阅该事件后自行清除（`helpers/room-food-markers.ts`）。
- 建造回执固定建房时的材质，以及每座普通棚和来源卡持有特殊棚的在场序号。`stable-pieces.ts` 按当前位置保留普通棚棋子身份，返还后复用棋子；拆除不清除当前 Turn 的建造记录。`construction-events.ts` 读取当前宿主回执并显式过滤对象归属，不以外层行动事件或 Turn 起点布局净差替代。建造 listener 区分行动者和卡主，返回 flow、效果与次数限制均归卡主。围栏计数和新增圈地面积同样使用当前宿主修改前后回执。测试：`server/__tests__/construction-facts-session.test.ts`。
- 已用 / 未用格只从 `farmyard-usage-core.ts` 读取，包含扩展、地形、封锁格与派生的牧场格；`farmyard-usage.ts` 与 `farm.ts` 只是兼容 facade。卡牌从不手动数格子。房间、地形、田地、马厩与牧场格始终计为已用；`farmyardSpaceStates` 中的条目只有带 `blocksPlacement` 时才计入。
- 带 `pastureBorder` 的 `farmyardSpaceStates` 条目是天然边界：能成为牧场的格子在与它相邻的一侧不需要栅栏。`computeFencedRegions()` 把这一侧视为已围合，`getEnclosingEdges()` 列出仍需要栅栏的边；一次操作使这类格子完全围合时，`commitFarmOperation()` 立即加入牧场。含房间、田地、地形或封锁格的区域在这一侧仍需要栅栏。
- 农场计分消费者将规范使用查询与 `getFarmyardTilePositions()` 的真实几何结合。卡牌实现门禁拒绝在计分中局部重建占用集合，反例夹具保留旧实现；`server/__tests__/farmyard-scoring-cards-session.test.ts` 验证计分、扩展格邻接和恢复。
- 牧场持久化 `id`、格子与动物安置。`id` 按位置生成：围栏校验按区域顺序把牧场编号为 `pasture-1`、`pasture-2`……，所以新建或改动围栏可能让已有牧场重新编号。牧场长期不变的身份是它的格子。`getPastureSize()`、`getPastureStableCount()` 与 `getFencedStableCount()` 派生其余信息；`getPastureViews()` 返回独立视图；序列化的 `size` / `stables` 只用于展示，加载时剥离。
- 围栏校验只裁定本次选择新围出或改变形状的区域。此前已围合且格子不变的区域保持原身份：牧场仍是牧场；已围但不是牧场的格子（卡牌围住的地形，或之后放在其中的田）不再做占用检查，不计入新区域或新牧场的限制，校验也不会把它升级为牧场，升级由围住它的卡牌完成。
- 每根新增栅栏或木栅墙都须位于建后围区的边界上。`getPhysicalEnclosingEdges()` 包含与天然边界重合的边。玩家可以在这些边上建实体栅栏。隔栏必须完整分割围区。若行动限定位置，所有新边都须符合限制。
- 系统从需要实体栅栏的旧围区出发。`keepConnectedPositions()` 沿共边查找所有新增围区格。每个新增格都须可达。若没有此类旧围区，新增格须连成一组。`allowDisconnected` 只豁免共边要求。含封锁格或地形的原围区仍可供相邻扩建。见 [ADR 0074](../adr/0074-fence-boundaries-and-adjacency.md)。
- 拆栏后，旧牧场列表可能仍在。`pasture-layouts.ts` 根据剩余栅栏和天然边界确定旧围区。`withOnlyBorderFences()` 查找沿天然边界的补建方案。`withOneNewPasture()` 查找扩建和分割方案。`withSeveralNewPastures()` 分别枚举旧围区和新围土地上的隔栏数。每片区域按隔栏数保留牧场最少的分法。若动物容量、数量或面积限制能区分不同分法，`withAllPartitions()` 也会尝试其他分法。
- `canStartFencing` 查找一种合法且付得起的围法。木栅墙更贵，且各外缘位置的校验规则相同。因此只试允许的最少木栅墙数。同一 `kind` 的牧场净增数、新围牧场数和各价类边数相同。分割旧牧场只增加净增数。牧场附加费只计新围牧场。系统会跳过付不起的价格和牧场附加费。几何或容量校验失败只排除当前围法。见 `shared/domain/__tests__/pasture-layouts.test.ts` 和 `server/__tests__/fence-admission-session.test.ts`。
- 农场与行动格来源使用 source / type metadata：`FenceSegment.type/source`、`WorkerRef.synthetic`、`WorkerRef.guest`、`ActionSpace.blockedBy`、supply token helper、跨人数的行动格类别 helper、预留标记与附件。基础行动定义按 2–6 人过滤；5/6 人专属格单独建模。
- Farmers of the Moor 地形（[ADR 0007](../adr/0007-farmers-of-the-moor-variant-runtime.md)）是 `farmTerrain.kind` 的公开顶层，被覆盖的地形在 `covered`。`planTerrainOperation()` 无写入地验证整份有序选择；坐标、重复项、层、占用或相邻限制中任一非法项都会在选择状态变化前拒绝整批。selection leaf 与特殊行动都通过 `farm-operations.ts` 提交准备好的操作。`farm.terrainChanged` 记录可见层和覆盖层的前后变化及新生成的田；未来地形 token 复用 `futureMeeples` 条目。围起地形的相邻计算是纯 helper；一次性的相邻规则使用 `adjacencyPolicy` / `allowedTiles` / `fencePolicy`。只支持可见层与单层覆盖。整批拒绝、层身份、嵌套收据、恢复与撤销见 `server/__tests__/terrain-operation-session.test.ts`。
- Farmyard Extension 扩展共享几何；所有农场读取方都使用动态形状。
- Irrigation 水渠（[ADR 0073](../adr/0073-irrigation-variant-behind-a-switch.md)）是 `PlayerState.canals` 中的边 ID，由 `canals` 农场操作提交。水渠不是围栏，可以与围栏共用一条边。只有 `shared/domain/canals.ts` 回答一格有多少水（`countTileWater()`，含河流）、下一步可建哪些边、一次选择是否合法；未启用该扩展时没有 `canals`，计数恒为零。`countPastureWater()` 计算整块牧场的水量；`shared/domain/field-tiles.ts` 回答哪里可以加田、哪块田可以播种、田分成几组；服务端和客户端都查询它，因此卡牌的 `fieldTileRules` 处处生效。卡牌田和卡牌开放的非田格不需要水。播种任何作物时，田上按水边数放置 `Field.food`；`shared/domain/field.ts` 负责归还：每个田间阶段 1 份，最后一个作物离开时归还全部。每条会清空农场田的代码路径都调用 `takeFoodFromEmptiedField()`，并以 `resource.moved` 记录这些食物。测试：`shared/domain/__tests__/canals.test.ts`、`server/__tests__/irrigation-canals-session.test.ts`、`server/__tests__/irrigation-harvest-session.test.ts`。
- `shared/domain/canals.ts` 的 `countCanalsLeftInSupply(state)` 计算剩余水渠。全局 60 条减去已建数量和 `futureMeeples` 预留量。到期的 `build-canals` 用 `futureMeepleId` 匹配本人的当回合预留。建造时扣除这笔预留。准备阶段结束时退回未用的水渠。准入、预览与提交使用同一组选取限制。
- Irrigation 果树是 `PlayerState.fruitTrees`，由 `fruit-trees` 农场操作提交，所在格算已使用。`shared/domain/fruit-trees.ts` 计算种植、生长和砍伐。`reap` 和 `grow-fruit-trees` 都在 `resource.moved` 上标记 `yieldSource: 'fruitTree'`。事件同时保留来源卡。果树每个水边长 1 木材，最多 4，超过时产 1 水果；卡牌的 `fullTreeWood` 和 `harvestFruitPerFullTree` 可改变这两个数，是否长满只由 `isFullGrown()` 判断。`farmyard-geometry.ts` 的 `getNextConnectedPositions()` 与 `keepConnectedPositions()` 供所有要求相连的农场格选择使用。`shared/irrigation/tree-cutting.ts` 判断在取暖、喂养和终局计分前是否值得提供砍树。测试：`shared/domain/__tests__/fruit-trees.test.ts`、`server/__tests__/irrigation-fruit-session.test.ts`、`server/__tests__/irrigation-fruit-cards-session.test.ts`。
- `build-canals`、`plant-fruit-trees` 和 `grow-fruit-trees` 按单位付费。`shared/actions/helpers/unit-purchase.ts` 从 `actionContext.exactCost` 读取基础价格与上限，套用该行动的 `computeCosts` listener；有多种付款方式时，先让玩家选择，再改变农场。`plant-fruit-trees` 还接受 `treeLevel` 和 `allowedTiles`，`cut-fruit-trees` 接受 `max` 和 `allowedTiles`，`grow-fruit-trees` 接受 `levels`、`max`、`allowedTiles` 和 `growingOnly`；`autoResolveSingleSelection` 跳过没有选择余地的提示。
- `reroute-canals` 移走玩家选择的水渠，并提交 `reroute-canals` 农场操作。`actionContext.gainPerCanal` 按移走的段数给奖励，`max` 限制段数，`placeAgain` 要求在改变农场前选出同样多的新边。`validateCanalNetwork()` 只接受水渠全部连到河流、磨坊全部有水的结果。发出 `farm.canalsRerouted`。测试：`server/__tests__/irrigation-canal-rerouting-session.test.ts`。
- Irrigation 磨坊是 `PlayerState.mills`，由 `mill` 农场操作提交。`shared/cards/helpers/mill.ts` 把磨坊放到有水的可用空格。`shared/domain/mills.ts` 按水边数推导等级；浏览器引用它，因此它只读取。`pledged-improvement.ts` 的 `canImprovementLeave()` 禁止已放置的磨坊离场。测试：`server/__tests__/irrigation-mills-session.test.ts`。

**动物。**

- 每个真实房间拥有容量为一的 Room Animal Holder 身份（`house:<positionKey>`）；`PlayerState.houseAnimals` 是唯一可写的房间安置（[ADR 0026](../adr/0026-each-room-is-an-animal-holder.md)）。普通宠物只能安置在房屋最左列最下方的房间，卡牌可开放更多房间。恢复与建房会把已有普通宠物自动移到当前合法房间，动物总量不变，也不记录为新安置。`shared/domain/room-construction.ts` 在触发建房后续规则前提交房间与普通宠物位置；Session 恢复也使用同一位置校正。`roomAnimalZones` 是加载时剥离的展示投影。在一个占用组内，`occupiedZoneLimit` 限制被占用的 holder 数，`groupAnimalLimit` 限制整组动物总数；房间与卡牌区域都经过纯查询 `shared/contract/animal-zone-occupancy.ts`。
- 无围栏马厩按农场位置保存 `{ animalType, animalCount }`（[ADR 0029](../adr/0029-loose-stables-retain-animal-species-and-count.md)）；空马厩没有条目，但仍在 `stableTiles` 中。动物数量规则累加数量；占用格、存在性与不同物种规则保持各自语义。
- 牧场只有一种动物时保存 `{ animalType, animalCount }`，多种动物共处时才增加 `animalCounts`；按种类读写只经过 `getPastureAnimalCounts()` / `withPastureAnimalCounts()` / `setPastureAnimalCounts()`（[ADR 0056](../adr/0056-pastures-retain-counts-per-species.md)）。来源用 `allowedAnimalType: null` 允许牧场区混养；`maxAnimalTypes` 限制任意区的种类数，归一化、容纳搜索、预填和重新安置都会执行。围栏校验保留格子未变牧场的分配，除非全部重新填充能容纳更多动物；它从不改变动物总数，放不下的动物留待重新安置（[ADR 0057](../adr/0057-fencing-never-removes-animals.md)）。待安置动物检查只计各区合法能留下的动物，所以失去混养资格时保留总数并提示重新安置。
- `countAnimalOccupiedFarmyardSpaces()` 保留牧场按格数和动物数较小值计占用的规则，并对本人真实农场范围内有动物的房间、未围畜栏与卡牌区域坐标去重。无农场坐标的纯卡牌区域不算农场格。查询只读取现有区域和安置，不改变安置或容量；覆盖见 `server/__tests__/farmyard-animal-scoring-session.test.ts`。
- 每个“能否容纳”的问题都使用 `canAccommodateAnimalTotals()` 或 `canAccommodateAllAnimals()`，它们搜索合法的最终安置（允许之后的系统 `reorganize`），并遵守 `occupiedZoneLimit`、`groupAnimalLimit` 与必空组（`requiredEmptyZoneGroupIds`：每组至少一个被标记区域为空）。卡牌从不在局部测试单个区域。会永久降低 holder 容量的候选按支付后的容量过滤。
- `onComputeAnimalZones(player, zones, state)` 添加区域；`computePastureCapacityModifiers(player, state)` 按打出顺序先返回替换再返回叠加 modifier；`onComputeSharedAnimalZones()` 贡献 Hosted Card Animal Zone，存于卡牌 owner 的 `animalCountsByZone`，但按 `animalOwnerPlayerId`（繁殖时按 `breedingOwnerPlayerId`）结算。每个 holder 写入方都持久化 `cardId`、`ownerPlayerId` 与 `animalOwnerPlayerId`；改写与跨玩家扣减只触及当前 Animal Owner 的条目。`computeAnimalZones` 为缺少 `cardId` 的卡牌区域补上它。固定物种用 `allowedAnimalType`；`animalType` 只表示当前占用。
- 区域的 `capacity` 是任何允许的物种都能用的位置数。`reservedCapacity` 是给指定物种的额外位置，该物种先有一只占用普通位置后才可用。读取只经过 `shared/contract/animal-zone-capacity.ts`：再放一只用 `zoneRoomFor()`，按当前动物计算的最大数量用 `getCurrentAnimalZoneCapacity()`。客户端的整理草稿使用同一组函数。
- 由农场位置承载的区域声明 `farmPosition`、`countsFarmyardSpaceAsUnused` 与 `displaySource: 'farm-position'`；客户端只在该位置渲染服务端提供的区域。
- `buildFarmyardCardAnimalZone()` 构造容量全部来自所有者农场实体格的卡牌区域。绑定单格时传入 `farmPosition`。汇总区域用运行时标记 `farmyardBacked` 记录放置事实，沿用汇总区域的 ID、存储和展示。
- `isHouseAnimalZone()` / `countHouseAnimals()` 包含标记了 `houseAnimalZone` 的区域；`blocksHouseAnimalZones` 会移除它们。
- 动物统计与消耗（`getAssignedAnimalsByType()`、`subtractAnimalsFromBoard()`）同时读写旧 holder 字段与 `animalCountsByZone`。支付顺序在 `animal-payment.ts`：先卡牌局部的 `consumeAnimalPayment()`，再农场与 holder，最后是标记 `capacityCounterKey` / `capacityLossOnPayment` 的计数型 holder。`animalPaymentPreference.prefer` 指定的具体卡牌计数器最先扣，并关闭计数型 holder 的回退。系统移除通过 `onAnimalRemoved()` 通知卡牌。
- 动物整理在修改前校验身份、物种、数量、混放、容量、库存、互斥上限与必空组；非法输入返回可恢复的 `log.reorganizeFail` 且不改变任何东西。省略的区域为空；少分配表示主动弃养。进入整理时，从停用或缩小的卡牌存储中移出的动物回到待安置状态，总数不减少。
- 动物重整自动补位（`prefillAnimalZones()`）固定合法的现有占用，尽量补入待安置动物，确认前不写入安置；`actionContext.prefill=false` 可关闭。
- 仅限农场动物的兑换（`CardExchange.fromFarmyard` / `Trade.fromFarmyard`）在兑换与有序喂食路径中都只能用当前已安置的动物支付；feed 请求发布已安置余额，同批喂食中刚获得的动物仍算未安置。
- 只有启用 Farmers of the Moor 时 `animalKeysForState()` 才加入马。繁殖与计分调整使用 `computeBreedableAnimalCount()` 与 `computeAnimalScoreAdjustment()`。寄养区只把有繁殖资格的实体动物计给繁殖方。资格按总数记录时，优先把可繁殖的动物分配给寄养格。虚拟亲本仍归原主。
- 特殊马厩使用卡牌效果三件套 `getSpecialStablePositions`、`applySpecialStable` 与 `getBuiltSpecialStables`；核心马厩代码不导入任何卡牌。只有 `actionContext.specialStable === true`（农场扩建的建马厩 leaf）时才通过协议字段 `specialStablePositions` 提供它们。已建成的特殊马厩投影到 `SerializedPlayerState.specialStables`（rehydrate 时剥离）；没有卡牌接受的位置会让整批提交被可恢复地拒绝。

**计分。**


保留分数来源身份的计分规则见 [ADR 0035](../adr/0035-score-rules-preserve-source-identity.md)。

- 田地基础分只统计 Farmyard Field。谷物和蔬菜分统计库存，以及 `getLogicalFields()` 返回的每个槽、每层作物的实际数量，包含已打出的 Card Field 和卡牌声明为田地的农场格。计分查询不移除作物。
- `cardBonusVp` 展示按 `cardId` / `cardType` 归因的卡牌非印刷分及独立的 `marker` 条目；印刷分留在 `cards`。标记保留自己的 ID、来源、标签和持有者。`score-rules.ts` 的通常负分查询忽略标记，同时保留正分类合计中的真实负分贡献。每个奖励来源只进入该类别一次：通用计分已读取 `cardStates[cardId].counters.bonusVp`，因此把分数存进该计数器的卡牌不能再从 `computeBonusScore` 返回它们。`bonus-vp` leaf（`params.amount`，默认 1）和兑换的 `sideEffect: { type: 'bonusVp' }` 都写入这个计数器。旧的 `cardsBonus` / `cardStateBonusVp` / `cardBonus` 形状已删除。
- `CardRuleContributions.farmerScoreAdjustment` 是有符号的有限整数修正，由消费者向零取整；它在奖励与负分查询前改变有效人物分，不产生独立卡牌惩罚。`CardRuleContributions.scoringAnimals` 在奖励与终局后置查询前将非负动物数计入有效动物类别分。覆盖：`server/__tests__/source-aware-scoring-session.test.ts`。
- `CardRuleContributions.negativeScoreCategories` 列出拥有者仍会得负分的计分类别；多张卡的列表取交集。`computeScores()` 把其余负分条目提到 0、删去负的 `cardBonusVp` 条目，在奖励处理前和合计前各做一次，并跳过给该玩家的负的终局后置共享分。所以负分查询、类别比较和翻倍读到的都是免除后的分数。覆盖：`shared/domain/__tests__/scoring-negative-exemption.test.ts`。
- `CardRuleContributions.heldAnimals` 表示卡牌保存在农场与库存之外的动物。计分以外的规则都看不到它们；`computeScores()` 在一个视图上计分，视图把它们并入拥有者的库存与该卡的动物存储，因此类别、奖励、带成本奖励与终局后置共享计分都计入它们，且不写回状态（`CWM057_AnimalNursery`）。覆盖：`shared/domain/__tests__/scoring-held-animals.test.ts`。
- `CardRuleContributions.heldCrops` 表示卡牌保存、仍算作拥有者作物的谷物或蔬菜。它们从不进入库存，所以支付、喂食和针对库存的条件都看不到它们。`getHeldCropCount()` 把它们计入谷物和蔬菜类别；在库存之外统计玩家作物的卡也读取它。覆盖：`shared/domain/__tests__/scoring-held-crops.test.ts`。
- `CardRuleContributions.workshopScoringMaterials` 为木工坊、陶工坊和编篮工坊提供同一份材料余额，包括六人局副本。这三座工坊通过 `workshopBonusLevels()` 给可用这些材料的计分档位标记 `useWorkshopMaterials`。求解每个计分组合时，先扣牌上材料再扣玩家库存，牌上材料只用一次。其他奖励和普通支付沿用原有可用资源。
- 田上的作物栈只能是 `FIELD_CROPS`（`shared/contract/field-crops.ts`）中的物品。普通农场田接受麦和菜，以及每个 `CardRuleContributions.farmyardFieldCrops` 条目；播种准入与校验通过 `getOrdinaryFieldCrops()` 读取。这些物品按 `BASE_SOW_AMOUNT` 播种、与其他作物栈一样收割，行动的 `cropType` 仍会过滤它们。门禁：`pnpm run check:field-crop-literals` 拒绝 Card Source 以外手写的作物清单。覆盖：`server/__tests__/classic-wm-reed-nursery-session.test.ts`。
- Scoring Reserve 是终局计分预留，不是支付，通过 `special-effect` 的 `record-scoring-reserve-bonus` 记录。`computeScores()` 在有费用奖励求解之前从计分副本中扣除每个已选预留，基于资源的大改良计分读取该副本，组合付不起时整组失效。

**大改良供应**（[ADR 0006](../adr/0006-stack-aware-major-improvement-supply.md)、[ADR 0016](../adr/0016-separate-supply-family-from-improvement-identity.md)）：变体模板生成真实卡牌 ID 的供应堆；版图只暴露每堆顶部。购买、归还与交换走供应 helper，生产读取使用供应查询 helper。升级身份使用 `*Identity` metadata，从不使用供应堆的 `familyId`。复制卡保留各自的具体 ID 作为来源与归因。底行规则使用 `isBottomRowMajorImprovement()` / `getAvailableBottomRowMajorImprovementIds()`。

## 改良购买授权

卡牌 ID 标识实体牌。一次小改良行动可以收到同一张供应牌的两种授权。雄心壮志授权按大改良购入，引火柴授权把同一张火炉或壁炉按小改良购入。仅按卡牌 ID 去重会丢掉一条途径。改良行动按实体牌、购买来源和购入牌种去重，用购入牌种生成选项说明，并在校验玩家选择时重新计算授权。未指定购入牌种的授权沿用购买来源的默认牌种。常规大改良行动走普通大改良购买途径。

购买来源决定费用计算、从供应或手牌取出实体牌及归还流程。购入牌种决定支付监听器收到的上下文、`card.played` 事件、建造统计和持有牌种。供应牌存放在 `player.improvements`。购入牌种与印刷牌种不同时，`improvementTypeOverrides` 记录购入牌种，供卡牌规则、计分和已建牌顺序投影读取。归还、交换或移除牌时清理该记录。旧存档兼容原有选项值，恢复待付款时也能读取旧格式的提交数据。

测试：`shared/domain/__tests__/`、`shared/actions/__tests__/animals.test.ts`、`shared/actions/effects/__tests__/reorganize-engine.test.ts`。


## 行动格使用事实

`domain/action-space-use.ts` 在实际接受目标后、反应前记录 `actionSpace.useStarted`，冻结用格身份、累积属性、工作阶段资格和人员凭据。before 与完成上下文共用该身份。历史查询合并已提交与当前 transaction 的事实，按身份去重并停在触发条目，嵌套用格不会改变原用格序号。查询与只放人不执行目标的效果不登记；blocked 用格在撤销前仍是已接受事实。

同一人使用关联的第二格时，`actionSpace.useStarted` 保留首次放人的回执并标记 `newPlacement: false`。第二格执行准入、用格前反应和完整行动。`findActionSpaceByWorker` 返回人实际站立的格，移走该人时一并清除其关联占用和阻挡。

`work.ended` 在 `onBeforeReturnHome` 完成后、归家位置快照及临时人员归还前关闭工作阶段资格。工作末尾和回家前的用格仍符合资格，即使显示的 `roundPhase` 已是 `returning-home`；之后的归家用格不符合。该事实不改变阶段 hook 顺序。覆盖：`server/__tests__/action-space-use-history-session.test.ts`。

