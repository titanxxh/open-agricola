# Open Agricola

Open Agricola 是一个后端权威、WebSocket 实时多人同步的 Agricola 在线复刻。本文档定义项目共享语言，供 agent、issue、PRD、测试说明和重构讨论使用；具体实现以 `docs/ARCHITECTURE.md` 及其 module 文档和当前代码为准。

## Language

**后端权威**:
规则裁定和 `GameState` 写入只发生在 `shared/` + `server/`。前端发命令，服务端校验、执行、落状态、广播快照。
_Avoid_: 前端裁定、客户端规则补丁

**三层架构**:
`shared/` 承载领域模型、行动、引擎、卡牌和协议；`server/` 承载 HTTP、WebSocket、房间、持久化和沙盒执行；`client/` 只渲染、收集输入、管理本地 UI 临时态。
_Avoid_: client 直接 import `shared/session`、`shared/engine`、卡牌实现

**Session**:
会话领域层，核心是 `shared/session/session-core.ts` 的 `GameCore`。它协调 `GameState`、`EngineStack`、history、阶段推进、交互构建、undo 和响应生成。
_Avoid_: WebSocket 连接层

**GameSession**:
服务端唯一游戏命令入口、对局规则查询边界和 `GameState` owner，负责为规则查询与结算绑定同一局的状态和完整规则集合。HTTP、WebSocket 和 session 测试通过该权威边界驱动规则，状态修改可由它驱动的 `GameCore` 和 action leaf 执行。
_Avoid_: React session、本地 UI store、把唯一写入者理解为只有一个源文件可以赋值

**GameState**:
一局游戏的领域真相，包含玩家、行动格、回合、阶段、draft、公开事件、日志缓存、future meeple、收获摘要等可序列化状态。
_Avoid_: 房间连接、WebSocket version、React state

**Start Player Marker（起始玩家标记）**:
由一名玩家实时持有的起始玩家标记；取得 Meeting Place 会立即转移该标记，并用于冻结下一轮的 Round Work Order。
_Avoid_: 当前行动玩家、本轮已冻结顺序

**Round Work Order（本轮工作顺序）**:
Preparation 累积格补充完成、进入 StartOfTurn 前按 Start Player Marker 冻结的本轮普通放人顺序。随后在 work phase 前发生的标记转移不改变该顺序；Roman Pot 等本轮顺序消费者必须读取同一冻结结果。唯一例外是 Snake Opening 在第 1 回合的反转。
_Avoid_: Start Player Marker、`currentPlayerIndex`、`roundActionOrder`

**Snake Opening（蛇形开局）**:
多人局可选的 Game Variant：每名玩家开局 3 食物（含起始玩家）；第 1 回合工作阶段的轮转从 Round Work Order 末位首次要绕回首位时反转，此后该回合剩余的全部放置按反向顺序进行，第 2 回合起恢复正向。单人局启用时不产生任何效果。
_Avoid_: 让子、每回合反转、只反转第二人后再恢复、把反转套用到 Before-Harvest Reaction Window 或其他非工作阶段顺序

**Work Placement Chronology（工作阶段放人时序）**:
当前 Work Phase 内实际发生的人员放置先后。起始玩家标记转移不会重排已发生的放置，额外或连续放置保留其真实位置；新 Work Phase 重新开始。
_Avoid_: Round Work Order、Start Player Marker

**Person Placement Order（人员放置序号）**:
Work Placement Chronology 中真正放下一名人员的先后顺序。同一人员在行动格间搬迁不推进序号；正常放置临时人员会推进序号，人员被召回后再次正常放置也会再次推进。牌面所说的“第 N 个人”使用此口径。
_Avoid_: 原始行动使用历史、不同人员身份计数、Round Work Order

**Rule Audit Lead（规则审计线索）**:
来自上游提交、issue 描述或静态代码阅读的待验证规则风险；必须先在当前 `main` 复现可观察错误，才能升级为 Rule Alignment Gap 或 Rule Flow Defect。对已复现但语义尚未确认的行为差异，维护者可以保留当前行为并暂缓规则对齐。
_Avoid_: 已确认缺陷、直接修复依据

**Rule Alignment Gap（规则对齐缺口）**:
适用的官方规则、牌面或裁定已确认 Open Agricola 的可达行动、合法选择或权威结果与之不一致。其他实现的改动只能作为发现和复现证据；证据冲突由 maintainer 裁定。
_Avoid_: 规则修改、仅凭其他实现确认

**Project Rule Interpretation（项目规则解释）**:
现有官方证据未能唯一确定行为时，由维护者为本项目明确采纳的局部规则解释。它不等同于已证实的官方裁定，也不自动推广到其他卡牌或一般规则。
_Avoid_: Rule Alignment Gap、官方裁定、全局单人特例

**Rule Flow Defect（规则流程缺陷）**:
规则语义与最终合法结果不变，但候选过滤或强制流程可能暴露必定失败的选项或无法完成。纯交互简化不属于该类。
_Avoid_: Rule Alignment Gap、纯视觉问题

**Beta Access（Beta 资格）**:
已注册登录账号的权限，由管理员授予与撤销。管理员自动拥有；“Beta 玩家”指拥有该权限的账号，与对局座位和配置无关。
_Avoid_: PlayerState、RoomPlayer、按对局授予资格

**Prerelease Channel（预发布通道）**:
独立于正式 main 的共享候选分支与运行环境。全部访问者须具备正式站当前 Beta 资格；账号权威、固定候选回执、运行资源及数据分别遵循对应通道边界。
_Avoid_: 正式站隐藏按钮、独立注册站点、整条 pre 合回 main

**Identity Handoff（身份交接）**:
正式登录与 Beta 实时通过后发行的一分钟、单次、浏览器及目标绑定授权。预发布服务端原子兑换后取得最小身份和来源关联，不取得正式登录凭据。
_Avoid_: 复制正式 Cookie、共享密码或 OAuth 凭据、持久登录链接

**External Principal（外部主体）**:
预发布以正式 userId 保存的只读身份投影，仅包含必要显示资料及来源关联；无本地密码、邮箱、OAuth 或独立账号管理能力。
_Avoid_: 复制正式账号、用占位密码创建本地账号、预发布白名单

**Prerelease Session（预发布登录会话）**:
仅由正式身份交接派生的预发布本地登录，绑定来源 grant、构建与数据代次；最多七天且不超过来源期限，使用授权另受绝对 30 秒复核期限约束。
_Avoid_: GameSession、正式登录 Cookie、滑动续期的 Beta 缓存

**Source Login（来源登录）**:
发行预发布身份交接的那一次正式会话。派生授权保留其绝对期限和撤销关联；正式当前退出只影响本次来源，全部退出与账号删除覆盖该账号全部来源。
_Avoid_: 账号本身、预发布本地会话、复核时重新计算有效期

**Pre Data Generation（预发布数据代次）**:
owner 为预发布初始化、reset 或恢复选择的 UUID，同时标识本地数据及正式身份关联代次。代次先关闭，验收后开放；已验证清除后的退役不可逆，旧会话与交接不复活。
_Avoid_: 独立的身份计数器、仅换镜像、复用已退役代次

**Retained Identity Audit（保留身份审计）**:
owner 从原生 `prerelease_retained_identity_refs` 读取所有保留身份，包括仅被对局或历史引用的主体；用已知来源关联重绑、清理已删除主体，并对实际复扫清单和最新正式删除事实形成开放回执。它不恢复登录权限。
_Avoid_: 健康检查、只验证产物存在、复制旧会话、由候选服务 key 授权

**Producer**:
open-agricola protected main 上的一个提交。它的门禁、回执格式和执行器构成候选验证的信任锚；owner 工具通过一个干净、HEAD 等于 protected main 的 producer 检出调用这些门禁。ops 仓库的版本不属于 producer，也不写进回执。
_Avoid_: 候选自身、ops 仓库提交、任意本地 checkout

**Release Evidence Contract（发布证据契约）**:
判断一个固定候选能否发布和部署的规则，由公开仓库的门禁强制执行，包括回执内容、owner status 对本机证明的选择与撤回，以及 Pages、后端和镜像的独立复核。
_Avoid_: 私有工具里的检查、本机定向检查结果、发布 runbook

**Owner Operations（owner 运维）**:
owner 在本机用私有工具执行的发布、部署和备份操作。它们的 runbook 不在公开仓库；工具只通过 producer 检出调用公开门禁，不能放宽发布证据契约。
_Avoid_: 公开 CI、自托管指南、候选验证

**Installed Receipt Continuity（已安装候选回执沿用）**:
main 改动验证配置后，重新开放同一个已安装候选时，接受 protected main 仍可达的较早 producer 的完整验证证据，回执以 `continuity` 标明差异。只用于已安装构建的 open，不用于 deploy、restore 或镜像构建。
_Avoid_: 跳过验证、沿用其他候选的回执、在主机上保存回执副本

**Fast Rebind（快速重新绑定）**:
正式发布未改动身份边界时，pre 的重新开放只重测身份交接、边界和正式站读回，其余证据从同一候选、镜像、代次的上一次完整验收沿用。是否命中由固定文件清单相对上一次完整验收时的正式构建判定。
_Avoid_: 跳过身份审计、从上一次快速重新绑定起算 diff、不绑定确切 diff 哈希的人工豁免

**Availability Stage（开放阶段）**:
实验功能在代码中声明的开放范围：`off` 对任何账号关闭，`beta` 对有 Beta 资格的账号开放，`general` 对所有已登录账号开放。未登录访客永不通过。
_Avoid_: 发布阶段、运行时开关

**Team Configuration（团队配置）**:
预发布对局的固定团队/Multihand规则，包含每队座位数、座次、四种计分与可见范围。等待成员是账号，开局后才拥有规则座位；共享手牌可见不等于控制队友命令。
_Avoid_: 账号Beta资格、Hotseat、正式main功能开关

**Game Variant（游戏变体）**:
创建一局游戏时启用的可选规则模块，会改变该局的设置、公开状态、行动格、阶段流程或计分口径。它不是普通卡牌来源，也不是前端显示偏好。
_Avoid_: Card Source、UI toggle、player count layout

**Standard Solo Game（标准单人对局）**:
一名玩家经营一个农场并连续派出自己的人员的单局计分挑战。按单人基础规则和启用的 Game Variant 结算，参考目标不作为强制胜负门槛。
_Avoid_: 热座、Workshop Sandbox、Solo Campaign、Automa

**Farmers of the Moor**:
Agricola 的可选扩展名称。讨论该扩展时使用完整名称，不缩写为 Farmers；只有代码标识符可按既有命名使用 `FarmersOfTheMoor`。
_Avoid_: Farmers

**Irrigation（灌溉）**:
Agricola 特别版的可选扩展名称，增加水渠、水量、果树、苹果酒和磨坊，可与 Farmers of the Moor 同时启用。同名行动格写作 Irrigation 行动格。
_Avoid_: 用 Irrigation 单独指代该行动格

**Canal（水渠）**:
Irrigation 中建在农场格边上的永久标记，必须连到河流或已有水渠。它不是围栏，可以与围栏共用一条边，也不围成牧场。
_Avoid_: 水围栏、运河格

**River（河流）**:
Irrigation 农场板右边界的固定水源。对每个与它相邻的农场格各计 1 段水渠，但不是已建水渠，不计入水渠得分和供应。
_Avoid_: 初始水渠

**Fruit（水果）**:
Irrigation 的第三种作物，也是资源和货物。它不能播种，只来自行动格、卡牌和 Fruit Tree，可随时 1 换 1 食物。
_Avoid_: 第三种田地作物

**Fruit Tree（果树）**:
Irrigation 中占用一个农场格的树，上面有 1–4 木材。田间阶段按水量生长，超过 4 时产 1 水果；可随时整棵砍下取得木材。
_Avoid_: 森林、果园田

**Cider（苹果酒）**:
Irrigation 的货物，不是作物、建筑资源、动物或食物。每名玩家开局有 1 个。支付 1 个可在恰有 1 人的行动格上再放 1 人，格上每名玩家抽 1 张次要发展卡。
_Avoid_: 饮料食物

**Mill（磨坊）**:
Irrigation 的主要发展卡。图块占一个有水的空农场格，卡牌永久覆盖一个行动格，改变所有玩家在该格的行动。等级是所在格的水边数。
_Avoid_: 磨坊行动格、Windmill

**W Deck（W 牌组）**:
Irrigation 的次要发展卡牌组，编号 W015–W134；W001–W014 是该扩展的大发展卡。它只属于 Irrigation 对局，不是修订版可选的 A–H 牌组。
_Avoid_: 水利牌组、把 W 当成修订版牌组

**Moor Balance Rules（沼泽扩展平衡规则）**:
与 Farmers of the Moor 同时启用、开局确定的一组可选削弱规则，改变指定卡牌的达成条件或设施计数范围。它不改变农场格的 used 身份、扩展格的空地扣分或卡牌本身的身份。
_Avoid_: 森林沼泽一律算 unused、全局移除 Moor 主要改良身份

**PlayerState**:
玩家的领域状态：资源、工人、房间、田地、动物、手牌、已打出卡、`cardStates`、supply token 消耗等。
_Avoid_: RoomPlayer、浏览器连接、登录用户

**Other Player（其他玩家）**:
相对于牌的拥有者或规则指定的玩家，本局除此人之外的实际参与者。单人对局没有其他玩家；牌面写明的单人替代条件不改变该身份定义。
_Avoid_: 本人、虚拟对手、左右邻座的统一替代

**Logical Field（逻辑田）**:
规则文本中非几何语义的 Field 身份，统一包含 Farmyard Field 与已打出且已注册的 Card Field；田地数量、空置/种植状态、作物、播种、生长、移除和收割默认使用该口径。
_Avoid_: `PlayerState.fields` 存储、农场坐标、只统计已有作物的虚拟槽

**Farmyard Field（农场田）**:
占据农场版图坐标、存储在玩家农场状态中的田地；只有犁地、围栏、相邻、占位、Field tile 等几何规则明确使用该口径。
_Avoid_: Card Field、所有规则文本中的 Field

**Card Field（卡牌田）**:
由已打出卡牌拥有、存储在 `cardStates` 且没有农场几何位置的 Logical Field；固定容量槽即使为空也保留稳定身份，多槽仍只算一块 Logical Field。
_Avoid_: Farmyard Field、把每个槽算成独立田、把卡牌状态搬入 `PlayerState.fields`

**Crop Layer（作物层）**:
同一播种槽内按上下顺序放置的一组同类作物。普通收获先取顶层，底层在上层耗尽后才能收获；增加作物层不增加 Logical Field 数量或播种槽容量。
_Avoid_: 新田、额外播种槽、独立收获次数

**Resource Commitment（资源承诺）**:
玩家为尚未完成的交易承诺保留的资源，仍在其库存中但不能被其他操作挪用。只有成交才转移资源，未成交参与者不付款；它不等同于已支付费用或 Continuation Guard。
_Avoid_: 预扣款、已成交、Continuation Guard

