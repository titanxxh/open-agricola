# shared/cards/ — Card Source 闭环

[English](cards.md) | [中文](cards_zh.md)

> 本文件是中文翻译镜像；[cards.md](cards.md) 是唯一权威版本。

本 module 负责每张卡的唯一源文件，以及卡牌接入的通用 seam：hook 与 listener（[hooks](hooks_zh.md)）、局部状态、Card Field 和能力 metadata。卡牌能力留在它自己的文件里闭环。实现一张卡时先读[写卡指南](../CARD_AUTHORING_zh.md)，它把卡面文字对应到这些 seam，并给出范例卡与测试。

## Card Source 与投影

卡牌作者只维护一个 Card Source（[ADR 0002](../adr/0002-card-source-manifest-projection.md)）：

```ts
export const CardName = defineOccupationCard({   // the constant shares the file name
  meta: { id, name, deck, number, category, desc, cost, players },
  impl: { modifiers, listeners, effect, prerequisiteCheck, reaches },
})
```

| 概念 | 形态 | 读者 |
|---|---|---|
| Card Source | `shared/cards/{A..H,M,W,major,community}/{Card}.ts`，包含 `meta` 与可选 `impl` | 服务端、沙盒和测试；主 client bundle 禁止引用 |
| Card Display | 由 Card Source `meta` 生成的 `public/cards-manifest.json` | 主 client bundle 通过 `client/services/card-meta` 读取 |
| Card Impl | Card Source `impl`，汇集到生成的 `ALL_CARD_IMPLS`（`shared/cards/register-all.ts`，包括大改良）与 `CardRegistry` | 服务端和沙盒；主 client bundle 禁止引用 |

- `meta` 即 Card Definition：可序列化、前端可见、无运行时行为的字段。允许声明式规则字段（`cost`、`prerequisite`、`*Prerequisites`、`cardField`、`isCookery`、能力 metadata）；不允许 `modifier(s)`、`listeners`、`effect` 与 `prerequisiteCheck`。`desc` 与 `prerequisite` 是印刷文字；可本地化的 `rules` 是补充裁定，不影响运行时。静态条件用 `*Prerequisites`，动态条件用 `impl.prerequisiteCheck`。
- `impl` 包含 `modifiers`、`listeners`、`effect`、`prerequisiteCheck`、helper 调用与 `reaches`。构建器可以把 `reaches` 投影到 manifest 顶层，但不能放进 `meta`。
- `scripts/build-cards-manifest.ts` 用 TypeScript AST 静态提取 `meta`，运行时从不导入 Card Source；`meta` 只含 JSON 类字面量和同文件的简单常量。
- 卡牌百科是第二个构建期投影：`scripts/build-card-encyclopedia.ts` 在语言包之后运行，在 `public/card-encyclopedia/` 下写出内容寻址的文件。它读取已发布的官方来源（不含社区卡、工坊卡、stub 与测试 fixture）和扫描卡展示目录，不执行 Card Impl。官方条目文字引用语言包键，这些卡面与百科共用同一份文案。扫描卡文案跟展示目录走。产物只含公开展示数据，不含对局状态、座位、手牌或规则结果，因此公开路由与局内面板读取同一批文件（[client](client_zh.md)）。文件契约在 `shared/contract/card-encyclopedia.ts`；与版图共用的展示数据在 `shared/projections/`。测试：`scripts/__tests__/card-encyclopedia-*.test.ts`。
- `FGH_DECKS_ENABLED` 让 F、G、H 牌组进入发牌和百科（ADR 0072）；卡牌目录、按 ID 查找和客户端 manifest 不受它影响，始终包含这些卡。
- W 牌组是 Irrigation 的次要发展卡（[ADR 0073](../adr/0073-irrigation-variant-behind-a-switch.md)），全部带 `requiresIrrigation`。卡牌目录、按 ID 查找和客户端 manifest 包含它；发牌池和百科尚不包含。`shared/irrigation/minor-deck.ts` 是供卡牌翻开 W 牌的牌堆：`GameState.irrigationMinorDeck`，首次抽取时按对局种子洗牌，对所有客户端隐藏。每张翻开的牌由 `card.revealed` 报告。没有 impl 的卡标记为 `implemented: false`。测试：`shared/session/__tests__/irrigation-w-deck.test.ts`。
- 百科构建读取 `CLASSIC_EDITION_ENABLED`。开关开启后，构建器将已移植的旧版卡牌放入一个顶层分组，并保留牌组代号供筛选。语言包缺少旧版卡文案时，百科显示源码英文。旧版卡面、百科文本及搜索均识别已知图标的小写写法。
- 扫描卡（`shared/scan-cards/`）只给百科展示，不是 Card Source，不进发牌池。每个扩展的插图、框和徽记放在各自的 `assets/` 目录。客户端在这些框上绘制标题和正文。卡背不进正面渲染。
- `definePlayerActionCard` 声明 `playerActionCardType`；发牌池与 UI 据此区分，不靠卡号或 i18n 猜测。
- 单格用 `createDefinition(ownerId)` 注册，格 ID 沿用注册卡的 ID。要在多张已打出的卡上各建一格，用 `createDefinitions(state, ownerId)`。每个定义带宿主的 `hostCardId`，格 ID 固定为 `${cardId}:${hostCardId}`。放人权限由注册卡决定。读档按格 ID 恢复各格的定义，保留原有工人和资源。
- 生产卡牌描述中的资源、动物、地形和分数通过 `ResourceText` token 渲染为图标；`__…__` 只标记精确的卡名、行动名和行动格名。`scripts/__tests__/card-description-icons.test.ts` 与 `card-description-double-underscore.test.ts` 负责门禁。
- 卡面、触发标签、日志预览和 Replay 共用 `client/components/common/cardText.ts`：官方名字和文字字段读取已加载的语言包；自定义预览/房间/回放 metadata 由共享 catalog 按字段归一化，跳过空译文，卡牌自有的提示用 `{card:<id>}` 引用卡名。玩家名按 `client/utils/player-name.ts` 中的生成名来源处理（[client](client_zh.md)）。

