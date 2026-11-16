# shared/actions/ — 行动定义

[English](actions.md) | [中文](actions_zh.md)

> 本文件是中文翻译镜像；[actions.md](actions.md) 是唯一权威版本。

本 module 负责行动定义、effect 与内部行动、农场类提交和 anytime 窗口策略。支付管线见 [payment](payment_zh.md)，hook 注册表、Stage Dispatch 与 listener 纯度见 [hooks](hooks_zh.md)。单卡规则留在卡牌文件里，只通过下面的 seam 接入本 module。

## 目录

```text
shared/actions/
├── index.ts               actionDefinitionLookup Map；自动发现基础行动与内部行动
├── flow.ts                ActionFlow：leaf、seq、parallel、xor、or 及可选 metadata
├── hooks.ts               Hook 注册与分发
├── hook-matrix.ts         buildHookMatrix() 优化矩阵
├── internal-actions.ts    mark-card-trigger 等内部引擎行动
├── effects/               基础行动，每个行动一个文件
│   └── internal/          内部 effect
├── factories/             行动工厂
├── helpers/               支付、动物、农场共享 helper
├── payment/               PaymentSolver 与执行器
└── __tests__/
```

## `ActionDefinition`

```ts
type ActionDefinition = {
  id: string
  nameKey: string
  descriptionKey?: string
  rulesKey?: string
  roundAvailable?: number
  gainPerRound?: Partial<Resource>
  canBeExecutedByPlayer?(state, player): boolean
  canBeOfferedByPlayer?(state, player): boolean
  originalActionCondition?(context): boolean
  isAlreadySatisfied?(context): boolean
  costPreview?(...): CostPreview
  isDoable?(...): boolean
  isAutomatic?(...): boolean
  execute(state, player, params?): ActionExecutionResult
  resolveChoice?(state, player, value, payload?): ActionExecutionResult
  emitLeafActionDetail?: boolean
  flow?: ActionFlow
  flowFactory?(planningContext): ActionFlow
  getBaseChoiceOptions?(...): ActionChoiceOption[]
  choicePromptKey?: PromptKey
  noChoiceLogKey?: string
}
```