**Player Feeding Settlement（逐玩家喂养结算）**:
按收获顺序逐名玩家处理喂养支付、合法转换与缺食；尚未处理的玩家保有自己的库存，可响应当前交易。中途交互结束后继续同一喂养结算，不退还或重复扣除已付食物。
_Avoid_: 全员预扣食物、提前发乞讨、重新开始喂养

**Player Lookup Query**:
领域层把 `playerId` 解析为 `PlayerState` 或 `playerIndex` 的统一查询边界；规则、session 和 effect 代码通过它读取玩家身份映射。
_Avoid_: RoomPlayer seat/auth 查找、前端视角切换、本地 UI player 选择

**Room**:
单局游戏容器，持有一个 `GameSession`、座位连接、最大人数、房间状态和持久化元数据。`roomId` 同时是该局 Game Context 的永久标识；`newGame` 迁移人数、在线座位、custom cards 和已持久化变体开关到新 UUID，不复用旧 `roomId`。
_Avoid_: PlayerState

**Game Creation Configuration（对局创建配置）**:
一局游戏开始时被接受的创建选项组合，描述手牌方式、扩展和卡牌来源等选择。它不包含该局的随机结果、已发手牌或进行进度。
_Avoid_: GameState、最终手牌、Game Seed、账号级设置偏好

**Same-configuration Rematch（同配置重开）**:
沿用已完赛或已获全员同意终止的对局的 Game Creation Configuration，重新随机创建一局独立对局。原局的结果、回放和永久链接继续属于原局。
_Avoid_: 继续旧局、Solo Campaign、历史规则重放、复用原对局身份

**Game End Proposal（结束提议）**:
已开局对局中，任一已入座玩家提出的提前结束请求。发起者确认且其他所有玩家明确同意后成立；单人和热座对局经一次确认即可成立。
_Avoid_: 退出页面、断线、房主单方面解散

**Agreed Game Termination（协商终止）**:
由成立的 Game End Proposal 导致的非正常对局结束，可与按游戏规则正常完赛区分。
_Avoid_: 正常完赛、自动过期、内容下架

**Game Context**:
由 `roomId` 永久标识的一局游戏及其生命周期上下文，只可能处于活动、正常完赛、协商终止、已过期或已下架状态。可恢复状态或回放内容消失后，其身份仍保留；从未存在的 `roomId` 不属于 Game Context。
_Avoid_: 可复用房间号、GameState、Room Invite

**Game Context Link**:
定位一个 Game Context 的永久链接，可额外固定 Bug Report Anchor 和 Replay Perspective。等待中的 Room 可通过同一链接加入空座；已开局的 Room 按账号恢复既有座位，符合旁观准入条件的非参与者进入公开旁观。链接不携带座位凭据，旁观权限由服务端按对局和账号判断。
_Avoid_: Room Invite Link、登录回调、恢复令牌

**Active Game Recovery**:
已认证且已拥有座位的玩家返回仍处于活动状态的 Room，并从当前权威状态继续游戏；暂时的连接中断本身不改变该 Game Context 的身份或既有座位归属。恢复身份来自玩家与座位的既有绑定，不来自链接参数。
_Avoid_: 加入空座位、活动局观战、回到历史步骤继续操作

**Expired Game Context**:
因过期或内容丢弃而不能恢复、且未正常完赛或协商终止的 Game Context；它永久保留 `roomId` 身份，但不提供活动 Room 或完整 Game Replay Archive。
_Avoid_: 未知 roomId、Replay Tombstone、正常完赛、Agreed Game Termination

**Durable Room Commit**:
一次玩家可感知的权威状态推进在对局参与者看见前成为可恢复事实的提交点；它同时固定 Room 快照和对应 Replay Step，失败时该 Room 不能继续推进。
_Avoid_: Room Persistence Checkpoint、延迟保存、WebSocket 广播

**Private Session Cursor（私有会话游标）**:
恢复同一交互、撤销范围与未完成后续所需的服务端私有会话进度，包括临时回滚位置和失败尝试记忆。它属于可恢复的权威状态，但不属于公开 Replay Frame。
_Avoid_: Replay Frame、客户端交互草稿、History Window 分页游标

**Session Recovery Snapshot（会话恢复快照）**:
同一局游戏在某一恢复点的权威规则状态与私有会话进度。恢复延续已有手牌、动物安置、交互和撤销范围，不产生新的开局发牌或补写不同的规则状态。
_Avoid_: Game Sync Snapshot、新局初始化、从当前规则重新计算历史结果

**Game Result Archive**:
正常完赛后保留的标量摘要，包含 `roomId`、起止时间、回合数、人数、变体开关，以及按 `playerIndex` 对齐的游戏玩家 id、内部用户关联、显示名和最终得分。规则与得分字段不可变，用户关联和显示名可因数据删除而匿名化；归档不包含 `GameState`、手牌或其他隐藏信息。
_Avoid_: 可恢复房间快照、未完成房间、完整 GameState

**Game Replay Archive**:
正式录制上线后正常完赛或协商终止、并以 `roomId` 公开的逐步对局记录，可按任一座位视角或全开视角查看每个 Replay Step 的规则相关状态；对局结束 7 天后回放内容被清理，只留 Game Result Archive（ADR 0053）。协商终止的回放保留结束原因，不构成正常完赛或正式成绩。
它与 Game Result Archive 分离，不保存原始 Private Event payload、临时通知、生成溯源或可执行源码；上线前完成局只有 Game Result Archive。
_Avoid_: 活动 Room 快照、Public Event timeline、Game Result Archive

**Replay Step**:
回放中按 Room 全局串行编号的玩家可感知推进单位，对应服务端已接受且改变权威状态的 ClientCommand 或显式选择。多人同时提交时占用连续 Step；最后一份输入触发的自动结算属于该 Step，结果不得依赖提交到达顺序。
_Avoid_: Public Event、引擎节点、动画帧

**Replay Step Metadata**:
描述 Replay Step 的操作者座位和已接受游戏意图，用于定位与调试但不参与状态还原；它不包含传输凭据、站点用户身份或原始 ClientCommand。
_Avoid_: 回放真相、命令日志、原始 WebSocket 消息

**Replay Frame**:
紧随一个 Replay Step 固化的逻辑完整权威规则状态，是历史回放和 Bug 取证的播放真相。它从 Replay Segment 的完整 checkpoint 与 Replay State Delta 无损还原；ClientCommand 只作为步骤元数据保存。
_Avoid_: 命令日志重算、Game Sync Snapshot、undo history entry

**Replay State Delta**:
同一 Replay Segment 内从前一个 Replay Frame 到下一个 Replay Frame 的无损状态差异；应用 delta 不执行 ClientCommand、规则代码或自定义卡源码。
_Avoid_: 命令日志、Public Event、近似 UI patch

**Replay Segment**:
一个完整权威 checkpoint 加其后有界数量 Replay State Delta 组成的独立回放存储区段。随机定位和损坏恢复只依赖目标区段，不从整局初始状态重建。
_Avoid_: 无限 delta 链、回合、SQLite transaction、Public Package Segment

**Public Replay Package**（公开回放包）:
对局结束后从 Game Replay Archive 生成一次的不可变公开副本，供浏览器解码播放。它由归档得出，可以重做，不是取证依据；随 Game Replay Archive 的保留期删除（ADR 0060）。
_Avoid_: Game Replay Archive、权威归档、每次请求现算的回放

**Public Package Manifest**（公开包清单）:
每次播放先取的公开包目录，列出 Public Package Segment、每步的原归档哈希、损坏的段和座位名字表。
_Avoid_: Viewer manifest、v1 Replay manifest

**Public Package Segment**（公开包分段）:
Public Replay Package 中可独立播放的一段，开头是含截至当步历史的完整状态，后面是相邻状态的变化，只含座位占位符。它的边界与 Replay Segment 的 checkpoint 无关。
_Avoid_: Replay Segment、归档检查点、预取窗口

**Public Package Version**（公开包版本号）:
开局时和 Replay Viewer Build 一起锁定的公开包格式版本，独立于归档版本号。没有它的对局走 v1 回放接口。
_Avoid_: 归档 schemaVersion、Viewer Build ID

**Replay Viewer Build**:
Game Replay Archive 固定关联的不可变只读查看器版本，按对应归档结构展示 Replay Frame；它不裁定规则、不发送 ClientCommand，也不运行历史后端。
_Avoid_: 当前对局客户端、历史后端、命令重放

**Replay Participant**:
Game Replay Archive 中按 `playerIndex` 固定的座位身份，公开显示该局记录的显示名但不公开站点 `userId`。账号删除后保留座位并显示“已删除玩家（座位 N）”，同时清除内部用户关联。
_Avoid_: 当前登录用户、GitHub 作者、RoomPlayer 连接

**Replay Perspective**:
Game Replay Archive 的展示视角，可以是某个 Replay Participant 当时可见的信息，也可以是全部规则状态。它是公开归档的展示选择，不是访问权限或活动 Room 座位身份。
_Avoid_: Active Game Recovery 身份、独立座位归档、权限角色

**Replay Tombstone**:
回放因管理员、违规内容或法律删除而下架后，以原 `roomId` 永久保留的匿名占位记录。它只公开粗粒度下架原因，不包含回放 payload、玩家身份或被移除内容，且 `roomId` 永不复用。
_Avoid_: 404、可恢复软删除、Game Replay Archive payload

**Game Bug Reporter**:
在对局内提交现象说明的已登录、已入座站点用户；公开 Issue 固定记录其站点 `userId` 和 `playerIndex`，GitHub 作者可以是玩家本人或托管身份。邮箱和可变显示名不作为 Reporter 身份。
_Avoid_: GitHub Issue 作者、当前回合玩家、匿名访客

**Issue Submission Connection**:
Game Bug Reporter 为以本人 GitHub 身份提交公开 Issue 而单独建立的可撤销连接，绑定不可变的 GitHub 用户 id；它不承担站点登录或 Workshop 提案授权。
_Avoid_: 站点登录身份、Workshop GitHub OAuth、托管代提身份

**Hosted Issue Identity**:
没有可用 Issue Submission Connection 时，代表 Game Bug Reporter 创建公开 Issue 的站点服务身份；Issue 正文仍以站点 `userId` 和 `playerIndex` 标识实际 Reporter。
_Avoid_: Game Bug Reporter、个人维护者账号、匿名提交者

**Bug Report Draft**:
Game Bug Reporter 在站内保存、尚未对应到公开 Issue 的现象说明与 Bug Report Anchor；连接 GitHub、提交失败或等待对账时都保留同一份草稿。
_Avoid_: 浏览器临时表单、GitHub Issue、Workshop Design Draft

**Bug Report Anchor**:
Game Bug Reporter 提交现象时固定到特定 Replay Frame 的稳定引用，由 `roomId`、`stepNo` 和 Frame 指纹共同标识，不随房间继续推进或观看视角改变。
_Avoid_: 最新状态、可变播放位置、GitHub Issue 编号

**Reported Game Evidence**:
为已提交 Bug Report Anchor 暂时保留、足以只读还原该 Replay Frame 的取证记录。它不延长 Active Game Recovery，也不等同于正常完赛后的永久 Game Replay Archive。
_Avoid_: 活动 Room 快照、完整未完成局归档、永久 Replay

**RoomPlayer**:
房间里的连接席位，包含 `ws`、`playerIndex`、显示名和可选用户身份；不是规则层玩家状态。
_Avoid_: PlayerState

**Spectator（旁观者）**:
对活动对局的公开信息拥有只读观看权限、没有该局座位的已登录用户。切换农场观察对象不会获得任何玩家的私有信息或操作权限。
_Avoid_: RoomPlayer、Farm View Player、Replay Perspective、临时座位

**Platform Operations Dashboard（平台运行看板）**:
供管理员查看 Open Agricola 服务健康和使用概况的汇总界面。运行概况不授予活动对局的隐藏规则状态访问权限。
_Avoid_: 公开状态页、活动局观战、Game Replay Archive

**Connection**:
WebSocket 连接和房间命令路由层，核心包括 `ws-server`、`room-router`、`broadcaster` 和 `envelope-builder`。
_Avoid_: 规则执行、直接写 GameState

**ClientCommand**:
浏览器通过 WebSocket 发给服务端的命令，如 `action`、`choice`、`commitSelection`、`anytime`、`roundEnd`、`undoStep`。
_Avoid_: 直接修改 state 的请求

**StateUpdateEnvelope**:
服务端广播或单播给客户端的同步包，携带 `GameSyncPayload`、`InteractionState`、分数、版本和 cause。当前同步语义是全量 snapshot。
_Avoid_: 局部 patch

**Game Sync Snapshot**:
`GameSession` 根据 `SessionResponse` 和 viewer 身份构造的同步视图，统一处理 state 序列化、InteractionState redaction、private events、public cancellation 和自定义卡定义。
_Avoid_: Connection 层直接拼 engine cursor、viewer redaction 或 private event 过滤

**Snapshot**:
服务端发出的完整可序列化状态视图。客户端收到后整体替换本地游戏状态。
_Avoid_: 乐观更新、增量 patch

**Services**:
客户端服务层，核心是 `client/services/gameTransport.ts` 的 `WsGameTransport`，负责连接、发送命令和接收状态更新。
_Avoid_: UI 组件内直接管理协议细节

**App**:
前端应用编排层，包含 `GameContainerApi`、action log timeline、replay feedback、public/private event UI 等。
_Avoid_: 规则裁定

**Solar Term Background Period（节气背景周期）**:
以固定公历月日表和 UTC+8 的 `00:00` 为边界，从一个二十四节气起始日到下一个节气起始日前结束的日期区间；中文界面在整个区间使用起始节气对应的背景，页面跨越边界时自动切换，无需刷新。
固定起始日：1/5 小寒、1/20 大寒、2/4 立春、2/19 雨水、3/5 惊蛰、3/20 春分、4/4 清明、4/20 谷雨、5/5 立夏、5/21 小满、6/5 芒种、6/21 夏至、7/7 小暑、7/23 大暑、8/7 立秋、8/23 处暑、9/7 白露、9/23 秋分、10/8 寒露、10/23 霜降、11/7 立冬、11/22 小雪、12/7 大雪、12/22 冬至。
显式 `?bg=` 调试覆盖优先于语言和日期规则。
_Avoid_: 精确天文交节时间、节气当日、农历月份、游戏内 Season

**InteractionState**:
前端唯一交互真相，只有 `idle`、`wait`、`gameover` 三类；`wait.request.kind` 决定 UI 展示选择、农场选择、喂食、动物整理、draft 等哪种交互。
_Avoid_: 前端从 DOM 或规则代码推断可操作性

**Farm View Player（农场观察玩家）**:
当前被选择、供浏览其农场和已打出牌公开信息的玩家。观察对象不代表私有信息的可见对象或规则操作身份；浏览其他玩家的公开农场不公开、提交或取消交互玩家尚未提交的草稿。
_Avoid_: 交互玩家、已确认接机玩家、换座位、Replay Perspective