恢复时，已打出卡牌的 modifiers 按当前 catalog 定义重建。`card-modifiers.ts` 在原位置替换该卡的整组条目，保留 catalog 的全部不同条目，以及其他卡和外部 modifiers，避免旧序列化定义与更新后的定义叠加。测试：`server/__tests__/fixed-room-prices-recovery.test.ts`。

测试：`shared/cards/__tests__/card-source-representatives.test.ts`、`scripts/check-generated-cards-sync.ts`。

## 生成目录与注册表

| 文件 | 职责 |
|---|---|
| `shared/cards/catalog.generated.ts` | 从 Card Source 生成：`catalogCardDefinitions`、卡牌列表（`minorImprovementCardsList`、`occupationCardsList`、`implemented*CardsList`）与 ID 列表 |
| `shared/cards/register-all.ts` | 生成的 `ALL_CARD_IMPLS`，即解析后的 Card Impl 映射（`scripts/generate-register-all.ts`） |
| `shared/cards/catalog.ts` | 目录 facade，例如不含社区卡的 `minorImprovementCards` / `occupationCards` |
| `shared/cards/active-registry.ts` | 临时同步的 `CardRegistry` 作用域；没有持久默认值 |
| `shared/cards/registry.ts` | 带 `loadByIds` 与 `unload` 的 `CardRegistry`，用于按房间加载 |
| `shared/cards/custom-registry.ts` | `CUSTOM_*` 卡在服务端与沙盒的运行时实现、会话上下文、效果、listener 与 modifier |
| `shared/cards/custom-card-metadata.ts` | 前端的 `CUSTOM_*` Card Display、美术 URL 与 O 编号 |

- 生产路径只通过生成目录与 `CardRegistry` 访问卡牌；测试可以导入单个 Card Source。Card Definition 是带 `kind: 'minor' | 'occupation' | 'playerAction' | 'major'` 的纯数据。
- 生成目录必须保持同步（`pnpm run check:generated-cards-sync`）；工坊 PR 生成基于已拉取的上游生成文件打补丁，从不读部署机本地的卡牌树。
- 带实现的大改良源码经两条生成路径进入后端：`scripts/generate-register-all.ts` 把它加入 `ALL_CARD_IMPLS`；`major/runtime.generated.ts` 提供 `majorCardSources`，`shared/cards/major/index.ts` 把其中的 `impl.effect` 合并进大改良 Card Definition。
- 服务端与沙盒只注册自定义卡的运行时部分；主客户端只注册展示 metadata，从不导入自定义运行时注册表。

