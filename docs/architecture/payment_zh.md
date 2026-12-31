# shared/actions/payment/ — 支付

[English](payment.md) | [中文](payment_zh.md)

> 本文件是中文翻译镜像；[payment.md](payment.md) 是唯一权威版本。

包入口（`shared/actions/payment/index.ts`）导出三个生产门面。`PaymentSolver`（`solver.ts`）负责可负担方案、支付选项、选项解析、执行和结构化收据，以及费用预览、typed-flat 费用、房间支付、简单 trade 副作用和卡牌费用候选 helper。`CardPurchasePayment`（`card-purchase.ts`）是改良购买使用的卡牌购买门面：预览、支付参数、支付选项检查，以及带收据与 Cost Attribution 的已选支付。`describePaymentEffectPreview` 为建造、马厩、职业与翻修格式化支付效果预览。`payment/internal/*` 只供 payment 包及其算法测试（`shared/actions/payment/internal/__tests__`）使用；`shared/actions/payment/__tests__/import-boundary.test.ts` 禁止其他导入。外部测试使用 `PaymentSolver` 或 `shared/actions/payment/__tests__/test-helpers.ts`。

**统一的 `ComplexCost` 模型。** 建房、翻修、围栏、马厩、犁地、职业、大小改良和 `pay` leaf 都经 `computeAllBuyableCombinations` 枚举：

| 字段 | 含义 |
|---|---|
| `fees` | 每次行动的固定费用。`computeCosts.costs` 的差值并入 `fees[0]`；负总额 clamp 为 0，折扣不会退还其他资源。 |
| `unitFee` + `nb` | 单位费用乘数量（房间、翻修房间、围栏段、马厩）。 |
| `roomMaterial` | 实际建出房间的材质，同时用于静态 modifier 与数量相关 bonus 的两层过滤。旧费用缺省时沿用付款者房型；显式 `houseType*` 居住条件始终读付款者。 |
| `unitPriceAlternatives` | 来源指定的精确房价可排除普通替代基础价。 |
| `trades` | `from → to` 替代。`Trade.scope: 'action'` 每次行动对资源池转换一次；`'unit'` 对每个单位行运行候选闭包。完整的 `Trade.unitPrice` 先提供独立基础价候选，其 `from`、`to` 不作为减费叠加；`replaceAll` 替代当前单位费用中指定资源的全部数量。`minCost` / `maxCost`、`replaceUpTo`、`groupMin` / `groupMax` 约束使用次数；每个单位 `TradeUsage` 记录实际替换量。 |
| `bonuses` | 每次行动的折扣或折扣选择。`optional` 增加不用折扣的分支；`capDiscountAtCost` 把可变折扣封顶在当前费用；`trackChoiceIndex` 记录 `bonusChoiceIndex`；只有 `choiceAffectsState` 让选择免于支配剪枝；`conditions` 按数量重新求值。 如果强制封顶减免的目标费用已为零，保留该路径，不重复记录减免。费用上下限和精确替代仍生效。 |
| `costResourceRemovals` | 已应用的删除 `{ resource, sourceCard, savedByFee }`。输入是卡牌的 `CostResourceRemovalModifier`（`type: 'remove-resource'`，属于 `CostModifier`，不是 `ComplexCost` 的 key）；`applyCostModifiers()` 在枚举前从所有费用中删除该资源并记录到这里，使枚举在后续折扣后仍保持删除并归属节省量。表达“不再需要 X”时用它，不用超大封顶折扣模拟。 |
| `paymentResourceProviders` | provider 声明库存可支付的数量与可抵付的费用。`consume` 以行动格和资源标识行动格库存，以玩家 ID、卡牌 ID 和资源标识 `cardCounter` 库存。报价与结算均按同一库存的总需求校验实时余量，结算时才扣款。`resourcesPaid` 使用 provider 的键，`resource.paid.paymentSources` 记录实际来源与货物。 |
| `paymentBudget` | 最终 `resourcesPaid` 的上限；不提供资源，也不提前限制几何或单位数。 |
| `protectedFee` | 普通费用转换后追加的费用；折扣和 action trade 不能抵消它。真实 provider 可支付，预算与结算检查完整费用。 |
| `minimumResourcesPaid` | 最终 `resourcesPaid` 的下限，在支配剪枝前检查；准入与支付 child 共用。 |
| `resourceReserve` | 支付后某资源池保留的最低总量。`PaymentSolver` 在支配剪枝之后按它和 hook 的 `reserveResources` 过滤；只过滤方案。 |