**Interaction Player（交互玩家）**:
当前规则流程要求提供输入的玩家，可能不同于普通工作轮转中的当前玩家。该身份不随农场观察对象改变。
_Avoid_: 农场观察玩家、登录用户、待行动座位、把当前工作轮转玩家当作所有等待交互的回应者

**Waiting Seat（待行动座位）**:
一局里标记为等待玩家操作的座位。轮抽中指当前有牌包需要亲自选择的座位，等待收牌或已完成的座位不算；父母选择中指尚未提交的座位。普通进行中的对局取当前栈顶引擎帧的所有者，包括交接确认帧；无帧时取工作轮转当前玩家。不从 Interaction Player 或 Handoff Source 另行推导，身份可以重合。开局选牌没有待行动座位。
_Avoid_: Interaction Player、Handoff Source、Farm View Player、Turn、my_turn、当前工作轮转玩家

**Handoff Source（交接来源玩家）**:
同一段阶段效果派发中，最近一位亲手回应过交互的玩家：作出选择（含跳过）、提交选择类交互、整理动物或在窗口内执行 anytime 行动。派发开始时为空；自动结算的效果、只有一个选项而被自动解决的选择以及交出确认本身都不改变它。交互要转给另一名玩家时由交接来源玩家确认交出，整理动物的交接不需确认；交接来源为空或正是下一位交互玩家时直接交接。交互玩家一变，撤销历史即被封存，下一位不能撤销此前其他玩家的回应。
_Avoid_: 阶段效果的所有者、上一个结算效果的玩家、当前工作轮转玩家、已确认接机玩家、待行动座位

**Confirmed Hotseat Player（已确认接机玩家）**:
共享设备上最近一次明确确认自己接机的玩家身份。接机确认是私有信息展示的隐私边界，不是浏览对象选择或永久座位授权。
_Avoid_: 农场观察玩家、RoomPlayer 身份凭据、仅切换玩家标签

**InteractionRequest**:
等待玩家输入的结构化请求，常见 kind 有 `choice`、`farm-select`、`selection`、`animal-reorg`、`feed`、`confirm-next-player`、`confirm-player-switch`、`card-draft`。
_Avoid_: 未类型化 pending blob

**Choice Availability（选项可用性）**:
玩家在当前规则状态下可合法提交的选择及其数量范围；资源、供给或资格变化后，可用性随之变化。它只约束当前选择，不承诺后续必需流程能够全部完成。
_Avoid_: 首次展示时的候选快照、未来完整流程保证、前端规则裁定

**Interaction Presentation**:
前端把服务端 `InteractionState` 映射为具体交互展示面和提交动作的边界。它只消费服务端交互真相，不做规则裁定。
_Avoid_: 后端规则裁定、Pending Envelope、DOM 状态推断

**Interaction Focus（交互聚焦）**:
当前交互要求玩家提供输入时，界面呈现给该玩家的操作区域，例如职业手牌、发展手牌或农场版图。聚焦只改变查看位置，不代表提交操作或改变操作权限。
_Avoid_: 当前行动玩家、自动执行、Farm View Player、浏览器输入焦点

**Action Preview（行动预览）**:
玩家执行行动前看到的成本、效果和条件说明，以该行动当前声明的规则语义为依据。预览不代表已执行结果，也不承诺未来条件或后续选择必然可以完成。
_Avoid_: 独立维护的效果文案、已执行结果、未来可执行性保证、前端规则裁定

**Choice Preview（选项预览）**:
Action Preview 中用于区分玩家可选分支的说明，包含各分支的即时支付、资源变化和未来安排。
_Avoid_: 已执行结果、未来可执行性保证、前端规则裁定

**Target Farm（建造目标农场）**:
一次建造绑定的合法农场。合作开启时可选本方或队友；组合建造保持同一目标，新卡赠建造重新选择，犁地只属于行动者。

**Partner Build（合作替建）**:
Builder 付费并使用自己的费用牌，Farm Owner 提供几何、构件并整理动物。事件保留真实建造者、农场主、材质和对象；明确所有格按牌面判断。

**Farm Target Choice（农场目标选择）**:
以当前合法的已有农场格或逻辑田为对象的选择。卡牌田保留自身的逻辑田身份，不被当作普通农场格；一个目标对应多个合法行动时，玩家仍须明确选择其中一个。
_Avoid_: 前端推断合法格、把卡牌田的每个作物槽算作独立田、默认选择目标上的第一个行动

**Exchange Draft Presentation**:
Interaction Presentation 的一种本地草稿展示，覆盖 bake-bread、anytime exchange 和 harvest-feed 这类资源交换计数器、上限、汇总和提交 payload 派生。它只管理玩家尚未提交的前端草稿，不改变资源兑换规则。
_Avoid_: Payment Pipeline、规则执行、真实资源变更

**Farm Selection Draft Presentation**:
Interaction Presentation 的一种本地草稿展示，覆盖 fence、room、stable、plow、sow 和 farm-position 选择的前端暂存、错误展示、提交 draft 和 snapshot 后重置。它只管理尚未提交的本地选择，不做农场合法性裁定。
_Avoid_: Farm Board Projection、Moor Special Action tile routing、后端规则验证、真实 GameState 写入

**Farm Board Render Cell**:
`buildFarmBoardProjection` 输出给 `FarmBoard` 的单格渲染模型，聚合农场 tile 的占用、地形、地形标记、pending/selectable、播种候选和锁定状态。它隐藏 projection 内部的并行 Map/Set 组合细节。
_Avoid_: 后端农场规则校验、Farm Selection Draft Presentation、本地点击草稿

**Farm Interaction Projection**:
后端把 `PlayerState`、行动上下文和支付可行性派生成 `farm-select` / `farm-position` `InteractionRequest` payload 的领域投影边界。它只产生当前等待交互可展示、可选择的候选，不负责提交后的规则落子或前端本地 draft。
_Avoid_: Farmyard 规则校验、Farm Selection Draft Presentation、真实 GameState 写入

**Farm-position Selection**:
等待交互中玩家选择一个或多个农场坐标的领域选择口径，覆盖可选坐标、最小/最大数量、允许组合、terrain 选择模式和提交期合法性。它描述坐标选择的规则语义，不代表前端本地草稿，也不直接写入 `GameState`。
_Avoid_: Farm Selection Draft Presentation、Farm Board Render Cell、真实农场落子

**Animal Reorg Draft Presentation**:
Interaction Presentation 的一种本地草稿展示，覆盖 animal-reorg 的动物分配草稿、未分配数量、超额分配、弃养确认和提交草稿。草稿未分配数量是每种动物的库存减去草稿内的分配，会随玩家编辑变化。Animal Reorg Draft Presentation 只管理本地草稿，容量与动物规则由后端裁定。
_Avoid_: Animal Zone Projection、后端容量验证、动物支付、真实 GameState 写入

**Interaction State Adapter**:
会话层把 `GameState`、`EngineStack`、`Pending Envelope` 和 request projection snapshot 派生成前端可见 `InteractionState` 的适配模块；viewer redaction 消费已完成的 `InteractionState`。它隐藏引擎恢复 cursor、host node metadata、具体 farm/selection/animal request builder 和旧兼容字段；前端只读取 `InteractionState.stateId` 与 `wait.request.kind` 下的结构化数据。
_Avoid_: 在前端或测试里读取 Pending Envelope metadata、把 farm/selection/animal builder 闭包散传进 adapter、在 `InteractionState.wait` 顶层复制 `request` 字段

**Interaction Command Policy**:
会话层把 `InteractionRequest.kind` 映射到公开 `allowedCommands` 和服务端提交入口的统一策略；它只回答当前等待交互应走 `resolveChoice`、`commitSelection` 还是无直接提交。
_Avoid_: payload 组装、ActionFlow 执行、前端本地草稿、Pending Envelope cursor

**Pending Command Resolution**:
会话层处理玩家提交等待交互的边界，负责根据当前 `InteractionRequest.kind` 路由 `resolveChoice` / `commitSelection`、校验提交玩家、有限选项值和提交 payload，再把合法提交交还给 Engine 或对应会话流程继续执行。
_Avoid_: 前端草稿状态、Payment Pipeline、重新定义 InteractionState

**Pending Envelope**:
引擎节点树里承载等待信息的 envelope，包含 `InteractionRequest`、source card、pending action、owner、上下文快照等；`InteractionState` 从它派生。
_Avoid_: 旧 `PendingAction` union、前端 pending 状态机

**Continuation**:
一次 pending 被玩家选择后继续执行的后续 flow 或阶段恢复。复杂卡牌的“下一步选择”应走显式 pending / continuation。
_Avoid_: 共享临时槽位、前端偷补流程

**Mandatory Continuation（强制续行）**:
玩家已接受或规则已承诺、不可再跳过的后续义务。Engine 给每项义务保留稳定的宿主标识。展开、替换、选择分支、撤销和读档可以改变当前执行节点，义务持续到首个必做步骤开始执行。后续必做步骤各有自己的身份。受阻时由玩家显式撤销，或由系统恢复安全的检查点。见 [ADR 0015](docs/adr/0015-provisional-cross-player-continuation-resolution.md)。
_Avoid_: optional flow、Mandatory Saturation、Continuation Guard

**Provisional Continuation Scope（暂定 continuation 作用域）**:
Action Execution Scope 内围绕一项未完成义务建立的暂定结果边界。前置链首次换手或出现受保护观察时开启。普通放人、额外放人、移人和联动行动格共用同一规则。若前置链在另一座位的应答中才开始，恢复点沿用义务拥有者交出控制权时的命令。嵌套义务有独立的子作用域。
_Avoid_: 数据库 Transaction、普通 Undo Scope、普通 optional after response、Interaction Presentation Draft

**Continuation Guard（continuation 保证）**:
尚未开始的必做动作一旦严格可执行，后续命令就必须保持它可执行。守卫持续到本体开始，撤销回前置链时恢复对应守卫。若所有可枚举的应答都违反守卫、本座无法撤销且没有越过已发布信息的风险，系统恢复原换手检查点。
_Avoid_: 单次 doability 检查、资源预留、玩家 Undo boundary

**Protected Observation（受保护观察）**:
玩家一旦看见便无法通过状态恢复消除的随机结果或新隐藏信息。发布前必须保证所有祖先 continuation，或对 Known-Candidate Random 通过 Outcome Rehearsal 取得放行许可。
_Avoid_: 普通公开暂定状态、跨玩家询问本身、前端动画

**Known-Candidate Random（已知候选随机）**:
抽取前候选集合对行动者已知的随机结果，例如从自己选定的几张手牌中随机抽一张。只有这一类随机可以做 Outcome Rehearsal；从牌库等隐藏区抽取不属于此类。
_Avoid_: 可枚举随机、公开随机、牌库抽牌

**Outcome Rehearsal（结果演练）**:
命令因 Mandatory Continuation 尚无 Continuation Guard 而被拒时，若首个 Protected Observation 是 Known-Candidate Random，行动者可选择对该次抽取的每个候选做一次私有假设结算，直到所有相关 Mandatory Continuation 都受保证或完成。入口和候选只取决于首个抽签之前的信息。全部走通后才真正抽取，并按抽中候选的那条路径结算。途中出现对行动者而言新的随机或隐藏信息（包括第二次已知候选随机），或需要其他玩家操作，该候选即告失败。其他玩家和回放都看不到结果演练。失败或放弃都回到提交前。
_Avoid_: 演练、rehearsal、dry run、发布演练、预检搜索

**Turn（规则回合）**:
用于解释“在你的回合”和“同一回合”的规则结算单位；一个 Turn 可以包含多个 Rule Action。工作阶段轮转中的普通放工或沼泽特殊行动会开启 Turn；卡牌在轮转之外移动或放置人员并使用行动格时也可以开启 Turn，例如 D051 Archway 的移动和 E010 Straw Hat 移动的每个 worker 分别是独立 Turn，并按人员行动触发其回合结束时点。
_Avoid_: 轮转机会、单个 Rule Action、把所有阶段 / anytime 效果都算作 Turn

**Turn Scope（回合作用域）**:
一个 Turn 的身份和起点状态。该 Turn 内的所有 Rule Action 共用同一 Turn Scope；新的 Turn 使用新的作用域，并在该 Turn 的所有后置效果与回合结束 hook 结算完后结束。
_Avoid_: Action Execution Scope、跨 Turn 复用身份或起点状态、action snapshot、按单次 takeAction 理解“同一回合”

**Rule Action（规则行动）**:
一次完整使用行动格，或规则明确授予的一次命名行动。Rule Action 可以发生在 Turn 内，也可以在阶段或 anytime 窗口中脱离 Turn 执行；选择和 continuation 只是该行动的结算过程。
卡牌效果产生同类结果，不必然构成该命名行动；D095 与 E027 的建造主要改良效果不构成 Major Improvement 行动，D127 明确提供该行动。
_Avoid_: Turn、ActionNode、单独的资源增减 / 支付 / 选择、把所有卡牌建造效果当作命名行动

**Moor Special Action（沼泽特殊行动）**:
Farmers of the Moor 规则中命名的一次特殊行动，可以通过正常拿牌、借用牌或卡牌明确授予来执行。一次行动包括其必须完成的付款、改良选择和动物安置。正常工作阶段入口需要尚未放置的健康人员，但不放置或消耗该人员；卡牌授予的入口遵循其牌面条件。仅领取特殊行动牌不构成执行该行动。
_Avoid_: Action Space Use、Anytime Action、单独领取特殊行动牌、把相同资源或地形结果当作执行特殊行动

**Moor Special Action Card（沼泽特殊行动牌）**:
列出若干 Moor Special Action 的牌。单人通过当前可用牌、暗堆和弃牌堆流转；弃牌不等于将牌移出游戏，保留可用牌也不等于再次执行行动。
_Avoid_: Action Space、Moor Special Action、传递小改良

**Solo Card Retention（单人留牌）**:
泥沼单人每轮一次支付 2 食物、阻止当前特殊行动牌在使用后弃掉，使其视为未用并继续可用。保留后未再使用的牌可以留到下一轮。
_Avoid_: 多人借牌、自动再执行一次、轮末弃掉保留牌

**Most Recent Action Space（最近使用的行动格）**:
按实际使用先后确定的最后一个 Action Space。同一个 Turn 使用多个行动格时，C150 Parrot Breeder 的复制目标仍只有最后使用的一格。
_Avoid_: 最近 Turn 使用过的全部行动格、最后结算的卡牌反应所对应的行动格

**Anytime Availability（随时行动可用性）**:
玩家在当前规则窗口内可以合法开始一项随时行动或其前置效果的条件。当前必须支付的费用无法支付时，该行动不属于可用入口。
_Avoid_: 仅持有对应卡牌、无效尝试结束原行动

**Anytime Window（随时行动窗口）**:
当前交互允许其有效玩家插入合法随时行动的时机；进入另一等待步骤后，适用的窗口可以改变。
_Avoid_: 提示文案决定权限、外层窗口自动适用于内部选择