- 旧版卡牌源码放在 `classic/{deck}/`；牌组前缀在原牌组前加 `C`，卡牌 ID 使用三位卡号。运行时生成器自动发现所有直属 `classic/*` 目录，并拒绝标记 `implemented: false` 的旧版源码，因此已移植与已实现的旧版卡是同一批；只有旧版对局会发放它们（见 session 模块的 Card Edition 一节）。其卡牌定义生成到 `classic-catalog.generated.ts`（`classic-catalog.ts`）。按精确 ID 的查询（`getMinorImprovementCard` / `getOccupationCard` 及建立在其上的打出、费用、前置条件、类型、计分、dev 抽牌 / 打出）在 catalog 之后找到它们。catalog 列表和修订版发牌池只收录修订版卡牌。前端卡牌清单始终包含它们，并保留旧版 `deck`、卡牌类型和 `players`，因此对局中的旧版卡都能显示卡面。`officialCardDisplayNumber` 在印刷编号中保留带 `C` 前缀的牌组，旧版卡面不显示修订版牌组徽标，dev 的“牌组 + 编号”简写（`dev-card-id.ts`）也接受旧版代号。见 [ADR 0049](../adr/0049-classic-card-edition-behind-a-switch.md)；测试：`classic-card-lookups-session.test.ts`、`build-cards-manifest.test.ts`、`card-display-number.test.ts`、`classic-card-face.spec.ts`。
- 旧版牌组（Classic Deck）在 `classic-catalog.ts` 中查询。`getSelectableClassicDeckIds()` 列出至少有一张已移植卡的牌组；`getDefaultClassicDeckIds()` 返回 CE、CI、CK 中有卡者，三者都没有时返回全部可选牌组。`normalizeClassicDeckIds()` 按沙盒牌组的方式去空格、大写、过滤、去重，为空时回落到默认。`getEligibleClassicCardIds(decks, playerCount)` 返回旧版对局发放和计数的卡：所选牌组中已实现、且 `players` 限制允许该人数的卡。`withClassicCardDefinitions(definitions, run)` 是测试 seam，在 `run` 执行期间用给定定义替换已移植定义，作用于查询、牌组和卡池。测试：`shared/cards/__tests__/classic-decks.test.ts`。

## `cardStates` 中的局部状态