**固定管线顺序**（领域规则，不是卡牌优先级）：基础候选（`fee`、`fees`、普通与替代单位单价、动态 `getBaseCosts`）→ 结构性删资源 → 候选闭包 → action 级 trade → bonus → `protectedFee` → 卡牌提供的支付资源 → card → 可负担方案 → `paymentBudget` / `minimumResourcesPaid` 过滤 → 支配剪枝与排序 → `resourceReserve` / `reserveResources` 过滤。

- **候选闭包**（[ADR 0004](../adr/0004-candidate-closure-replaces-cost-modifier-ordering.md)）：卡牌购买和职业费用先规范化为 Cost Candidate List，再对所有 `deriveCardCostCandidate` 转换求不动点并做强制饱和。结果与注册顺序无关；候选转换和 `TradeModifier` 都没有 `order` 字段。每个 resources + `originalFeeIndex` 组保留一条代表行。卡牌只声明单候选转换与 `cardCostCandidateMandatory`；动态基础费用来自 `CardImpl.getBaseCosts()`。静态消费者通过 `getPrintedImprovementCostCandidates()` 读取印刷候选。
- **能否付款的检查**（`canPayCost()`、`canAffordTypedFlatCost()`）找到首个有效付款方案即停。报价和付款菜单不复用这种不完整的结果。
- **房间价格**：完整单位单价先提供独立基础候选，再应用真实减费与资源替代。来源授予的指定价或免费价可以排除普通候选。未支付的存档建房从当前权威调用刷新；已完成的付款保持不变。测试：`server/__tests__/{fixed-room-prices-session,fixed-room-prices-recovery}.test.ts`。
- **扩建入口**从 1 间开始，检查能否连建时从 2 间开始。无卡牌调价、替换或代付时直接核算起始数量的总价。其余情况在可达空格和行动限制内寻找首个有效付款方案，找到即停。费用预览和付款菜单只复用完整报价，允许可支付数量中间有空缺。选格只受版图和行动限制。确认时，服务端检查所选格的连通性，按实际间数验价。付不起时保留选格交互，允许调整后重试。
- **建房报价**可把折扣临时算作额外库存。同一项折扣的互斥选项按每种资源取最大值，不同折扣的贡献相加。若单价和替换按间独立计算，从任何更大的方案中去掉一间都不会增加这笔预算下的费用，此时仍付不起即可停止。整次行动中每次只替换一个资源的效果也可逐次减少用量。存在一次替换多个资源的行动效果、替换组最低次数或卡牌代付时，继续逐项试价。
- **两条费用路径**（[ADR 0003](../adr/0003-card-purchase-compute-card-costs-candidates.md)）：大小改良与职业费用走候选管线；其他行动聚合 `computeCosts` 结果。候选 metadata（`sources`、`originalFeeIndex`、Cost Attribution）不进入 `PaymentSolution`。构建选项时（`describePaymentSolution()` / `describePaymentEffectPreview()`）在选择之前把 `sources` 并入每个选项的 `sourceCards`；`PaymentReceipt` 则把它们保留为 `candidateSources`，与 `costAttribution` 并列。
- **支配剪枝**在资源可行性过滤之后执行，豁免支付路径身份、影响状态的 bonus choice 和 card 支付。支付与计分选项共用 `shared/domain/resource-cost-comparison.ts` 的逐资源成本比较；不同资源键不能相互替代，包括卡牌提供的支付资源。
- **Cost Attribution**：saved / paid 统计来自归因，不来自 pay leaf 的 `sourceCard`。行动 `computeCosts` 声明 `costAttribution`；宿主在真实执行后写入 clamp 后的前后差值。
- **支付选项身份**：选项值为 `<prefix>:<index>~<identity>`。即使重算后列表位置变化，也按身份结算；支付已不存在时可恢复地拒绝。原生建房按保存的调用信息刷新未支付报价和菜单；已选数量不可支付或已选空格被占用时返回版图选择，不重跑已完成的付款。anytime 行动之后，打开的付款菜单显示当前可用的付款方式。卡牌、翻新、围栏和马厩的菜单保留不再可用的方式并禁用；房间菜单移除这些方式。卡牌不能再打出、房屋不能再这样翻新，或围栏与马厩不再合法时，全部付款方式都禁用。最后一种可用方式仍由玩家选择，anytime 命令不会代为付款。
- **收据**：职业与改良提交保留所属宿主付款的准确资源、bonus 来源和返还卡；免费打出携带显式空收据。
- **Supply token 也是支付资源**：围栏和马厩像普通资源一样流经 `cost`、solver、`resourcesPaid` 和 `resource.paid`。支付只增加 `player.supplyTokensConsumed`。剩余容量通过 `getOwnOrdinaryFenceBuildLimit()`、`getOwnOrdinaryFenceReserveCount()` 或 `getAvailableStableSupplyCount()` 读取。玩家自己（非借用）的圈地按固定顺序取栅栏：先取 `before` 中从卡上预留的栅栏，再取普通库存，最后取卡牌通过 `fallbackFenceSupply` 声明的卡上栅栏；兜底的栅栏免费，费用归属记到该卡（`shared/actions/helpers/fence-contributions.ts`）。可用数量、方案枚举、报价和结算共用这一顺序。测试：`shared/actions/helpers/__tests__/fence-contributions.test.ts`及圈地 Session 测试中的兜底用例。
- **授予的费用优惠**：授予的翻修在自身 leaf 的 `actionContext.costBonuses` 中携带可序列化、有来源的 `Bonus[]`，按实时目标与 `computeCosts` 合并；不安装临时玩家 modifier。
- **校验**：`validateComplexCost` 在开发环境抛错，生产环境记录日志并降级为无方案。`validateTradeModifier`（单位 trade 不得带 `minNumRooms`，组上下限须一致）和 `validateBonus` 在任何环境都抛错。带 `costType` 的费用枚举会丢弃 `resourcesPaid` 含负值的分支；不带 `costType` 的 `ComplexCost` 不丢弃。
- **资源承诺**（[ADR 0019](../adr/0019-resource-commitments-preserve-unsettled-trades.md)）在命令边界检查，不是预付，也不是 solver 预留。