**Exchange Batch（兑换批次）**:
玩家一次确认执行的一组资源兑换，可以包含不同配方；每项选中的配方执行正整数次。
_Avoid_: 一条兑换配方、单次资源变化

**Anytime Ability（随时行动能力）**:
规则授予玩家在适用时机可以主动发动的一项能力。支付哪种商品、选择哪个目标可以是同一能力的内部选择，不因此成为多项独立能力。
_Avoid_: 把每种商品或目标分别视作一项能力、一次具体发动

**Anytime Activation（随时行动的一次发动）**:
玩家在合法随时行动窗口发起的一次完整结算，包括前置效果、支付以及本次引发的选择、动物整理和后置响应。主体资源变化完成，不代表本次发动已经结束。
_Avoid_: 单个支付或资源增减、一次客户端命令、主体效果完成即视为整次发动完成

**Action Replacement（行动替换）**:
规则允许玩家在原行动开始前，选择用另一项效果替代该行动机会。替代效果是否构成命名行动、包含哪些必需或可选步骤，仍由对应规则决定。
_Avoid_: 额外获得原行动、支付成本替换、将所有替代效果视为相同行动

**Replacement Selection（替换选择）**:
玩家在适用的替代效果与不替换之间作出的明确选择；只有一个可执行替代也需要玩家选择。不替换保留原行动既有的可选性和义务，选择替代则承诺其必需步骤。
_Avoid_: 原行动的执行确认、自动使用唯一替代、通过拒绝替换跳过必需行动

**Action Execution Scope（行动执行作用域）**:
一项 Rule Action 的完整结算边界，覆盖该行动的选择、continuation、响应和后置效果。同一 Turn 内的多个 Rule Action 各自使用独立作用域，但共用 Turn Scope。
_Avoid_: 用 Turn Scope 代替、为单独的资源增减 / 支付 / 选择新建作用域

**Input Rejection（输入拒绝）**:
玩家提交未被当前规则接受，或在本次命令内执行失败，保留提交前的规则状态、交互、撤销资格和未完成流程；本次输入不成为新的已接受操作，既不落库也不广播。失败的命令不改变任何东西。它与已接受回答让之后的必选步骤无法执行的强制续行阻塞、以及需要记住失败尝试的暂定作用域恢复分别处理。
_Avoid_: 已接受续行的阻塞、玩家主动撤销

**Undo Step（撤销一步）**:
恢复到同一玩家上一次操作之前；可连续撤销到撤销历史被封存处为止，但一步不等于整个可选效果或 Rule Action。
_Avoid_: 跳过未完成义务、仅返还资源、撤销其他玩家已确认的回应

**Undo Action（撤销行动）**:
恢复当前 Rule Action 的起点；Protected Observation 会封存起点，此后 Undo Step 最多回到观察后的第一个提示，观察结果保持不变。
_Avoid_: 撤销整个 Turn、重掷或重新抽取、无条件越过撤销边界

**Undo History（撤销历史）**:
当前会话中供普通 Undo Step 和 Undo Action 恢复允许的先前状态的记录，只属于一个座位：交互玩家改变、时间边界（工作开始、确认下一玩家、回合结束、翻开行动牌）与 Protected Observation 都会封存它；停在 engine-blocked 或行动前 anytime 窗口时，它仍属于顶部条目的座位；Active Game Recovery 保留原有撤销范围。它不等同于永久 Game Replay Archive，也不代表 Provisional Continuation Scope 的系统回退权限。
_Avoid_: Replay Step、Public Event Archive、把普通撤销与暂定作用域回退混为一谈

**History Branch（历史分支）**:
活动会话在特定恢复点所对应的有序历史版本；撤销后重做可以共享此前记录，但后续历史属于不同分支。分支身份不等同于事件展示序号或历史条数。
_Avoid_: 用事件序号代表永久历史身份、仅按长度识别历史版本、Replay Segment

**Engine**:
节点树执行层，核心包括 `Engine`、`EngineStack`、`engineProceed`、`engineResolve`、`BaseNode`、`ActionNode`、`OrNode`、`XorNode`、`ParallelNode`。
_Avoid_: 新建并行状态机

**ActionFlow**:
卡牌、hook、listener 和行动返回的领域 flow 代数，只暴露 `leaf`、`seq`、`parallel`、`xor`、`or` 加 metadata。
_Avoid_: runtime-only node、为单卡新增 flow 类型

**ActionNode**:
runtime engine tree 的原子叶节点，按 `actionId` 调用 `ActionDefinition` 的执行和选择逻辑。
_Avoid_: Action Space

**EngineStack**:
引擎子流程栈，用于 top action、hook、anytime、动物整理、喂食、farm-select、confirm 等嵌套流程的 push / pop / resume。
_Avoid_: 直接改 pending

**Engine Frame Control**:
`EngineStack` 对当前执行帧的具名控制口径，覆盖替换当前 frame 的 Engine/source、设置或确认 deferred player switch、清空临时 switch 状态。
_Avoid_: 调用方直接写 EngineFrame 字段、另建一套执行栈

**Session Engine Driver**:
Session 推进当前 `EngineFrame` 时使用的执行口径，负责把下一步节点上下文、blocked pending 设置和当前 action pending 确认这类 engine 内部操作收在 engine 侧。Session 只提供玩家、行动格和状态后果处理，不直接检查 engine node 类或读取 engine 内部 tree。
_Avoid_: Session 直接调用 `_internals()`、Session 按 node class 分支、另建一套 EngineStack

**Stage Dispatch**:
阶段推进时负责发现并触发卡牌阶段效果、阶段 reaction、before-end 玩家分发，并写入后续可恢复的阶段 continuation。准备窗口和冻结顺序反应窗口（工作阶段结束、回家、收获、轮末、终局前）按每名玩家进入时的持牌和只读资格构建固定 activation 来源树，来源发现与实时 handler/支付分开；同一树在 pending 后继续，不重扫变化后的牌区。
_Avoid_: Round/Harvest 业务顺序、响应生成、前端交互展示

**Independent Reaction（独立反应）**:
同一时机来源中无需玩家决定的必选激活：预览结果只获得非动物货物、把货物放到卡上、计分或只改卡牌计数。座位的自动结算设置开启时（缺省），它先于玩家排序自动结算；只剩一个适用的必选来源时，无论设置都直接执行（ADR 0055）。
_Avoid_: 把可选、付费、选择、动物或随机效果当作独立反应；在规则求值时读取账号偏好

**Seat Preference（座位设置）**:
对局状态中每个座位的规则相关设置（`PlayerState.preferences`），目前只有 `autoResolveIndependentReactions`。开局时从账号默认值复制；对局中只能由该座位通过 `setPlayerPreferences` 修改，不进入撤销历史，撤销也不回退；选择器首次求值时冻结选择者的值。
_Avoid_: 规则求值时读取账号数据、把设置变更当作可撤销的规则步骤

**Before-Harvest Reaction Window（收获前反应窗口）**:
每次 Harvest 开始前，按窗口开启时的 Start Player Marker 冻结顺时针玩家顺序，并让每名玩家决定其同时可用的卡牌反应结算顺序；mandatory 反应不能被 Pass，跳过本次 Harvest 不跳过该窗口。
_Avoid_: 固定座位序扫描、跨玩家 trigger-select、把 skip-harvest 当成 skip-before-harvest

**Sub-flow**:
由阶段、hook、anytime 或系统流程插入的嵌套执行帧，例如 `animal-reorg`、`harvest-feed`、`confirm-next-player`。
_Avoid_: 顶层游戏状态机

**Effects**:
行动效果层，覆盖 collect、construct、fencing、sow、bake-bread、exchange、breed 等公开行动和内部行动。
_Avoid_: 在 effect 文件里堆叠多卡特例

**Action Space**:
棋盘上的行动格，是可放工人的公开空间，包含行动定义、累积资源、占用工人等。
_Avoid_: ActionDefinition、ActionNode

**Action Space Use（使用行动格）**:
玩家按规则使用一个确定的 Action Space，可以通过放入新人员、搬迁已有人员，或规则明确授予的不放人员用格来发生。实际接受目标时在 before 反应前记录一次用格事实，保留当时的累积属性和工作阶段资格，序号与人员放置序号独立。按行动格触发的卡牌关心该格的使用时点；按 Rule Action 触发的卡牌关心规则动作，两者分别依据牌面判断。
_Avoid_: 任意来源执行格内某个 Rule Action、把使用行动格等同于放入新人员

**Action Space Effect（行动格效果）**:
棋盘格或卡牌提供的行动格在一次实际使用中自身提供的商品、动作或选择结果。这些主体效果结清后，才进入本次用格的完成反应；卡牌因用格另外触发的奖励属于卡牌反应，授予用格机会的卡也不改变格本身收益的来源。
_Avoid_: 按格名列举收益来源、同一行动格上下文中的全部卡牌奖励、把所有内部事后反应都视为主体效果

**Reaction Window（反应窗口）**:
由一个规则时机及其结算边界界定的一组卡牌反应。玩家决定自己在该窗口内的反应顺序，每选中一个来源，先结清该来源及其新引出的反应，再按当前局面判断剩余来源；不同窗口之间仍遵守各自规定的先后。
_Avoid_: 固定卡牌扫描顺序、跨时机任意排序

**Accumulation Space（累积行动格）**:
将商品保留到被领取，并在准备阶段按规则补充的 Action Space。没有可领取商品时，固定收益或卡牌附加收益不授予使用资格；明确授权的独立替代行动按自身规则判断。
_Avoid_: 固定收益行动格、卡牌附加奖励、只按本轮补充的商品类型判断库存

**Action Space Acquisition（从行动格取得）**:
行动格自身提供的货物实际进入玩家供应区，包括累积货物的收取、固定收益、卡牌授予的部分拿取和明确重复的原格收益。同一次取得可包含多种货物；后来独立取得是另一次。授予卡的归因不改变真实来源，普通卡牌赠送不属于此事实。取得不要求完整使用或占用来源格，也不等同于整格完成。
_Avoid_: Action Space Use、同一用格中的全部卡牌奖励、按货物数量或记账记录拆分触发次数

**Collect（收取行动格上的货物）**:
从 Action Space 上的已有货物中收取到玩家供应区，可以由普通用格或卡牌明确授予。它是 Action Space Acquisition 的一种；单独拿取不构成一次 Action Space Use。
_Avoid_: 固定 Gain、使用行动格、返还后的净库存变化

**Partial Collect（部分拿取）**:
按规则取得来源格上指定数量或指定类型的货物。只有实际转移的货物计入本次取得，其余货物留在来源格且未曾取得。
_Avoid_: 完整取得后返还、从公共供应区补发相同货物

**Return to Action Space（返还行动格）**:
已进入玩家供应区的货物转移回行动格。返还改变库存，与此前取得分别记录，不撤回或减少此前的取得事实。
_Avoid_: Partial Collect、未曾取得、用净库存替代取得量

**Action Space Query**:
领域层读取公开行动格的统一查询边界，覆盖按 id 查找、存在判断、按 id 集合保持棋盘顺序过滤、按 worker 定位所在行动格等共享语义。
_Avoid_: 行动格 mutation、卡牌特定行动选择规则、前端规则推断

**Action Entry Query**:
会话层判断当前玩家是否能通过普通回合行动入口进入某个 Action Space 的统一查询边界；Session 可用性投影和 `takeAction` 入口校验共用它。准入允许行动开始，不承诺后续选择和 Mandatory Continuation 已被证明能够全部完成。
_Avoid_: Action Space mutation、卡牌购买可用性、RoomPlayer 席位校验、前端本地视角选择

**Action Completion Reachability（行动完成可达性）**:
从当前规则状态出发，存在一条遵守触发时点、合法选择、费用和版图约束，并完成目标行动及其 Mandatory Continuation 的路径。它不保证玩家任意后续选择都会成功。
_Avoid_: 只判断行动能开始、只计算 before 的资源收益、保证所有选择都能完成

**Strict Action Entry（严格行动入口）**:
必须在可用性投影和权威 `takeAction` 入口同时满足自身可执行条件的 Action Space；卡牌创建的行动格默认属于此类，标准复合行动格仅在规则要求时显式启用。
_Avoid_: 只禁用 UI、把所有 OR Action Space 全局设为严格、执行后静默跳过

**Season Action Space（季节行动格）**:
Through the Seasons 变体中的四季行动格。四个季节行动格都属于公开 Action Space，但只有当前季节的行动格可进入；非当前季节格保持可见但不可执行。
_Avoid_: 前端按钮、虚拟卡牌、Blocked Action Space

**Season Variant Listener（季节变体监听器）**:
Through the Seasons 这类游戏变体注册的会话级规则监听器。它可复用 card-purchase Cost Candidate 管线或 Action Hook，但必须由 `GameState.enableThroughTheSeasons` / `currentSeason` 明确门控；它不是已打出的卡牌，也不应写入玩家 `cardStates`。
_Avoid_: Card Listener from played card、虚拟 source card、前端折扣

**Seasonal Adjustment（季节调整）**:
Through the Seasons 的当前季节对一次结算实际产生的增减、赠送或豁免。它描述季节对结果的贡献，最终结算为零时仍可能存在；与卡牌成本归因和真实资源转移分别表达。
_Avoid_: 印刷规则中的最大优惠、卡牌统计、另一笔资源收支

**Food Accumulation Space（食物累计格）**:
印有食物累积的行动格。卡牌提到从食物累计格拿食物时，只指从该类行动格本身取得的食物，不包括同一行动中来自卡牌、兑换或其他奖励来源的食物。
_Avoid_: 任意给食物的行动、卡牌奖励、兑换收益

**Blocked Action Space（被封锁行动格）**:
因 linked action space 规则在本轮暂时不可进入的行动格。它不是 occupied，没有实际工人在该格上，也不应被卡牌或行动逻辑当作占用工人读取。
_Avoid_: occupied Action Space、synthetic linked occupancy、phantom worker

**Blocked Farmyard Space（被阻塞农场格）**:
因卡牌或变体规则变成已使用且不可再放置房间、田、畜栏、围栏、地形或动物区的农场格。它是农场几何的一部分，但在规则上被永久或持续排除出后续放置候选。
_Avoid_: 前端隐藏格、普通 unused space、Action Space block

**Farmyard Space Goods Token（农场格货物标记）**:
由卡牌放在具体农场格上的资源标记；该格仍按卡面语义保留 unused 或其他状态，直到后续规则条件满足时领取这些资源。
_Avoid_: Field attachment、Action Space attachment、库存资源

**Field Goods Token（田地货物标记）**:
由卡牌放在已有田地上的资源标记；它不属于该田地的作物，不能在收获田地阶段收取，只能按卡牌指定条件领取。
_Avoid_: Field attachment、作物、库存资源