- 持续计数、一次性标记和局部状态放在 `player.cardStates[cardId]`，不放 `PlayerState` 顶层。卡牌打出前就需要的历史使用显式的手牌区 listener（[Hook 系统](hooks_zh.md#hook-系统)），不用全局统计。
- 共享例外是多张卡和农场几何都依赖的事实：`player.farmyardSpaceStates`（封锁格、农场格与田地货物标记、非田作物格；放置锁与已用 / 未用状态分开）与 `player.farmyardExtensions`。
- 后续玩家选择是显式续行：卡牌返回的 flow 中由 leaf 发出请求，并在 `pending` envelope 中等待，从不使用隐藏的共享槽。
- 卡上工人使用 `shared/cards/helpers/card-held-workers.ts`；归家时释放。`family-growth` 可通过 `actionContext.holdNewbornOnCard` 把新生儿直接放到卡上。 `promoteNewborn()` 只释放本次转为成人的新生儿。归家后出生的新生儿也适用。
- 只读的 UI 标记（`extraData.farmTerrainMarkers`）与跨玩家公开标记（`extraData.publicCardMarkers`，在 `cardBonusVp` 中以独立 `marker` 计分条目展示）由通用逻辑渲染。持有者未打出来源卡时，标记计分身份仍与卡牌奖励分离。
- `player.farmyardSpaceStates` 里的货物和奖励分直接显示在所在的农场格上，不需要声明。`farmTerrainMarkers` 的 `kind` 是资源时，显示为 1 个该资源。
- 卡牌放在版图上、但不属于单个行动格的物品写入 `extraData.boardMarkers`，并声明 `presentation: { boardMarkers: true }`。`anchor` 支持两个行动格之间（`betweenSpaces`）和收获标记（`harvest`）。投影会丢弃未知的 `anchor`。单个行动格用 `actionSpaceAttachments`，轮次格用 `futureMeeples`；轮次格上的 `fence` 只是标记，由放它的卡留住这些栅栏并提供建造。
- 公开卡牌标记可提供翻译键 `labelKey`，并保留 `label` 作为字面回退文本。投影保留翻译键，客户端按当前语言解析，不改变已保存的标记归属或计分。
- 公开计数器的 key 是资源时显示图标，其他 key 用 `ui.cardCounters.<key>` 的计数模板；没有标签的 key 显示为普通计数，不露出原始 key。
- **带玩家名字的文字**：`CardState.infobox` 是普通文字，不含玩家名字。要写玩家名字的文字使用 `infoboxParts`（`{ text }` 或 `{ playerId }`），通过 `publishCardInfobox` 或 `set-infobox` leaf 写入；显示时由 `shared/projections/card-infobox.ts` 填名字。状态和事件不存名字。普通 `infobox` 优先于 parts。事件的 `text` 为 `''`，parts 放在 `trigger.infoboxParts`，因为 v0.13 的事件校验拒绝新的顶层字段。测试：`server/game/__tests__/replay-package.test.ts`、`shared/events/__tests__/guards.test.ts`。
- **可见性**（[ADR 0023](../adr/0023-explicit-card-state-visibility-and-presentation.md)）：卡牌状态默认是内部的。原生 `presentation` 声明与 `getStatePresentation(player)` 把事实开放给公开 adapter；序列化记录规范化的 `cardStatePresentation`，rehydrate 时剥离。玩家私有的 `privateData` 属于存储它的玩家，而不是当前持有者。视角快照、事件、历史与座位视角 Replay 只暴露公开事实和观看者自己的私有数据，对卡牌所有者也是如此；权威状态、恢复、撤销、debug 完整状态与全开 Replay 保留原始状态。`card.stateChanged` 事件只带 key 不带值，事件守卫拒绝 `value` 字段。
- **Pledged Improvement（典当改良）**（[ADR 0058](../adr/0058-a-pledge-belongs-to-the-pledged-improvement.md)）：`CardState.pledge = { sourceCardId }` 是写在被典当卡自身状态上的平台字段，只由 `pledge-improvement` special effect 写入，经 `shared/domain/pledged-improvement.ts` 读取。计分把该卡的 `cards` 条目记 0 并附 `pledgedBy`，购买时的归还卡池排除它，所有离场路径都断言它，`collectCardStatePresentation` 无论该卡如何声明都把它公开为 `pledge`。测试：`server/__tests__/classic-wm-pawnbroker-session.test.ts`、`shared/actions/effects/__tests__/pledge-improvement.test.ts`。
- `getRuleContributions(player)` 暴露只读的组件预留、普通库存用完后供自己圈地取用的卡上栅栏（`fallbackFenceSupply`，见 [payment](payment_zh.md)）、计分动物加数、只在计分时计入的卡上动物、空格减免，以及未来轮次格上的额外食物（`futureRoundFoodBonus`：主人从公共供应区放物时，排程点在每个放了食物的格上加这些食物，记为提供加数的卡自己的条目，并跳过标记 `fromPlayerSupply` 的请求；覆盖：`shared/actions/__tests__/future-meeples-entries.test.ts`）；消费者合并不重复的来源、取整有限值、拒绝负数与非数字并封顶扣减。通用马厩发现与归还按 `sourceCardId` 分发，只有来源卡改变自身的建造状态。查询的输入与结果都与存储分离，原生卡与工坊卡相同。

测试：`server/__tests__/card-state-visibility-session.test.ts`。

`shared/actions/plans/scoring-offer.ts` 从同一组当前候选生成并验证每张卡的计分选择。它复用支付求解器的逐资源成本比较，移除成本更高且得分不更高、或成本相同但得分更低的方案。保留零分放弃项，以及结果相同但身份不同的选项。支付与 Scoring Reserve 分别比较，不同卡牌类型的预留也分别比较。刷新 pending 时使用同一筛选；恢复后不改变已结算的支付和得分。覆盖见 `shared/actions/__tests__/scoring-offer.test.ts`、`server/__tests__/scoring-offer-pruning-session.test.ts`、`e2e-tests/exchange-choice-routing.spec.ts`。

## `shared/cards/helpers/` 中的 helper

- `round-action-topology.ts` 定义修订版版图的列。`getBoardActionSpaceBoard` 按版图归属区分主版图、对应人数的扩展板、荒原扩展板和灌溉扩展板，六人专属条归入对应人数的扩展板。荒原扩展板和灌溉扩展板位于人数扩展板与主版图之间，各为一列；`shared/domain/expansion-boards.ts` 给出这两块板上格子的位置，相邻判定和客户端版图都读它。某格的相邻格包括同列的前一格和后一格、它的左邻，以及所有以它为左邻的格。左邻可以隔着中间版图上的空地。三人及以上时，医务室占满固定格所在的整段高度，它旁边那一列扩展板格子中与它等高的每一格都是它的左邻。查询只计入当前版图上实际存在的格，轮次格须已翻开。[ADR 0049](../adr/0049-classic-card-edition-behind-a-switch.md)
- `pay-gain-node.ts`：叶子与 flow 构造：`gainLeaf`、`payLeaf`、`bonusVpLeaf`、可选的 `payGainFlow` / `payGainNode`、强制的 `payGainActionFlow`、`payThenActionFlow` 及退回后获得的模板。 `returnToSpaceLeaf` 和 `returnToSpaceThenGainFlow` 必须传入触发格的 `targetSpaceId`。
- `fence-admission.ts` 用临时预留检查卡上的免费围栏。建造时由玩家选择使用数量。
- `reserved-resources.ts`：`evaluateWithReservedResources()` 在扣除资源预留后判断行动；`evaluateWithGrantedResources()` 在加入先行奖励后判断行动。两者向 evaluator 传入玩家副本和对应状态视图，不改变已存储资源。
- `farmyard-events.ts`：`getActionFarmOperations()` 读取成功原始宿主的类型化农场 receipt，包含与实时状态分离的前后版图。占用和地形查询复用这些 receipt；只有未提供 receipt 时才回退事件，空 receipt 仍排除嵌套子流程事实。测试：`shared/cards/helpers/__tests__/farmyard-events.test.ts`。
- `canal-events.ts` 与 `fruit-tree-events.ts` 从同一批农场 receipt 和事件读取一次行动建造、种植或砍下的内容。`mill.ts` 管理磨坊上的货物：`millImpl` 实现印刷的磨坊，`getLoadedMills` 列出有货的磨坊，`millBonusFlow` 装货，`unloadMillsFlow` 清空。它先清零存放的水渠，再用 `actionContext: { upToStored: true }` 取走货物，最后建造水渠，因为随时行动或反应可能先清空下一座磨坊。`upToStored` 让 `take-from-card` 最多取走卡上现存的数量。这样清空的磨坊要到下一次收获之后才能再装货。
- `stage-effects.ts`：阶段效果标记，以及经现有兑换执行器的每卡一次可选收获兑换配方（不是先付后得的阶段 hook，那类见 `pay-gain-node.ts`）。配方提供函数支持动态资格；早期 offer 与后续目录兑换共用该来源的每轮使用次数。
- `card-state.ts`、`round-placement.ts`：一次性状态、原始 Work Placement Chronology 与人员放置序号（[Turn Scope 与行动执行作用域](session_zh.md#turn-scope-与行动执行作用域)）。
- `turn-token.ts`：活动 Turn Scope 身份与卡牌的“本 Turn 已用”记录。`isUsedThisTurnOrGap` / `markUsedThisTurnOrGapLeaf` 把放人前的空闲时段和 `confirm-next-player` 时段计入相邻的 Turn（`setTurnWindow()`，由 `shared/session/phases/round.ts` 的轮转调用；尚无 Turn 的玩家没有快照，按第一个 Turn 之前计），并把玩家两次自己 Turn 之间的间隔（其他玩家的 Turn、收获、回合结束与开始）视为单独一份记录；只有普通放人准入显式传入 `turnScopeProjection` 时才预览下一 Turn，间隔记录不计入其中。测试：`server/__tests__/once-per-turn-window-session.test.ts`。`action-snapshot.ts`：Turn 起点快照（[Turn Scope 与行动执行作用域](session_zh.md#turn-scope-与行动执行作用域)）。
- `card-held-workers.ts`、`card-field.ts`：卡上工人（[cardStates 中的局部状态](#cardstates-中的局部状态)）与 Card Field（[Card Field 与 Logical Field seam](#card-field-与-logical-field-seam)）。
- `guest-flow.ts`：原生食客辅助函数，支持轮转授予和卡牌流程内放置。派遣、作废和返还由共享层负责（[轮转、额外回合与供应人物](session_zh.md#轮转额外回合与供应人物)）。

## Card Field 与 Logical Field seam

见 [ADR 0017](../adr/0017-logical-field-ownership-boundary.md)。

```ts
cardField?: {
  allowedCrops: readonly ('grain' | 'vegetable' | 'wood' | 'stone')[]
  capacity: number
}
```

- `makeCardFieldImpl(cardId, def, options?)` 注册 Card Field owner 并派生播种接入；卡牌只添加配置与可选的 `onReap` / `onCropRemoved` 回调。选项 `water: n` 让每次播下作物时在卡上放 `n` 食物，存在卡的 `food` 计数里，取走规则与田地板块相同。`deriveVirtualTileCol(cardId, slotIdx)` 保留 A–E 卡田的已有坐标，其后依次是 F–H 和 W。经典卡田按牌组和卡号分配独立区间，混用两个版本时各槽的坐标也互不冲突。
- 面向卡牌的 interface 有三个入口：`getLogicalFields(player)`（Farmyard Field 加上每张已打出 Card Field 的不可变投影，含空的固定槽）、`getFarmyardFields(player)`（几何、围栏、相邻与占用），以及带具名 `place`、`insertBottom`、`grow`、`remove` 与原子 `replace` 的 `mutateLogicalFields(state, player, options?)`，它先校验目标，再通过所属 adapter 写入。
- 存储接受所有合法田地货物。`allowedCrops` 是普通播种能力，不是存储 schema：`place` 默认执行该白名单，卡牌效果可显式绕过；播种与 `replace` 始终执行；`insertBottom` 在顶层之下加入规则授予的作物，不新增槽，也不受播种白名单限制。
- 卡牌在某个农场格放有它的作物期间把该格视为田地时，调用 `registerCardFarmyardFields(cardId)`，并用 `plantCardFarmyardField` 播种。helper 把这种田存在该卡的状态里，`getLogicalFields` 按真实坐标返回它，且不带 `sourceCard`，所以所有卡都像对待 Farmyard Field 一样处理它。它不是田地板块，因此 `getFarmyardFields` 与基础田地计分不包含它。最后一个作物被移除后，它退出投影。卡牌声明 `presentation: { farmyardFields: true }`，把作物作为 `farmyardCrops` 公开；农场版图把它们画在对应格上，但不会把这些格显示成田地板块。卡面称为“不算田”的种植格仍是该 seam 之外的 `non-field-crop-space` 状态；农场版图从 `farmyardSpaceStates` 读取它们的作物，画在未使用的格上。所有作物都由 `reap` 收割：先收 Logical Field，再收 `helpers/non-field-crops.ts` 列出的田外作物。把田外作物存在自身状态里的卡用 `registerNonFieldCropStore` 登记，不自行收割。收割汇总把它们标为 `nonField`；针对田地的效果跳过这些条目，只收田地的收割设 `fieldsOnly: true`。
- `fieldOperationFlow` 的 `move` 接受 `sourceCrops`；目标续行在保存位置或修改田地之前重新检查来源作物与数量、目标占用与 `allowedCrops`。
- Card Field 槽保存顶层 `{ crop, remaining }` 与可选的 `below` 层。普通收割每个有作物的槽取一个；额外与整田收获继续深入下层。
- Card Field 只有一个稳定的 Logical Field id 和一个 `groupKey`；槽保持稳定坐标。基础田地计分只计 Farmyard Field。
- `onReap` 只在收割时执行；`onCropRemoved` 在每次真实移除时执行。两者都在共享修改之后、按作物各执行一次，返回的 flow 并入普通 parallel 反应。selection 会先解决移除回调返回的 flow，再进入它的下一个父级续行。
- `reap` 是两种存储 owner 共用的唯一收割实现（[阶段 hook](hooks_zh.md#阶段-hook)）。多槽 Card Field 收割每个有作物的槽，但每个 Logical Field 与作物只计一次。
- `card-field.ts` 内部的底层 adapter 是唯一触碰 `PlayerState.fields` 的 Card Impl 代码；`check:card-impl-boundaries` 在其他生产卡牌与 helper 源码中拒绝任何名为 `fields` 的属性或下标访问，无论接收者是谁，没有白名单。

测试：`shared/cards/__tests__/{AB,CD,EM}-logical-field-boundary.test.ts`、`shared/actions/effects/__tests__/{reap,sow-permissions}.test.ts`、`server/__tests__/card-farmyard-fields-session.test.ts`、`e2e-tests/card-state-presentation.spec.ts`。

## 命名、能力与边界

- 卡牌文件使用 `{Deck}_{Number}_{Name}.ts`，导出同名常量；`major/fireplace.ts` 这类大改良家族文件导出其中的每张实体卡。
- 卡牌能力留在自己的文件里。`shared/actions/effects/pay.ts`、`shared/actions/effects/improvement.ts`、`shared/session/session-core.ts` 与 `server/game/authoritative-session.ts` 等核心文件从不为单卡修改；没有集中的卡牌效果注册表，也没有前端卡牌规则。
- 只有同一个 helper 或通用机制能服务至少两张当前或近期目标卡时才抽取；在此之前逻辑留在卡牌文件内。
- 跨卡身份与能力查询使用类型化 metadata 和已打出卡 helper：`getPlayedCardDefinitions(player)`、`collectCardDefinitionsAs(player, type)` 与 `playerHasCardCapability(player, capability, { asType? })`，只读取已打出区域；`asType` 复用 `cardCountsAs` 处理双类型身份。已注册的能力 metadata（`shared/cards/helpers/card-type.ts` 中的 `CardCapability` union，例如 `fireplaceIdentity`、`joineryIdentity`、`wellIdentity`、`blocksRenovation` 与 `animalHolder`）位于 `meta`，不增加前端行为。`forbidsHarvestFieldPhaseSkip` 要求持有者参加丰收时照常进行田地阶段，仍允许跳过整场丰收。`ovenIdentity` 是 OA 的烤炉家族身份，不代表一定有烤面包兑换；升级卡可保留计分身份，并用 `firewoodBuildTrigger: false` 退出建造触发。
- `offerMajorSupplyImprovement(id, cardType)` 授权从大改良供应购入实体牌，并指定购入后的牌种。在小改良行动中，雄心壮志授予大改良途径，引火柴授予小改良途径。同一张火炉或壁炉可以同时提供两个选项。购入牌种决定购入事件和建造统计。实体牌留在 `player.improvements`，用于供应、兑换和归还。购入牌种与印刷牌种不同时，`improvementTypeOverrides` 为前置条件、计分和已建牌展示保存购入牌种。见[改良购买授权](domain_zh.md#改良购买授权)。
- 判断火炉是否升级为普通壁炉时，从同一条 `card.played` 事件核对两张牌。交回的牌须有 `fireplaceIdentity`，新建的牌须有 `standardCookery: 'cooking-hearth'`。`cookingHearthIdentity` 的范围更广，也涵盖壁炉变体。
- `check:card-impl-boundaries` 属于 `pnpm run check:architecture`，拒绝生产 Card Source 在运行时读取其他非大改良卡的 ID。显式例外是 `Major_*`、`reaches`、`allowedPurchases` 与前置候选列表。
- 印刷文字点名其他卡牌时，卡牌可在 `reaches` 中声明 named printed target，只读取其公开事实（存在、owner、是否打出），从不读其私有状态。检查器只允许已声明的目标出现在公开的已打出卡牌成员检查中，或作为 `===` / `!==` 的操作数。
- metadata 审计必须为新增的 metadata 字段补 fixture。

## 小改良传牌

`CardDefinition.passing?: boolean` 标记购买后传给下家的小改良。改良宿主通过内部 `pay` child 完成支付，再在 `completeInternalChildren` 中提交购买：卡进入下一玩家的 `minorHand`（不进 `minorPlayed`），不计入 `totalMinorBuilt`，不安装 modifier，发出 `card.passed` 而不是 `card.played`，`onBuy` 仍经 `afterHostCommitListeners` 中的 `activate-card-effect` 执行。“卡牌进场”反应自然跳过它。客户端为 `card.passed` 播放动画，mapper 派生 `log.cardPassed`。

`actions/helpers/minor-card-passing.ts` 负责购买及显式 `pass-minor-card-to-left` 行动的传递终点和公开事件。只有一名真实参与者时，卡移出游戏并发出 reason 为 `passed` 的 `card.destroyed`，不回到本人手牌或普通抽牌供给。支付和完整的 `onBuy` continuation 仍各执行一次；已有对局恢复时保留耗尽的空手牌。多人传递使用真实下家并保留普通交牌事件。Session 回归位于 Clay Embankment、Shifting Cultivation 与 Savings Deposit 的测试文件。

