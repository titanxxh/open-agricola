# 其他 shared/ 模块与游戏变体

[English](shared-other.md) | [中文](shared-other_zh.md)

> 本文件是中文翻译镜像；[shared-other.md](shared-other.md) 是唯一权威版本。

## `shared/draft/`

纯转换函数（`initDraftState`、`initStagedDraftState`、`processSubmit`、`finalizeDraft`）实现异步轮抽（[ADR 0041](../adr/0041-opening-draft-advances-per-player.md)）。`createRoom` 保留 `draftMode: 'simultaneous'` 与 `draftPoolSize: 7..10`。每阶段保存各座位已选牌及按选择次数编号的收牌队列；确认后立即把余牌传到下家的下一次选择。`shared/projections/draft-progress.ts` 从已选数量派生个人阶段与进度，不再保存全桌轮次屏障或当前牌池副本。最后没有选择余地的牌在同一转换内自动收下，Session 为全部实际选牌各记录一次统计。

Room 的轮抽输入窗口持续整段轮抽；提交中的 `opportunityKey` 绑定界面所显示的个人阶段与选择次数。先查回执，再检查输入是否仍有效；重连只重发个人选择机会仍存在的未提交命令。观看者只能看到自己的当前牌包与已选牌，积压牌包和未开启阶段连本人也不能预览。在线状态不参与规则推进；所有人选完后才继续开局。

启用 Farmers of the Moor 时，职业、FoM 小改良与已出版小改良保留独立阶段，各玩家可以独立进入下一阶段。FoM 小改良池从已实现的注册表派生，不足时拒绝开局，除非设置 `allowIncompleteFarmersOfTheMoorMinorDeal`；Community Deck 小改良只进入已出版部分。测试：`shared/draft/__tests__/draft-manager.test.ts`、`server/game/__tests__/draft-session.test.ts`、`e2e-tests/draft-opening-order.spec.ts`。