**Non-field Crop Space（非田作物格）**:
由卡牌授权、可承载 grain 或 vegetable 的非田农场格。它可以参与卡牌指定的播种或作物增长语义，但不计为 Field。
_Avoid_: Field、临时田、Field attachment

**Farmyard Extension（农场版图扩展）**:
由卡牌或变体规则添加到玩家农场版图边缘的新农场格。它扩展共享农场几何，新增格应被后续放置、占用、地形和计分规则当作正常农场格读取。
新增格属于同一个 Farmyard，不是附属区域。
_Avoid_: Farm board 扩展、UI 扩展格、临时格、外侧贴片

**Covered Farm Terrain（被覆盖农场地形）**:
被另一层森林或沼泽覆盖、暂时不作为 visible forest / visible moor 参与规则的农场地形。它仍属于该农场格，但只有移除覆盖层后才重新成为可见地形。
_Avoid_: stacked terrain、hidden terrain、删除的地形

**ActionDefinition**:
一个行动的规则定义，包含可执行性、费用预览、执行函数、选择解析和可选 inner flow。
_Avoid_: UI 按钮定义

**Payment Pipeline**:
统一支付管线，用 `ComplexCost`、`PaymentSolution`、cost modifier、统一支付求解入口和执行器处理建房、翻修、围栏、出牌、pay leaf 等成本。
_Avoid_: 每张卡手写支付分支

**Per-unit Cost（逐单位费用）**:
同一次行动中每个建造或购买单位分别承担的费用，例如每座厩舍的基础木头费用。数量增加时按单位计算，特定单位的替代支付或优惠仍保留对应单位身份。
_Avoid_: 整次附加费、一次性的总费用修正

**Fixed Unit Price（固定单价）**:
在当前规则条件下，一个建造或购买单位的完整基础价格。同一单位的多个固定单价互为候选，选定的价格仍可受到适用的减费或费用替代影响。
_Avoid_: 普通价差额、可叠加的固定折扣

**Per-unit Discount（逐单位减费）**:
每个适用单位从其费用中减少指定数量资源的规则。它作用于该单位的合法价格，多个单位分别计算，费用不会因此低于零。
_Avoid_: 固定单价、整次行动折扣

**Per-action Fee（整次费用）**:
针对一次完整行动收取或减免的一笔费用，不因该次行动包含多个单位而重复计算。它可以与逐单位费用同时存在。
_Avoid_: 每座或每段费用、按查询次数重复收取的费用

**Card-Provided Payment Resource（卡牌提供的支付资源）**:
由卡牌效果临时提供、只能用于支付管线的虚拟资源口径，例如用 Traveling Players 行动格上的食物支付职业成本。它有卡牌前缀稳定身份，不出现在成本候选行中，但会以自身身份出现在实际支付明细中；它可以声明自己能覆盖哪些成本资源，不表示玩家库存资源或通用资源类型。
_Avoid_: Payment Source、PlayerState.resources、真实资源兑换、成本候选行资源

**Payment Budget（支付预算）**:
一次行动或卡牌子流程对最终实际支付资源施加的上限约束。它不提供资源、不改变成本候选，只在折扣和支付求解完成后限制该流程最多能支付多少普通资源。
_Avoid_: Card-Provided Payment Resource、库存资源、成本折扣、段数上限

**ComputeCardCosts**:
购买 major / minor improvement 或支付职业费用时，对当前成本候选执行的卡牌成本变形语义。先选择支付路径的效果也保留该路径的成本身份。
_Avoid_: 自动包含建房、翻修、围栏成本、真实资源兑换

**Occupation Cost（职业费用）**:
从手牌打出职业时，由行动格或授予该机会的卡牌规定的费用；职业牌本身印刷的额外费用是另一项费用。
_Avoid_: 职业牌自身费用、购买设施费用

**Individual Food Cost（个人食物费用）**:
职业牌规定的、独立于 Occupation Cost 的额外食物费用，不能通过免除职业费用的效果取消；必要时可用乞讨标记支付。
_Avoid_: Occupation Cost、喂养需求、可选食物兑换

**Building Cost（建造费用）**:
建房间、建畜栏、建围栏、翻修，以及打出大改良或小改良时支付的货物组合。Occupation Cost 和职业牌印刷的 Individual Food Cost 都不属于建造费用，犁田费用也不属于。官方附录的定义把卡牌右上角的费用都算在内，本项目明确排除了职业牌上的费用。
_Avoid_: Occupation Cost、Individual Food Cost、犁田费用、泛指所有支付

**Cost Substitution（费用替代）**:
规则允许用指定支付资源替代应付费用的全部或一部分。未用完的替代额度不产生库存商品。
_Avoid_: Trade、获得食物、把剩余替代额度当作找零

**Cost Candidate（成本候选行）**:
一次支付中可选的 exact fee 候选，例如“付 2 wood”或“付 1 food”。它表示可选成本本身，不表示把一种资源兑换成另一种资源。
_Avoid_: Trade、资源兑换、支付替换器

**Cost Candidate List（成本候选列表）**:
购买设施或支付职业费用时，当前可支付成本候选行的集合。卡牌效果可以保留原候选、追加新候选、修改候选或替换候选。
_Avoid_: 单个 flat cost、PaymentSolution 列表、已枚举支付方案

**Candidate Closure（候选闭包）**:
对成本候选集合与一组卡牌成本转换求不动点：反复将每个未达使用上限的转换应用到每个候选，新候选去重后并入，直到不再产生新候选。结果与转换的注册顺序无关，等于所有应用顺序产物的并集。
_Avoid_: topo 排序、数字 order 优先级、卡牌间偏序

**Mandatory Saturation（强制饱和）**:
候选闭包结果集的过滤规则：只保留不存在仍可应用的 mandatory 成本转换的候选；未饱和候选仅作为中间节点继续派生，不暴露给玩家。mandatory / optional 是每个成本转换的局部自描述语义（对照卡面"costs less" vs "can pay instead"逐卡确定），不是卡牌间关系。
_Avoid_: 卡牌执行顺序、Pareto 剪枝、domination

**Payment Path（支付路径）**:
玩家在多个基础成本候选之间选择的路径身份；它可以影响后续卡牌效果，且不等同于最终实际支付掉的资源明细。
_Avoid_: PaymentSolution、实际扣减资源、Trade

**Cost Attribution（成本归因）**:
卡牌改变成本后，用于卡牌统计展示的 saved / paid 归因。它描述“这张卡让成本少付或额外多付了什么”，不表示这张卡拥有整笔支付，也不表示一次真实资源移动。
_Avoid_: Payment Path、resource.paid、整笔行动支付归属

**Scoring Reserve**:
终局计分选择中被声明为“已用于某张卡计分”的资源占用；它影响其他终局资源计分可读取的剩余资源，但不表示玩家真实资源被支付或移除。
_Avoid_: Payment Pipeline、真实资源支付、tiebreaker 资源扣减

**Pre-Scoring Payment（计分前支付）**:
Before-End Player Dispatch 中由玩家选择并实际移出供应的资源支付；被支付资源不会参加之后的基础类别、卡牌奖励或其他计分前效果。
_Avoid_: Scoring Reserve、只在计分副本中预留资源、自动最大化计分档位

**Card Bonus VP**:
由已打出卡牌产生的非印刷分数，包括主要改良资源计分、计分卡牌效果、卡牌局部状态累计分和 Scoring Reserve bonus；它和 Cards / 卡牌分（卡牌本身印刷 VP）分开统计。
公共计分标记的得失分属于标记本身，不因其来源是一张卡牌而成为 Card Bonus VP。
统一 score category 是 `cardBonusVp`，不保留旧 `cardsBonus` / `cardStateBonusVp` / `cardBonus` shape。
_Avoid_: Improvement bonus、card state bonus、printed VP

**Public Score Marker（公共计分标记）**:
以独立标记身份计入持有者总分的得失分，来源卡牌与标记持有者可以分离。花园小径标记的 -1 分属于此类，通常的负分资格与补偿判断忽略该标记，但其持有者仍承受这 1 分扣分。
_Avoid_: 卡牌印刷分、Card Bonus VP、标记扣分被免除

**Base Score Adjustment（基础分修正）**:
改变某个基础计分类别的有效得分，不独立构成一项卡牌奖励或惩罚。通常负分判断读取修正后的类别结果，而不是用于解释差额的数值。
_Avoid_: 独立负卡分、把算术差额当作 Card Bonus VP

**Pledged Improvement（典当改良）**:
玩家面前被某个来源典当的改良。它的印刷分按 Base Score Adjustment 作废为 0，不构成负分；它不能再以任何方式离开该玩家面前；其余能力、改良身份和计数照常。典当属于这张改良本身，来源卡之后离场也不恢复，且对所有玩家公开。牌面规定无论如何都会自行离场的改良不能被典当。
_Avoid_: 负分、Card Bonus VP 扣分、移除改良、来源卡的私有记录

**Major Improvement（主要改良）**:
主要改良包括供应区主要改良，以及卡面语义上同时视为主要改良的已打出小改良。
_Avoid_: 只统计供应区主要改良、忽略 dual-type improvement

**Major Improvement Purchase（主要改良购买）**:
通过主要改良购买路径取得供应区主要改良的行为。小改良即使卡面语义上同时视为主要改良，仍不是主要改良购买。
_Avoid_: dual-type minor purchase、按计数身份套用购买规则

**Major Improvement Supply Stack**:
主要设施供应区中同一类主要设施的实体卡叠放口径；只有当前可见的顶层实体卡可被购买，被覆盖的实体卡仍属于供应但不可直接选择。
_Avoid_: flat available major list、把 covered card 当作可购买卡、duplicate major alias

**Major Improvement Supply Family（主要改良供应堆家族）**:
主要改良在实体供应版图上的堆位归属；共享同一供应堆家族只表示这些卡属于同一堆位或行，不表示它们在卡牌规则中互为升级或等价。
_Avoid_: Improvement Identity、规则等价关系、按卡牌名称前缀归类

**Improvement Identity（改良身份）**:
卡面或规则赋予一个改良“视为某个命名改良或其升级”的等价口径；它独立于该卡在实体供应版图上的堆位归属。
_Avoid_: Major Improvement Supply Family、供应堆位置、按卡牌名称前缀推断

**Supply Token**:
玩家 supply 中的 fence / stable 组件也视为支付资源；支付 supply token 记录到 `player.supplyTokensConsumed`。
_Avoid_: 固定 15 fence / 4 stable 上限

**Family Token Limit（家庭成员 token 上限）**:
玩家可拥有或激活的家庭成员 token 总上限；通常来自玩家的 worker token supply，也可以被卡牌改变。它限制家庭成员总数，但不表示当前住房是否足够。
_Avoid_: 当前家庭成员数、当前可放工人数、有效住房容量

**Supply Person（供应人物）**:
由卡牌允许从玩家个人供应中取出并暂时使用的一个人物实体；这次使用不是家庭增长。
_Avoid_: 新生儿、永久家庭成员、无限生成的额外人物

**Card-held Person（卡上人员）**:
已按卡牌效果放到卡上的人员，在该效果规定的释放或正常归家时点前不能再次放置。保存与恢复对局不会改变其已放置状态；承载卡牌不是可供其他人员使用的行动格。
_Avoid_: 可用人员、供应人物预留、额外行动格、重复保存的已用工人数

**Reserved Supply Person（已预留供应人物）**:
因卡牌从个人供应中取出、被指定用途占用的那一个人物。预留期间不能被其他效果再次从供应中领取，也不能用于家庭增长。
_Avoid_: 仍在供应中的人物、已永久移出游戏的人物、卡牌持有的普通家庭成员

**Supply Placement Opportunity（供应人物放置机会）**:
卡牌授予在指定时机使用一名可用供应人物的资格；资格本身不预留人物。
_Avoid_: 已预留供应人物、永久家庭成员、尚未执行的家庭增长

**Guest（食客）**:
由卡牌授予、来自游戏供应区的人员标记。它不属于任何玩家的家庭成员 token，在卡牌规定的期间内像家庭成员一样被派遣。食客不是家庭成员：不计入家庭人数、喂食、家庭成员计分和 Family Token Limit，也不占住房。计数家庭规模的牌文不含食客；计数人员放置的牌文（第几个放置的人、最后放置的人、已放置或待放置的人数）含食客，即使牌面写的是家庭成员。派遣食客是一次真实的人员放置，会占用行动格并推进 Person Placement Order。食客默认只为一个指定回合授予且只能派遣一次：它让玩家在该回合多一个工作回合，可在自己任一工作回合使用，最晚在放完最后一名家庭成员后的下一个工作回合；工作阶段结束窗口开始后不再有工作回合，此时起授予的本回合食客立即派遣，否则作废；已派遣的食客在该回合返家阶段退还游戏供应区，未派遣的在回合结束时作废。食客授予后属于玩家，不因来源卡之后被传递、弃掉或失效而消失。食客数量没有上限。牌面另有规定的以牌面为准。
_Avoid_: Supply Person、家庭成员、把“从个人供应放人”的卡牌称作食客

**Removed Family Token（已移除家庭成员 token）**:
被卡牌永久移出玩家 family token supply 的 worker token。它不再是可通过 family growth 激活的 inactive worker，也不计入家庭成员 token 上限。
_Avoid_: newborn、暂时在行动格或卡牌上的 worker、尚未出生的 inactive worker

**Effective Housing Capacity（有效住房容量）**:
玩家当前住房可以容纳的家庭成员数量，由房间和提供额外居住空间的卡牌共同决定。它用于判断需要住房的家庭增长是否有空间，和房间数量、家庭成员 token 上限都不是同一个概念。
_Avoid_: 房间数量、家庭成员 token supply

**Renovation Prohibition（翻修禁令）**:
由已打出卡牌持续施加的玩家级规则能力，禁止该玩家执行任何 Renovate House 规则动作；行动格、卡牌授予动作、费用预览和权威执行必须读取同一能力。
_Avoid_: 只隐藏翻修按钮、只阻止某一个翻修行动格、卡牌 id 特判

**Farm Fence Segment Count（农场围栏段数）**:
当前玩家农场边上已经建出的围栏类边段数量，包含 own ordinary fence、borrowed fence 和 palisade。它描述农场版图上的围栏段展示与几何，不代表玩家自己的 ordinary fence supply。
_Avoid_: own ordinary fence reserve、own ordinary fence build max

**Effective Farm Fence Segment Limit（有效农场围栏段数上限）**:
玩家当前农场面板可展示的围栏类边段上限。它以玩家 own ordinary fence build max 为基础，并把已经建在该农场上的 borrowed fence、palisade 等非 own ordinary 边段提供的额外上限计入；它服务面板容量展示，不等同于 own ordinary fence supply。
_Avoid_: own ordinary fence reserve、donor 的 supply 上限

**Borrowed Fence**:
建在当前玩家农场、但来源属于其他玩家的普通 fence；仍参与当前农场的几何、牧场、动物规则、农场围栏段数和有效农场围栏段数上限，但不计入当前玩家 own ordinary fence supply。
_Avoid_: bonus VP、特殊 fence 类型