**季节费用调整**（[ADR 0034](../adr/0034-seasonal-adjustments-belong-to-settlement-events.md)）：结算宿主把 `seasonalAdjustments: { season, resources }[]` 经 pay child、`PaymentCtx` 和 `PaymentReceipt` 带入 `resource.paid` 与公开收据。候选费用通过 `CardCostCandidateMetadata` 携带调整；只有选中的代表路径进入收据，不合并替代路径。延续原费用的资源替代保留候选调整，固定价替换则随旧来源一起清除。有符号资源表示后续替代之前的实际成本减免，独立于 `resourcesPaid` 和卡牌 Cost Attribution。没有实际影响时不记；有影响而最终付款为零时仍产生收据和支付事实。展示读取已记录的数量，不增加资源移动或季节卡牌状态。

测试：`shared/actions/payment/__tests__/protected-fee.test.ts`、`shared/actions/payment/internal/__tests__/{candidate-closure,cost-modifier-permutation-probe,enumerate,cost-modifiers}.test.ts`、`shared/actions/payment/__tests__/{solver,card-purchase}.test.ts`、`shared/actions/effects/__tests__/{improvement-cost-candidates,pay-supply-token,pay-seasonal-adjustment,renovation}.test.ts`、`server/__tests__/{seasonal-fence-payment,seasonal-major-payment}-session.test.ts`。

完整单位单价与恢复不变量见 [ADR 0044](../adr/0044-unit-prices-precede-cost-transformations.md)。测试：`server/__tests__/{fixed-room-prices-session,fixed-room-prices-recovery}.test.ts`；前驱快照由 `scripts/fixtures/generate-legacy-room-prices.ts` 生成。
