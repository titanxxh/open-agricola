# 写卡指南

[English](CARD_AUTHORING.md) | [中文](CARD_AUTHORING_zh.md)

> 本文件是中文翻译镜像；[CARD_AUTHORING.md](CARD_AUTHORING.md) 是唯一权威版本。

用本指南实现一张卡：遵守 Card contract，把卡面文字对应到现有机制，照最接近的范例卡写，再照那张卡的 Session 测试写测试。每一节都给出范例卡和测试；准确的字段名以它们为准。机制本身由[架构索引](ARCHITECTURE_zh.md)及其 module 文档解释，本指南只负责从卡面文字指向它们。

## Card contract

每张卡都遵守下面每一条规则。交付一张卡之前逐条核对，评审一张卡时再核对一遍。每条规则写的是卡该怎么做；链接指向定义该机制的 module 文档或 ADR，列出的卡是代码范例。

- **Closure（闭环）。** 卡符合 §1 的可行性定义：一个闭环的文件，不改核心路径，不新增 hook 点、phase、action 或引擎节点。它通过能力和带类型的 metadata 访问其他卡。见 [cards：边界](architecture/cards_zh.md#命名能力与边界)。门禁：`pnpm run check:card-impl-boundaries` 拒绝卡读取另一张卡的 ID，`pnpm run check:card-state-boundaries` 拒绝核心代码读取单张卡的状态。
- **Local state（局部状态）。** 计数器、标记和 flag 持久化在 `player.cardStates[cardId]`，在 `presentation` 声明公开之前都是内部状态。公开的计数器 key 不是资源时，语言源里要有 `ui.cardCounters.<key>` 标签。见 [cards：局部状态](architecture/cards_zh.md#cardstates-中的局部状态)。卡上的文字不存玩家名字，用 infobox parts 存玩家 id（§4）。门禁：`client/components/board/__tests__/card-counter-label.test.ts`。
- **Purity（纯度）。** 监听器只读状态。返回的 flow、费用和选项都不能引用状态里的对象。`filter` 只复制数组。保留条目时，还要复制条目及其嵌套资源（`G104_MasterOfNone`）。每一次修改，包括写卡自己的状态，都是一个返回的 leaf。见 [hooks：listener 纯度](architecture/hooks_zh.md#listener-纯度)。门禁：每个测试 project 里的 listener 纯度守卫。
- **Timing（时机）。** 订阅和 phase 按卡面文字，照 §3 的表格选择（[ADR 0033](adr/0033-card-listener-timing-follows-project-semantics.md)）。阶段效果按 §4.3 选卡面时机对应的 hook，写法相同的卡挂同一个 hook（[ADR 0055](adr/0055-same-timing-sources-resolve-by-a-seat-setting.md)）。门禁：`shared/cards/__tests__/printed-timing-hooks.test.ts`。
- **Admission（准入）。** 检查卡面前提和各分支自己的目标与费用。行动格必须已翻开（`CWM061_BackDoor`）。先预留费用，再检查授予的行动能否开始。沿用执行时的限制和行动上下文。有费用 hook 时一并检查（§4.15）。打出时的必选效果要在购买前检查目标。到 `onBuy` 时，卡已提交，还可能已经传走（§4.2）。引擎在后续宿主步骤开始时逐步检查。若玩家接受的选择导致后续必选步骤付不起，玩家有随时行动时 Session 会打开 Continue 窗口，否则显示 `engine-blocked`。玩家可在窗口里补足所缺的货物，或用 `undoStep`、`undoAction` 撤销（`D014_HammerCrusher`、`CWM042_Remodeler`）。见[当前步骤准入](architecture/hooks_zh.md#当前步骤准入与-blocked-恢复)和 [ADR 0015](adr/0015-provisional-cross-player-continuation-resolution.md)。
- **Named actions（具名行动）。** 授予方和监听方都要按卡面区分行动与结果。若只产生同样的结果，授予方设 `actionContext.trueAction: false`（§4.15）。奖励执行该行动的监听器设 `requiresTrueAction: true`（§3）。统计结果的监听器读取对应事件（§4.18）。见 `shared/cards/card-listeners.ts`。
- **Random picks（随机抽取）。** 卡从不写 `state.pendingUndoBoundary`。它通过标准 helper 上报自己抽出或揭示的内容，由 Session 封住撤回：`rollAndCacheCardPick` 传入 handler 收到的观察上报函数（`M104_WildHarvest`），从牌库抽牌用 `draw-ordinary-cards` leaf（`C171_YoungArtist`）。只有候选 ID 在抽取前已为行动者所知，才可通过结果演练放行；从隐藏牌库抽取永远不适用。见 [ADR 0059](adr/0059-publish-known-candidate-random-after-outcome-rehearsal.md)。门禁：lint 拒绝 `shared/session/` 之外对该 flag 的写入。
- **Standard leaves（标准 leaf）。** 按卡面动词选择 leaf。新资源用 `gain`，从行动格拿取用 `collect`。存入卡牌用 `store-on-card`，取回用 `take-from-card` 和 `receive`。兑换用 `exchange`（固定比率用 `helpers/pay-gain-node.ts` 的 `exchangeLeaf`，见 `W085_FreshProduceStall`），支付用 `pay`，弃置用 `discard-goods`（§4.14）。归还到触发格用 `returnToSpaceLeaf`（§4.19）。其他卡和统计会区分这些移动（`CWM055_WoodWorker`、`CWM066_Brazier`）。对获得资源作出反应时，订阅所有可能入账的 leaf（§4.1）。见 [effect 与内部行动](architecture/actions_zh.md#effect-与内部行动)。
- **Action parameters（行动参数）。** `params` 和 `actionContext` 的键名从该行动的 effect 文件或一张用过它的卡照抄，因为未知的键会被忽略而不报错：`shared/actions/effects/construct.ts` 用 `maxRooms` 限制房间数，`shared/actions/effects/stables.ts` 用 `max` 限制马厩数（`C149_ResourceRecycler`、`CWM037_MasterStableman`）。Session 测试提交比上限多一个的数量，预期被拒绝。
- **Optionality（可选性）。** 卡面写的 "may"、"can" 和 "up to" 把选择权交给玩家：节点是 `optional`，或者菜单里带一个停止选项（`CWM069_ChangingPlans`、`CWM045_StableDeliveryman`）。hook 返回的非 optional leaf 会不经询问直接执行。见 [engine：节点类型](architecture/engine_zh.md#节点类型)和 §4.4。
- **Minimal prompts（最少询问）。** 只在仍有真实选择时询问玩家：动态过滤后只剩一个分支时直接返回该子节点而非单分支 `xor`，不可放弃的反应设 `mandatory: true`（`CWM018_ExpertBuilder`），已接受的 `sow` 锁定唯一田地与唯一作物，或已接受的 `construct`、`stables` 只剩一格时，设 `autoResolveSingleSelection: true`（`E070_CropRotationField`、`CWM014_CropRotator`、`H002_HouseExtension`、`G089_BarnMaster`），除实时兑换可能改变单选项外不设 `requiresExplicitChoice`。见 [engine：节点类型](architecture/engine_zh.md#节点类型)和 §4.16。
- **Dynamic choices（动态选项）。** 随时行动或其他玩家的回答可能改变目标。此时按当前状态重算已打开的卡牌菜单。展示新增选项，禁用失效选项。拒绝失效答案时保持状态不变（§4.16）。见 `shared/actions/helpers/refresh-choice-options.ts`。
- **Scope（范围）。** 卡按卡面写的生命周期读取数据。"本次行动"是 handler 的 `actionEvents` / `eventQuery`；"本回合（Turn）"是 Turn Scope，通过 `helpers/turn-token.ts` 读取（`A074_StableTree`）；"本轮"是 `state.round`。`state.events` 是整局游戏已提交的日志，仍在执行的行动的事件可能还不在里面。卡不从中查找自己打出之前发生的事：这类事实来自状态，或来自卡在手牌中自己的记录；进入手牌之前的事不计入（§4.20）。见 [session：Turn Scope](architecture/session_zh.md#turn-scope-与行动执行作用域)和 [hooks：事件](architecture/hooks_zh.md#hook-系统)。
- **Identity（身份）。** 卡用坐标记住农场上的东西：一个格子或一段围栏。`pasture.id` 按位置生成，围栏变化时会重新编号；数组下标也会移动（`CWM074_Donkey`）。读取自己的标记时，卡要确认被标记的东西仍然在（`CWM005_BeeKeeper`）。见 [domain](architecture/domain_zh.md) 的"农场"段。
- **Pasture animals（牧场动物）。** 卡通过 `getPastureAnimalCounts()` 读取牧场里的动物种类，不读 `pasture.animalType`；多种动物共处时它为 null（`B168_PastureMaster`）。见 [ADR 0056](adr/0056-pastures-retain-counts-per-species.md)。
- **Edition（版本）。** 新旧版卡牌同在一局时，卡仍然正确，版本差异由卡自己声明；没有规则读取对局的 Card Edition（[ADR 0050](adr/0050-rules-code-does-not-assume-one-card-edition.md)）。
- **Game Variants（游戏变体）。** 变体会增加货物、动物、作物、计分类别和获得货物的方式。卡对每一项都调用公共函数，不自己写清单或判断：任意货物用 `goodsForState(state)`（`C104_Collector`）；任意动物用 `animalKeysForState(state)`（`G167_BargainingHarvester`）；最高 4 分的计分类别用 `isFourPointCategory`、`scoringCategoryOptions`（`G135_Capitalist`）；田地阶段是否会有效果用 `hasFieldPhaseYield(player)`（`E025_BumperCrop`）；从行动格获得的货物用 `givingSpaceId(event)`、`sumGoodsGivenBySpace(context, resource)`（`B015_CarpentersBench`、`H157_Dancer`），而卡面写「拿取」（take）时只算原来放在格上的货物（`D146_Porter`）。作物是谷物、蔬菜和 `fruit`，个人供应（`H100_ChoirBoy`）和田地都一样：`isCrop`（`E073_Scythe`）；`FIELD_CROPS` 列的是可以播种的东西。见 [ADR 0073](adr/0073-irrigation-variant-behind-a-switch.md)。
- **Supply limits（供应上限）。** 围栏和马厩的上限来自 supply token helper 和支付管线，例如 `getAvailableStableSupplyCount()`。见 [payment](architecture/payment_zh.md) 的 supply token 段。
- **Pledged improvements（典当改良）。** 归还、交换或移除改良的来源，只提供 `canImprovementLeave()` 允许的改良（`G027_Negotiation`、`H036_MadonnaStatue`），包括它自己这张卡（`C060_SmallPottersOven`、`CWM102_Ram`、`M032_PeatHut`）：典当改良和已放置的 Irrigation 磨坊都留在场上。牌面规定无论如何都会自行离场的卡声明 `passesOnFromPlay`，不能被典当（`M102_SavingsDeposit`）。`returnCardToBoard`、`swap-improvement-with-board`、`pass-minor-card-to-left` 和直接移除都会断言这一点（[ADR 0058](adr/0058-a-pledge-belongs-to-the-pledged-improvement.md)、[ADR 0073](adr/0073-irrigation-variant-behind-a-switch.md)）。门禁：`shared/actions/effects/__tests__/pledge-improvement.test.ts`。
- **Card text（卡面文字）。** `meta.cost`、`vp`、`prerequisite` 和 `passing` 以印刷卡牌为准（来源见 §1），不取自参考实现或备份分支。F、G、H 和 W 牌组的 `meta` 已是印刷数据，新增或修改 impl 时保留它（[ADR 0072](adr/0072-fgh-decks-behind-a-switch.md)、[ADR 0073](adr/0073-irrigation-variant-behind-a-switch.md)）。`meta.desc` 把资源、动物、地形和分数写成图标 token（`<FOOD>`、`bonus <SCORE>`），把确切的行动、行动格和卡牌名称写成 `__Name__`。见 [cards：Card Source](architecture/cards_zh.md#card-source-与投影)。门禁：`scripts/__tests__/card-description-icons.test.ts` 和 `card-description-double-underscore.test.ts`。
- **No comments（无注释）。** 卡文件不写注释：裁定或理由写进 ADR，权宜实现开 issue（[ADR 0061](adr/0061-source-code-carries-no-comments.md)）。门禁：`pnpm run lint`（`comments/no-comments`）。
- **Evidence（证据）。** 卡有一个正例测试（效果触发）和一个反例测试（效果不得触发）（§5、[CARD_TEST_TEMPLATE](CARD_TEST_TEMPLATE_zh.md)）。

## 1. 先判断可行性

一张卡能放进一个闭环的卡牌文件时，它是**可行的（feasible）**：

- 只使用 §4 的机制、`shared/cards/helpers/` 里的 helper、`shared/domain/` 与 `shared/actions/` 已导出的只读查询函数（`B039_Loom` 读取 `getAssignedAnimalsByType`）和 Card Definition 字段；查询函数原样调用，不改它的实现；
- 持久的计数器和标记放在 `player.cardStates[cardId]`，由返回的 leaf 写入；
- 后续选择使用现有的 optional 节点、trigger-select 和 continuation；
- 不改核心路径，例如 `shared/actions/effects/pay.ts`、`shared/actions/effects/improvement.ts`、`shared/session/session-core.ts` 或 `server/game/authoritative-session.ts`，也不新增 hook 点、phase、action 或引擎节点。

卡需要上述任何一种核心改动，或者需要 §4、module 文档和现有卡都不提供的机制时，它**需要平台改动（needs a platform change）**。报告缺失的 seam，并附证据：查过的文件和符号、最接近的现有卡、它表达不了什么。平台改动要做成任何卡都能声明的扩展点，不是只为一张卡加的字段或分支。先扩展同类的现有扩展点；多张卡都能用于同一步时，由玩家选择。供暖就这样使用卡上的燃料，通过 `paymentResourceProviders`（`Major_Moor_BiogasPlant`，#2452）。平台改动若给共享数据新增一个值或状态，例如新的作物种类、可为 null 的字段或锁定标记，先用 `rg` 列出该字段或字面量的全部读取方，包括客户端草稿 hook 和 `shared/session/farm-choice-validation.ts`；逐个更新或说明为何不受影响，并把清单写进 PR 描述（#2059、#2060、#2066）。盘点中发现改动之前就已出错的读取方，在清单里标为既有问题，并链接另开的修复它的 `fix:` PR；平台 PR 不把这项修复并进来。

卡面文字没有说清时机、由谁选择或某个边界情况，而 §3 的规则也定不下来时，它**需要更多信息（needs more information）**。提一个准确的问题。

提问之前，能联网的仓库 agent 先查下列规则来源，引用所依据的原文并写明版本，非官方来源要标注为非官方。权威顺序依次为：卡面文字与图标；出版方规则书、勘误与裁定；记录在 issue 和[实现现状文档](card_implementation_status_zh.md)中的维护者决定。参考实现只是实现证据。同一张卡的旧版（2007/2009）与修订版（2016/2018）文字可能不同：2009 版“直播”只在计分时不算田，修订版 `M111_NoTillFarming` 则任何时候都不算田。以卡牌 ID 对应的版本为准。

- 修订版基础规则书及附录：<https://www.lookout-spiele.de/upload/en_agricolare.html_Rules_Agricola-RE_EN.pdf>、<https://www.lookout-spiele.de/upload/en_agricolare.html_Appendix_Agricola-RE_EN.pdf>。泥沼 2018：<https://www.lookout-spiele.de/upload/en_agricolare_farmers_re.html_Rules_Agricola-RE-Farmers_EN.pdf>。旧版基础规则书（2008）：<https://www.lookout-spiele.de/upload/de_agricola.html_Rules_Agricola_EN.pdf>。PDF 用 `pdftotext -layout` 提取。
- Irrigation（2026）：规则见 <https://awakenrealms.com/images/download/agricola-special-edition/EN/EN_AGRI_CB_Expansions_%5B48%20pages%5D_lowres.pdf?dl=1> 第 16–27 页；磨坊、行动格和术语见 <https://awakenrealms.com/images/download/agricola-special-edition/EN/EN_AGRI_CB_Guidebook%26Appendix_%5B48%20pages%5D_lowres.pdf?dl=1> 第 41–47 页。
- 旧版牌组以及修订版 A–D 和 M 牌组（不含 E–H 和 W）的卡面文字在 AgricolaDB 主 CSV 中：`gh api -H "Accept: application/vnd.github.raw" "repos/AgricolaDevJP/agricoladb-server/contents/internal/initdb/masterdata/agricoladb-master%20-%20cards.csv"`。ID `1xxxxx` 为旧版，`2xxxxx` 为修订版；`is_official_ja=1` 的行引用官方日文产品或勘误。日文文字可信，英文名与费用不可信。
- 旧版卡面文字与编号裁定：Unofficial Agricola Compendium v9.0，<https://m.alavigne.net/Gaming/Agricola/agricola-comp-v9.0.html>。其中斜体注释是编者自己的裁定，不是官方裁定。

在工坊里，写产物之前用 `report_feasibility` 记录这个结论；`needs-platform` 结论让作者能用你的证据和缺口预填一个 GitHub issue。

没找到证据不等于不存在。声明缺口之前，先搜 §4 的卡面句式、`shared/cards/card-effects.ts` 里的 hook 列表、`shared/cards/listener-contract.ts` 里的订阅契约，以及一张相似的现有卡。

## 2. Card Source 的形状

一张原生卡是一个模块：`shared/cards/<Deck>/<Id>_<Name>.ts`（社区卡是 `shared/cards/community/<CARD_ID>.ts`）。它导出来自 `shared/cards/card-source.ts` 的 `defineMinorCard({ meta, impl })` 或 `defineOccupationCard({ meta, impl })`。`impl` 包含 `listeners`、`effect`、`modifiers`、`prerequisiteCheck`、`getBaseCosts` 和 `reaches`，类型在 `shared/cards/registry.ts`。`reaches` 列出源文件可以点名的其他卡牌 ID。

**工坊源码**就是同一种模块（ADR 0052），内容是它的 pull request 要新增的那个文件。作者浏览器里的 Worker 把它对 `shared/` 的 import 解析到自己的引擎模块；服务端只检查结构、不执行代码（`shared/custom-code/card-source-admission.ts`）：一个与卡同名的导出，只相对导入共享引擎模块和卡牌 helper（不导入其他卡或测试），以及一个内联字面量 `meta`，其中 `deck: 'community'`。已退役的 `CARD_DEF` / `CARD_IMPL` 沙箱格式不再运行；仍是这种格式的草稿必须重新生成为模块（[CUSTOM_CARD_SANDBOX](CUSTOM_CARD_SANDBOX_zh.md)）。

## 3. 选择时机

时机由卡面文字、官方裁定和已记录的项目解释决定，参考实现不算数（[ADR 0033](adr/0033-card-listener-timing-follows-project-semantics.md)、[ADR 0031](adr/0031-explicit-action-space-use-subscriptions.md)）。单凭 "Each time" 选不出 phase：要看触发条件，以及效果是否依赖结果。

先判断卡面描述的到底是不是一个反应。下面这些 "each time" 句式用的是别的机制，不需要 listener phase：

| 卡面文字 | 机制 | 范例 |
|---|---|---|
| "instead"，或放弃一个行动以换取别的东西 | `computeReplace` listener 返回带 `alternativeFlow` 的 `decline`，在行动执行前决定 | `A097_Freshman`、`B026_AgrarianFences`、`B103_FieldMerchant`、`D138_PetLover` |
| 费用里的折扣、"do not have to pay"、"replace X with Y" | 成本 modifier 或 `computeCosts`（§4.14） | `A014_CarpentersHammer`、`A088_HedgeKeeper`、`B095_MasterBricklayer`、`E060_WorkingGloves` |
| 轮次或收获里的某个时间点：准备阶段放置资源、翻开行动格、家庭成员回家、收割、动物出生 | `impl.effect` 上的阶段 hook（§4.3） | `A049_NestSite`、`C021_HeartofStone`、`C097_SeedResearcher`、`A106_SlurrySpreader`、`E133_ChampionBreeder` |
| 一个状态而不是事件，例如 "both … are occupied" | 卡牌行动格上的可用条件，或一个随时能力（§4.9） | `A162_ForestTallyman`、`D178_SubstituteTeacher`、`E014_WoodSaw` |

否则按触发条件选择订阅：

| 卡面文字 | 订阅 |
|---|---|
| "Each time you use action space X" | `actionSpaces: ['x']`，或 `'all'` 加分类 helper |
| "Each time you place a person"（不含移动） | `actions: ['place-farmer']` 加 `requiresNewPlacement: true` |
| "Each time you take the X action"（犁地、播种、烤面包、建造……） | `actions: ['x']` 加 `requiresTrueAction: true`。`H127_MotherOfTwins` 让玩家多生一个孩子，`E113_Godmother` 仍只奖励一次。 |
| "Each time you build Canals"、"each time you plant a Fruit Tree" | `actions: ['build-canals']` 或 `['plant-fruit-trees']`。两者匹配每次建造和种植，包括卡牌授予的；只算某个行动格时，检查 `isUseOfSpace(actionContext, spaceId)`（`W065_ManuredPit`） |
| "When you cut down a Fruit Tree" | `actions: ['receive']`，用 `getCutFruitTrees` 读取（§4.18）。砍树是随时动作，木材由这个 leaf 到手（`W025_GraftingKnife`） |
| "Each time you get goods from an action space" | 一次获取：`actions: ['collect', 'gain']`、`phases: ['after']`，用 `hasActionSpaceAcquisition` 过滤 |

然后选择 phase。下面是 ADR 0033 的默认值：

| 卡面文字 | 订阅 | Phase |
|---|---|---|
| 卡面写 "immediately before" 或 "before" | 按卡面 | `before` |
| 卡面写 "immediately after" | 按卡面 | `immediatelyAfter` |
| 卡面写 "each time after" 或 "after" | 按卡面 | `after` |
| 使用某个行动格的额外好处（also get、can buy、can exchange），且不依赖这次使用的结果 | `actionSpaces` | `before` |
| 从累积格拿到至少 N 个资源 | `collect`，一次获取 | `after` |
| 由拥有者、其他玩家或任意玩家执行的规则行动：犁地、建造、翻修、围栏、播种、家庭成长或换取食物 | 该规则行动，配上相应的 `scope` | `after` |
| 执行 Moor 特殊行动的额外好处 | `moor-action` | `before` |

- `before` 的奖励在同一次行动内就能用，所以可以用来支付这次使用，或成为它的输入。
- 默认情况下，能开始的 `before` 允许尝试行动。监听本身不应开放行动时，用 `beforeAdmission: 'triggerOnly'`（E148、A132）。若只有一个指定 `actionContext.targetSpaceId` 和 `targetPlayerId` 的 `collect`，且行动者领取后必须能开始原行动，用 `'afterCollect'`（D101、C173）。
- 卡面没写时机时，只有当效果依赖这次使用的结果、且必须在普通 `after` 反应之前结算，才用 `immediatelyAfter`。
- 同一个窗口里的多个来源由玩家决定顺序，每次选择都重新读取当前状态。不要添加固定顺序，也不要添加 `during` phase。
- `before` 的奖励不会让空的累积格变得可进入，卡也不添加 `isDoable` 覆盖来强行做到。

listener 的默认值：

- `scope: 'player'`（另有 `'opponent'` 和 `'any'`）；
- `zones: ['played']`；手牌 listener 需要 `zones: ['hand']`，打出后还要继续记录的需要 `zones: ['hand', 'played']`（§4.20）；
- 始终设置 `cardIds: [CARD_ID]`。

一个注册只有一个选择器：`actions`、`actionSpaces`、`events` 或 `globalQuery`（`shared/cards/listener-contract.ts`）。

handler 是纯函数。每一次修改，包括写卡自己的 `cardStates`，都是一个返回的 leaf，例如 `gain`、`pay` 或 `special-effect`；有守卫会让写入状态的测试失败。阶段 hook 和 `onBuy` 不是 listener：它们运行在实时状态上，有些卡在那里直接写（`E140_Carter`）。

行动格 ID 在 `shared/cards/action/` 下每个文件定义一个（例如 `round-western-quarry.ts` 里是 `id: 'western-quarry'`），Irrigation 的行动格例外，在 `shared/irrigation/action-spaces.ts`。分类 helper 在 `shared/cards/helpers/action-space-categories.ts`。handler 比较 `context.space?.id`。

## 4. 卡面句式

leaf helper 在 `shared/cards/helpers/pay-gain-node.ts`：

- `gainLeaf(cardId, gain)` 会丢弃 `score`；
- `bonusVpLeaf(cardId, n)` 给予奖励分；
- `payLeaf` 支付一项费用；
- `payGainActionFlow` 是必选的先付后得；
- `payGainFlow` / `payGainNode` 是可选的先付后得（遇到 `score` 会加上 `bonus-vp`）；
- `payThenActionFlow` 先支付，再执行一个行动。

### 4.1 "Each time you use space X, you also get …"

```ts
{ id: 'my-card-fishing', cardIds: [CARD_ID], actionSpaces: ['fishing'], phases: ['before'],
  handler: ctx => ({ flow: gainLeaf(CARD_ID, { wood: 1 }), sourceCard: CARD_ID }) }
```

- 范例：`A042_ForestLakeHut`（`before`，用 `'all'` 加行动格判断）和 `C051_FishingNet`（显式 `actionSpaces`）。
- "After you use" 用 `phases: ['after']`（`D101_SugarBaker`）。
- "Each time you get food from an action space" 是一次获取：`E118_KindlingGatherer`，用 `helpers/event-provenance.ts` 里的 `hasActionSpaceAcquisition`。需要核对来源累积格和所取货物的 `collect` 反应用同文件的 `getAccumulationCollection`，卡牌从其他格拿货时也能取得实际来源。
- 两版卡牌的“与某格相邻”和“同一列”都按修订版版图判断。用 `helpers/round-action-topology.ts` 中的 `getAdjacentBoardActionSpaceIds` 查相邻格（`CWM080_FishHook`、`CWM025_Godfather`），用 `getBoardColumnSpaceIds` 查某格所在列，用 `getBoardColumns` 查所有列。用 `getBoardActionSpaceBoard` 区分主版图、对应人数的扩展板，以及两者之间的荒原扩展板和灌溉扩展板。已翻开轮次格之间的左右关系与 `A171_Sidekick` 一致。[ADR 0049](adr/0049-classic-card-edition-behind-a-switch.md)
- 测试：`A42_ForestLakeHut-session.test.ts`；空格子的准入见 `empty-accumulation-admission-session.test.ts`。

### 4.2 打出时，以及 Card Definition 字段

`effect.onBuy(state, player, paymentInfo?, ctx?)` 在支付和卡牌提交之后、尾随反应之前运行。刚打出的卡不会匹配自己的 `occupation` / `improvement` 反应。范例是 `A016_RammedClay` 和 `C143_StoneBuyer`，后者提供一次可选购买。它的测试 `server/__tests__/C143_StoneBuyer-session.test.ts` 通过 `lessons` 从手牌打出这张卡。

若打出时必须执行行动，先在副本上模拟必然发生的变化。再检查行动目标。`prerequisiteCheck` 没有 `actionHooks`，用领域校验器检查布局与库存。若此处无法判断围篱所需的木材，留给行动计价。若行动找不到可行方案，该步骤会阻塞到玩家撤销。若其他卡能改变价格，给改良卡注册手牌监听器（`zones: ['hand']`）。在 `improvement` 的 `isDoable` 阶段匹配 `choice === CARD_ID`。用当前 hook 检查方案。若没有能启动的方案，返回 `{ doable: false }`。购买计价时用 `reserveResources` 留出必需的资源（`G002_BorrowedPlow`）。

购卡后必须围栏时，可用 `effect.purchaseFence` 生成农场副本和围栏规则。玩家可取消摆放，返回购卡菜单。服务器验证玩家提交的布局，预留围栏费用后再扣费、传牌。`onBuy` 把 `ctx.preparedFence` 传给围栏动作。C001 只在副本中拆除自己的普通栅栏。新布局必须能安置全部动物。见 [ADR 0074](adr/0074-fence-boundaries-and-adjacency.md)。

| `meta` 字段 | 作用 |
|---|---|
| `cost` / `altCosts` | 费用或替代费用（`shared/contract/cards.ts`） |
| `vp` | 卡面分数 |
| `extraVp` | 只是展示标记；奖励分来自 `computeBonusScore` 或 `bonus-vp` |
| `prerequisite` | 卡面文字，会被解析成检查。无法识别的子句会直接通过，所以其他情况用 `occupationPrerequisites` / `improvementPrerequisites`（`{ min, max }`）、`maxRound` 或 `impl.prerequisiteCheck` |
| `players` | 发牌池过滤，例如 `'3+'` |
| `category` | 仅用于展示：卡面印刷的类别图标，取值见 `CARD_CATEGORIES`（`shared/contract/cards.ts`）；图鉴也按它筛选 |
| `exchanges` | 声明式兑换（§4.9） |

### 4.3 在轮次或收获的某个阶段

声明 `impl.effect.<hook>: (state, player, ctx?) => ActionFlow | void`。hook 名称及其顺序列在 `shared/cards/card-effects.ts` 和 [hooks](architecture/hooks_zh.md#阶段-hook)。每个阶段 hook 都开一个 Stage Dispatch 窗口：每个玩家一个 trigger-select，来源在进入窗口时冻结。

卡面时机写法相同，就挂同一个 hook（[ADR 0055](adr/0055-same-timing-sources-resolve-by-a-seat-setting.md)）：

| 卡面时机 | Hook |
|---|---|
| "At the end of each work phase"、"at the end of the work phases of rounds N" | `onAllWorkersPlaced`（`E023_Apiary`） |
| "After each work phase"、"immediately before the returning home phase" | `onBeforeReturnHome`（`B117_Informant`） |
| "At the start of the returning home phase" | `onStartReturnHome`（`A157_Bohemian`） |
| "In the returning home phase (of each round)" | `onReturnHome`（`D107_Bellfounder`） |
| "Immediately after each returning home phase" | `onAfterReturnHome`（`D018_SteamPlow`） |
| "During each harvest feeding phase"、"in the feeding phase of each harvest" | `onHarvestFeedingPhase`（`CWM005_BeeKeeper`） |
| "At the end of each round"、"at the end of round N" | `onRoundEnd`（`B053_SculptureCourse`） |
| "After each round" | `onAfterRoundEnd`（`D167_PureBreeder`） |

门禁 `shared/cards/__tests__/printed-timing-hooks.test.ts` 检查这些写法，以及收获和准备阶段的写法。田间阶段的效果按它读取的数据放在收割之前或之后；由其他机制实现的时机（例如喂养阶段的兑换）在门禁里登记，并写明实现机制。

- 准备阶段的窗口用纯函数 `effect.stageEligibility[hook]` 过滤来源（`E111_Recluse`）。
- `handHooks` 让手牌也能触发，`onBuy`、`onEndTurn` 和 `onBeforeEndGame` 除外（§4.20）。
- 收获开始的范例是 `E110_Dentist`（`onStartHarvest`）。
- 座位设置开启时（缺省），只获得非动物货物或把货物放到卡上的必选效果，会先于玩家排序自动结算；只做记录的效果无论设置开关都这样结算（[ADR 0055](adr/0055-same-timing-sources-resolve-by-a-seat-setting.md)）；不要依赖出牌顺序。每次收获的记账放在按轮次区分的卡牌状态里（`C062_CookeryExtension`；田地选择带上所属轮次，见 `A112_ScytheWorker`），随机抽取放在 action leaf 里（`M104_WildHarvest`），都不要写在阶段 hook 本身。
- 阶段 hook 返回的 flow 根节点为 optional 时，整个激活都可跳过；跳过的激活不执行 hook，hook 写入的状态随之丢失。要保留清零计数器这类写入，把 optional leaf 放进 `seq` 再返回（`G151_BuildingPlanner`）。
- 测试：`E090_E127-parity-session.test.ts` 走到第 4 轮收获（§5）；`harvest-late-reaction-windows-session.test.ts` 用两张同时机的卡测两种顺序。

### 4.4 "You may pay X to get Y"

返回 `payGainNode({ cardId, cost, gain })` 或 `payGainFlow(...)`，即一个可选的 `seq`：先 `pay` 再 `gain`。玩家会看到这个选项和 `__skip__`。

- 若只是可选的付费换资源，付不起时引擎会跳过整个可选节点。若付费后要执行行动，先预留费用。确认行动能开始后再提供选项（§4.15）。
- 卡面条件不满足时返回 `undefined`。
- 卡牌层的 `seq[pay, gain]` 是认可的形状；[hooks](architecture/hooks_zh.md#pay-child-不变量) 里的"禁止形状"说的是宿主行动自己的 `pay` 子节点。
- 范例：`D101_SugarBaker`（带 `followUp`）和 `E110_Dentist`。
- 测试：`D101_SugarBaker-session.test.ts`，配合 `_helpers/trigger-select.ts` 里的 `resolveNonSkipChoice` / `resolveSkipChoice`。

### 4.5 对其他玩家作出反应

`scope: 'opponent'` 或 `'any'`。在 handler 的上下文里，`player` 是行动的玩家，`ownerPlayer` 是卡的拥有者。始终由拥有者选择，Pass 也属于拥有者。

| 订阅 | 未指定目标的返回 flow 由谁执行 |
|---|---|
| `actionSpaces` 或 `place-farmer`，`before` | 行动者 |
| 规则 `actions` 的 `before`；所有 `immediatelyAfter` / `after` | 拥有者 |

指定玩家的方式：

- flow 节点上的 `targetPlayerId` 让整棵子树换主（行动者、付款者和选择者）。这是与 phase 无关的写法；见 `D149_CasualWorker` 和 `E160_KelpGatherer`。
- `gain` 的参数：`recipientPlayerId` 指定接收者，`payerId` 从该玩家转移，`recipientMode: 'others'` 给其他每个玩家（`B138_ForestGuardian`、`C051_FishingNet`）。
- leaf 上的 `actionContext.targetPlayerId` 只对 `special-effect` 和 `bonus-vp` 有效。

测试：`E160_KelpGatherer-session.test.ts`（配合 `confirmPlayerSwitch`）和 `A132_Publican-session.test.ts`。

### 4.6 持续性 modifier

| 卡面文字 | 机制 | 范例 |
|---|---|---|
| 牧场能容纳更多动物 | `effect.computePastureCapacityModifiers` 返回 `{ sourceCard, kind: 'additive', apply }` | `A012_DrinkingTrough` |
| 任何东西更便宜、更贵或改用别的资源支付 | 支付管线（§4.14） | `A088_HedgeKeeper`、`A143_Stonecutter` |
| 收割产量更多 | `registerHarvestCountModifier`；它不过滤归属，所以要检查卡已打出、所选田地属于本次收获的轮次，且 `state.roundPhase` 为 `field`。卡面指定作物时返回 `crop`，因为一块卡牌田可以放两种作物；「从每块选定的田多收 1 个某作物」用 `harvestExtraFieldCrop`，它已包含这些检查 | `E073_Scythe`、`W022_VegetableCart` |
| 改从公共供应区拿田里的作物 | `registerHarvestSupplySubstitution`；它同样不过滤归属。作物留在田里，玩家得到这块田本次会收走的数量，这些作物不算收获。选择只提供 `plannedReapCrops()` 显示本次收割会从中拿走该作物的田，并在 `onHarvestFieldPhase` 询问，使阶段开始时的数量选择已经结算 | `G067_GiantScarecrow`、`H113_Gardener` |
| 喂养所需更少 | `registerHarvestFeedingRequirementModifier`（只对已打出的卡） | `E159_OldMiser` |
| 繁殖门槛 | `effect.computeBreedThreshold`；取最小值 | `E084_DollysMother` |
| 牧场以外的动物也能繁殖（Irrigation） | `effect.computeBreedingPlaces`：给出动物区域及其水量，可减少亲本数、限定物种，或让 `oneBirthFor` 相同的位置合计只生 1 只；`getWateredStables()` 列出有水的马厩 | `W090_UpgradedStable`、`W060_BreedingStable` |
| 额外的房间容量 | `effect.computeExtraRoomCapacity` | `B010_Caravan` |

### 4.7 每回合、每轮或每次收获一次

- **每个 Turn 一次：** `helpers/turn-token.ts` 里的 `isUsedThisTurn` / `markUsedThisTurnLeaf`（`A074_StableTree`）。
- **每轮一次：** 检查 `helpers/round-token.ts` 的 `isUsedThisRound`，并把 `markUsedThisRoundLeaf` 与效果一起返回；记录的是轮次编号，不需要重置（`W023_HouseBrew`、`W076_ConveyorChute`）。其他 `special-effect` 种类有 `set-extra-data`、`increment-extra-data`、`set-counter` 和 `increment-counter`。
- **每次收获一次的兑换：** `helpers/stage-effects.ts` 里的 `createSingleHarvestExchange`（`B101_FurnitureCarpenter`）。
- 测试：`D122_ClayCarrier-session.test.ts`。

### 4.8 终局分数

- `effect.computeBonusScore(state, player, { categories })` 返回一个数字（`A098_StableArchitect`）。
- 游戏过程中获得的分数用 `bonus-vp` leaf。
- 卡免除负分：`getRuleContributions().negativeScoreCategories` 列出仍会计负分的类别。计分在其他卡读取分数前把其余负分条目提到 0，并跳过其他卡给该玩家的负分（`H132_YeomanFarmer`）。
- 测试里断言 `resp.scores` 的 `cardBonusVp` 分类。

### 4.9 随时能力与兑换

- **静态兑换：** `meta.exchanges: [{ from, to, max?, sourceId, triggers: ['anytime' | 'harvest' | 'bake-bread'] }]`（`C109_SchnappsDistiller`）。`bake-bread` 配方可以在谷物之外再付其他货物；每用一次付整个 `from`，`max` 按次数计（`G061_PaperOven`）。
- **有条件的配方：** `actions: ['compute-exchanges'], phases: ['computeExchanges']` 返回 `{ extraExchanges }`（`B101_FurnitureCarpenter`）。
- **限定兑换。** 在 `exchange` 叶子的 `actionContext.tradeIds` 中列出允许的来源 ID。用 `maxTradeTimesBySourceId` 限制次数。预览和菜单应列出相同的兑换。若只能支付其他兑换，不弹出可选提示（`E053_BoarSpear`）。
- **自由形式的随时 flow：** `actions: ['anytime'], phases: ['anytime']`。listener 的 `id` 就是传给 `takeAnytimeAction` 的随时行动 ID（`D122_ClayCarrier`）。
- **计分之前：** `preScoring: true | 'only'`。

### 4.10 未来的资源与报价

- 放在未来轮次格上的资源：`futureMeeplesNode`（`A046_ClawKnife`）。
- 放在未来轮次格上的马厩、栅栏或房间：条目写 `resources: { stable }`、`resources: { fence }` 或 `roomType`。到该轮开始时，核心把每个马厩作为可选建造提供：默认免费，条目设了 `actionContext.exactCost` 时按它支付，其他马厩折扣照常生效（`CWM045_StableDeliveryman`）。`fence` 条目只在轮次格上做标记：卡牌用 `getRuleContributions().reservedSupply.fence` 留住这些栅栏，并在 `onRoundStart` 里提供建造（`G151_BuildingPlanner`）。
- 卡面写了往未来轮次格放 Goods 的卡，声明 `meta.placesFutureRoundGoods: true`；以后才放、或从玩家自己库存放的卡也要声明。马厩、栅栏、田、房间、人、客人和板块不是 Goods。对这类卡作出反应的卡读取打出卡的定义（`G047_CrystalBall`）。
- 主人每次从公共供应区往未来轮次格放食物时额外加的食物：`getRuleContributions().futureRoundFoodBonus`。排程点在这次放了食物的每一格上加这些食物，记为该卡自己的条目，放物卡的条件和移除都不影响它们。食物来自玩家自己库存的请求设置 `fromPlayerSupply: true`，不加食物（`B093_Confidant`、`G140_Acater`）。
- 一次性的未来购买：在 `onBuy` 里用 `scheduleOffersNode`，在 `onRoundStart` 上配 `scheduledOffersRoundStartFlow`（`D069_SmallGreenhouse`）。
- 只在某一轮生效的公式：`effect.timedRules`（`C155_FoodDistributor`）。

### 4.11 从累积格拿走一部分

- `helpers/partial-take.ts` 里的 `createPartialTakeFromSpaceLeaf({ sourceCard, targetSpaceId, resource, amount })`（`B081_Handcart`、`E005_NightLoot`）。
- `collect` 从 `actionContext.targetSpaceId` 指定的格子取物，省略时取当前格。省略取量参数时拿走整堆。要取指定种类的全部货物，可写 `actionContext: { targetSpaceId, resourceTypes: ['wood', 'clay'] }`。单独取物不会放人或触发用格效果。
- 若重复用格时只收取指定数量，把本次应收的货物传给 `createRepeatedCollectionLeaf`。保留用格反应，把刚归还的货物留在格上（`CWM048_SundayWorker`）。若 `collect` 监听器只响应实际用格，用 `helpers/partial-take.ts` 的 `isSpaceUseCollection(actionContext)` 判断。
- 同一次从一格拿取多种货物时，用 `resources: { reed: 2, stone: 2 }` 替换 `resource, amount`，每项填写正整数。收取前检查各项库存，只要有一项不足，整次收取就会失败。成功时只产生一笔包含所有所取货物的 `resource.moved`。
- 卡牌放到非累积格上的货物归下一个使用者，卡面没写也一样。注册 `helpers/next-user-goods.ts` 的 `nextUserCollects(CARD_ID, resource)`（`G119_TimberWorker`）。放货后这张卡自己还要用该格时，先付货，用完再放（`H028_DaycareCenter`）。
- 空的累积格只拦放人。用格开始时格上有货、随后被某个效果移走最后一件时，使用者自己的 `collect` 照常执行，但拿不到货物；对这次用格的反应照常结算。由谁移走不影响结果：可以是其他玩家的拿取（`H074_Spinney`），也可以是使用者自己的卡（`E166_Roastmaster`）。这样移走货物的卡，要分别测试格上只剩一件和仍有余量的情况。

### 4.12 卡上的资源、动物或作物

- **资源：** `store-on-card` leaf，用 `getStoredResource` 和 `take-from-card` 读回（`E052_Cubbyhole`）。"随时取走卡上的资源"用 `helpers/card-resource-withdrawal.ts` 里的 `cardResourceWithdrawal`（`CWM096_OakCask`）。卡牌自己的 `exchange` 把产物放到卡上时，由本卡的 `mandatory` `immediatelyAfter` 监听带 `fromPlayerSupply: true` 存入：若写成 flow 的后一步，普通反应待选时产物还在个人供应里，玩家能把它花掉（`Major_Moor_BiogasPlant`）。卡离场时，`returnCardToBoard` 丢弃仍在卡上的资源。磨坊上的货物走 `helpers/mill.ts`：`millBonusFlow` 把磨坊奖励放到空磨坊上，每个收获周期只放一次；`unloadMillsFlow` 取走已装货磨坊上的货物并建造其中的水渠（`W039_MillwrightsTools`、`W108_BeatenPath`）。
- **从个人库存存入卡牌**时，给 `store-on-card` 传入 `params: { fromPlayerSupply: true, food: 1 }`（`E027_PiggyBank`）。只传非动物货物，数量须为正整数。该步骤先核对全部数量，再一次转移并发出一条 `resource.moved`。
- **农场上的资源：** 未使用格子上的一个 token 用 `helpers/farm-token-selection.ts` 里的 `farmTokenSelection`（`CWM064_Bonre`）；每个房间一个标记用 `helpers/room-food-markers.ts` 里的 `roomFoodMarkers`（`CWM071_Cookies`）。
- **动物：** `meta.animalHolder: true`，并用 `effect.onComputeAnimalZones` 添加一个 `card:<id>` 区域（`B012_Stockyard`）。
  容量全部来自实体农场格时使用 `buildFarmyardCardAnimalZone()`。绑定单格的区域传入 `farmPosition`（`M034_HomeWood`），汇总区域传入总容量（`A011_MudPatch`）。见[动物区域](architecture/domain_zh.md)。
- **离开农场、只在计分时计入的动物：** 用卡牌私有行动从库存移到卡牌自己的状态（只取未安置的动物，并发出 `resource.moved`），并通过 `getRuleContributions().heldAnimals` 返回；计分时它们重新计入每个类别与奖励（`CWM057_AnimalNursery`）。新生动物在安置本次出生的整理之前、于 `reorganize` 的 `before` listener 中提供选择：`breed` 的完成反应要等这次整理之后才运行。
- **放在卡上、仍算作玩家作物的作物：** 用 `pay` 加 `store-on-card` 移到卡上，并通过 `getRuleContributions().heldCrops` 返回。谷物和蔬菜类别会计入它们；在库存之外统计玩家作物的卡加上 `getHeldCropCount()`；支付和「in your supply」条件都看不到它们（`G153_HenKeeper`）。
- **作物：** 修订版和经典版卡田都用 `makeCardFieldImpl`。卡牌可限制本田允许播种的轮次（`CFL006_EndiveField`；[cards](architecture/cards_zh.md#card-field-与-logical-field-seam)）。放有本卡作物期间算作田地的农场格，用 `registerCardFarmyardFields` 和 `plantCardFarmyardField`（`B072_LoveforAgriculture`）；卡面称为“不算田”的种植格仍是 `non-field-crop-space` 状态（`M111_NoTillFarming`）。Irrigation 对局中卡牌田不放食物，向 `makeCardFieldImpl` 传入 `water` 的卡除外：播种作物时按该数量在卡上放食物，食物按农田板块的规则离开（`W034_Floodplain`）。

### 4.13 还没放置的人，以及 "place another person"

- **还剩几个人、最后一个人、所有人都已放置：** 读取 `actions/guest-turns.ts` 里的 `peopleLeftToPlace()`，不能只看 `workersAvailable()`：待放置的 Guest 也是还没放置的人（`E131_MarketMaster`、`M057_Taps`）。
- **"Place another person"：** 以 `peopleLeftToPlace() > 0` 为条件，返回一个 `place-farmer` leaf，`sourceCard` 是这张卡；卡上的人则用 `spend-worker`。放置本身会让玩家选家庭成员或待放置的 Guest（`C042_RavenousHunger`、`D103_CanalBoatman`）。如果放置之前还有别的步骤，改用 `canStartGrantedAction` 检查 `place-farmer` leaf（`W076_ConveyorChute`）。没有家庭成员可用时，用 `computePersonPlacements` 计算约束要传 `ignoreWorkerAvailability`；它包含 Irrigation 对局中可用苹果酒进入的格。
- 预览时，`isDoable` 和 `computeReplace` 都要计算**这次放置后**的剩余人数。普通放置先预留一名家庭成员。若放置 Guest，先用 `findDispatchableGuest` 和 `guestMayEnter` 确认该 Guest 能进目标格，再从预计人数中排除该 Guest。供应区的人不占用家庭成员。放置完成后直接计数（`A094_LazySowman`、`A94_LazySowman-session.test.ts`）。
- **新生儿。** 付费让新生儿本轮行动的选项只在 `work` 阶段开放（`A092_AdoptiveParents`）。若卡牌允许收获时增长，仍保留增长选项。工人回家后不再传 `holdNewbornOnCard`。准入和执行用同一份上下文。验证新成员下一轮可用（`H085_VillageBeauty`）。
- 测试：`guest-mixed-edition-session.test.ts`。

### 4.14 费用与支付

所有费用都走同一条支付管线（[payment](architecture/payment_zh.md)）。卡通过声明 modifier 或回应 `computeCosts` 来改变费用，再由管线枚举各种支付方式；卡自己从不直接扣资源。`appliesTo` 和 `costType` 的取值是 `construct`、`renovation`、`fencing`、`stables`、`plow`、`occupation`、`major-improvement` 或 `minor-improvement`。

| 卡面文字 | 机制 | 范例 |
|---|---|---|
| 建房、翻修、围栏、建马厩或犁地时 "Pay X instead of Y"、"N of them are free" | `impl.modifiers`，`type: 'trade'`，带 `appliesTo`、`from`、`to` 和 `max`。`scope: 'unit'` 按每间房、每段围栏或每个马厩生效，`'action'` 每次行动生效一次 | `A016_RammedClay`、`CWM011_Contractor` |
| 仅限指定行动的折扣 | 在 `computeCosts` 监听器上设置 `requiresTrueAction: true`，让不算作该行动的额外建造在匹配费用时就跳过它。检查能否建造和实际建造时传入相同的 `actionContext`。 | `A088_HedgeKeeper`、`A170_Hayward` |
| "You no longer need X" | `impl.modifiers`，`type: 'remove-resource'` | `C014_StrawThatchedRoof` |
| 房间价格取决于房屋类型，或每间房的折扣 | `actions: ['construct'], phases: ['computeCosts']` 返回 `trades`，用 `helpers/construct-cost.ts` 构造（`constructUnitPriceTrade`、`constructUnitDiscountTrade`、`constructedRoomMaterial`） | `B126_Carpenter`、`CWM027_Heiress` |
| 翻修折扣 | `actions: ['renovate-house'], phases: ['computeCosts']` 返回 `bonuses`，用 `helpers/renovation-cost.ts` 构造（`sourcedMandatoryBonus`、`sourcedMandatoryBonusChoices`、`selectedRenovationTarget`） | `D081_RoofLadder`、`B128_Plumber` |
| 围栏、犁地或其他行动上的固定折扣或加价 | `computeCosts` 返回 `costs` 增量，并同时返回等额的 `costAttribution`；静态门禁会拒绝只有 `costs` 没有它的写法。围栏行动按每个围法询问一次，围法在 `params.newFenceEdges` 和 `newPalisadeEdges` 中：只针对部分栅栏的折扣按它们计算；没有它们时不要返回估算值。围栏监听要用 `fenceCostVariesBy` 声明价格变化取决于什么：`'nothing'`（每种围法都一样）、`'count'`（建造的栅栏数）、`'edge'`（每根栅栏的位置）或 `'pasture'`（每个新牧场加价）。这样围栏行动前的检查会跳过已知付不起的价格，并会考虑围两块地或分隔牧场更便宜的情形；不声明时，它逐个计价每一块地，可能漏掉更便宜的围法。只有已知结果无法判断时，检查才询问某个价格是否付得起；它按栅栏供应和行动限制允许的最少木栅栏给每种围法定价。所以价格越低必须越容易付（一次抵 2 木材的换算要再配一条抵 1 木材的换算，处理零头，写法见 `F116_Stonepiler`），木栅栏也不能比栅栏便宜 | `C016_FieldFences`、`C088_CarpentersApprentice`、`G031_ScorchedEarth`、`C037_DwellingMound` |
| 改良或职业更便宜，或改付别的东西 | `actions: ['improvement']` 或 `['occupation']`，`phases: ['computeCosts']`，配合 `deriveCardCostCandidate`，用 `PaymentSolver.discountCardCostCandidate` 构造。同一项印刷费用下，支付器会删除同类货物付得更多的方案，因此减费总是减满；即使返回多个候选，玩家也看不到少减的选项 | `A143_Stonecutter`、`E060_WorkingGloves`、`D096_Furnisher`（"up to 1 <WOOD> less"） |
| 卡自身的费用取决于对局状态 | `impl.getBaseCosts` | `B036_Bottles` |
| 卡面印着几种费用可选 | `meta.altCosts` | `A004_Baseboards` |
| "You can use goods from … to pay" | 由 `computeCosts` 返回 `paymentResourceProviders`。行动格库存使用 `consume.type: 'actionSpace'`，玩家卡上的资源计数器使用 `'cardCounter'`。结算时按所选来源扣除库存并记录实际支付的货物 | `B155_ArtTeacher`、[支付](architecture/payment_zh.md) |
| "Use the <FUEL> on this card to heat your House"，或把其他货物当燃料用 | 同样由 `computeCosts` 返回 `paymentResourceProviders`，监听声明 `actions: ['heating']`。每个货物必须抵付 1 个 `fuel`（`costAmount: 1, paymentAmount: 1`）。供暖对话框为每个来源单独列一行，玩家决定各来源支付多少。卡牌来源只支付房屋的需求，不支付其他卡额外要求的燃料。供暖不读取 `computeCosts` 的其他结果：改变需求的卡声明 `heatingRoomDiscount` 或其他供暖字段 | `Major_Moor_BiogasPlant`、[游戏变体](architecture/shared-other_zh.md#游戏变体) |
| 以放弃某物换取减费，例如退还房间换免费栅栏 | `computeCosts` 返回一个 `bonuses` 项，其 `choices` 包含表示放弃的 `{ discount: {} }`，并设 `trackChoiceIndex` 与 `choiceAffectsState`；单纯的 `optional` 减免会被当作更贵的付款剪掉。`pay` 的 `after` 监听读取 `bonusChoiceIndex` 后再放弃该物 | `CWM075_Downsizing` |
| 以退回一张已打出的卡代替全部费用 | `computeCosts` 返回 `returnInstead: { sourceCard, cardIds }`；管线为每张卡给出一种支付方式，退回与建造属于同一次购买。`pay` 监听读取 `returnedCardId` 和 `bonusSources`，记录一次性使用 | `G027_Negotiation` |
| 存在卡上、圈地时「不花费用」的栅栏 | `getRuleContributions` 返回 `reservedSupply.fence` 和带计数器键的 `fallbackFenceSupply`；圈地在普通库存用完后免费取用它们，打出时授予的圈地也一样。可选的 `before` xor（`reserve-fence-supply` 叶子）让玩家先取卡上的（[payment](architecture/payment_zh.md)） | `E074_AshTrees` |
| 弃置货物 | 数量已知时，通过 `params` 把货物传给 `discard-goods`。用 `canStartGrantedAction` 检查同一行动。若禁止弃置，不提供该选项。若只需弃置多余货物，没有多余货物时跳过该步骤。弃置不触发支付奖励。 | `D107_Bellfounder`、`D129_LumberVirtuoso`、`E086_PenBuilder` |
| "Each time you pay …"、"each time another player pays …" | `actions: ['pay'], phases: ['after']`；上下文里的 `costType` 表示支付目的，`helpers/event-provenance.ts` 里的 `sumActualPaidResource` / `sumResourcePaid` 读取数量，前者包含卡牌等其他来源代付的货物。建房也通过这个 `pay` 付款，不要再用 `construct` 监听重复奖励同一笔费用。弃置不是支付：监听 `events: ['resource.moved']`，核对 `reason: 'discard'` 和 `from` 里的玩家 | `E122_Cottar`、`D171_SeniorTeacher` |
| 计分时按持有的资源给分，且每个资源只能为一张卡计分 | `effect.computeCostedBonus` 返回 `{ cost, score }` 档位 | `Major_Pottery`、`CWM086_GlassblowersShop` |

卡牌授予围栏行动或改变费用时，检查整个流程。

1. 预检围栏行动时，传入与 leaf 相同的 `actionContext` 和 `sourceCard`。卡上预留的栅栏见 §4.15。
2. 核对确认按钮的 `fencePlan`。选布局前只计入 `fenceCostVariesBy` 为 `'nothing'` 的卡牌费用监听器。显示固定减免、换货比例和上限。单列可选减免（`G016_ImportedTimber`、`H016_CarpentersBrace`、`F082_VillageSchool`）。选定边后，核对报价和实际付款。若启用 `suppressTerrainRegions`，只围住地形不收新增牧场费（`G031_ScorchedEarth`）。
3. 测试木材已减到零时再叠加强制减免（`CWM075_Downsizing` 与 `H076_Sawhorse`）。减至零即止的折扣用 `capDiscountAtCost`。保留原付款选项及退房效果。第二次减免未生效，不记来源。精确替代和费用上下限仍须满足。

测试：`A123_FrameBuilder-construct-session.test.ts`、`E60_WorkingGloves-session.test.ts`、`workshop-timing-payment-session.test.ts`。

### 4.15 授予一个行动

卡通过返回某个规则行动的 leaf 来授予它：`plow`、`sow`、`construct`、`stables`、`fence`、`renovate-house`、`family-growth`、`bake-bread`、`improvement` 或 `occupation`，Irrigation 对局中还有 `build-canals`、`plant-fruit-trees`、`grow-fruit-trees`、`cut-fruit-trees` 和 `press-fruit`。这个 leaf 只执行该行动，不会使用平时提供它的行动格（[actions：effect 与内部行动](architecture/actions_zh.md#effect-与内部行动)）。要执行某个行动格的全部效果而不算使用它，返回 `helpers/space-effects.ts` 的 `spaceEffectsFlow`（`W059_WaterWheel`、`W030_WaterYoke`）。

逐个检查分支。预检与执行使用相同的卡牌 ID、`actionId`、`params` 和 `actionContext`。预检的 `cardId` 对应 leaf 的 `sourceCard`。见[卡牌 helper](architecture/cards_zh.md#sharedcardshelpers-中的-helper)。

| 卡牌授予的内容 | 检查方式 |
|---|---|
| 一个行动 | 给 `helpers/granted-action.ts` 的 `canStartGrantedAction` 传入当前 hook。 |
| 付费后执行行动 | 给 `canStartAfterFee` 传入 `fee`（`D017_DrillHarrow`）。若目标查询接收 `reserve`，就在该处预留费用（`CWM023_ForestFarmer`、`C150_ParrotBreeder`）。只预留一次。 |
| 收进场费的自定义行动格 | 用 `helpers/reserved-resources.ts` 的 `evaluateWithReservedResources`。检查时使用回调传入的对局和玩家。假设玩家有 `G031_ScorchedEarth` 和 4 木材。用 `D170_FoldBuilder` 围一个新牧场时，卡主需要 2 食物。其他玩家还要付进场费，共需 3 食物。 |
| 新建单格牧场 | 给 `helpers/one-space-fence.ts` 的 `canFenceOneNewSpace` 传入本卡限制（`CWM099_PigWallow`、`B002_MiniPasture`）。 |
| 围建时可选卡上的免费栅栏 | 用 `helpers/fence-admission.ts` 的 `canStartFencingWithCardSupply` 试算预留数量。实际建造时由玩家选数量（`A170_Hayward`）。计入 `fallbackFenceSupply`（`E074_AshTrees`）。排除扣下的栅栏（`CWM021_FenceDealer`）和已送出的栅栏（`CFL060_VirtuousHero`）。 |

预检和建造传入同一份 `fencePolicy`。由领域校验器判断封闭和共边。天然边界能围成牧场，不消耗栅栏（`G012_EelFarm`）。玩家可以当次或以后在天然边界上补栏。补栏照常消耗栅栏并付费，单独补栏不会新增牧场。分别统计新牧场数和新建栅栏数（§4.18、[ADR 0074](adr/0074-fence-boundaries-and-adjacency.md)）。

- **价格：** `exactCost: {}` 表示免费，`exactCost: { food: 1 }` 固定价格。农场类行动从 `actionContext` 读取（`C149_ResourceRecycler`、`A001_Shelter`）；`occupation` 从 `params` 读取（`C028_TeachersDesk`）。`build-canals` 的 `exactCost` 还包含上限：`{ wood: 1, max: 3 }`；免费建 1 段水渠是 `{ max: 1 }`。`improvement` 的 `params.returnOnlyPurchases` 让列出的购买必须交出费用里退卡方案的一张卡，并去掉其他卡提供的「改为退卡」方案；配合 `exactCost: {}` 时退卡就是全部费用，例如 `F027_Heatwave` 把 Fireplace 升级为 Cooking Hearth。
- **限制：** `plow`、`construct` 和 `stables` 用 `allowedTiles` 把本 leaf 限制在列出的格子（`G002_BorrowedPlow`、`H002_HouseExtension`、`G089_BarnMaster`），`construct` 用 `maxRooms`，`stables` 用 `max`（它的 `zoneFilter` 只接受 `pasture-1`，即 `A001_Shelter` 的 1 格牧场），卡面写明 `<FIELD>` 的 `sow` 用 `fieldsOnly: true`，排除不是田地的种植格（`D003_Furrows`、`D115_FodderPlanter`），`improvement` 用 `types` 和 `params.allowedPurchases`（`A027_OvenSite`），`fence` 用 `fencePolicy`（`B002_MiniPasture`；[actions：围栏策略](architecture/actions_zh.md#围栏段与-policy)），不需要房间的 `family-growth` 用 `skipRoomCheck`（`B127_Seducer`），`renovate-house` 用 `params.selectedOption`（`clay` 或 `stone`）指定目标，此时即使其他卡追加目标也不再让玩家选择（`D013_Trowel`）。`computeLockedFarmTiles` 对所有农场行动锁定格子，锁定期间也会挡住其他卡在建造前给予的犁地（`B038_FutureBuildingSite`）；只限制本卡自己的 leaf 时用 `allowedTiles`。
- **是否算作该行动：** `actionContext.trueAction: false` 表示这个效果不算作执行了该具名行动，所以 "each time you take the X action" 的反应不会触发。卡面授予的就是具名行动本身时不要设置它（[session：Turn Scope](architecture/session_zh.md#turn-scope-与行动执行作用域)）。设在 `place-farmer` 叶子上时只针对放置本身，人物进入的行动格仍算执行了该格的行动。
- **同一个人使用两个格：** 提供第二格之前，用 `canUseLinkedSpace(context, use)` 检查准入。用同一份 `sourceCard`、`targetSpaceId` 和首格的 `personUse` 回执返回 `createLinkedSpaceUseLeaf(use)`。第二格执行自己的行动、费用和用格反应。人离开时释放两格。见 `helpers/linked-space-use.ts` 与 `C023_JobContract`。
- **把人放到行动格上：** `place-farmer-on-space` 把另一个人放到固定的行动格（`CWM061_BackDoor`）；`helpers/jump-leaf.ts` 里的 `jumpLeaf` 移动一个已放置的人（`A129_Swagman`）；`recall-placed-worker` 把一个人收回（`D094_HenpeckedHusband`）。

### 4.16 选择与农场选取

- **多个效果选一个：** `xor` flow；给每个子节点设置 `choiceLabelKey`，让各选项的文字不同（`B026_AgrarianFences`）。动态过滤后只剩一个子节点时直接返回它（`CWM018_ExpertBuilder`）。
- **一组值的菜单：** `emit-choice` leaf，`params.options: [{ value, labelKey, labelParams }]`；`requiresExplicitChoice: true` 表示只剩一个选项时也要询问。答案交给 `effect.resolveChoice(state, player, choice)`，它可以返回下一个 flow，包括再一个 `emit-choice`（`B003_Moonshine`、`CWM114_WineCloset`、`CWM045_StableDeliveryman`）。
- **动态菜单。** 打开卡牌菜单和执行 `projectInteractionRequest` 时共用候选函数。对 `emit-choice`，把原选项和当前选项传给 `refreshChoiceOptions`。它保留原顺序，禁用失效选项，追加新选项。随时行动可能用完最后一个马厩。此时 `CWM045_StableDeliveryman` 只允许「停止」。分割牧场后，`CWM074_Donkey` 会增加候选牧场。随时行动或其他玩家完成的出售也可能增加货物。若因此失去最后一个目标，`CFL047_FarmLawyer` 检查 `afterAnytime` 并提供「继续」，让效果在没有目标时结束。
- **农场格子：** `selection` leaf，`actionContext: { selectionKind: 'farm-position', selectionEffect, minSelections, maxSelections, selectableTiles }`，再用 `shared/actions/helpers/selection-effect-registry.ts` 里的 `registerSelectionEffect` / `registerSelectionValidator` 定义选中后做什么、哪些选法合法（`A070_LiftingMachine`、`CWM103_Raspberries`）。选的是未使用格时，再加 `registerSelectionCandidates`，让尚未接受的效果和打开的提示都跟上随时行动空出或占用的格子（`M064_FamilyBurialPlot`）。测试里用 `commitSelectionChoice(i, { positions: ['row-col'] })` 作答。已接受的 optional `sow` 已锁定唯一田地和唯一作物（`minSelections: 1, maxSelections: 1`）时，设置 `actionContext.autoResolveSingleSelection: true`，确认后直接落种而不再弹二次选田（`E070_CropRotationField`、`CWM014_CropRotator`）。

### 4.17 让一个行动可以执行或不能执行

| 卡面文字 | 机制 | 范例 |
|---|---|---|
| "You can no longer use …" | `phases: ['isDoable']` 加 `globalQuery: true`，当 `context.actionId` 是该行动格时返回 `{ doable: false }` | `D050_ForeignAid`、`CWM020_FarmSchoolGraduate` |
| "You can take action X even without …" | 订阅该行动的 `phases: ['isDoable']`，只在 `context.doable` 为 false 且卡能补上所缺的东西时返回 `{ doable: true }` | `A065_SeedPellets`、`D014_HammerCrusher` |
| "You can use an occupied space"，以及其他额外的放置目标 | `actions: ['place-farmer'], phases: ['computeArgs']` 返回 `extraOptions`，其 value 以 `OCCUPIED_SPACE_CHOICE_PREFIX` 开头。被占用者拿空的累积格不能靠 `isDoable` 重新开放；要在那里给出别的收益，在该格上用 `computeReplace`，并以 `actionSpaceUse.personUse` 区分这次进入的人 | `A025_Bassinet`、`CWM016_Diplomat`、`CWM013_Cowboy` |
| 不能打出某种改良，或买前要留出货物 | 在 `improvement` 的 `isDoable` 中按 `context.choice`（卡牌 ID）返回 `{ doable: false }` 或 `{ reserveResources }`。买前应付的货物由 `pay` 的 `before` listener 转移。 | `B176_VillageIdiot` |
| "You can also buy … there" | 改良购买候选只能经 `improvement` 的 `computeChoiceCandidates` 追加。在 `extraOptions` 中返回候选，由改良行动逐张校验。 | `C027_Blueprint` |

### 4.18 读取已经发生的事

| 卡需要知道 | 读取 | 范例 |
|---|---|---|
| 本次行动建了哪些房间或马厩 | `helpers/construction-events.ts`（`getRoomsBuiltThisAction`、`getActionRoomConstructions`、`getActionStableConstructions`） | `A093_BedMaker`、`CWM060_Attic` |
| 本次行动建了哪些围栏、新围住哪些格子 | `helpers/fence-events.ts`（`hasOrdinaryFenceBuiltEvent`、`countNewFenceEdges`、`getActionNewlyEnclosedPastureTiles`） | `CWM026_HedgeMaster` |
| 本次行动建了哪些水渠、建造前后的农场 | `helpers/canal-events.ts`（`countCanalsBuilt`、`getActionCanalOperations`；`positions` 是新水渠旁的格子） | `W082_DrainageGrate`、`W059_WaterWheel` |
| 种下或砍下哪些果树 | `helpers/fruit-tree-events.ts`（`getPlantedFruitTreeTiles`、`getCutFruitTrees`、`wasCutByCard`）。「4 级树」用 `shared/domain/fruit-trees.ts` 的 `isFullGrown(player, tree)` 判断，因为卡牌可以降低满级 | `W065_ManuredPit`、`W025_GraftingKnife`、`W075_PruningShears` |
| 本次行动把多少水果换成了食物或苹果酒 | `helpers/fruit-exchange.ts` 的 `countFruitTurnedInto`；监听器同时写明 `bake-bread` 时，才统计当面包烤掉的水果 | `W102_FruitCores`、`W106_HandPress` |
| 哪些农场格变成了已使用 | `events: ['farm.spacesUsed']` 配合 `helpers/farmyard-events.ts` 里的 `getActionNewlyUsedTiles` | `A040_PottersYard`、`CWM103_Raspberries` |
| 整个工作阶段获得或支付的数量，包含打出此卡之前的部分 | `helpers/work-phase-tally.ts` 的 `workPhaseTallyListener` 和 `readWorkPhaseTally`（§4.20） | `A053_Claypipe`、`F117_WoodGatherers` |
| 本 Turn 更早时建过什么 | `helpers/action-snapshot.ts` | `A074_StableTree` |
| 这是本轮第几个人使用该行动格 | `getSpaceUsePersonPlacementOrdinal`，以及 `helpers/round-placement.ts` 里的其他查询 | `A163_BuildingExpert` |
| 玩家场上的卡，按类型或能力查 | `helpers/card-type.ts`（`collectCardsAs`、`playerHasCardCapability`）；触发时冻结的数量用 `helpers/trigger-snapshot.ts` | `B133_VillagePeasant`、`B049_Scales` |
| 某个行动格是不是 Lessons 格 | `helpers/lessons-spaces.ts` 里的 `isLessonsSpaceId` | `D171_SeniorTeacher` |
| 某个行动格上有没有磨坊 | `helpers/action-space-categories.ts` 里的 `isMillSpace` | `W072_HopperFloor` |
| 玩家 Drink with a Friend 时抽到的次要发展卡 | `helpers/drink-with-friend.ts` 里的 `recordHandBeforeDraw` 和 `getCardDrawnWithFriend` | `W117_ToolLoan` |
| 卡自己的计数器、flag 和数据 | `helpers/card-state.ts`（`readCardExtraData`、`isCardFlagged`） | `D122_ClayCarrier` |
| 已使用和未使用的农场格 | `shared/domain/farmyard-usage.ts` 里的 `getUsedFarmyardTileKeys`；卡从不自己数格子。要在未使用的格上放东西时，提供同一文件里 `getUsableFarmyardTilePositions(player)` 给出的格，它排除了被卡锁定的格 | `B038_FutureBuildingSite`、`CWM103_Raspberries`、`H118_LandscapeArchitect` |
| 玩家已安置的各种动物数量 | `shared/domain/animals.ts` 里的 `getAssignedAnimalsByType(player, state)`，包含卡上的动物和由其他玩家的卡代养的动物。`helpers/farmyard-animals.ts` 里的 `farmyardAnimalCounts` 不含放在农场以外卡上的动物 | `B039_Loom` |
| 玩家能否安置自己的动物 | `shared/domain/animal-zones.ts` 里的 `canAccommodateAllAnimals` 和 `computeAnimalZones` | `D036_BreedRegistry` |
| 本次行动或整个事务的事件，以及是谁触发了反应 | `context.actionEvents`、`context.transactionEvents`、`context.eventQuery`；`context.triggerPlayer ?? context.player` | `D171_SeniorTeacher`、`A132_Publican` |
| 玩家通过任意途径获得的货物 | `actions: ['collect', 'gain', 'receive', 'exchange', 'reap']`，`phases: ['after']`。除兑换外都产生 `resource.moved`（`hasResourceMovedToPlayer`），兑换只产生 `resource.exchanged`（`hasExchangeGained`）。核对的是收货人，不是行动者；`hasExchangeGained` 要自己传判断 `gainedTo` 的条件。`reap` 只覆盖额外田地阶段；收获时还要响应 `onAfterReap`，读取 `harvestReapSummary[player.id].resources` | `B021_HayloftBarn` |
| 一次收割收走了什么 | `actions: ['reap']`：`immediatelyAfter` 按作物各运行一次，读取 `extraData.crop` 和 `amount`；`after` 整次运行一次，读取 `extraData.reapedCropAmounts`。后者用 `shared/actions/helpers/reap-listener.ts` 里的 `getReapedCropAmount` 读取。Irrigation 对局中，数量包含果树产出的 `fruit`，它没有单独的 `immediatelyAfter`；`getTreeFruit` 读取这一部分（`W074_PolePruner`）。从田里取得的食物不是作物，记为 `fieldFood`，这里和 `harvestReapSummary[player.id]` 里都有。`countReapedGoods` 统计收割到的全部货物。作物的普通 `gain` 不是收割 | `B132_EstateMaster`、`G167_BargainingHarvester` |
| 别的玩家通过任何行动把一张卡交到某位玩家手里（打出时传牌、`pass-minor-card-to-left`、`H025_Dismissal` 这类卡） | `events: ['card.passed'], phases: ['after']`；在 `context.ownActionEvents ?? context.actionEvents` 中读取每个 `card.passed` 的 `fromPlayerId`、`toPlayerId` 和 `cardId`，一张卡一个事件 | `M093_FarmhandsQuarters` |
| 已打出的卡移到左侧玩家面前 | `pass-minor-card-to-left` leaf，参数为 `params: { cardId, intoPlay: true }`。已得的分数留给交出它的玩家；新主人得到全新的卡牌状态，其中 `ENTERED_PLAY_ROUND_KEY` 记录轮次。`card.passed` 带有 `intoPlay`，等待卡牌进入手牌的卡会跳过它 | `W101_SaucerOfMilk` |

### 4.19 较少用到的 seam

| 卡需要 | Seam | 范例 |
|---|---|---|
| 此卡上有一个行动格，或每张宿主卡上各有一个行动格 | 用 `registerPlayerActionSpace` 的 `createDefinition` 或 `createDefinitions` 注册。注册只登记定义：`onBuy` 要从 `createPlayerActionSpaces(state)` 按格 ID 补上缺少的格，获得新宿主时也一样。否则该格要到存档重新加载后才出现，因此要测试打出后立即可用（`A039_Chapel`）。 | [玩家行动格](architecture/cards_zh.md) |
| 本轮多一个回合或多一个人 | `effect.contributeExtraTurn`，排在玩家自己的人之前时加 `extraTurnBeforeWorkers`；安排在之后某一轮的用 `timedRules` | `E093_Motivator`、`A022_Telegram` |
| 一个 Guest | `helpers/guest-flow.ts` 里的 `grantGuestLeaf` / `grantImmediateGuestLeaf` | `CZ314_Keg`、`CI073_Guest` |
| 多个玩家都可能得到的分数 | `effect.computeSharedPostScore` 返回 `{ playerId, score }` 条目 | `A135_AnimalReeve`、`CWM087_GoldMedal` |
| 限制卡上的区域能留哪些动物 | `effect.getInvalidAnimals` | `B011_Feedyard` |
| 让牧场容纳多种动物 | `effect.onComputeAnimalZones` 在牧场区设置 `allowedAnimalType: null` 和 `maxAnimalTypes`（[ADR 0056](adr/0056-pastures-retain-counts-per-species.md)） | `CWM084_FriendlyPastures` |
| 牧场或马厩里只给一种动物的额外位置 | `effect.onComputeAnimalZones` 累加该区域的 `reservedCapacity` | `H011_ShepherdsPipe` |
| 让某个农场格与相邻牧场之间不需要栅栏 | `addFarmyardSpaceState` 带 `pastureBorder`（[农场](architecture/domain_zh.md)） | `G012_EelFarm` |
| 在普通田上像麦一样播种其他物品 | `effect.getRuleContributions` 返回 `farmyardFieldCrops`；卡牌田保持自身作物 | `CWM104_ReedNursery`、`G116_VineyardLabor` |
| 凡是能播种蔬菜的地方都能播种另一种作物 | `effect.getRuleContributions` 返回 `cropsSownLikeVegetable`；能种蔬菜的卡牌田也随之开放，限定作物的播种行动不开放 | `W087_BerryBushes` |
| 田不需要水，或不必与其他田相邻（Irrigation） | `effect.getRuleContributions` 返回 `fieldTileRules`，字段为 `dryTilesSowable` 或 `wateredTilesStandAlone` | `W089_FertileSoil`、`W057_SurveyorsChain` |
| 改变果树的最高等级，或让果树多产水果 | `effect.getRuleContributions` 返回 `fullTreeWood`（取最小值）或 `harvestFruitPerFullTree`（取最大值，只在收获的田间阶段有效） | `W116_PlumOrchard`、`W044_SpringBlossom` |
| 用其他货物支付水渠或果树 | 在 `build-canals` 或 `plant-fruit-trees` 上用 `computeCosts` 给出 trade。价格只属于某个行动格时，检查 `isPartOfSpaceUse(actionContext, spaceId)`：它在使用该格时和检查能否进入该格时都成立，对卡牌授予的同样效果不成立。`scope: 'unit'` 替换每条水渠或每棵树的价格；`scope: 'action'` 配 `max` 按每次使用行动格计数 | `W093_SolidSubstitute`、`W043_NaturalPhilosophy` |
| 移走水渠换取货物，或重新铺设 | `reroute-canals` leaf（[农场](architecture/domain_zh.md)） | `W131_EelTraps`、`W111_CanalRealignment` |
| 在其他格子播种，或播种数量不同 | `effect.onComputeSowableFields` 配合 `onSowExtraField`；`effect.modifySowAmount` | `B072_LoveforAgriculture`、`CFL001_FarmCart`（在已有作物的田上按原坐标播种）、`E071_CowPatty` |
| 持有者必须执行每次丰收的田地阶段 | 声明 `meta.forbidsHarvestFieldPhaseSkip`。提供跳过田地阶段的选项前检查此能力。 | [卡牌能力](architecture/cards_zh.md#命名能力与边界) |
| 玩家可能想留到收获再用的资源 | `effect.preHarvestGoodsWanted` | `A061_WinnowingFan` |
| 由共享规则汇总的只读事实，例如预留的棋子或分数调整 | `effect.getRuleContributions` | `E159_OldMiser`、`CWM021_FenceDealer` |
| 改写由卡自己的行动发起的请求 | `effect.projectInteractionRequest` | `C127_Lover` |
| 卡上的一摞资源 | `push-to-card-stack` / `pop-card-stack` leaf，配合 `presentation: { stack: true }` | `CWM022_FoodConnoisseur` |
| 把货物放回行动格 | 给 `helpers/pay-gain-node.ts` 的 `returnToSpaceLeaf` 或 `returnToSpaceThenGainFlow` 显式传入触发格的 `targetSpaceId`（`context.space.id`）。额外放人时，触发格可能与起始格不同。跨格部分拿取时，使用移动记录里的来源格。 | `A164_WoodWorker` |
| 退回一个已建的马厩 | `helpers/stable-removal.ts` | `CWM069_ChangingPlans` |
| 典当一张改良：印刷分记 0，之后不能再离场 | `kind: 'pledge-improvement'` 的 `special-effect` leaf | `CWM039_Pawnbroker` |
| 退还一块空田或本局建的房间 | `helpers/field-removal.ts`、`helpers/room-removal.ts`；在该格做过标记的卡订阅 `farm.tilesRemoved` | `CWM099_PigWallow`、`CWM075_Downsizing`、`CWM060_Attic` |
| 卡改变了动物可以待的地方之后重新安置动物 | `reorganize` leaf | `CWM074_Donkey`、`E083_ShepherdsWhistle` |
| 一张烹饪类改良 | `meta.isCookery: true` 加 `exchanges` | `A060_OrientalFireplace` |
| 卡上或农场上的公开标记 | `presentation`；需要计算的标记用 `effect.getStatePresentation` | `CWM050_TapestryWeaver` |
| 显示在卡上的文字 | `set-infobox` 的 `special-effect` leaf；要写玩家名字时传 `{ text }` / `{ playerId }` parts，不写 `player.name` | `A173_ClayThief`、`D159_ReedSeller` |
| 卡自己的状态变化，而没有标准 leaf 能表达 | 卡牌私有行动：`shared/actions/helpers/ad-hoc-action-registry.ts` 里的 `registerAdHocAction`，id 以 `card_` 开头；资源仍然通过标准 leaf 移动（[actions：effect 与内部行动](architecture/actions_zh.md#effect-与内部行动)） | `A040_PottersYard`、`E073_Scythe` |

### 4.20 打出之前发生的事

有些效果要用到打出之前的数据，例如本工作阶段已获得的资源。这类数据由卡在手牌中自己记录，不查 `state.events`，也不加全局统计。状态里已有的事实不用记录，例如本轮放置的人（`helpers/round-placement.ts`）和在场的烤炉。

| 要记录的内容 | 写法 | 范例 |
|---|---|---|
| 工作阶段获得或支付的数量 | `workPhaseTallyListener`，列出要统计的 `actions`；用 `readWorkPhaseTally` 读取 | `A053_Claypipe`、`F117_WoodGatherers` |
| 工作阶段开始时的数量 | 在 `onWorkStart` 里返回 `startWorkPhaseTally`，并把该 hook 列入 `effect.handHooks`；用 `readWorkPhaseTally` 读取 | `F118_ParquetSetter` |
| 本轮用过哪些行动格 | `spaceUseRecordListener`，用 `readRoundRecord` 读取；只要最后一个行动格时，用 `lastWorkPhaseSpaceListener` 和 `readLastWorkPhaseSpace` | `F102_CowboyAndMother`、`D176_Woodshacker`、`H112_Returnee` |
| 本轮开始时的情况 | 在 `onPreparation` 里返回 `keepRoundRecord`，并把该 hook 列入 `effect.handHooks`。轮中才抽到的卡没有这条记录，所以手牌 listener 还要在改变该事实的动作之前补记。用 `readRoundRecord` 读取 | `F029_Birthstone` |
| 本轮是否执行过某个行动 | listener 设 `zones: ['hand', 'played']` 和 `mandatory: true`，返回 `countCardUse: false` | `G021_StoryBooks` |
| 是否建过、而现在已不在场的东西 | 同上的 listener；`ownerCardZone` 为 `'hand'` 时只记录，打出后才给奖励 | `F109_BreadCarrier` |
| 其他来源的乞讨标记 | `beggingSourceListeners`，用 `returnableBegging` 读取（`helpers/begging-sources.ts`） | `CWM006_Borrower` |

按工作阶段统计的 helper 在 `helpers/work-phase-tally.ts`，按轮记录的在 `helpers/round-record.ts`。

- 用返回的 `special-effect` leaf（`kind: 'set-extra-data'`）记录。只在一轮内有效的事实，值里带上 `state.round`，读取时比较轮次，所以不用清零。值只存 id 和数量，不存从状态取出的对象（Purity）。
- 卡在手牌中只记录，不给资源，也不询问玩家，否则其他玩家会察觉。记录在窗口打开时自动结算（[ADR 0055](adr/0055-same-timing-sources-resolve-by-a-seat-setting.md)），所以只在条件成立时返回它（`A095_Angler`）。infobox 在打出时由 `onBuy` 写。
- 职业卡可能在打出前换手（`B003_Moonshine`），已有的记录留在原持有者那里。所以卡在手牌中要替每位玩家记录，读取时汇总所有持有者的记录。leaf 要设 `silent: true`，否则换手后事件会暴露卡名。表中的 helper 已包含这些处理。
- 已接受的限制：进入手牌之前的事不计入，例如 `PS03` 在工作阶段抽到这张卡。
- 只统计列出的 `actions`；货物的全部来源见 §4.18。其他卡直接改 `player.resources` 时，修那张卡（Standard leaves）。
- 在行动格的 `before` 阶段记录时，listener 还要设 `beforeAdmission: 'triggerOnly'`，否则这条记录会让持有者进入本来不能用的行动格；并用 `ownerSpecialEffect` 写入，因为该 flow 以行动者的身份执行。`spaceUseRecordListener` 已包含这两点。
- 测试：`work-phase-tally-session.test.ts` 和 `round-record-session.test.ts` 覆盖中途打出、换手，以及撤回已计入的行动。把卡加入 `hand-card-state-privacy-session.test.ts`，它比较有记录和没有记录时对手收到的内容。

## 5. Session 测试

每张卡的测试至少覆盖一个**正例（positive）**场景，即效果触发并改变状态，以及一个**反例（negative）**场景，即效果不得触发：卡不在场上、由其他玩家触发、玩家拒绝，或费用付不起。[CARD_TEST_TEMPLATE](CARD_TEST_TEMPLATE_zh.md) 列出要记录和断言的内容。工坊的浏览器测试把每个用例命名为 `positive: …` 或 `negative: …`；一次运行里两类各至少有一个通过，才算通过。

按卡牌能力选用 [Session 用例](CARD_TEST_TEMPLATE_zh.md#45-按卡牌能力选择-session-用例)。若行动不可用，检查入口和直接提交的命令。断言拒绝后状态不变。对动态菜单，打开菜单后执行随时行动。若有失效答案，先提交该答案。再提交有效选项或结束（`anytime-stale-resource.test.ts`）。

**仓库里的 Session 测试**（`server/__tests__/*-session.test.ts`）：

- 用 `_helpers/session-fixtures.ts` 里的 `createWorkSession({ seed, options: { playerCount: 2 }, configure })` 构造。在 `configure` 里设置 `occupationPlayed` / `minorPlayed` 或手牌、资源、`cardStates` 和 `round`。无关的手牌用 `['__test_placeholder__']`。
- 要走到第 4 轮收获：设置 `state.round = 4`，给足食物，对每个玩家调用 `markAllWorkersUsed`，然后调用 `autoAdvanceRoundEnd(session, { onChoice })`（`_helpers/round-end.ts`）或 `performRoundEnd()`。`enterFeeding` 停在喂养阶段。
- 回应提示时调用 `resolveChoice(i, value)`。`'__skip__'` 拒绝一个可选节点，`'__pass__'` 放弃一个 trigger-select。`confirmPlayerSwitch` 以 `request.fromPlayerIndex` 的身份提交。农场选择用 `commitSelectionChoice`。
- 若监听器从列表领取一项，先放入至少两项。检查剩余条目及其资源。换另一名玩家行动后再测一次（`G104_MasterOfNone-session.test.ts`）。
- 断言 `ok` / `error`、玩家的 `resources` 和 `cardStates`、`interaction.stateId` / `request.kind` / `playerIndex`、带 `sourceCardId` 的 `resource.moved` 事件、`log` 和 `scores`。

**工坊的浏览器测试**运行在 `client/local-sandbox/card-test-runtime.ts`：

- 运行时注入 `test(name, fn)`、Chai 的 `expect`、`createSession()` 和 `helpers`（`emptyResources`、`setActiveWorkerCount`、`setWorkersAtHome`）。import 会被拒绝。
- `createSession()` 返回一个两人的 `GameCore`：第 1 轮、工作阶段、idle、seed 42，手牌是占位牌。
- 用 `session.devPlayCard(0, CARD_ID)` 把卡放到场上。用 `getState()` 和 `loadState(state)` 调整状态。
- 命令失败时，错误信息会附加到失败测试的消息里。范例：`client/local-sandbox/__tests__/card-test-runtime.test.ts`。