**Donor / Source Owner**:
提供 borrowed fence 组件的玩家；组件被借走后，donor 的 own ordinary fence reserve / build max 会减少。
_Avoid_: 当前行动执行玩家、农场 owner

**Stable Supply Usage（畜栏 supply 占用）**:
玩家 stable supply 中已经离开 reserve、但没有被永久支付或移除的畜栏组件占用。已建普通畜栏、行动或未来轮保留的畜栏、以及卡牌产生的特殊畜栏都属于占用；永久消耗会降低 stable supply 上限，不算占用。
_Avoid_: 卡牌口径 Stable、动物容量、永久消耗的 supply token

**卡牌口径 Stable**:
卡牌文本中“你拥有的 stable”“本次建造的 stable”“unfenced stable”使用的畜栏口径；包含普通畜栏和 Farm Hand stable 这类只参与卡牌统计的特殊畜栏。
_Avoid_: 动物容量、牧场容量、可安置动物的 stable

**Animal Payment Preference（动物支付偏好）**:
动物支付或动物兑换在多个可扣减动物区之间选择来源的局部约束，用于表达“优先扣这张卡上的动物”或“尽量保留这张卡上的动物”。它不引入全局动物身份，只在一次支付解析中约束 aggregate 动物资源从哪些区域扣减。
_Avoid_: 全局 animal id、普通资源支付顺序、动物容量规则

**Animal Assignment（动物安置布局）**:
玩家确认的各动物区最终安置结果；省略的区域为空，未分配的动物表示主动弃养。非法布局整体拒绝，不能由系统替玩家选择另一种布局。
_Avoid_: 增量移动指令、自动裁剪后的布局

**Room Animal Holder（房间动物容纳区）**:
以一个真实房间为身份的独立动物容纳区，保留该房间内动物的种类与数量。普通宠物只能安置在房屋最左列最下方的房间，卡牌可开放更多房间；各房间的局部容量与整栋房屋的养动物权限分别约束 Animal Assignment。
_Avoid_: 全屋混养数量池、把物种数量等同于房间安置、按房间总数虚构房间

**Loose Stable Animal Holder（无围栏畜舍动物容纳区）**:
以一个真实无围栏畜舍为身份的动物容纳区，保留玩家确认安置的同类动物及数量。卡牌可以改变其容量，容纳区身份和实际安置仍归该畜舍；空容纳区不表示畜舍被移除。
_Avoid_: 牌上动物区、按容量反推安置数量、用动物总库存代替逐畜舍安置

**Placed Animal（已安置动物）**:
属于本人且已经安置到有效动物区的动物，包括本人合法牌上动物区和寄宿区中的动物；不包括待安置动物。动物数量归 Animal Owner，不能因承载卡属于另一名玩家而改变归属。
_Avoid_: 动物总库存、待安置动物、按 Card Owner 统计动物

**Farmyard Goods Placement（农场格货物放置）**:
把货物新放到本人农场格上的事实，包括播种作物和实际安置新动物；单纯调整已有货物的位置不算。房间、畜栏、围栏不是货物，卡牌田和纯牌上动物区也不是农场格。以 `farmPosition` 绑定本人实体农场格的动物区仍属于农场格，无论底层是否采用 card zone。
_Avoid_: 建造农场设施、旧动物重排、取得后直接烹饪而未安置

**Pending Reserve Animal（待安置动物）**:
玩家已取得但尚未安置到当前有效动物区的动物，包括因容量缩减而失去原位置的动物。它尚不属于已安置在农场上的动物。
_Avoid_: 已安置动物、已弃养动物、草稿未分配动物

**Animal Reorg Prefill（动物重整自动补位）**:
为被动动物重整提供的安置草稿，在保持已有有效安置的前提下，把待安置动物补入兼容的剩余空间；未能补入的动物仍为待安置动物。草稿由玩家修改或确认，确认前不属于 Animal Assignment 或新的 Placed Animal。
_Avoid_: 自动重排已有动物、自动确认、自动弃养

**Placed Newborn Animal（成功安置的新生动物）**:
本次繁殖产生并在随后的动物重排完成时成功安置的新生动物；未能安置而弃掉的新生动物不计入繁殖奖励。丰收、季节行动和卡牌等所有繁殖来源，其公开繁殖结果都只记录成功安置的新生动物；随后的动物重排完成前，新生动物和亲本都不能变成食物。
_Avoid_: 繁殖时临时增加的动物数量、家庭增长的 Newborn

**Litter（一窝新生动物）**:
一种动物在一次繁殖中产出的全部新生动物。亲本足够时通常为 1 只，卡牌可以改变数量；繁殖本身不看空间，同一次繁殖中各种动物的 Litter 互不影响，随后的动物重排逐只决定哪些成为 Placed Newborn Animal。
_Avoid_: 按空间预先裁剪的新生动物、把一窝当作不可分的整体结算

**Hosted Card Animal Zone（寄宿卡牌动物区）**:
一张玩家拥有的卡牌为另一名玩家提供的动物区。承载卡归 Card Owner；动物归 Animal Owner；动物数量、支付、繁殖和整理按 Animal Owner 计算，但该动物区作为 Card Owner 的卡牌能力存在。
_Avoid_: 把动物复制到 Animal Owner 的卡牌状态、把寄宿动物计给 Card Owner、前端自推断别人卡上的可用动物区

**Card Owner / Animal Owner**:
Card Owner 是拥有或打出承载卡的玩家；Animal Owner 是某个动物区中动物实际归属的玩家。普通动物区两者通常相同；Hosted Card Animal Zone 中两者可以不同。
_Avoid_: 当前行动玩家、浏览器 viewer、RoomPlayer

**Internal Action**:
不直接暴露给玩家选择的内部执行叶子，例如 payment internal、future meeple、selection、return-to-space、recall worker。
_Avoid_: 玩家可直接选择的公开行动

**Receive（领取已有货物）**:
已有货物从回合格、卡上计数、卡上栈顶、农场格货物标记或砍下的 Fruit Tree 进入玩家供应区。来源动作只扣减自己的来源，入账统一交给 `receive`；资源获得类卡牌订阅 `receive`，不订阅来源动作（ADR 0030）。
_Avoid_: Gain（从公共供应区获得新货物）、同时订阅来源动作和 `receive`

**Future Receive**:
回合开始时玩家从 future meeple / round card 拿回先前放置资源的 receive 语义。它属于内部阶段流程，是 Receive 的一种，不等同于普通 Gain。
_Avoid_: Gain、Action Space collect、round growth accumulation

**Future Schedule（未来轮计划）**:
卡牌把资源、组件或后续行动绑定到尚未开始的真实轮次；计划只存在于第 1–14 轮，越界目标不会被改写到另一轮。
_Avoid_: Round Growth、把越界目标钳制到第 14 轮

**Future Effect Group（未来效果组）**:
同一玩家、同一来源和同一领取时点，具有相同领取内容、费用及条件的未来效果集合；完全相同的重复效果保留发生次数。按组展示不改变各效果的实际结算。
_Avoid_: 按资源类型混合不同来源、合并不同费用或条件、把展示合并当作规则去重

**Exact Future Target（精确未来目标）**:
Future Schedule 中逐项指定的轮次；每项保持原轮次身份，只有满足 `current round < target <= 14` 时才进入计划。
_Avoid_: Future Prefix、越界合并、目标轮平移

**Future Prefix（未来连续前缀）**:
Future Schedule 中从指定起点开始、长度有限的一段连续轮次；游戏只保留其中仍真实存在且尚未开始的前缀。
_Avoid_: Exact Future Target、把缺失后缀堆到最后一轮

**Granted Rule Action（授予的规则动作）**:
卡牌效果直接授予的领域动作，例如 `family-growth`；它不自动包含同名 Action Space 的其他附带动作、占格或小改良机会。
_Avoid_: 展开整个 Action Space、模拟放置工人、继承行动格附带选择

**Action Hook**:
行动生命周期扩展点，如 `isDoable`、`computeReplace`、`computeCosts`、`before`、`immediatelyAfter`、`after`、`anytime`。通用 Action Hook 由每个 `GameCore` 独立持有的 `ActionHookRegistry` 注册，调用方显式传递该依赖；卡牌的行动监听通过 Card Listener 绑定到该局的 CardRegistry。行动完成后的反应属于 `immediatelyAfter` 或 `after`，不另设 `during` 阶段。
_Avoid_: 前端规则补丁、核心路径单卡 if-else

**Card Effect Hook**:
卡牌在打出、阶段或计分时被调用的 effect 字段，如 `onBuy`、`onAfterRevealAction`、`onRoundStart`、`onWorkStart`、`onStartHarvestFieldPhase`、`onAfterReap`、`computeBonusScore`。`onRoundStart` 只表示 StartOfTurn，与揭牌、Preparation、beforeWork、startOfWork 分开；原生资格查询不自动扩张 Workshop 支持范围。一次性打出效果用 `onBuy`，在支付和卡牌提交后执行；明确包括本牌的持续效果也把自身部分放在这里，后续打牌仍由 listener 响应。
_Avoid_: listener phase

**Before-End Player Dispatch**:
终局计分前从起始玩家开始、按 target player 依次触发 `onBeforeEndGame` card-effect activation 的阶段机制；owner-scope 卡只在自己 target step 触发，allPlayers 卡可在每个 target step 触发，同一 target step 内的 select trigger 复用 `ParallelNode(mode='trigger-select')`。
_Avoid_: 卡牌自己扫所有玩家、为单卡新增 custom turn-order

**Card Listener**:
响应 Rule Action、Action Space Use 或领域事实时点的卡牌反应，触发对象由牌面决定。listener handler 必须是 state-pure flow builder：只能读 state / events 并返回 flow 或结构化结果。本牌的 played listener 不响应自身 `occupation` / `improvement` 的 `immediatelyAfter` / `after`；该资格排除不改变提交后卡牌数量，也不冻结随后 Action Space Use 阶段的来源。触发时机遵循 ADR 0033：根据牌面、官方裁定和已记录的 Project Rule Interpretation，在 OA 自身的行动生命周期与 Reaction Window 中选择阶段。`before` 奖励在同一次宿主行动内可用；同一完成边界先结清 `immediatelyAfter`，再进入普通 `after`。同窗来源由拥有者选择顺序，每次结算后按实时状态重新判断剩余来源。参考实现用于比较行为，不以其 handler 名称、回调先后或流程嵌套决定 OA 阶段。
_Avoid_: dispatch 阶段直接修改 `GameState`、`PlayerState` 或 `cardStates`；把参考实现的 handler 名称直接映射为 OA 阶段；把玩家可选择的有效顺序改成固定卡牌顺序

**Reaction Hook**:
同一时机可能有多张卡可触发、且玩家应能决定触发顺序的卡牌反应。OA 用 `ParallelNode(mode='trigger-select')`：先显示可触发卡牌，玩家选择一张后执行该卡 activation，剩余同组 reaction 继续由引擎重算。
_Avoid_: 固定卡牌扫描顺序、per-card 触发顺序开关

**Compute / Query Hook**:
只汇总数值、候选、费用、可达性或计分的 hook，例如 `computeCosts`、`isDoable`、`computeBonusScore`。这类 hook 不代表玩家可选择的反应顺序，仍按确定性顺序聚合。
_Avoid_: trigger-select、玩家排序选择、状态修改

**Cards**:
卡牌运行时领域，覆盖 `CardRegistry`、`SessionCardContext`、card effects、card listeners、display lookup 和自定义卡注册。
_Avoid_: 把单卡规则扩散到主路径

**Card Definition**:
Card Source 的 `meta` 部分，包含可序列化、前端可见、无运行时行为的卡牌定义字段，如 id、名称、描述、成本、类型、前置条件、reward、`cardField`。
_Avoid_: modifier、listener、effect、prerequisiteCheck、卡牌运行时局部状态

**Card Edition（卡牌版本）**:
一局游戏发放的职业卡和次要发展卡所属的版本：修订版（A–E，以及开关后的 F–H）或旧版（`C` 前缀牌组，如 CE、CI、CK）。只换卡牌，棋盘、行动格、大发展和计分仍按修订版引擎；同一局发牌不混用两个版本。旧版能否开局由 `CLASSIC_EDITION_ENABLED` 控制，见 ADR 0049。它只用于开局、发牌池和显示：规则代码不按它分支，两个版本的卡同局时仍须正确，见 ADR 0050。
_Avoid_: 旧版规则、扩展、把牌组（deck）当成版本

**Revised Edition / Classic Edition（修订版 / 旧版）**:
Card Edition 的两个取值。修订版发 A–H 牌组（F–H 见 ADR 0072）；旧版发 Classic Deck。对局未声明版本时即修订版。
_Avoid_: 新版 / 老版、经典版

**Classic Deck（旧版牌组）**:
旧版里的一副职业和次要发展牌，以 `C` 加原牌组代号表示，如 CE、CI、CK；只在旧版对局中选择，卡面编号同样带前缀（如 CE203）。
_Avoid_: 用“E 牌组”同时指修订版 E 和旧版 CE

**Parent Card Definition**:
Parent Cards 扩展的独立结构化数据定义，描述 mother / father parent card 的卡号、规则原文、逻辑头像引用、逻辑卡背引用、mother 小数分值、mother 轮次奖励、father 任务条件和三档奖励；father 条件与奖励同时保留原文和机器可读结构。mother 小数分直接按规则印刷的小数存储。它只描述可验证数据，不执行规则。它不属于 `shared/cards` 的 Card Source / Card Definition / Card Display / Card Impl 投影，也不进入普通手牌、已打出卡、cards-manifest 或常规卡牌注册表。
_Avoid_: Card Definition、Card Source、MinorImprovement、Occupation、玩家手牌

**Parent Cards（父母卡扩展）**:
Consul Dirigens 的父母卡小扩展；启用时所有入座玩家各保留 1 张母亲卡和 1 张父亲卡，并把保留的父母卡作为公开的玩家侧边卡参与游戏。它不是让子变体，也不是普通 A-E / community 卡牌来源。
_Avoid_: ordinary card deck、community deck、handicapping、让子

**Parent Card Selection**:
Parent Cards 启用后的开局私有选牌阶段：每位玩家从自己的 mother / father 候选中各保留 1 张，未保留候选不公开，最终保留牌公开。
_Avoid_: ordinary card draft、玩家手牌、弃牌

**Mother Parent Card**:
Parent Cards 中提供轮次奖励和小数终局分的保留牌；其分值按卡面小数直接进入终局总分。
_Avoid_: printed VP、Card Bonus VP

**Father Parent Card**:
Parent Cards 中提供一次性 side quest 的保留牌；玩家选择一个已满足档位完成后，只获得该档奖励，并以公开完成标记表示完成。
_Avoid_: flipped face-down card、repeatable achievement

**Card Source**:
单卡作者编辑的唯一源，包含卡牌的 `meta` 和 `impl`；构建和运行时必须从它投影出前端可读的 Card Display 和服务端可用的 Card Impl。
_Avoid_: 让作者同时维护 display 文件和 impl 文件

