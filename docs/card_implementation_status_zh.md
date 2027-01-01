# 卡牌实现现状报告

[English](card_implementation_status.md) | [中文](card_implementation_status_zh.md)

> 本文是 [`card_implementation_status.md`](card_implementation_status.md) 的中文镜像；英文版是规范文档。

> 更新于 2026-12-16。规则权威为出版社卡牌文字和印刷图标、官方裁定及已记录的维护者决定。参考实现仅作实现对照。

> 本文只覆盖官方卡牌。Hook 归属由 `ALL_CARD_IMPLS` 派生，不在此镜像一份会漂移的副本；需要时直接查注册表。

## 1. 问题优先汇总

参考实现的路径和注册状态以提交 `0d90e89d544777a90c108a8e9b8dc3cc508499de` 为准。`modules/php/Cards/list.inc.php` 已注册 `A113_HeresyTeacher`、`C71_Slurry` 和 `E132_VeggieLover`。A113 显式设置 `implemented=true`，另两张沿用 `modules/php/Models/PlayerCard.php` 的默认值 true。线上是否可用还取决于部署版本与对局设置。OA 路径相对本仓库。

`CFL037_RoughBaker` 尚未实现。让黏土烤炉按石烤炉烤面包（反之亦然），需要同一烤炉的两种配方在一次烤面包中二选一，而卡牌兑换只能追加配方。维护者决定暂缓，等有第二张卡需要这一机制时再做，由 [#2107](https://github.com/titanxxh/open-agricola/issues/2107) 跟踪。

F/G/H 的 504 张卡（`F001`–`H168`）已全部实现，在所有发布中开放（ADR 0072），并进入修订版发牌池。与 classic 的映射和移植记录见 [#2315](https://github.com/titanxxh/open-agricola/issues/2315)。

Irrigation 的 W 牌组（`W015`–`W134`，120 张次要发展卡）已按印刷内容登记，尚无对局发这些卡（ADR 0073）。已实现 106 张：`W015_FieldTrough`、`W016_OrchardSaw`、`W017_StaffPole`、`W018_FishingWeir`、`W019_CiderTasting`、`W020_CanalBlueprint`、`W021_DredgingRights`、`W022_VegetableCart`、`W023_HouseBrew`、`W025_GraftingKnife`、`W026_Ditch`、`W027_FruitBread`、`W028_OddBrew`、`W029_SeasonalFruit`、`W030_WaterYoke`、`W031_StoneBarge`、`W032_DriveBelt`、`W033_GraftingScion`、`W034_Floodplain`、`W035_MarshyPasture`、`W037_HayRack`、`W038_FruitSalad`、`W039_MillwrightsTools`、`W040_MillraceSluice`、`W041_RiverPebbles`、`W042_PrototypeSower`、`W043_NaturalPhilosophy`、`W044_SpringBlossom`、`W045_RiversideGranary`、`W046_HollowedLogs`、`W047_CropRotationPlan`、`W048_MonasteryOrchard`、`W049_KneadingBoard`、`W050_Sledgehammer`、`W051_FoundationTrench`、`W052_Drainage`、`W054_ArtisansLunch`、`W055_EmergencyOverflow`、`W056_MarketTollRights`、`W057_SurveyorsChain`、`W059_WaterWheel`、`W060_BreedingStable`、`W061_Brushwood`、`W062_CommonTimber`、`W064_Rushes`、`W065_ManuredPit`、`W066_CiderCellar`、`W067_FloatingHarvest`、`W068_FieldHedge`、`W069_WaterCaltrop`、`W070_MillExtension`、`W071_GrainChute`、`W072_HopperFloor`、`W073_DuckPool`、`W074_PolePruner`、`W075_PruningShears`、`W076_ConveyorChute`、`W077_AnchoringPegs`、`W078_ForcingJar`、`W080_FeastOven`、`W081_StumpPuller`、`W082_DrainageGrate`、`W085_FreshProduceStall`、`W086_MerchantsCrate`、`W087_BerryBushes`、`W089_FertileSoil`、`W090_UpgradedStable`、`W091_LiquidBribe`、`W092_LocalMarket`、`W093_SolidSubstitute`、`W094_Cornucopia`、`W095_BuildersRation`、`W096_LargeScaleHarvest`、`W097_HardwoodTrade`、`W099_SharedOasis`、`W100_GamblingDen`、`W101_SaucerOfMilk`、`W102_FruitCores`、`W103_MasterworkIrrigation`、`W104_TreeCare`、`W105_RiverTerraces`、`W106_HandPress`、`W107_SpringAwakening`、`W108_BeatenPath`、`W109_GuardSheep`、`W110_FruitStall`、`W111_CanalRealignment`、`W112_EarlyHarvest`、`W113_Moat`、`W114_FarmHands`、`W115_ReclaimedOrchard`、`W116_PlumOrchard`、`W117_ToolLoan`、`W118_Cidery`、`W119_FarmhandBunks`、`W120_WaterMeadows`、`W124_WattleFence`、`W126_SwineFattening`、`W127_MastersEndorsement`、`W128_IrrigationContract`、`W129_VillageWelfare`、`W130_AqueductConstruction`、`W131_EelTraps`、`W132_CiderJubilee`、`W133_RoadsideStand` 和 `W134_PavedCourtyard`。其余 14 张标记为 `implemented: false`。

## 2. 已接受差异

除非产品方向改变，以下内容不算当前 bug。没有未决问题、也未在此处或[源码排除项](#5-源码排除项)列出的卡牌均为已对齐，其行为由 `shared/cards/` 下的卡牌文件定义、由相邻测试锁定。已经发现、仍需修复或补测试确认的参考实现差异或高置信行为风险属于未决问题，不是已接受差异。类别行写不下的细节见[单卡备注](#6-单卡备注)。

| 类别 | 卡牌 |
|---|---|
| [#1407](https://github.com/titanxxh/open-agricola/issues/1407) 采纳的项目规则解释，用于现有来源未能确定的单人交互。这些是单卡 OA 决定，不是官方裁定，也不替代全局 other-player 或 neighbour 条件。 | `E014_WoodSaw`, `M027_GardenPath`, `M054_AgriculturalImplement`, `M056_PeatCuttingRights` |
| 默认情况下，可开始的 `before` 流程可能让宿主无法完成的格子可选，此时需要撤销。监听可用 `triggerOnly` 或 `afterCollect` 收紧准入。 | 用格 before 收益；[ADR 0033](adr/0033-card-listener-timing-follows-project-semantics.md) |
| 维护者于 2026-12-14 确认，赠麦只要求对手使用食物累积格。牌主可以在对手取物前赠麦，对手可以用这粒麦在本回合通过蒸气机烤面包。[时机讨论](https://github.com/titanxxh/open-agricola/issues/1889) | `A154_Paymaster` |
| 维护者于 2026-10-30 确认的项目解释：完整取得格上货物，再可选返还一半换动物，保留原始取得事实和阈值判断。取得动物后先正常完成整理，包括弃养，再进入返还；不能通过返还绕过该结算。按 [#1481](https://github.com/titanxxh/open-agricola/issues/1481) 取代本卡 #1336 的旧口径，不作为新查证的官方裁定，不改变其他卡按数量或类型取物的能力。 | `D180_PartTimeWorker` |
| 同一 Turn 内，放人末尾反应再授予 Bake Bread 时不能再次替代，不受参考实现清标记反应顺序影响。维护者裁定见 [#1331](https://github.com/titanxxh/open-agricola/issues/1331)。 | `A097_Freshman` |
| 同一次开垦完成两块田，农业肥料就让你在本次工人行动结束时额外播种一次，可放弃。撇犁把行动格自带的开垦扩为两块，在耕作的播种选项前结算。其余四张犁各自都须通过自身效果开出两块田。放弃轮式犁保留使用机会。维护者于 2026-12-14 确认此处理方式。 | `A073_AgriculturalFertilizers`, `A018_WheelPlow`, `A020_DoubleTurnPlow`, `C019_SwingPlow`, `D020_TurnwrestPlow`, `E017_SkimmerPlow` |
| 农用推车把第二种作物播在原有作物下方。混种田同时计入麦田和菜田，按普通田地的顺序收割。[#1997](https://github.com/titanxxh/open-agricola/issues/1997) | `CFL001_FarmCart` |
| 通过撒尿女童像使用后院井行动格时，只在接下来三个轮次各放 1 食物。后院井每局一次的放石头能力仍按原规则使用。 [#1997](https://github.com/titanxxh/open-agricola/issues/1997) | `CFL016_JannekenPis`, `CWM062_BackyardWell` |
| 麦田迷宫的持有者参加收获时必须进行田地阶段，仍可跳过整场收获。[#1997](https://github.com/titanxxh/open-agricola/issues/1997) | `CFL022_CornMaze` |
| 称金人在买家支付改良费用前直接收取 1 食物。买家可事先通过随时行动兑换，转账时只能使用个人供应中已有的食物。[#1997](https://github.com/titanxxh/open-agricola/issues/1997) | `CFL058_GoldWeigher` |
| 用手中的小改良换职业算作弃掉这张小改良。禁止弃手牌的玩家无法使用这次交换。[#1997](https://github.com/titanxxh/open-agricola/issues/1997) | `CFL034_FranciscanMonk` |
| 隐居者按修订版版图判断独占列。第 12 和第 13 轮的行动格同行、不同列，对手在第 13 轮格放人不会影响第 12 轮格所在列的独占判定。[ADR 0049](adr/0049-classic-card-edition-behind-a-switch.md)、[#1997](https://github.com/titanxxh/open-agricola/issues/1997) | `CFL055_Recluse` |
| [#1998](https://github.com/titanxxh/open-agricola/issues/1998) 中的维护者裁定：动物哺育室在安置本次出生的整理开始时收下新生动物，早于无处安置的新生动物跑掉。它们离开库存与农场，游戏中的数量、门槛、繁殖与任何使用都看不到它们；只有计分计入它们，包括所有奖励分计算。 | `CWM057_AnimalNursery` |
| [#1998](https://github.com/titanxxh/open-agricola/issues/1998) 中关于典当商的维护者裁定：被典当的公羊不能弃掉，因此每次收获都必须喂养，付不起的费用记 1 张乞讨卡；储蓄存款每次收获都会自行传走，因此不能被典当。 | `CWM039_Pawnbroker`、`CWM102_Ram`、`M102_SavingsDeposit` |
| [#1998](https://github.com/titanxxh/open-agricola/issues/1998) 中关于退还板块与芦苇的维护者裁定：退耕还牧的免费单格牧场按授予的圈地处理，不算进行圈地行动（`trueAction: false`），尽管 WM 规则汇编称其为圈地行动。房屋拆迁是圈地付款中的一个选项：退还 1 间本局建造的木屋，本次除第 1 段外最多 7 段栅栏免费（`min(7, n−1)`），腾出的格子不能在同一次圈地中使用。芦苇地只在普通农场田上播种芦苇，不作用于卡牌田和未使用格。 | `CWM099_PigWallow`、`CWM075_Downsizing`、`CWM104_ReedNursery` |
| [#2075](https://github.com/titanxxh/open-agricola/pull/2075) 中的维护者决定：打出即免费圈一格地的准入不依赖 action hooks，检查几何、锁格与栅栏数量；卡上存放的栅栏计入可用数，能建围篱的玩家边界边不需要栅栏。B002 在购买前校验玩家提交的布局并预留费用。玩家可以取消。CWM099 仍推迟检查围篱费用和卡上栅栏能否取回。若无可行方案，圈地步骤会阻塞，直到撤销。 | `B002_MiniPasture`、`CWM099_PigWallow` |
| [#1862](https://github.com/titanxxh/open-agricola/issues/1862) 采纳的旧版食客裁定。动物农场离场后，已取得的食客仍可派遣。解剖学家的最后一轮次派遣可以放弃。焦糖饼干店响应来源为行动格的烤面包行动，四季扩展的行动格也算；卡牌给的烤面包（含买烤炉附带的）不算。在所有人放完后才打出的木桶立即给出食客。接受修士誓言后，即使食客无处可派，仍取得乞讨卡和食物。 | `CG062_AnimalFarm`、`CFL040_Anatomist`、`CFL026_SpeculoosBakery`、`CNL017_MonasticVows`、`CZ314_Keg` |
| 费用和固定分采用[汇编](https://www.reedstonefood.com/agricola/compendium)对应的 FL 和 WM 历史英文印次。打出[玻璃吹制坊](https://agricola.veronahe.no/41eb0bd0-4d06-4312-98c8-1d4ae2e56f3d)只需归还陶艺工坊。重新买回的陶艺工坊保留 2 分固定分和独立的收获兑换，黏土不再为它提供奖励分。 | `CFL010`, `CFL011`, `CWM061`, `CWM070`, `CWM071`, `CWM072`, `CWM074`, `CWM083`, `CWM085`, `CWM086`, `CWM088`, `CWM094`, `CWM100`, `CWM103`, `CWM113`, `CWM114` |
| 按[篝火牌面](https://agricola.veronahe.no/d583fcc3-cff9-4266-b763-2eb22b1ab183)和 [Agricola Norge 第 226 页](https://agricola.no/wp-content/uploads/2024/07/compendium.pdf#page=226)，出牌支付 1 木，另从公共供应区取 1 木作为标记。退回标记后，本轮余下时间每只羊、野猪、牛分别可换 2、3、4 食。 | `CWM064_Bonre` |
| 维护者裁定的普通牌堆耗尽边界：满足条件即可完成所选档位，每个适用牌类独立抽至多三张剩余牌并留一；空堆跳过，两类皆空也可完成，不降档、不洗牌、不后补。这是 OA 边界裁定，不是官方 FAQ。 | `PS03` |
| Reseller 排除包含畜栏或围栏组件的整条印刷费用候选；没有受支持候选时保留一次性机会。本期边界不排除未来支持组件返还，由 [#849](https://github.com/titanxxh/open-agricola/issues/849) 继续跟踪。 | `E146_Reseller` |
| 用 schema-up metadata 替代参考实现 custom `isBuyable` | `A003_PaperKnife`, `B056_Brook`, `B074_ThickForest` |
| 参考实现未实现，但 OA 有产品扩展/重写。编号 169–180 的卡是 5+ 扩展。 | `A169_OffSiter`, `A170_Hayward`, `A171_Sidekick`, `A172_BoatPainter`, `A173_ClayThief`, `A174_MasterHora`, `A175_HollowGardener`, `A176_Wheelmaker`, `A177_Middleman`, `A178_CarpentersBoy`, `A179_MountainShepherd`, `A180_AnimalBrander`, `B169_LivestockSustainer`, `B170_CorralBuilder`, `B171_GreenhouseBuilder`, `B172_CattleCaregiver`, `B173_Sweeper`, `B174_RiverbankGardener`, `B175_FieldOverseer`, `B176_VillageIdiot`, `B177_StoneClawer`, `B178_TagAlong`, `B179_WildBoarHunter`, `B180_GameTeaser`, `C169_FastMason`, `C170_AmateurFencer`, `C171_YoungArtist`, `C172_FieldCounter`, `C173_TopOuter`, `C174_StoneCustodian`, `C175_VillageTeacher`, `C176_Cleanacre`, `C177_MountainHiker`, `C178_OnSiteReverend`, `C179_BovinePioneer`, `C180_Trapper`, `D025_WitchesDanceFloor`, `D159_ReedSeller`, `D169_Plowsmith`, `D170_FoldBuilder`, `D171_SeniorTeacher`, `D172_PutcherMaker`, `D173_TownClerk`, `D174_LoessGardener`, `D175_Countryman`, `D176_Woodshacker`, `D177_Graduate`, `D178_SubstituteTeacher`, `D179_Bullcatcher`, `D180_PartTimeWorker` |
| 反应窗口内新打出的牌不加入该窗口，同一阶段内不会为本次宿主提供它的反应。参考实现可以在手牌打出后激活其节点。维护者 2026-10-20 决定；机制讨论在 [#1181](https://github.com/titanxxh/open-agricola/issues/1181) 继续。 | 在反应窗口内打出卡牌的卡，例如 `C131_PrivateTeacher` 在 Grain Seeds 中打出 `B142_Greengrocer` 时，before 来源已在打出职业前捕获，因此本次不得蔬菜，之后再次使用 Grain Seeds 正常触发 |
| 参考实现 banned，但 OA 保留 | `A131_CraftTeacher`, `A133_Braggart`, `A014_CarpentersHammer`, `A033_BigCountry`, `A039_Chapel`, `A048_ShavingHorse`, `A082_WorkCertificate`, `A097_Freshman`, `B010_Caravan`, `B117_Informant`, `B132_EstateMaster`, `B151_LittlePeasant`, `B015_CarpentersBench`, `B161_Weakling`, `B021_HayloftBarn`, `B022_WalkingBoots`, `C102_TreeGuard`, `C125_Nightworker`, `C028_TeachersDesk`, `C031_WritingChamber`, `C003_CarriageTrip`, `C060_SmallPottersOven`, `C063_CraftBrewery`, `C099_GardenDesigner`, `D137_TradeTeacher`, `D019_PulverizerPlow`, `D021_Recruitment`, `D033_SummerHouse`, `D004_CrossCutWood`, `D074_RoyalWood`, `D092_ChildOmbudsman`, `D097_BeggingStudent`, `E022_GuestRoom` |
| 参考实现 stable / FarmHand 模型差异 | `B085_FarmHand` |
| 卡牌驱动的工人移动复用普通放人合法性；即使牌面写着“未占用”，容量或 modifier 允许的已占用目标仍可选择，目标行动的普通 `isDoable` 否决仍然生效。E010 在 Farmland 上的每个工人分别选择获得 1 food 或精确移动该工人。D051 的移动以及 E010 每名实际移动的工人各自开启新的规则 Turn Scope，但不增加轮转机会；E010 的食物分支不开启 Turn。 | `D051_Archway`, `E010_StrawHat` |
| Candidate Closure：optional 分支候选集是参考实现单一 topo 序产物的合法超集；solver 层支配剪枝（ADR 0004）后玩家可选集合与参考实现 optimal 集一致，单选项 auto-resolve；卡牌提供的虚拟支付资源以自身 key 进入 `resourcesPaid`，与玩家库存资源不互相支配 | 全部 card-purchase / unit-trade cost 修改卡；B155 这类行动格支付资源 |
| Candidate Closure：等价候选行（同 resources + originalFeeIndex、仅 sources 不同）只保留一条代表行（sources 最少 → key 字典序，ADR 0004）；玩家不再看到仅归因不同的重复支付选项，未选中链的卡不进该选项 hover 归因 | 全部 card-purchase cost 修改卡（C95/E109 fixed-price 双子、A75/D117 bypass 链等） |
| B104 沿用系统 exchange 默认窗口，有意移除原独立入口的计分前机会；收获配方继续可用。 | `B104_SheepWalker` |
| 从卡上选中的围栏独立于 B015 折扣：选四建四扣四，选五建四也只扣四。 | `E074_AshTrees` |
| 没有相反作物种子时，不可执行的可选播种分支自动跳过，不显示拒绝提示。 | `E070_CropRotationField` |
| 可选 Moor Balance Rules 对以下八张卡采用已选定的参考行为，默认关闭。两种模式共用统一农场 used 与卡牌身份；范围和成对预期见 [#1449](https://github.com/titanxxh/open-agricola/issues/1449)。 | `A033_BigCountry`, `B132_EstateMaster`, `A133_Braggart`, `B153_Housemaster`, `A031_DebtSecurity`, `A101_CookeryOutfitter`, `D030_ArtisanDistrict`, `E098_Prodigy` |
| 维护者保留按当前编写的积累格牌文匹配，不采用参考实现的历史目标名单。 | `B100_Clutterer` |
| 维护者允许酒馆老板赠麦，使原本没有作物的玩家能够执行本次待定播种。 | `A132_Publican` |
| 维护者保留仅在手持或已打出该卡时记录羊历史；中途抽到该卡不回溯重建更早的羊历史。 | `D036_BreedRegistry` |
| 维护者 2026-12-29 裁定保留按顺序选择马厩：玩家先选 +3 回合格，再可选 +6，再可选 +9，不能单独选更后面的回合格。 | `A089_StablePlanner` |
| 维护者 2026-12-29 裁定保留「剩 1 个完整回合得 1 wood」这一档。英文版印有这一档，日文版（AgricolaDB 201136）没有。 | `A136_DrudgeryReeve` |
| 维护者 2026-12-29 裁定按英文版：在不以收获结束的回合里，任何时候都能使用这次繁殖。日文版只允许在回合结束时使用。 | `C084_PerennialRye` |
| 维护者 2026-12-29 裁定从卡上使用的资源按折扣计算，不算玩家付出的资源，所以 `D074_RoyalWood` 不退这部分 wood。 | `E123_ResourceHoarder` |
| 维护者 2026-12-29 裁定保留自动拿取：卡面写 “you can also take the top good from the pile”，实现为自动拿、不询问，普通收获和其他卡给的田地阶段一致。 | `D126_FieldCultivator` |
| [#2291 Q16](https://github.com/titanxxh/open-agricola/issues/2291) 周末工人按首次实际取货量翻倍。首次取走的食物也计入。之后退回或新放的货物留在原格。第二次使用行动格仍可触发其他牌。 | `CWM048_SundayWorker`、`F151_SundayWorker` |
| [#2291 Q18](https://github.com/titanxxh/open-agricola/issues/2291) 土造烤炉具有通用烤炉身份。所有检查 `ovenIdentity` 的牌都将它视为烤炉。升级时仍须归还壁炉。 | `D059_EarthOven` |
| 维护者保留所有声明 oven 身份的卡均参与该卡额外计分。 | `M072_OvenDamper` |
| 花园小径只有一个共享标记，转移后仅由当前持有者扣 1 分，不按出牌次数累积扣分。通常负分规则忽略这个独立标记。 | `M027_GardenPath` |
| 教牧信函也为当前拥有的升级 Church 加 1 分，已移除的 Village Church 不再计入。 | `M063_PastoralLetter` |
| 维护者选择参考实现的卡牌计分值 0，即使官方规则示例牌图为 1；见 [#1448](https://github.com/titanxxh/open-agricola/issues/1448)。 | `M090_WinterStorehouse` |
| 行政管理使用逻辑大设施身份，包括女巫舞池这类双重身份设施。 | `M074_Administration` |
| 自然保护区尚未成为牧场时，后续牧场可以只与保护区共边。仅碰角仍拒绝。这是项目裁定。出版方未给出裁定。 | `M038_NatureReserve` |
| 只有纯天然边界牧场时，首组实体栅栏可另选位置。完整隔栏的两端可以接天然边界。玩家可在天然边界上同时建或以后补建实体栅栏。见 [ADR 0074](adr/0074-fence-boundaries-and-adjacency.md)。 | `G012_EelFarm` |
| 实时预估在最终结算前已考虑可用的最优工坊兑换。 | `E124_MayorCandidate` |
| 没有规则书说明这张卡如何进入游戏。本项目的理解：编号 M000 表明它属于 Farmers of the Moor，因此使用该扩展的每个新对局都把它单独列为一堆。卡上燃料只用于为房屋供暖；其他卡在需求之外增加的燃料仍从个人供应支付。 | `Major_Moor_BiogasPlant` |

## 3. 基础设施待办

只登记尚未实现的跨卡机制。机制实现并有测试或门禁覆盖后删除该条，并把新的通用机制写进 `docs/architecture/` 中对应的 module 文档。已完成的工作记录在 PR、ADR 和测试里，不放在这里。

## 4. 参考实现坏味道：不要照抄

- 不把导入的前置条件元数据当作规则权威。前置条件以出版社卡牌文字、印刷图标和官方裁定为准；参考实现运行时未使用的字段，在 OA 通用校验中可能成为实际限制。
- 不用混合开轮扫描近似揭牌或开工反应；不靠牌区索引恢复准备窗口，也不在来源发现时按当前支付能力删掉合法反应。
- 不从最初放人格、外层 frame 或最后一个工人反推购买来源；新授予的购买保留自己的节点身份。
- 一次性自身打出效果不得用 `occupation` / `improvement.after` listener；文案要求成功打出或建造卡牌后生效时，不得监听 `pay.after`。自身生效用 `onBuy`，后续反应用已提交的 host 行动。
- 通用消费者不得读取固定单卡的原始状态或提示键，不得枚举内部字段生成展示，也不得把完整内部状态发送给本人。应添加来源只读规则／展示查询或可复用的显式 flow 契约；默认 card-state 架构门禁检查这些边界。
- 不把 `cardId` dispatch 集中到 `SpecialEffect.js` 或单卡 JS 方法；OA 保留 typed pending / action flow。
- 不在 action / main path 中写卡名或一次性逻辑，例如全局 Scythe-style flag 或 C88 的 stable / fence cost relocation；OA 优先使用卡牌本地 hooks / helpers。
- fencing 主路径不得为 C1 / B30 / E149 增加卡牌 id 分支或 `noWoodPalisades` / `midnightFencer` 一类单卡开关；用 `FenceSegment.type` / `source` 与通用 `fencePolicy` 表达差异。
- 不照抄 mutable PHP args 和原地 cost rewrite；OA 保留结构化 modifiers 和 payment enumeration。
- 可从权威计数派生的 infobox 使用卡牌自己的 `getStatePresentation`，不要用内部存取动作 listener 维护同步副本。
- listener 时机按 [ADR 0033](adr/0033-card-listener-timing-follows-project-semantics.md)，从 OA 自身的生命周期和 Reaction Window 语义选择，保留卡牌要求的资源可用时点与玩家自选顺序。参考实现的回调名称和先后不决定阶段。
- 行动格使用前 / 完整结束后的反应订阅 `actionSpaces`，取得反应读取标准 `collect` / `gain` 的直接宿主事实。不得用内部节点通配反应近似整格完成，也不得用整格收据近似取得；`place-farmer` 标识人员放置，不代表这两类事实。
- listener 资格由共享的封闭目标 / 阶段契约规定，不得从可执行动作注册推断，不得省略筛选条件或修改已注册的筛选对象。
- 参考实现平台状态字段如 `banned`、`implemented` 不应自动驱动 OA 产品行为。
- Moor Special Action 反应使用统一 `moor-action` before/after 身份和原生类型化触发事实；具体特殊行动 ID 仅用于执行、筛选和来源，不能作为 listener 目标。

## 5. 源码排除项

| 来源 | 原因 |
|---|---|
| `C054_MarketStall` | `C054_MarketBooth` 的参考实现 legacy 源文件。 |
| `C071_SlurrySpreader` | 未注册的旧文件 `C71_SlurrySpreader.php`。OA 的 `C071_Slurry` 对应参考实现已注册的 `C71_Slurry`。 |
| `D011_LawnFertilzer` | `D011_LawnFertilizer` 的参考实现 typo 源文件。 |
| `E132_Shearer` | 未注册的旧文件，标记为 `implemented=false`。当前注册的牌是 `E132_VeggieLover`。 |
| 参考实现 `implemented=false` 且无运行时行为的卡牌 | 除非 OA 明确作为产品扩展实现，否则排除出行为对齐范围。 |

## 6. 单卡备注

[已接受差异](#2-已接受差异)中类别行写不下的单卡细节。

| 卡牌 | 备注 |
|---|---|
| `CFL040_Anatomist` | 旧版英文牌面要求必须派遣食客。按 [#1862](https://github.com/titanxxh/open-agricola/issues/1862) 的裁定，玩家可放弃派遣。若派遣，只能在本轮最后一次派人时去累积格。 |
| `E014_WoodSaw` | 单人仍可正常购买本牌，但不授予免放人的建房机会。普通付费建房继续可用。 |
| `M027_GardenPath` | 单人正常购买支付 1 clay、获得 3 wood，不产生标记接收者，传递牌用后移出。多人唯一惩罚标记仍转移给实际左邻玩家。 |
| `M054_AgriculturalImplement` | Farmland 或 Cultivation 后，可选从单人当前牌实际执行一个合法特殊行动，最后一个工人也可触发。该行动共用普通用牌次数和保留流程。 |
| `M056_PeatCuttingRights` | 到期机会在单人准备完成后检查当前牌，需要合法 Cut Peat 行动及沼泽格，不要求健康人员或工作阶段。印刷燃料标记只排定机会，不进入库存。不可用或拒绝的机会在到期当轮失效。实际行动共用普通用牌次数和保留规则。 |
| `A014_CarpentersHammer` | 叠加木匠和砌砖工后，两间泥屋只付 2 芦。铁锤实际减免剩余的 2 泥和 2 芦，多出的 1 泥折扣作废。三间付 4 芦，单间仍需 1 泥 2 芦。 |
| `A082_WorkCertificate` | runtime 使用共享 partial-take helper 从 accumulation space 移除资源 |
| `A113_HeresyTeacher` | OA 按牌面对全部合格 Logical Field 在底部加菜，包含 Card Field。 |
| `A169_OffSiter` | 统计 owner 已建 major improvement 与 alsoCountsAs major 小改的 printed wood/clay/reed/stone cost（含 fee cost），总数首次达到 9+ 后锁定提供 1 extra room capacity。 |
| `A170_Hayward` | 可以随时建造栅栏，无需放置工人。实际建造栅栏的效果仍会触发。此次建造不算「围栏」行动，不能享受篱笆护理员等要求执行该行动的折扣。 |
| `A171_Sidekick` | owner 在行动卡放人后，可立即选择支付 1 food，通过 `place-farmer-on-space` 在紧邻左侧已揭示行动卡放置另一个可用工人；固定版图行动格既不能启动也不能成为连锁目标，不跳过未揭示 round slot；准入在预留该 1 food 后使用普通放置检查清单（`canPlaceWorkerOnSpace`），覆盖目标行动的 hook/listener veto，Farmers of the Moor 下还要求健康的人，避免付费后目标行动无可执行选项；每步新放人目标用格完成后立即激活 cascaded action-space immediately-after listener，继续向左检查，停止于无左邻、无 food、无可进入的人、目标 occupied / blocked / 未开放 / 不可执行或 `sidekickChain` 已访问。 |
| `A173_ClayThief` | round start 资源累积后若 hollow-56 有 clay 且未使用，可选标记 used / 更新 infobox，并收取 hollow-56 当前全部 clay；无 clay 或已 used 不触发。 |
| `A174_MasterHora` | owner 在六个 5/6 灰色农夫 linked extension spaces 放人前（含 card-granted extra `place-farmer` 目标选择）可选 1 food -> 1 vegetable；共享当前步骤准入允许通过此 before 尝试；宿主随后仍不可用时等待合法 anytime 或进入 blocked，由玩家显式 undo。 |
| `A177_Middleman` | 打出时在当前 meeple-symbol extension spaces 放置 owner-only 1 stone + 1 food 附件；owner 后续精确使用该行动格时领取并清除该格附件，linked partner 不隐式领取，非 owner 不领取也不消耗；前端仅渲染后端序列化的附件资源和 owner hover 文本。 |
| `A180_AnimalBrander` | animal-market-56 各原动物分支在本地 flow 表达；owner 选择具体分支并完成原结果后，可选额外付 1 food 重放同一 option。允许用原行动所得食物支付重复费用，零食物羊分支可最终得到二羊一食；cattle 分支本地 pay/gain，不再注册独立 action；接受后总付 3 food 得 2 cattle，跳过则只保留原结果。 |
| `B015_CarpentersBench` | 本牌授予的 fence 行动声明一次木材折扣、恰好一个新牧场且只建普通围栏；`paymentBudget: { wood: collectedWood }` 在其他合法费用效果之后约束最终实付，只能使用此次拿取的木材。不提供围栏实体，不安装全局折扣；`fencePolicy.promptHintKey` 提示一个牧场的限制。 |
| `B021_HayloftBarn` | 通过 resource exchange 获得的 grain 已由 provenance helper 触发；空卡 family-growth 使用 `hasInactiveWorkerInSupply`，不会在仅剩 removed worker 时暴露生人 flow |
| `B022_WalkingBoots` | 临时 from-supply worker 归还时标记 `removedFromSupply`，后续 family-growth supply 与玩家面板家庭成员上限都不再计入该 token |
| `B085_FarmHand` | FarmHand stable 通过 Farm Expansion 的 `stables` leaf wrapper（`actionContext.specialStable`）进入共享 stables 付费 / `farm.stableBuilt` 事件 / after-stables listener 链路，cost = 2 wood 并随 C88 等折扣统一生效；OA 允许同一次 stables leaf 混合建造普通 stable 与 FarmHand 特殊 stable。差异：FarmHand 位置不进 `stableTiles`（不计入动物 zone / loose stable 容量），仅经 `computeExtraRoomCapacity` +1 住房，stable count 口径由 `shared/domain/stables.ts` 单独派生。`farm.stableBuilt` item 带 `kind: 'normal' \| 'special'`，special 带 `sourceCardId`。Return-stable（D102 / E76 经 `stable-removal` helper）从通用聚合结果列出特殊 stable，并调用来源卡的 `returnSpecialStable` 归还；FarmHand 清 `extraData.position`、释放 1 个 stable supply、住房容量回 0，但保留 `flagged`（每局一次，回收后不再提供），不产生动物重整 flow。已建特殊 stable 经通用 `getBuiltSpecialStables(player)` hook 以 `SerializedPlayerState.specialStables` 投影给客户端；前端不读 `cardStates['B085_FarmHand']`，也不 import `shared/cards`。 |
| `B170_CorralBuilder` | Pig Market / Cattle Market reveal 的 round start 独立触发，可选执行 B2-style 免费恰好 1 格牧场 non-action fence flow；若一格牧场非法则不补偿。 |
| `B171_GreenhouseBuilder` | 仅限持有者使用。围栏、房屋翻修、蔬菜种子行动格已翻开且持有者能执行时，才提供相应的选项。本轮刚翻开的行动格也算。 |
| `B173_Sweeper` | owner 使用 meeple-symbol extension space 前通过 shared stored-food cashout helper 在卡上放 1 food；一次性 anytime cashout 取走卡上 food、标记 used，职业仍计为已打出且后续不再累计。 |
| `B175_FieldOverseer` | harvest field phase 结束时只统计其他玩家 `harvestReapSummary` 中的 grain field 数，3/4/6+ 按最高阈值给 food/grain/vegetable。 |
| `B176_VillageIdiot` | 打出时丢弃其余职业手牌；通过 hand/played `occupation.isDoable` 与 `providesOccupation` minor 拦截保证其必须是且保持为 lone occupation，并在 opponent 使用 `meeting-place` 前给 owner 1 wood + 1 food。 |
| `B178_TagAlong` | 对手使用 Resource Market 变体后，owner 可立即选择通过 `place-farmer-on-space` 把可用工人放到同一 occupied action space 并执行该行动；owner 自己使用、非 Resource Market、无可进入的人（Farmers of the Moor 下须为健康的人）或目标 blocked / 不可执行时不触发。 |
| `B179_WildBoarHunter` | return home 前按实际 `takenBy` 占用统计 wood accumulation spaces，3+ 且 owner 有 wood 时可选 1 wood -> 1 boar。 |
| `C169_FastMason` | 从黏土或石头累积格取货后，可立即翻修为对应材质的房屋，免付芦苇。其他牌允许木屋直翻石屋时也可使用。提供选项时计入实际可用的折扣和替代支付。 |
| `C170_AmateurFencer` | onBuy 时若 owner 无 pasture 且 one-space fence legal，可选执行 B2-style 免费恰好 1 格牧场 non-action fence flow。 |
| `C171_YoungArtist` | 归家时可付 1 食执行一次小改良行动，或从普通小改良牌堆抽至多 2 张。先预留 1 食，再检查可建的改良和可替换的行动。抽牌后全部保留。 |
| `C172_FieldCounter` | opponent 每 plow 1 field 在卡上放 1 food，按 `farm.fieldPlowed.fields` 数量累计；owner 自己 plow 不触发；cashout 复用 shared stored-food helper。 |
| `C173_TopOuter` | 任意玩家使用 house-building-56 前，owner 收取 linked traveling-players-56 当前全部 food；空 food 或非 house-building-56 不触发。 |
| `C175_VillageTeacher` | owner 使用 Lessons 后立即按当前回合实际 occupied Lessons 数量 1/2/3 给 food/grain/vegetable；linked blocked 格不计数。 |
| `C180_Trapper` | owner 使用 wood accumulation 后，若实际 occupied wood accumulation 数量为 2/3/4，可选 1 food 购买 sheep/boar/cattle。 |
| `D074_RoyalWood` | stables 支付因 afterHost slot 通过 after-pay provenance 统计；其他行动建造的 stables 在该行动结束时扣回 |
| `D159_ReedSeller` | OA 已实现公开逐席购买答复、卖方选买家和不预扣款的资源承诺，喂养中也可完成交易。 |
| `D170_FoldBuilder` | 注册 all-player dynamic action space；non-owner 先支付 owner 1 food，再执行 forbid-cancel fence flow 并获得 1 sheep；owner 使用不自付。 |
| `D171_SeniorTeacher` | 监听 opponent Lessons occupation payment 的 `pay.after`，通过 `sumActualPaidResource()` 按 `paymentSources` 还原实际 food 支付；非 Lessons、owner 自付、非 food replacement 不触发，实际付 food 时 owner 固定获得 exactly 1 food。 |
| `D173_TownClerk` | 任意玩家 built card `cardCountsAs(..., 'major')` 后在 owner 卡上放 1 food，包含 `alsoCountsAs: ['major']` 的 minor；ordinary minor 不触发；cashout 复用 shared stored-food helper。 |
| `D175_Countryman` | 任意玩家的 renovation-providing action space 后，owner 可选 sow exactly one field；非 renovation action-space、card-granted 非翻修空间伪装或无合法一田播种不触发。 |
| `D176_Woodshacker` | work phase 中 owner 本回合第 1/2 次使用 wood accumulation 额外给 1/2 clay，按本轮实际使用次数计数（同一空间重复使用也计次），随回家重置。 |
| `D178_SubstituteTeacher` | 注册 owner-only action space，三个可见 Lessons 格都实际 occupied 后可用，奖励为 1 building resource 或 grain+vegetable。 |
| `D179_Bullcatcher` | 注册 owner-only action space，round slot 3 与 round slot 6 对应行动格都 occupied 且 owner 仍有可用工人时可用，使用后获得 1 cattle + 2 food。 |