- `descriptionKey` 是印刷行动文字；`rulesKey` 是独立的本地化补充裁定，不影响合法性与执行。
- Hook 不属于 `ActionDefinition`。通用变体规则注册到当前 Core 的 `ActionHookRegistry`；卡牌反应用 Card Listener。
- `getBaseChoiceOptions` 是 opt-in 的选择管线：基础选项、注入 `computeChoiceCandidates`、按 `value` 去重、收窄到预设的 `params.selectedOption`、按 `costPreview.canExecute` 过滤。零候选失败，一个直接结算，两个及以上弹选择。它与 `execute() → choice → computeArgs.extraOptions` 路径互斥。
- `flowFactory` 是纯数据计划，执行与描述共用。
- `canBeOfferedByPlayer` 在显式可选 offer 中区分非支付资格与支付能力：有资格但付不起时选项仍可见、Accept 禁用；资格本身不授权执行。
- `originalActionCondition` 与 `isAlreadySatisfied` 见 [公开 ActionNode 执行顺序](hooks_zh.md#公开-actionnode-执行顺序)与[当前步骤准入与 blocked 恢复](hooks_zh.md#当前步骤准入与-blocked-恢复)。

测试：`shared/engine/__tests__/engine-choice-candidates.test.ts`、`shared/actions/effects/__tests__/improvement-offer.test.ts`。

## Effect 与内部行动

- `shared/actions/index.ts` 只导入顶层基础 effect 和 `effects/internal/` 来构造 `actionDefinitionLookup`。`scripts/check-effects-file-list.ts` 是顶层 effect 文件的唯一白名单，`shared/actions/effects/__tests__/architecture-guard.test.ts` 复用它。
- 每个行动一个文件。effect 文件不堆叠多卡逻辑：宿主行动子步骤用 `internalChildren`，内部 effect 放 `effects/internal/`，纯 helper 放 `shared/actions/helpers/`。
- 建房草稿按地块可达范围选格。方案违反守卫时，`rejectedCommandKeys` 只禁止重复提交该方案，保留地块供其他方案使用。判断是否自动回退时，只有玩家无法撤销、所有与现有房屋相邻的单间方案都已被拒、且允许选至少两间，才检查能否支付连建费用。
- 发布新信息前，若宿主的前置链已经要求同一玩家执行固定金额的 `pay`，`applyFixedPaymentToProbe` 通过支付求解器在引擎副本上先扣掉这笔费用。实际付款仍按原顺序结算一次。有费用类型或可选支付方案的费用沿用各自的选择规则。见 [ADR 0015](../adr/0015-provisional-cross-player-continuation-resolution.md)。
- listener 需要的状态修改若没有现成 leaf，就新增可复用的内部行动，不在 handler 里直接改（[Listener 纯度](hooks_zh.md#listener-纯度)）。
- **卡牌私有行动。** 卡需要的状态修改若没有标准 leaf 能表达，就用 `registerAdHocAction()`（`helpers/ad-hoc-action-registry.ts`）注册自己的 `ActionDefinition`，并返回带该 id 的 leaf。id 以 `card_` 开头并带上卡牌 ID；前缀不对或 id 重复都会抛错。`getActionDefinition()` 在内置查找之后回退到这个注册表，每个 `GameCore` 也会把所有卡牌私有行动注册进自己的 `ActionRegistry`。行动体和任何 leaf 一样运行在实时状态上：写卡自己的状态、通过农场操作修改农场、调整人或占位、发起一个请求，或返回由标准 leaf 组成的 flow。资源进出玩家供应和行动格仍然走下面的标准 leaf，因为资源 listener 和统计订阅的是它们。第二张卡需要同样的修改时，把它提升为 `effects/internal/` 下的内部行动（[cards](cards_zh.md#命名能力与边界)）。

通用内部行动及其契约：

| 行动 | 契约 |
|---|---|
| `collect` | 从 `actionContext.targetSpaceId` 指定的格子取物，省略时取当前行动格。省略取量参数时收取整堆，也可在同一上下文中任选一种模式。用 `resource` 和 `amount` 定量收取一种货物，用 `resources` 分别指定各类货物的数量，用 `resourceTypes` 收取所列种类的全部货物。准入、实时预览、`collectTakeAmount()` 和执行检查同一来源及库存。指定数量必须是正整数。目标无效、模式冲突或库存不足时，整笔转移失败。例外：本次用格开始后，格上最后的货物已被移走时，使用者对该格的整堆收取照常执行，但拿不到货物。空的累积格在放人时拒绝，不在用格途中拒绝。一笔 `resource.moved` 记录实际来源、货物和领取者。单独取物不会放人或触发用格效果。卡牌提供的累积格声明 `gainPerRound`，货物存于 `ActionSpace.resources`。 |
| `build-canals` | 建造玩家选择的 Irrigation 水渠。`actionContext.exactCost` 给出每段价格与上限；手头木材和全体共用的 60 段供应会降低上限。发出 `farm.canalsBuilt`，其 `paymentId` 把它与付款对应起来。 |
| `plant-fruit-trees`、`cut-fruit-trees`、`press-fruit` | Irrigation：每棵付 1 水果种植相连的果树；随时整棵砍下并取得其木材；用带烹饪符号的发展卡把水果换成苹果酒。果树在 `reap` 中生长。 |
| 用苹果酒执行的 `place-farmer` | Irrigation：`with-cider:<space>` 支付 1 苹果酒，加入恰有 1 人的已占行动格；格上每名玩家抽 1 张次要发展卡，整堆 `collect` 另从供应区加上印刷数量的货物（[ADR 0073](../adr/0073-irrigation-variant-behind-a-switch.md)）。 |
| `breed` | 每种满足条件的动物都产出其 Litter（一窝新生动物；启用 Irrigation 时按有水的牧场累加，见 [ADR 0073](../adr/0073-irrigation-variant-behind-a-switch.md)）；繁殖不做空间检查，由随后的动物重排决定安置哪些新生动物。季节和卡牌繁殖同样使用此行动：`nonHarvestBirths` 保存其一窝新生动物，直到随后的重排按收获的同一方式结算；在此之前，与收获繁殖阶段一致，动物换食物不能使该物种低于已记录的亲本数加幼畜数（[ADR 0069](../adr/0069-cook-surplus-animals-in-any-reorganization.md)）。预览列出每种动物的新生数量。亲本资格成立后，`CardEffect.computeBreedOffspringCount()` 按已打出卡牌顺序从默认 1 只幼崽开始查询。运行时上下文包含已计入寄宿动物繁殖归属与卡牌修正的 `breedableCount`。有限结果向下取整且不低于零；`undefined` 保持当前数量。可用性和执行共用此查询；资源、出生记录、摘要与事件均使用所得数量。每次未结算的出生是每名玩家一条记录（`harvestBirths` 或 `nonHarvestBirths`）：按物种记玩家自己的亲本数和幼畜数，以及不在农场上的幼畜数。卡牌增加的种畜和寄宿的他人动物会减少亲本数，不参与繁殖的动物不算亲本。记录只因明确的原因改变：非烹饪的支付先扣其他动物、再扣亲本；幼畜移到卡牌上仍算这一窝并视为已安置，但不再计入农场数量；重排保留能与亲本一起安置的幼畜，其余移除。烹饪和之后获得的动物都不改变记录，所以安置期间获得的动物既不是亲本也不是幼畜。烹饪保护数和已安置幼畜数都读这条记录。`restoreSessionState` 会转换旧的安置下限格式（[ADR 0069](../adr/0069-cook-surplus-animals-in-any-reorganization.md)）。覆盖：`shared/actions/effects/__tests__/breed.test.ts`、`server/__tests__/harvest-breed-placement-session.test.ts`、`server/__tests__/breeding-without-room-precheck-session.test.ts`。 |
| `gain` | 结算前先确定接收者。付款方出资的 gain 先校验完整转账再移动资源，事件保留付款方来源。显式资源参数与行动格配置的基础收益分开识别。具名 gain 工厂直接执行时也交给标准 leaf，显式携带固定收益并保留卡牌归因，不从外围行动格猜测收益或来源。 版图行动从供应区发放货物时，`params.sourceActionId` 让事件保留具体行动。即使行动由卡牌授予，收益仍计入版图。 |
| `return-to-space` | 把货物从玩家供应区返还到 `actionContext.targetSpaceId` 指定的格；支付与移动事件使用同一目标。动物返还使用 `applyAnimalPayment()`，保持库存与动物区数量一致。返还是单独的移动，不减少原始取得回执、按该回执判断的阈值或取得统计。部分拿取只计实际拿走的货物；取得后返还保留两笔移动。 |
| `place-farmer-on-space` | 在固定目标上额外放一名工人，通常随后展开目标 flow；`params.executeTarget: false` 只放工人、不展开目标。`allowOccupied` 只放宽占用，不绕过封锁、轮次开放、可执行性或工人供应。准入使用 `shared/actions/helpers/placement-availability.ts` 的 `canPlaceWorkerOnSpace`，与普通放置是同一份检查清单；放哪个人由 `selectWorkerForMoorAction` 决定，所以 Farmers of the Moor 的病人留在家中。自行放人的卡牌也用同一个函数检查准入。卡牌不在 handler 里写 `ActionSpace.takenBy`。 |
| 放人进入的行动格使用 | 经 `place-farmer`（含 `viaCardJump`）、`place-farmer-on-space` 或 `move-farmer-to-space` 进入行动格时执行的就是该格的行动：放置准入和行动格使用都带 `trueAction: true`（`personSpaceUseContext`）。放人叶子上的 `trueAction: false` 只针对放置本身。测试：`server/__tests__/card-placement-space-action-session.test.ts`。 |
| 普通放人（`takeAction`） | 入口检查 `canEnterSpace`，与可用性投影和卡牌派人一致：轮次行动格在其 `roundActionOrder` 位次对应的轮次开放；不在该顺序里的格在 `roundAvailable` 轮开放。只有独占使用的拥有者可以提前进入。测试：`server/__tests__/take-action-reveal-gate-session.test.ts`。 |
| 无人物使用与固定目标跳转 | 卡牌可不放置、不消耗人物而执行完整行动格 flow（`place-farmer.actionContext.viaCardJump`），或把绑定工人跳转到固定目标（`jumpLeaf`）。查询与执行绑定同一工人；费用、否决、联动封锁和防递归仍生效。不放人物的使用只能指向玩家能进入的格：本轮已开放或由该玩家独占，且未被联动格封锁；是否被占用不影响。测试：`server/__tests__/workerless-space-use-session.test.ts`。 |
| 授予的规则行动 | 卡牌授予规则行动时直接调用该行动；授予某行动不展开平时提供它的整个行动格。 |
| `pass-minor-card-to-left` | 把已打出的小改良移入左侧玩家手牌，清除其卡牌状态，发出公开 `card.passed` 与私有手牌变更。后续触发读取 `card.passed`。 |
| `individual-food-cost` | 职业的强制个人食物费用，独立于职业费用和 PaymentSolver：支付现有食物，缺口用乞讨补；缺粮时需显式确认；预览与结算读取实时库存。 |
| `store-on-card` | 默认只增加卡牌计数。指定 `fromPlayerSupply: true` 时，先检查全部数量和库存。预览和唯一一条 `resource.moved` 事件都标明玩家和目标卡。存入操作会扣减库存，须与其他反应一起排序。 |
| `take-from-card` | 先扣来源卡 counter，再把入账交给一个 `receive` 子节点，因此 Receive reaction 能观察从卡上移出的货物，Gain reaction 观察不到。 |
| `pop-card-stack` / `claim-farmyard-goods-tokens` / `claim-field-goods-tokens` | 移除卡上栈顶或可领取的农场货物标记，把真实货物交给一个 `receive` 子节点入账。农场格标记按来源领取，可选附带已提交坐标；非货物栈项只改变栈。 |
| `special-effect` | listener 返回 leaf 的通用修改分发器：counter、flag、infobox、卡堆、supply token 与农场格状态。它从不向供应区入账货物。`countCardUse: false` 标记不应计为卡牌使用的整理操作。`set-extra-data` 的 `silent: true` 不产生事件：可能换手的手牌用它保存计数，因为换手后，这些事件会向第三方玩家暴露卡名。 |
| `receive` | 已有货物进入供应区的唯一入账方式（[ADR 0030](../adr/0030-existing-goods-enter-supply-through-receive.md)）。它在一次 transaction 中为一名玩家结算到期的未来货物（见 [阶段 hook](hooks_zh.md#阶段-hook)），也为来源动作已从卡上（`params.fromCard`）或农场（`params.fromFarm`）移除的货物入账。`gain` 只表示从公共供应区获得新货物。 |
| `activate-card` / `activate-card-effect` / `activate-extra-turn` | listener、阶段效果和额外回合 provider 的激活 leaf，见 [阶段 hook](hooks_zh.md#阶段-hook)与[Listener 纯度](hooks_zh.md#listener-纯度)。 |
| `guest` | 原生 flow 的食客记账：`grant` 为 leaf 的来源卡增加一名食客，`grant-immediate` 增加一名在同一流程内派遣的食客，`void` 移除所有者放弃的食客。见[轮转、额外回合与供应人物](session_zh.md#轮转额外回合与供应人物)。 |
| `reap` | 普通收获与私人田间阶段收获，见 [阶段 hook](hooks_zh.md#阶段-hook)。`registerHarvestSupplySubstitution()` 覆盖的作物留在田里，不计入收割数量和收获摘要。玩家从公共供应区得到这份收成：完整收获里通过 `gain` leaf；私人田间阶段里在 `reap` 行动内直接获得，因为子 `gain` 会让读取本行动事件的 listener 计两次。本次收割的 Card Field 回调已能在库存里看到这些作物。`plannedReapCrops()` 列出下一次收割从每块田拿走的作物。 |

- 职业可用性、选择提交和直接 / 免费打出共用同一个前置门禁。改良的费用预览、支付和 `onBuy` 共用一个购买来源 `actionCardId`：购买处于某行动格的流程时取该行动格，由卡牌放人进入时也一样；否则取授予的 `sourceCard`。
- 职业与改良的逐卡查询均以卡牌 ID 作为 `choice`。职业将 `reserveResources` 传入支付 leaf。改良在提供和提交候选时先留出这些货物，再检查购买费用。支付 leaf 运行前，`before` listener 可以用掉预留货物。
- 选择类后续行动在 `actionContext` 中携带语义来源；后续卡牌读取该标记，不读来源卡 ID。
- 从行动格取得的 listener 使用标准 `collect` / `gain` 的 after 完成点和 `hasActionSpaceAcquisition()`（`cards/helpers/event-provenance.ts`）。直接宿主事实确定真实来源和一次取得，不依赖整格使用。测试：`server/__tests__/action-space-acquisition-session.test.ts`、`shared/engine/__tests__/resource-acquisition-scope.test.ts`。
- 恢复游标时，`shared/engine/retained-collect.ts` 从旧取物步骤的 `spaceId` 读取真实库存来源，覆盖从外层继承的 `targetSpaceId`，适用于待选项、已捕获的监听器和后续流程。资源事件和标签参数保留各自的 `spaceId`。见 `server/__tests__/retained-collect-session.test.ts`。
- 资源获得类 listener 订阅实际入账的行动（`gain`、`collect`、`receive`、`reap`、`exchange`），不订阅把入账交给 `receive` 的来源动作；同一次移动不能两次到达同一个 listener。关心卡牌自身 counter 或栈的 listener 可以订阅来源动作。

测试：`shared/actions/effects/__tests__/{collect,gain,place-farmer-on-space,place-farmer-jump,take-from-card,pop-card-stack,special-effect,farmyard-goods-claim}.test.ts`、`server/__tests__/{empty-accumulation-admission,receive-existing-goods}-session.test.ts`。

## 目标玩家

`ActionFlow.targetPlayerId` 和 `actionContext.targetPlayerId` 将效果路由给有权限的玩家。卡牌 listener 保留卡主作为接收者；普通跨玩家奖励、付款和 pending 选择沿用该身份。入口见 `helpers/target-player.ts`、`server/__tests__/before-placement-owner-target-session.test.ts` 以及 Custom Code 准入与执行测试。

卡牌授予的本方建造、卡上构件与 pending 恢复由 `server/__tests__/own-farm-card-session.test.ts` 覆盖。

`farmBuild` 声明建造类别；`select-target-farm` 绑定合法本方或队友农场，`targetFarmPlayerId` 贯穿组合行动及恢复，新的卡赠 leaf 重新选择。`helpers/build-players.ts` 区分 builder 付款/费用牌与目标农场几何/构件/动物整理。`targetFarmPolicy: 'own'` 限定自家建造与卡上构件。测试见 `server/__tests__/{partner-stables,partner-rooms,partner-fences,card-own-farm-builds,card-granted-builds}-session.test.ts`。

## 农场类提交

每种农场类型都在 `shared/actions/effects/` 下自己的 `ActionDefinition.resolveChoice` 中闭环：

- **房间**（`construct.ts`）：`room-payment.ts` 从付款者派生可负担性、从农场主派生材质；替建房间的基础加价先于折扣，来源明确的 exact/free 价格保持原义；`FarmInteraction` 接收明确的数量上限，只负责几何。`actionContext.allowedRoomTypes` 在可达性和提交时限制目标材质。摆放、预览和恢复后的提示共用 `constructFarmSelection`。屋内动物按真实房间保存在 `houseAnimals`。
- **马厩 / 犁地**（`stables.ts`、`plow.ts`）：typed-flat 支付；马厩定价由默认价、`exactCost` 或 `costOverride` 与一次完整的农场选择查询得出单价。`plow.actionContext.adjacencyPolicy` 只影响本次犁地。`actionContext.allowedTiles` 在选择、可执行判断和提交时把一个 `plow`、`construct` 或 `stables` leaf 限制在列出的格子；`autoResolveSingleSelection` 让选择只剩一格的 `construct` 或 `stables` leaf 直接提交。
- **犁地结算**：`farm.fieldPlowed.payment` 保留选中的 typed-flat 实付与实际季节附加费用。`sourceActionId` 标识宿主行动格，因此完整田地事件替代宿主的后备明细日志，不另产生支付事实。无法继续执行的必做宿主，仅由当前事务中该玩家实际获得的田地满足，不依赖宿主来源名；卡牌来源继续由 `sourceCardId` 保留。测试：`server/__tests__/seasonal-plow-payment-session.test.ts`、`server/__tests__/future-meeple-action-session.test.ts`。
- **围栏**（`fencing.ts`）：校验边、来源、连通性与区域；通过农场选择的 `computeCosts` pass 计算费用；把 trade、bonus、provider 与预算传入 `pay:fence:*`。`before` 贡献按来源写回宿主：木材折扣不增加实体，卡上围栏由玩家显式选择，只为本次新建的普通围栏消耗。
- **围栏付款归属**：宿主在 `farm.fenceBuilt` 预留 `paymentId`，传给其内部 pay child。只有标识、玩家及 fencing 用途均匹配的实际 `resource.paid`，才为对应建造日志提供费用和季节调整。没有实际费用或调整的空付款不产生支付事实。
- **播种**（`sow.ts`）：没有支付组合。`maxSelections` 计算 Logical Field，`maxSeedSelections` 限制作物槽；行动作物许可与田地 owner 的许可取交集；`isUnconditionalSow` 保留显式限制。多张卡可以开放同一格：提示只列出一次，作物取这些卡的并集；玩家的卡牌中，第一张在 `onSowExtraField` 里接受该作物的卡负责种下。
- **播种数量**（`helpers/sow-amount.ts`）：放置前，播种者已打出的卡牌通过 `CardEffect.modifySowAmount` → `{ delta, optional? }` 调整每个目标。最终数量 = 基础 + 强制 + 已选可选增量，至少为 1，与卡牌顺序无关；同一数量用于田地板块、卡牌田、`onSowExtraField` 和 `farm.sown.added`。卡牌允许在已种植的田地上播种时，目标沿用原坐标。产量修正读取实际农场田地或卡牌田槽位，授权卡通过 `onSowExtraField` 处理新的播种。询问是否增产前，Sow 用玩家状态副本校验整批播种。预检与落种调用相同的额外田地处理函数，遵守各牌的剩余空间和单次播种上限。每个可选来源是同一次播种内追加的一个 `selection` 提示（最少 0 个，`promptParams.triggerCardId`），存放在 `actionContext.sowPayload`，放置时移除。只作用于一次播种的修正判断 `sourceCard`。卡牌不在播种 `after` 监听里修正播下的数量。测试：`shared/actions/__tests__/sow-amount.test.ts`、`server/__tests__/sow-amount-modifier-session.test.ts`。

首轮 payload 为 `fence: {edges, palisadeEdges, fenceSources?}`、`room: {rooms}`、`stable: {stables}`、`plow: {tile}`、`sow: {crops}`，以 `{type:'choice', value:'confirm', payload}` 提交。围栏费用只由后端基础费用、`fencePolicy` 和费用 hooks 决定；客户端只提交几何位置和 token 来源，不提交附加费用。第二轮支付把 payload 保存在 `pending.actionContext.farmPayload`。建房与围栏的入口可执行性会拒绝没有可达提交的状态。

### 围栏段与 policy

- `FenceSegment.type`（普通围栏或 palisade）与 `FenceSegment.source`（谁的 token）相互独立。借用围栏是 `source.kind='borrowed'` 的普通段。
- 围栏主路径从不按卡牌 ID 或单卡开关分支。卡牌行为使用 `fencePolicy`：`allowedSegmentTypes`、`sourcePolicy`、`segmentBounds`、`newPastureBounds`、`newRegionBounds`、`pastureBounds`、`connectionPolicy`、`allowedNewRegionTiles`、`allowTerrainInNewRegions`、`suppressTerrainRegions`、`costPolicy`、`paymentBudget`、`cancelPolicy`、`preserveAnimalTotals`、`promptHintKey`。
- `sourcePolicy: { kind: 'borrowed', donorCaps }` 要求 `fenceSources` 覆盖每条新普通边；服务端按出借方实时库存重新 clamp 上限，并消耗出借方供应。
- `newPastureBounds` / `newRegionBounds` 限制新牧场或新区域的数量与总面积。`pastureBounds` 是另一项检查：`newPastures` 限制牧场数的净增量，`changedPastures` 限制新建或改形的牧场数，`newPastureSize` 限制其中每个牧场的面积。
- `preserveAnimalTotals` 拒绝这样的围栏：建成后，整个农场（含卡牌增加的容量）放不下全部动物（[ADR 0057](../adr/0057-fencing-never-removes-animals.md)）。`canStartFencing` 不做这项检查：重建前的布局已经放得下它们。
- `segmentBounds.total` 合并限制普通围栏与 palisade。`canStartFencing` 用 `validateFenceSelection()` 预检至少一个合法提交，后者仍是最终原子校验。
- `costPolicy` 只设置本次行动的基础单价，`computeCosts.fence` 折扣仍生效。`paymentBudget` 只过滤最终支付，不限制几何。`promptHintKey` 只是文案。

测试：`shared/actions/__tests__/fencing.test.ts`、`shared/actions/effects/__tests__/{fence-resolveChoice,fencing-entry-guard,construct-resolveChoice,sow-permissions}.test.ts`。

## Anytime 窗口策略

`shared/session/anytime-policy.ts` 的 `computeAnytimePolicy()` 在每次 `buildInteraction()` 时计算一次 card listener 的 anytime 可用性；客户端从不导入它。`GameCore.getAnytimePolicyInput()` 提供活动上下文、`stageResume`、请求类型与请求的 `anytimeWindow`。

- flow 或请求可声明 `{ allowed: true, blockedIds? }` 或 `{ allowed: false }`。声明只属于当前等待节点；父节点、兄弟节点和续行都不授予权限。
- 请求可用 `blockedAnytimeIds` 收窄已开放的窗口；Session 合并所有引擎帧中未完成 pending 请求的限制，嵌套 anytime 行动不能绕过挂起的支付或烤面包选择。它不会开放已关闭的阶段窗口或显式窗口。支付选择请求封锁 `discard-goods`，建房、畜栏、围栏和犁田包装保留完整请求。
- 优先级：无上下文；engine-blocked；下一玩家确认（禁用 exchange）；玩家切换确认；动物整理；当前节点的显式窗口；默认的阶段 hook 链封锁；普通允许。metadata 不能覆盖前面的硬封锁；格式错误的窗口关闭。
- 三个消费者共享同一快照：`buildAnytimeEntries()` 过滤条目；`buildInteraction()` 只在允许且非空时暴露 `takeAnytimeAction`；`takeAnytimeAction()` 在注入前执行该策略。
- 卡牌条目共用当前步骤准入（[当前步骤准入与 blocked 恢复](hooks_zh.md#当前步骤准入与-blocked-恢复)）；根 `optional` 不能绕过，新行动使用自身的来源、参数、费用与执行者。
- 嵌套 anytime flow 插在当前 pending 树之前；父级以同一个 `PendingEnvelope` 返回。
- 重入：Anytime Ability 的 sequence 进行中时，该玩家在所有帧中都不能再进入同一条目。`allowAnytimeReentry` 只解除这一限制，目前只有系统 `exchange` 设置它。同一能力内的货物或目标选项共用其条目。
- 每个已接受命令在现有 `anytimeActionId` 序列上冻结 Turn 归属与 parent activation ID。序列等全部后代及必需的动物整理完成后才发出 `anytime.completed`，包括同一 frame 注入的流程。事实复用已捕获的 `actionEvents` 和普通 `after` trigger-select；嵌套发动的完成不代表父发动完成。身份、归属与父链接随 Session cursor 和撤销恢复；清理 leaf 不携带完成标记。见 `server/__tests__/anytime-completion-session.test.ts`。
- 替代回合的 anytime 行动（`replacesTurn`）只在工作阶段空闲时可用，完整 flow 和回合结束 hook 结束后才轮转。
- **兑换批次**：`effects/exchange.ts` 的 `executeExchangeBatch()` 在任何支付前，按原数量和顺序校验配方与来源额度、资源和已安置动物余额。前项配方所得可支付后项，未领取的反应奖励不可预支。任一项非法即拒绝整份提交，不截断次数或部分成交。普通 direct、单项、bulk 和已提交的喂食、供暖配方共用该执行器，每项收据记录其支付前库存。引擎先执行批次反应，再执行必要的动物整理。配方可在指定交互类型中禁用 anytime（`blockedAnytimeInteractionKinds`）；繁殖期间动物烹饪配方不可用。`bulk:` 这类紧凑选项值使用请求的 `structuredChoicePrefixes`。
- **兑换目录**：`getExchangeCatalog()` 按显式窗口解析声明配方与运行时配方。声明查询与收获次数账本位于 `helpers/exchange-recipes.ts`，供普通兑换、收获工坊机会和喂食共用，取消不消耗次数。每个已解析配方持有自身的收获使用轮次，anytime 配方不因外层喂食获得收获限次。普通 anytime 兑换仅在 feeding phase 或有显式 `harvestExchangeRound` 授权时纳入收获配方；更宽泛的 harvest 大相位本身不授予权限。木材换燃料作为变体启用时的基础 anytime 配方归属该目录。`feed` 和 `heating` 请求按 `(sourceId, exchangeIndex)` 发布 `exchangeCatalog`；提交同时匹配已提供目录与实时目录。
- 所有动物重整都可提供多余动物烹饪。当前玩家在随时行动窗口内提交配方与拟安置布局。各配方共享按物种计算的上限：布局未安置的动物数，再扣除繁殖保护。兑换批次先扣待安置动物，不足部分从农场扣。正常兑换事件和反应结算后，恢复原重整。 [ADR 0069](../adr/0069-cook-surplus-animals-in-any-reorganization.md)
- 动物整理是系统子流程，从不作为 anytime 条目；例外是 Irrigation 对局的 `rearrange-animals`，在有动物可移入另一个有水牧场时提供。工作阶段空闲回合与 `confirm-next-player` 是当前玩家的窗口；`confirm-player-switch` 与阶段 hook 链默认封锁，除非当前节点开启窗口。`computeResourceCommitments()` 的限制在命令边界执行（[ADR 0019](../adr/0019-resource-commitments-preserve-unsettled-trades.md)）。
- **供应丢弃**：`discard-goods` 把行动玩家个人供应中的木材、砖、芦苇、石头、谷物、蔬菜、食物、水果或苹果酒退回公共供应。动物仍走整理流程。人、栅栏、畜栏、田上的作物和卡上的物资不在此行动内。已打出的卡可以用 `blockedVoluntaryDiscardResources` 禁止某些资源。已承诺的数量不能丢。该行动出现在普通 anytime 窗口，包括回合准备；若丢掉一种建材会让工作阶段前效果变为可执行，则在 `onBeforeWork` 之前额外提供一次。数量提交使用 `resource-quantity-select`。事实是 `reason: 'discard'` 的 `resource.moved`。测试：`server/__tests__/discard-goods-session.test.ts`。 工作阶段前的资格探测为每个候选效果单独克隆状态，保留仅修改状态而不返回 flow 的效果，并只在假设丢弃时扣除未承诺的数量。

- 烤面包的配方与数量请求同时封锁 `exchange` 和 `discard-goods`，保留已提供选项所需的谷物。
- 烤面包配方是烤面包卡一条 `bake-bread` 兑换的一次使用：付整个 `from`，其中有谷物，也可以有其他货物；数量上限按这些货物和 `max` 允许的次数计（`getPlayerBakeRates()`、`affordableBakeCount()`）。

测试：`shared/session/__tests__/anytime-policy.test.ts`、`server/__tests__/{anytime-reentry-session,anytime-nested-pending,anytime-policy-negative,anytime-admission-session,exchange-batch-session}.test.ts`。


预发布Marketplace在改状态前验证整批转移；赠与者支付物资及一份同种税。`receiveFromPlayerLeaf` 给真正接收者入账，复用receive/动物整理hook，不计为卡牌收入。`marketplace-session.test.ts`、`marketplace-animals-session.test.ts` 覆盖拒绝、pending恢复与undo。