**Card Impl**:
服务端和 sandbox 使用的卡牌运行时实现，包含 hook、listener、effect、modifier、prerequisiteCheck 和 helper 调用；modifier 属于 impl，不属于 Card Display。
_Avoid_: 前端主 bundle 可见

**Card Display**:
主前端可读的卡牌展示投影，只描述 UI metadata。
_Avoid_: 规则执行逻辑

**Card Action Reference（牌面行动引用）**:
卡牌描述或补充规则中明确指向一个或多个 Action Space 或 Moor Special Action 的名称。普通 Rule Action 和其他卡牌名称不属于此引用。
_Avoid_: 所有斜体文字、按名称相同推断规则身份

**Static Action Preview（静态行动预览）**:
供玩家辨认 Card Action Reference 目标的印刷牌面与当前语言说明，按适用人数区分版本，不包含当前累积资源、人员占用或行动可用性。
_Avoid_: 当前局面快照、执行行动、可执行性判断

**Player Tableau（玩家桌面）**:
同一玩家的公开农场、父母卡、已打出牌及牌上公开状态组成的展示区域；Private Hand 保持该玩家自己的可见权限，展示位置不改变信息归属或行动权限。
_Avoid_: 当前行动玩家、InteractionState、完整玩家私有状态

**Private Hand（私有手牌）**:
尚未打出的职业卡与小改良，属于持有玩家的私有信息；浏览另一名玩家的公开桌面不改变查看手牌的权限。
_Avoid_: 公开已打出牌、共享桌面手牌、开局选牌候选、当前浏览玩家自动获得的私有信息

**Starting Hand Selection（开局选牌）**:
标准单人对局中，玩家从各组固定候选按指定配额挑选起始职业与小改良，并一次确认获得整副手牌。确认前可以调整勾选，未确认的勾选不构成正式手牌或已提交的轮抽选择。
_Avoid_: 多人轮抽、游戏中抽牌、父母选择、Private Hand

**Asynchronous Draft（异步轮抽）**:
多人开局轮抽的一种方式：玩家有候选牌可选时就能继续选择并向下家传牌，无需等全员完成同一次选择。慢选或离线玩家仍须处理传到自己这里的牌，其他玩家只能继续处理已经收到的牌。
_Avoid_: 全员齐步轮抽、跳过离线玩家

**Draft Packet（轮抽牌包）**:
一次选择中供一名玩家挑选的候选牌组合。普通轮抽的牌包同时包含职业与小改，玩家各选一张后一起确认并传出余牌。
_Avoid_: 已选手牌、把所有积压候选混成同一牌池

**Draft Packet Queue（待选牌包队列）**:
已经传到某名玩家、等待依次处理的轮抽牌包。牌包按收到顺序处理，尚未轮到的包不能预览或跳选。
_Avoid_: 后进先出的 stack、任意挑包

**Draft Progress（轮抽进度）**:
每名玩家已经确认选择的职业与小改数量，以及当前有牌待选、等待收牌或已完成的状态。进度对全体玩家公开，候选牌和已选牌的内容仍属各自私有信息。
_Avoid_: 全桌共用的轮抽轮次、公开他人私牌

**Compact Played Card（紧凑已打出牌）**:
用于辨认已打出牌的卡面，展示名称、插画和印刷标记，牌上动态事实保持可见，完整规则通过全卡预览阅读。
_Avoid_: 删除卡牌规则、私有手牌缩略图、前端解释卡牌规则

**Played Card Chronology（已打出牌时序）**:
一名玩家当前在场的职业卡、小改良和主要改良，按本次打出或交换入场的实际先后形成的时序。离场后重新入场产生新的先后位置，触发能力不改变该时序。
_Avoid_: 卡牌编号顺序、手牌顺序、按职业与改良分别排列、浏览器收到快照的先后

**Card State**:
单卡局部状态，写在 `player.cardStates[cardId]`，用于计数、flag、infobox、stack、extraData 等。
_Avoid_: 为单卡新增 PlayerState / GameState 顶层字段

**Card Rule Contribution（卡牌规则贡献）**:
生效卡牌向通用规则提供的确定性事实或调整，例如组件供应占用、特殊畜栏和计分数量调整。它从卡牌自身状态派生，不改变原始状态的归属。
_Avoid_: 单卡私有字段的外部解释、另一份可修改的汇总状态

**Internal Card State（卡牌内部状态）**:
卡牌规则计算使用的局部状态；普通同步和座位视角不会自动向任何玩家展示，包括该状态所属玩家。权威执行、恢复记录和完赛后的全开回放保留完整值。
_Avoid_: Player-Private Card State、默认公开的实现缓存

**Public Card State（公开卡牌状态）**:
一张卡在当前对局时刻明确允许所有玩家和旁观者看见的信息；内部状态不会仅因卡牌已打出而自动成为公开信息。
_Avoid_: 全量 Card State、未经声明的内部数据

**Player-Private Card State（玩家私有卡牌状态）**:
在活动对局和座位视角中只允许该状态所属玩家看见的卡牌信息。完整规则记录仍保留这些信息，正常完赛后的全开回放按 Game Replay Archive 的公开规则展示。
_Avoid_: Public Card State、按当前持卡人推断可见对象

**Card State Presentation（卡牌状态展示）**:
某个对局时刻的卡牌状态展示内容，例如计数、资源组合和动物标记；它表达可见的游戏事实，不包含规则实现或内部状态解释。
_Avoid_: Card Display 的静态元数据、可修改的第二份 Card State

**Card Field**:
一张已打出卡提供的虚拟田，可包含多个播种 / 收获槽，并参与“田”的计数、播种、收获、作物选择与移除；具体规则仍负责筛选来源、作物与时机。
_Avoid_: 实体田、Sow Slot、Harvest Slot

**Logical Field**:
规则计数中的一块田。普通田各自是一块 Logical Field；同一 Card Field 的多个槽可以共享 `groupKey`，整体只算一块 Logical Field。
_Avoid_: Sow Slot、Harvest Slot

**Domain**:
领域聚合和派生视图层，覆盖农场、动物区、牧场容量、计分、`PlayerBoard` 等不变量校验。
_Avoid_: React UI 规则裁定

**Harvest**:
完整收获序列，可能包含田地阶段、喂食阶段、繁殖阶段和收获作用域卡牌效果。
_Avoid_: Private Field Phase

**Harvest Field Phase**:
完整 Harvest 内的田地阶段，会对适用玩家执行 Reap，并触发收获田地阶段作用域效果。
_Avoid_: Private Field Phase

**Private Field Phase**:
卡牌授予的私人田地阶段，只在某个玩家的农场上执行 Reap，不进入完整 Harvest。
_Avoid_: Harvest、Harvest Field Phase

**Private Breeding Phase**:
卡牌或游戏变体授予的私人繁殖阶段，只为某个玩家执行动物繁殖，不进入完整 Harvest。
_Avoid_: Harvest、Harvest Breeding Phase、完整收获繁殖阶段

**Reap**:
从普通田或 Card Field 顶堆收获作物到玩家 supply 的动作。
_Avoid_: Harvest

**Harvest Count**:
田地阶段中一块田本次 Reap 应产出的作物数量。普通田通常为 1，但收获阶段卡牌可能增加、减少或覆盖该数量。
_Avoid_: 资源总数、整次 Harvest 产量

**Events**:
事件和 replay 领域，覆盖 `EventStore`、public event archive、event mapping policy、log mapper、replay timeline 和 private event notification。
_Avoid_: 直接写 UI log 当规则事实

**Public Event**:
写入 `GameState.events` 的公开规则事实，用于派生日志、动画提示、审计和 replay。
_Avoid_: 直接写 state.log

**Public Event Occurrence（公开事件发生实例）**:
一次具体发生并进入公开历史的规则事实。撤销后再次发生的事件属于新的实例，即使其事件编号或展示内容与已取消事件相同。
_Avoid_: 可复用的事件序号、日志展示文字、完整操作组

**Public Event Archive（公开事件归档）**:
记录一局游戏中公开事件被提交和被取消的沿革，撤销或系统回退也保留相应记录，完整整局历史须可供玩家按需查阅。它不等同于当前仍有效的 Public Event 集合，也不是按 Replay Step 固定完整权威状态的 Game Replay Archive。
_Avoid_: 当前有效事件列表、Game Replay Archive、把归档视为全部事件正文的副本

**Public Event Presentation**:
从 **Public Event** 派生 transient 展示提示，包括 notification、highlight、resource animation、card pass animation 和 replay cue；只描述要展示什么，不处理 DOM 定位。
_Avoid_: 前端调用点各自解释 public event payload

**Private Event**:
只发给特定 viewer 的私有同步附加层，例如私有 prompt、手牌变化、draft 信息；不进入公共事件流或 Game Replay Archive。结束局回放从 Replay Step 和归档规则状态展示手牌、draft 与已接受选择，不复制 Private Event envelope。
_Avoid_: public event

**Game Seed（对局种子）**:
决定发牌、轮抽牌池、轮次行动卡顺序和卡牌随机结果的服务端私有值；普通牌堆和父母选择不由它决定。活动对局中它不属于任何座位或旁观者可见的信息，也不能由玩家可见的信息推算出来；它只随正常完赛的 Game Replay Archive 在全开视角下公开。
_Avoid_: 开局码、可分享种子、房间号

**Explicit Seed（指定种子）**:
测试、开发房或调试接口明确给出的数字 Game Seed，用于让同一局可重复。它可以被枚举，不提供隐藏信息保护，正式房间不接受它。
_Avoid_: 正式房间的 Game Seed、可分享种子

**Unrevealed Round Card（未翻开的轮次行动卡）**:
尚未到达其轮次、也没有被卡牌效果翻开的轮次行动卡。玩家知道每个阶段有哪些卡，但不知道阶段内的顺序；它在该轮开始时翻开，卡牌效果明确翻开的那一张从翻开起对所有人可见。
_Avoid_: Blocked Action Space、前端隐藏格、未解锁行动格

**Action Log**:
由 Public Event 派生的对局行动展示缓存，完整整局历史须可供玩家按需查阅；规则代码不把它当事实来源。
历史姓名按当局玩家身份展示：活动局使用当前显示名，完赛后使用该局 Replay Participant 的显示名，并遵循账号删除后的匿名化规则。
_Avoid_: 业务代码直接写 log

**History Window（历史展示窗口）**:
实时同步展示的近期完整操作组集合，具有有界大小；更早记录属于同一局的可按需查阅历史。展示窗口不决定规则、撤销或 Game Replay Archive 保留哪些事实。
_Avoid_: 裁剪权威规则历史、删除旧事件、把窗口边界当撤销边界

**Workshop**:
自定义卡和 AI 卡牌设计区域，覆盖卡牌生成、LLM 服务、卡牌美术、工坊 PR 和自定义卡上传。
_Avoid_: 原版规则主路径

**Workshop Card**:
Workshop 中由作者拥有、具有稳定身份的自定义卡设计聚合。它只有一个当前 Design Draft，并可产生 Draft Version 和 Published Card。
_Avoid_: Design Draft、游戏内卡牌定义

**Design Draft**:
Workshop Card 下作者私有、可变且可恢复的当前工作状态，包含已采用的卡牌内容、最近完成的图片候选、最近通过源码校验和浏览器 UT 的能力候选及最近的 Generation Result；未发送输入和完整工作对话不属于服务端可恢复草稿。检查点只更新草稿，不代表创建版本或发布。
_Avoid_: Draft Version、Published Card、临时表单状态

**Generation Candidate**:
基于 Design Draft 某一目标分区生成、尚未采用的作者私有提案；图片和能力候选共享生命周期，但内容类型不同。同一分区可在当前会话比较最多三个候选，跨设备恢复最近完成的图片候选与最近通过源码校验和浏览器 UT 的能力候选；采用或丢弃后不作为第二份内容长期保留。
_Avoid_: Design Draft、Draft Version、已采用内容副本

**Generation Attempt（生成尝试）**:
为 Design Draft 的能力分区执行的一次完整生成过程，包含资料查询、产物写入、浏览器测试和模型自行修复；它可以产生 Generation Candidate，也可以在没有候选时结束。暂停后继续仍属同一次尝试，沿用已确定的模型配置和资料版本；一次尝试不等于单次模型请求，也不表示采用候选。
_Avoid_: 单次 LLM 请求、Generation Candidate、Draft Version

**Generation Result（生成结果）**:
Generation Attempt 产出的作者私有结果，包含源码与测试候选、供继续修复的失败产物、普通回答，或故障及终止说明。最近一次结果不会抹掉上一份通过代码校验的候选，也不代表卡牌规则已验证正确或内容已被采用。
_Avoid_: Generation Candidate、完整工作对话、Draft Version

**Generation Provenance（生成溯源）**:
描述生成来源的作者私有不可变事实，包括生成目标与输入基线、provider、model、参考资料与工坊能力契约的版本及可用的调用统计；图片仍保留参考图标识和可用的 seed 或 request ID。它是来源证据，不承诺确定性复现，也不包含完整协议记录或模型凭据。
_Avoid_: 可复现信息、API Key、模型凭据

**Draft Version**:
Design Draft 在采用候选或交接时形成的作者私有不可变快照，只包含已采用的卡牌内容及对应生成溯源；恢复版本只把其内容复制到当前 Design Draft，不改写历史或创建新版本。工作对话、未采用候选和普通检查点不属于版本。
_Avoid_: 自动保存历史、Design Draft、Published Card

**Published Card**:
固定引用某个 Draft Version 的公开卡牌投影，只公开最终卡牌定义、图片、能力源码和本地化。后续草稿修改保持私有，直到作者再次发布。
_Avoid_: 实时 Design Draft、生成记录、Generation Provenance

**Replay Card Snapshot**:
固化在 Game Replay Archive 中的自定义卡名称、说明、美术和规则参数，使回放不依赖后续 Workshop Card。它不包含 LLM prompt、编辑历史、Generation Provenance、能力源码或编译产物。正式对局只加载部署版本中的卡（ADR 0052），因此新的正式局不再产生该快照。
_Avoid_: Published Card、Draft Version、可执行卡牌实现

**Workshop Sandbox（工坊沙盒）**:
Workshop 中组合自定义卡、配置测试局并运行独立试卡会话的界面与流程，不属于正式 Room 或其 Game Replay Archive。中文界面统一使用“沙盒”；重新选择卡牌和配置称“重新配置沙盒”；启动动作称“开始沙盒测试”。
_Avoid_: 中文界面中的 Sandbox、Reset Sandbox、Custom Code Sandbox

**Custom Code Sandbox**:
工坊代码唯一的运行环境：作者浏览器中 opaque-origin sandboxed iframe 内的 Worker，加载原生 Card Source 模块（`client/local-sandbox/`）。服务端只做结构准入，从不执行工坊代码（ADR 0052）；已退役的 `CARD_DEF` / `CARD_IMPL` 格式及其服务端隔离执行链路已移除。
_Avoid_: 服务端执行工坊代码