`legacy-draft.ts` 负责转换保留的全局轮次轮抽，以及提供原固定 Replay Viewer 需要的只读字段。Session 恢复、视角投影和大厅存档摘要调用这一边界，当前状态转换不再执行旧轮抽算法。迁移测试使用旧写入版本的夹具，覆盖已传过几轮的牌包与每个泥沼阶段。见 [Session 恢复](session.md#snapshot-data-and-executable-rule-recovery)。

## 单人开局手牌

`shared/session/solo-hand-selection.ts` 负责单人卡池配额与完整提交校验。Bootstrap 先过滤、去重，再检查数量。随机手牌为七职业和七小件，泥沼则为七职业、三普通小件和四 Moor 小件。`soloHandMode: 'choose-7'` 固定十职业和十普通小件候选，泥沼则固定十职业、四普通小件和六 Moor 小件，分别保留七／七或七／三／四。卡池不足就拒绝创建，多人的不完整 Moor 发牌选项不豁免此检查。

独立的 `solo-hand-selection` 阶段与请求同时提供全部候选组。`GameSession.submitSoloHandSelection` 校验本人及全部组后才发正式手牌。一次 `soloHandSubmit` 命令使用 `solo-hand` 输入窗口及现有持久回执，不暂存未确认勾选。权威候选与确认后的 `kept` 历史完整恢复，其他观看者的投影隐藏这些信息；不生成逐次轮抽历史，全部候选退出普通抽牌堆。父母候选在创建时私下固定，手牌完成后才提供；随机父母也在确认后结算。之后沿现有设置续行进入首轮 hook。

测试：`server/__tests__/standard-solo-hands-session.test.ts`、`server/connection/__tests__/solo-hand-handler.test.ts`、`shared/session/__tests__/solo-hand-selection.test.ts`；多人轮抽仍由 `server/game/__tests__/draft-session.test.ts` 覆盖。

## 游戏变体

Game Variant 改变一局游戏的设置、公开状态、行动格、阶段流程或计分；它不是卡牌来源，也不增加前端规则。

Moor Balance Rules 是默认关闭的开局选项，由 `contract/game-variants.ts` 规范化，开局后固定。指定卡牌通过 `cards/helpers/moor-balance.ts` 仅在可选计数中排除 Moor 大设施，不改变一般 major、cookery 或供应身份。农场历史资格由来源卡根据真实出牌或农场操作事实记录，后续扩展不清除资格，查询不写入。测试：`server/__tests__/moor-balance-rules-session.test.ts` 与 `e2e-tests/moor-balance-rules.spec.ts`。

- **Parent Cards**（[ADR 0005](../adr/0005-parent-cards-dedicated-expansion-runtime.md)）是 `shared/parents/*` 中的结构化数据，素材由 `public-assets.ref` 固定，与 Card Source 投影分离；选择、奖励与支线任务由后端权威裁定，并使用非公开种子。
- **Through the Seasons** 把四个季节格保留在版图上，只启用当前季节；其 modifier 注册在每个 Core 的 `ActionHookRegistry`，从不写玩家 `cardStates`。新回合编号一提交季节就推进，早于准备阶段；准备阶段先做普通回合增长，再做该季节的累积调整（先 `applyRoundGrowth()`，后 `applySeasonPreparationAdjustments()`），调整结果不低于零。季节收益与建筑 hook 通过 `actionContext` 把来源带到原有结果事实（[ADR 0034](../adr/0034-seasonal-adjustments-belong-to-settlement-events.md)）；`server/__tests__/seasonal-grants-session.test.ts` 覆盖 pending、恢复和撤销边界。准备阶段在结算时记录常规增长与季节实际差值；受影响但净增长为零的结果仍保留公开事实，不额外制造资源移动。
- **Farmers of the Moor**（[ADR 0007](../adr/0007-farmers-of-the-moor-variant-runtime.md)）通过 [domain](domain_zh.md) 的通用 seam 增加地形、扩展、马、供暖与自己的大改良供应。多人局不使用同时选秀时，`createInitialPlayers()`（`shared/session/state-bootstrap.ts`）给每位玩家发 4 张 FoM 小改良加 3 张已出版小改良；额外、自定义与 Community Deck 小改良只进入已出版部分；只有设置 `allowIncompleteFarmersOfTheMoorMinorDeal` 时，FoM 小改良池不足才会让每位玩家的 FoM 部分等量减少。单人开局采用上面的足额配比。
- 供暖期间与喂养期间一样开放随时行动。`shared/session/phases/round.ts` 的 `describeHeating()` 因此按实时状态投影打开的请求，例如翻修会立即降低需求。只有木材转燃料的基础配方留在供暖请求中，因为木材转换折扣按在供暖中烧掉的木材计算。测试：`server/__tests__/heating-exchange-session.test.ts`。
- 卡牌可以为供暖支付增加来源。`shared/moor/heating.ts` 的 `quoteHeating()` 从 `heating` 的 `computeCosts` 监听收集 `paymentResourceProviders`，只保留有库存且用 1 个货物抵付 1 燃料的来源。它为打开的请求和结算提供同一组数值：需求、烧木时的需求，以及 `separateFuel`。`separateFuel` 是负数房间调整对应的燃料，只能从个人供应支付。玩家决定各来源支付多少；对话框默认先用个人供应，不够的部分再从卡牌来源支付。命令和结算续行用 `providerPayments` 记录各来源的数量，旧存档的续行或旧客户端缺少该字段时，不从卡牌支付。结算通过支付管线扣除各来源，`harvest.heated.paymentSources` 记录实际来源。测试：`server/__tests__/heating-payment-sources-session.test.ts`。
- 真实 Moor 特殊行动共用 `shared/moor/special-action-flow.ts` 的 `buildMoorSpecialActionFlow`：正常与借用取牌行动、卡牌赠送和定时 offer 均先校验选定行动与目标，再进入 before。before 来源按 owner 分组，使用原生 activation 与 trigger-select；主体提交前重新校验。基础提交后，原生完成帧在必须后续开始前冻结 after 来源与原始收据。共享引擎完成边界等待支付、onBuy 与动物整理，再按 owner 合入终点规则反应。仅取牌不进入该生命周期，也不产生放工或行动格使用。见 [ADR 0032](../adr/0032-unified-moor-special-action-lifecycle.md) 与 `server/__tests__/{moor-granted-lifecycle,moor-completion-window}-session.test.ts`。
- 特殊行动先结算费用与地形变化，再用一次标准 `gain` 发放合并后的收益，随后处理改良和单人留牌。收益保留具体行动与授予行动的卡牌来源，正常触发获得资源时的反应。
- **Irrigation**（[ADR 0073](../adr/0073-irrigation-variant-behind-a-switch.md)）增加水渠、水果、果树、苹果酒与磨坊、`shared/irrigation/action-spaces.ts` 中的行动格与 [domain](domain_zh.md) 中的水量和果树查询，可单独启用，也可与 Farmers of the Moor 同时启用。建成的磨坊覆盖一个行动格：`shared/cards/action-space-cover.ts` 的 `coverActionSpace()` 设置 `ActionSpace.coveredBy`，在同一行动格 ID 下替换累积量与 flow。`shared/cards/helpers/mill.ts` 负责放置、磨坊上的货物与计分。该系列尚未完成：`IRRIGATION_ENABLED` 为 `false`，只关闭新建房间并隐藏选项，不影响已有对局。
- **Snake Opening** 只反转第 1 轮的工作轮转（[轮转、额外回合与供应人物](session_zh.md#轮转额外回合与供应人物)）。
- 实际参与者为一人时，`shared/moor/solo-supply.ts` 把十张牌保存在一份有序供给中，位置为暗堆、当前牌或已知弃牌。准备阶段翻牌或提供一次保留／替换；耗尽后只在准备阶段取回最后弃牌。真实用牌在必须后续期间锁定当前牌，随后结算弃牌或当轮一次的两食物留牌，再进入共享 after 窗口。留牌记录在全部回合结束效果之后清理。视角投影仅公开当前牌、弃牌与堆顶牌背行动图标，不公开暗牌身份或顺序；新牌面披露同时设置受保护观察与撤销边界。所有 Moor 对局固定首轮大改良，单人包含 Infirmary。测试：`server/__tests__/standard-solo-moor-session.test.ts`。
- 变体版图与卡牌百科共用的展示文案在 `shared/projections/`（`season-display.ts`、`moor-special-actions.ts`，基础数值来自 `domain/moor-special-action-values.ts`）。这些投影不做规则裁定。测试：`shared/projections/__tests__/`。

- 牌面行动候选以权威牌资格和具体行动、目标校验为准。展示区分单人当前牌、市场牌和借用的正面牌，不改变归属。受信任的卡牌后续保留自身时机及人员条件，普通公开特殊行动入口仍检查工作阶段及健康人员。

## 仅预发布的契约

以下 `shared/contract/` 文件只存在于 `prerelease` 分支。

这里 `IRRIGATION_ENABLED` 为 `true`，新房间、Team 房间和单人局都可选 Irrigation。目前不发 W 牌；Marketplace 也可转移水果和苹果酒。

私有 Replay 桥（`protocol/replay-bridge.ts`）仅允许 manifest、checkpoint Segment、准确 Anchor、公开包清单、清单所列包分段、本局图片和单帧 Evidence。上下文绑定临时 nonce、环境／目标、应用 SHA、数据代次、room、Viewer hash、schema 与模式，不携带登录或远程读取凭证。请求限制并发／字节数并使用单调 ID，取消与关闭会退役在途工作。`replay-viewer-build.ts` 统一解析不可变 manifest 及桥／schema／公开包声明；旧公开 Build 仍有效，但不能用于 pre。测试：`replay-bridge.test.ts`、`publish-replay-viewer.test.ts`。

预发布 `team.ts` 定义Team/Multihand配置、座位分队和四种计分；`team-room.ts` 分离账号等待成员与规则座位。`teamRoomWaiting` 不含账号ID，host开局固定座位归属。等待期 `setTeam` 仅可移入有容量的队伍；只有房主能用 `swapMemberId` 明确交换两名Team成员。两人分组与命令receipt原子持久化，容量和账号归属不变。Multihand仍自动认领整队。共享可见集合不扩大命令权。测试：`team-network.test.ts`、`TeamWaitingRoom.test.tsx`。

Marketplace 在改状态前验证整批转移；赠与者支付物资及一份同种税。`receiveFromPlayerLeaf` 给真正接收者入账，复用 receive/动物整理 hook，不计为卡牌收入。`marketplace-session.test.ts`、`marketplace-animals-session.test.ts` 覆盖拒绝、pending 恢复与 undo。

`farmBuild` 声明建造类别；`select-target-farm` 绑定合法本方或队友农场，`targetFarmPlayerId` 贯穿组合行动及恢复，新的卡赠 leaf 重新选择。`actions/helpers/build-players.ts` 区分 builder 与农场主：builder 付款并使用自己的费用牌，几何、构件和动物整理取农场主；房间材质取农场主，替建房间的基础加价先于折扣。`targetFarmPolicy: 'own'` 限定自家建造与卡上构件。测试见 `server/__tests__/{partner-stables,partner-rooms,partner-fences,card-own-farm-builds,card-granted-builds}-session.test.ts`。

pre Team 持久建房，`TeamWaitingRoom` 在开局前列出成员。Multihand 跟随自有应答者，不随农场浏览；`ScoringPad`/`ArchivedTeamResults` 展示权威分数。合作建造以响应者手牌（`FarmBoard.handPlayer`）展示 `farmOwnerPlayerId` 的农场；命令与费用属于 builder，palisade 限自家权限。测试：`team-network.test.ts`、`player-palisades.test.ts`、`prerelease-session.spec.ts`。

## `shared/custom-code/`

工坊源码是原生 Card Source 模块（[ADR 0052](../adr/0052-workshop-code-runs-only-in-the-browser.md)；[写卡指南](../CARD_AUTHORING_zh.md)）。`card-source-admission.ts` 只检查结构、不执行代码：导出一个以卡牌 ID 命名的卡，import 只能是指向共享引擎模块与卡牌 helper 的相对路径，并静态读取 `meta`。它也识别已退役的 `CARD_DEF` / `CARD_IMPL` 沙盒格式，所有路径都以同一条提示拒绝该格式。`compiler.ts` 转译通过准入的模块，作为保存的校验证据。只有作者浏览器里的 Worker 经 `client/local-sandbox/native-card-source.ts` 运行该模块；引擎不对它施加能力契约。运行时见 [`docs/CUSTOM_CARD_SANDBOX_zh.md`](../CUSTOM_CARD_SANDBOX_zh.md)。

测试：`shared/custom-code/__tests__/`、`server/__tests__/workshop-native-source.test.ts`。

## `shared/i18n/` 与 `shared/utils/`

卡牌描述用 `__space:id[,id]|文字__` 或 `__moor:id[,id]|文字__` 明确记录引用目标。显示名称参与翻译，目标身份不翻译；普通规则动作保留普通强调。语言仓库负责引用维护、迁移及导入译文时的目标保留。`shared/contract/action-reference.ts` 解析标记，搜索投影只保留显示名称；游戏目录构建检查官方目标身份是否存在。

`shared/i18n/` 负责同步翻译/catalog API 与语言包校验；`PromptKey` 位于 `shared/contract/prompt-keys.ts`。译文与导入工具由独立的 [open-agricola-i18n](https://github.com/titanxxh/open-agricola-i18n) 仓库维护，每种语言一个源 JSON、两个运行时 JSON：核心语言包与卡牌文本包，由 manifest version 2 分别列出 SHA-256（ADR 0054）。`i18n.ref` 固定提交与清单哈希；`scripts/prepare-language-packs.ts` 校验语言包/源文件后写入被 Git 忽略的构建缓存。`AGRICOLA_I18N_DIR` 可提供内容与引用一致的本地语言仓库。

`client/services/language-pack.ts` 读取构建内嵌的语言清单（开发环境请求 manifest），只下载当前语言，逐个校验各部分的身份和哈希后注册；翻译读取已注册部分的并集。启动只等待核心语言包。卡牌页面（对局、工坊、百科）在启动时就与核心包一起开始下载卡牌文本包、卡牌元数据和该页面的分包（`client/app/startup-prefetch.ts`）；其他页面在首屏出现后再下载卡牌文本包。`client/app/CardTextBoundary.tsx` 让卡牌路由等它到达。两部分都加载成功后才提交 locale 切换。官方卡面、父母牌、UI、提示和日志共用 catalog。工坊/房间/回放的自定义卡按传入卡牌归一化，不修改全局词典。英文补齐与旧 key 归一化发生在语言仓库构建时。每个已发布的卡牌文本包都含全部当前卡面；唯一例外是英文包可缺旧版卡面，其文字即旧版源码英文（ADR 0049）。工坊 PR 生成会从待提交的 Card Source 移除译文，在投稿描述中另附初始语言补丁；草稿更新后需重新导出补丁，并在合入前固定匹配的语言包版本。测试：`scripts/__tests__/language-pack-boundary.test.ts`、`client/services/__tests__/language-pack.test.ts`、`e2e-tests/card-localization.spec.ts`。

`shared/utils/` 存放不含业务规则的通用 helper；`rng.ts` 负责指定种子的生成器与 HMAC-SHA256 宽种子流。