**Workshop Capability Contract（工坊能力契约）**:
已退役（ADR 0052）：曾约束已退役沙盒格式草稿的能力清单。原生 Card Source 模块没有能力契约，可使用仓库中的任何机制，前提是遵守单卡闭环规则。
_Avoid_: 沙盒契约、部署契约、执行契约、原生接口全集、仅用于提示词的允许名单

**主 client bundle**:
线上 React 前端，只能使用协议、展示数据、安全领域 helper 和 i18n，不运行完整规则引擎。
_Avoid_: `shared/session`、`shared/engine`、`shared/cards` impl

**Sandbox client bundle**:
浏览器内离线 hot-seat / workshop sandbox，可直接运行完整 shared engine。
_Avoid_: 线上多人主链路

**Core Language Pack（核心语言包）**:
一种语言中除卡牌文本以外的全部运行时文案（UI、平台、行动、日志等），应用启动只等待它（ADR 0054）。
_Avoid_: 用“语言包”单指这一个文件

**Card Text Pack（卡牌文本包）**:
一种语言的卡面、卡名与父母牌文本；与核心语言包合起来才是该语言的完整文案，只有展示卡牌的页面等待它（ADR 0054）。
_Avoid_: 卡牌 manifest（那是 `cards-manifest` 卡牌元数据）

**Session Test**:
后端边界测试，直接实例化 `GameSession` 并断言 `state`、`pending`、`interaction`、`log`、`scores`。
_Avoid_: 用 DOM 断言规则正确性

**Routine Verification（日常验证）**:
PR 与 main 上按单次改动的依赖证据尽力选出的验证。它不保证覆盖完整，选择之外的回归可能直到 Release Candidate Verification 才暴露。
_Avoid_: 完整验证、发布证据、scoped / units 等实现名

**Release Candidate Verification（发布候选验证）**:
对固定候选提交运行的完整验证任务集，是发布与部署唯一认可的完整性证据。Routine Verification 因 Full Trigger 跑同一任务集时也不构成发布候选验证。
_Avoid_: full10、日常全量、本机 prepush

**Full Trigger（完整触发项）**:
改动后会让 Routine Verification 运行完整验证任务集的仓库输入：依赖与工作区清单、根级测试与构建配置、CI workflow，以及验证规划器与门禁自身。归属未知的文件不是 Full Trigger。
_Avoid_: global、unknown、未知即全量

**Bounded Widening（有界扩大）**:
Routine Verification 在依赖证据不完整时，把选择扩大到证据所在的有限一层，例如一个测试项目或 **Routine Browser Smoke Set**。
_Avoid_: 扩大到完整验证、规划失败

**Routine Browser Smoke Set（日常浏览器冒烟集）**:
浏览器依赖证据过宽时，Routine Verification 改跑的那组固定、少量的浏览器规格。
_Avoid_: 完整浏览器套件、发布候选里的 WebKit 任务

**Cutover Backup（停机备份）**:
正式发布停写、排空已确认提交后，在迁移之前捕获的恢复点。它覆盖停机前全部已确认状态，既是迁移失败时的恢复来源，也是候选版本校验的对象。
_Avoid_: 日常备份、在线快照、预验快照

**Owner-local Backup（本机备份）**:
owner 本机定期从正式环境拉取并保留的备份副本，只含正式数据，与生产主机和异地主机上的备份并存。它同样受备份保留上限和删除事实约束，任何恢复都先应用当前删除事实。
_Avoid_: 临时副本、实时复制副本、pre 数据副本

**Owner-local Validation（本机校验）**:
候选版本在 owner 本机对 Cutover Backup 或日常备份执行的恢复与全量存储校验，运行在该版本的 Validator Image 上。它的证据绑定被校验的备份、候选提交、部署镜像与 Validator Image，替代生产主机上的全量存储校验；不能证明绑定之外的数据。
_Avoid_: 本机 prepush、Release Candidate Verification、日常验证

**Validator Image（校验镜像）**:
owner 本机在候选隔离中，用同一固定源码构建的 linux/arm64 镜像，只用于 Owner-local Validation；线上部署的仍是 GitHub 构建的 linux/amd64 镜像（ADR 0047）。
_Avoid_: 部署镜像、候选镜像、本机镜像

**Newborn（后代）**:
family growth 当轮新增的工人。当轮不计入可放置工人，要到下一轮才回家可用；喂食阶段只需 1 食物（成人需 2）。
_Avoid_: 把 newborn 当普通可用工人

**Adoptive Available（后代可激活）**:
A92 Adoptive Parents 的触发条件：持有 A92、有未激活的后代、且本轮未放弃该效果。anytime grow 与轮转额外行动共用此单一判定。
_Avoid_: 每轮一次的标记

**Promote（提升后代）**:
把一个 newborn 转成普通可用工人；提升后该工人不再算 newborn（喂食按成人计、相关计分不再计入）。A92 让后代当轮行动的领域动作。
_Avoid_: 单纯增加工人计数

**Extra Turn（额外工作回合）**:
玩家普通工人耗尽后由卡牌或 Guest 贡献的一次额外轮转机会；轮转不再提前跳过这类玩家，且该机会会开启新的 Turn。新的 Turn 不一定是 Extra Turn：Archway、Straw Hat 这类轮转外行动不新增轮转机会。
_Avoid_: 把轮转外 Turn 算作 Extra Turn、连续放工（破坏交替）

**Forfeit（放弃额外行动）**:
玩家在额外行动选择窗口里选“不用”，退出本轮后续行动，避免轮转死循环；标记在每轮开始清空。
_Avoid_: 永久放弃、全局出局名单

## Relationships

- 一个 **Room** 只持有一局 **GameSession**；`newGame` 创建新 `roomId`。正式录制上线后的正常完赛局成为 **Game Result Archive** 和 **Game Replay Archive**，上线前完成局只有结果摘要，未完成局成为 **Expired Game Context**。
- **Game Context Link** 按 **Game Context** 生命周期解析为 **Active Game Recovery**、**Game Replay Archive**、**Expired Game Context** 或 **Replay Tombstone**，但不能替代 Room Invite。
- **GameSession** 产生的权威推进，包括需要保留失败记忆的拒绝结果，先经过 **Durable Room Commit**，成为可恢复的 Room 快照和 **Replay Step**，随后才按 **RoomPlayer** 视角发送。
- 浏览器通过 **Services** 里的 `WsGameTransport` 发送 **ClientCommand**；**Connection** 层路由到 **GameSession**；**Broadcaster** 构造 **StateUpdateEnvelope** 并广播。
- **GameState** 描述游戏规则事实；**RoomPlayer** 描述连接席位；两者不要混用。
- **GameCore.buildInteraction** 从 **GameState**、**EngineStack**、当前 **Pending Envelope** 和 anytime policy 派生 **InteractionState**。
- **InteractionState** 是前端启用按钮和渲染交互的依据；前端不从规则代码推断可操作性。
- **Waiting Seat** 是大厅和进行中对局共用的「该谁回应」。它不是 **InteractionState** 上的单个 **Interaction Player**；交接确认时两者可以不是同一人。
- **ActionFlow** 编译成 runtime engine tree；`leaf` 变成 **ActionNode**，组合节点变成 sequence / parallel / or / xor runtime node。
- **EngineStack** 是 hook、anytime、喂食、动物整理、confirm、farm-select 等子流程的唯一嵌套机制。
- **Extra Turn** 是轮转机会；**Turn Scope** 承载“你的回合 / 同一回合”身份；**Rule Action** 是规则行动单位。一个 Turn 可包含多个 Rule Action，Turn 外也可执行 Rule Action；每个 Rule Action 对应独立的 **Action Execution Scope**。
- **Action Space** 是棋盘空间；**ActionDefinition** 是行动规则；**ActionNode** 是 runtime 执行叶子。
- **Effects** 定义公开和内部行动；**Internal Action** 支撑支付、selection、future meeple、worker recall 等非玩家直选叶子。
- **Action Hook** 修改行动生命周期的可达性、成本、替代、候选或后续 flow；**Card Effect Hook** 处理阶段/计分；**Card Listener** 响应 action/event phase。
- **Card Listener** 可以构造 flow，但状态修改必须落到 action leaf 执行阶段。
- **Reaction Hook** 用 trigger-select 显式化同一时机的玩家顺序选择；**Compute / Query Hook** 只做确定性聚合。
- **Card Definition** 和 **Card Display** 可以被前端读取；**Card Impl** 只给 server / sandbox 执行规则。
- 持续计数、单次标记和单卡历史优先写入 **Card State**；只有跨卡通用事实才进入 `GameState` 或 `PlayerState` 顶层。
- **Domain** 提供农场、动物、牧场、计分等派生视图和不变量；规则路径可以复用，前端只能把它当安全派生 helper。
- **Harvest** 包含最多一个 **Harvest Field Phase**；**Private Field Phase** 可以执行 **Reap**，但不是 Harvest。
- **Harvest Field Phase** 可能触发 harvest-scoped card effects；**Private Field Phase** 和 **Private Breeding Phase** 不能触发这些效果，除非卡牌明确说明。
- **Card Field** 在 Reap 时参与田地收获；多个槽可以属于同一 **Logical Field**，其副作用是否属于 Harvest 取决于触发上下文。
- 规则事实先写 **Public Event**，再派生 **Action Log**、notification、highlight、animation 和 replay。
- 进行局的私有手牌、私有 prompt 和 draft 选择通过 **Private Event** 或 viewer 过滤传输；结束局的 **Game Replay Archive** 可按座位视角或全开视角展示归档规则状态，但不保存 Private Event envelope。
- **Game Replay Archive** 由 **Replay Step** 组织，用 **Replay Participant** 表达座位身份，并由 **Replay Perspective** 决定展示遮蔽；内容删除后原 `roomId` 只解析为 **Replay Tombstone**。
- **Game Bug Reporter** 可以用自己的 **Issue Submission Connection** 提交，也可以明确选择 **Hosted Issue Identity**；两者都从同一 **Bug Report Draft** 和 **Bug Report Anchor** 创建公开 Issue，未完成局可用 **Reported Game Evidence** 暂时还原该 Anchor。
- **Workshop** 生成或上传自定义卡，写成原生 Card Source 模块，只在 **Custom Code Sandbox** 中运行，服务端只检查结构、不执行；已退役沙盒格式的草稿已一次性转换，无法转换的需重新生成。
- Workshop Card 只有在 PR 合入并随版本发布为社区卡后才进入正式对局；在此之前只在作者自己浏览器的 **Workshop Sandbox** 中运行（ADR 0052）。
- 主 client bundle 只渲染和发命令；sandbox client bundle 可以在浏览器内运行完整 shared engine。
- 规则正确性优先用 **Session Test**；前端视觉和多人连接行为再用 E2E。
- **Routine Verification** 证据不全时做 **Bounded Widening**，只有 **Full Trigger** 才让它运行完整验证任务集；完整性只由 **Release Candidate Verification** 保证。浏览器证据过宽时，扩大落到 **Routine Browser Smoke Set**。
- **Promote** 一个 **Newborn** 使其成为可放置工人，是 **Adoptive Available** 玩家把后代换成一次 **Extra Turn** 的前提；**Forfeit** 则让该玩家放弃 **Extra Turn** 并退出本轮后续行动。
- 每名可派遣的 **Guest** 给所有者一次 **Extra Turn**；派遣它是推进 **Person Placement Order** 的人员放置。它不是 **Supply Person**，不占用所有者的家庭成员 token，也不受 **Family Token Limit** 限制。所有者没有家庭成员可放时可以放弃这次机会，这名 **Guest** 随即作废，其他机会不受影响。

## Example dialogue

> **Dev:** “我需要让一张卡在玩家选择行动格后给额外资源，要改 `client` 吗？”
> **Domain expert:** “不要。规则应在 `shared/actions` hook 或该卡的 `shared/cards` impl 中表达，前端只消费新的 `InteractionState` / snapshot。”

> **Dev:** “这个效果需要记住本卡本轮触发过一次，应该加 `PlayerState.hasUsedX` 吗？”
> **Domain expert:** “不要。单卡局部状态写 `player.cardStates[cardId]`，除非它已经是多卡共享领域事实。”

> **Dev:** “Festival Planning 触发 ‘in the field phase of each harvest’ 的卡吗？”
> **Domain expert:** “不触发。它给的是 Private Field Phase，会 Reap，但不是 Harvest Field Phase。”

## Flagged ambiguities

- “action” 可能指 **ClientCommand**、**Action Space**、**ActionDefinition** 或 **ActionNode**。讨论规则实现时要说明是哪一层。
- “pending” 可能指 engine 的 **Pending Envelope**、前端的 **InteractionState.wait**、旧测试里的兼容字段或业务上的等待流程。新设计应优先说 `InteractionRequest.kind`。
- “choice” 可能指 WS `choice` 命令、`InteractionRequest.kind='choice'`、ActionFlow 的 `or/xor` 分支或前端 UI 选择。需要精确到协议/引擎/界面层。
- “hook” 可能指 **Action Hook** 或 **Card Effect Hook**；“listener” 是另一套 action/event 反应机制，不要混称。
- “card” 可能指 **Card Definition**、**Card Display**、**Card Impl**、玩家手牌、已打出卡或 **Card State**。改规则时通常指 Card Impl；改 UI 文案时通常指 Card Display。
- “field phase” 可能指 **Harvest Field Phase** 或 **Private Field Phase**；卡牌文本写“this is not a harvest”时使用 Private Field Phase。
- “replay” 可能指活动状态中的 Public Event timeline，也可能指完赛后的 **Game Replay Archive**；涉及持久化、权限或删除时必须使用完整术语。
- “Game Context Link” 只负责定位既有 **Game Context**；需要让新玩家占座时应明确使用 Room Invite。
- “reap” 只是收作物动作，不等同于完整 **Harvest**。
- “seed” 可能指 **Game Seed**、**Explicit Seed**，也可能指普通牌堆、父母选择各自独立的私有种子；后者不由 Game Seed 派生，同一 Game Seed 下可以不同。
- “snapshot” 是当前同步方式；不要假设存在增量 patch，除非架构文档明确变更。
- “log” 是 UI 缓存，不是规则事实来源；新增规则事实应先考虑 public event。
- “player” 可能指 **PlayerState**、`playerIndex`、`playerId`、**RoomPlayer** 或登录 user；跨层传参时必须明确。
- “可执行” 在不同层含义不同：行动入口可达性、支付可行性、pending option enabled、UI allowed command 都是不同判断。
- “前端可见” 不代表“规则允许”；前端显示应以服务端 **InteractionState** 和 `allowedCommands` 为准。
- “sandbox” 可能指浏览器内 `client/sandbox` 调试 bundle，也可能指运行工坊代码的 `client/local-sandbox` opaque Worker；服务端不存在工坊代码沙盒。
