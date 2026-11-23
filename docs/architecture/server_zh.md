# server/ — 后端权威

[English](server.md) | [中文](server_zh.md)

> 本文件是中文翻译镜像；[server.md](server.md) 是唯一权威版本。

服务端负责连接、Room、持久提交、持久化与产品 HTTP API。`GameSession`（`server/game/authoritative-session.ts`）是服务端的规则命令与查询 seam，规则修改在它驱动的 `GameCore` 与 action leaf 中执行；连接、持久化与 HTTP 基础设施从不在它之外裁定规则。

`frontend-hosting.ts` 托管 `/open-agricola/` 及构建元数据。同站外部前端只重定向旧应用入口，保留公开 Room/Replay 参数并清除凭据 fragment；API 命名空间保留原归属。启动核对 SHA、通道、目标与 GAME_BUILD_ID、RELEASE_CHANNEL，旧描述只允许正式通道；正式 Compose 固定 stable。`auth-cookies.ts` 通过 `http-origin.ts` 使用 PSL 判断站点，保持 host-only HttpOnly Cookie，不依赖 CHIPS。测试见 `auth-cookies.test.ts`、`frontend-hosting.test.ts`、`hosted-password-login.spec.ts`，决策见 ADR 0035。


`community-qr.ts` 提供公开只读的微信和飞书群图片接口，每次请求读取通过原子替换更新的宿主机文件，响应禁用缓存。owner 的运维入口调用 `operations/update-community-qr.mjs` 校验原图并经维护者 SSH 发布；应用只读挂载持久的社区目录。测试见 `wechat-community.test.ts` 和 `wechat-community.spec.ts`。

`whats-new.ts` 从同一社区目录提供维护者手写的最新版本说明，每次请求重新读取 `whats-new.json`，并用 `shared/contract/whats-new.ts` 校验。owner 的运维入口调用 `scripts/update-whats-new.ts`，上传前使用同一解析器，再经 SSH 原子替换。测试见 `whats-new.test.ts` 和 `whats-new.spec.ts`。


## server/connection/ — WebSocket 入口

```text
server/connection/
├── ws-server.ts      new WebSocketServer({ server, path: '/ws' })
├── room-router.ts    根据 ClientCommand.type 路由到 GameSession / Lobby
└── broadcaster.ts    StateUpdateEnvelope 扇出
```

- 一个 Room 恰好拥有一个 `GameSession`。WebSocket handler 通过 Room 与连接队列等待 `dispatch()`，Room 的 `ready | blocked` 闸门位于命令入口。
- `room-router` 调用 `GameSession`，`payload-validation.ts` 规范化输入。`room-viewer.ts` 从连接成员和已存归属派生控制集合，热座包含全部座位。命令、撤销和结束同意使用该集合；Replay 记录执行座位。信封只向拥有交互座位的连接授予命令能力；在线状态覆盖自有座位。测试见 `controlled-seats.test.ts`、`hotseat-room.test.ts`。
- 没有 `durableTransition` 的拒绝仅回复发起连接，不产生版本或 Replay Step。持久拒绝会提交。错误及可用的[结果演练入口](session_zh.md#结果演练)仅发给行动者。见 [ADR 0015](../adr/0015-provisional-cross-player-continuation-resolution.md)。

## server/game/ — Room 与 GameSession

```text
server/game/
├── room.ts                    Room { id, session, players, maxPlayers, startedAt }
├── room-registry.ts           RoomRegistry
├── lobby.ts                   大厅 / 房间列表 / 自动加入
├── room-persistence-checkpoint.ts  等待态 / 座位元数据异步写入和丢弃生命周期
├── authoritative-session.ts   GameSession extends GameCore — 命令执行中心
└── persistence/
    ├── room-persistence.ts    抽象接口
    ├── postgres-adapter.ts    PostgreSQL rooms.state_json
    └── memory-adapter.ts      测试注入
```

- `RoomPlayer { ws, playerIndex, name, userId? }` 是连接座位，不是 `PlayerState`。
- `room-spectators.ts` 保存无座位的临时旁观订阅，只读取已有在线路由，不申请准入。旁观接收公开的加入／断开事件以及 空可见座位集合的快照与历史；`room-router` 在预留回执前拒绝写命令。旁观不改变在线人数、过期时间或 Replay；全员离线、完赛、终止和重开会结束订阅。见 [ADR 0040](../adr/0040-public-live-spectating.md)、`live-spectating-network.test.ts` 与 `live-spectating.spec.ts`。
- 普通入座通过 `resolveJoinPlayerIndex` 随机分配空座或恢复已存座位。重开保留名字与颜色，先发布新绑定再发快照。dispatch 从 Room 刷新绑定；开发、单人与热座保留原分配。测试见 `room-router.test.ts`、`draft-opening-order.spec.ts`。
- `room-access.ts` 负责邀请准入与 `rooms.invited_user_ids`。大厅、Context、定位与 WS 校验权限；邀请名单不进入 GameState、Replay 或公开摘要。`GET /api/lobby/players?prefix=` 要求登录，至少两个字符，排除本人，最多返回十个可邀请账号。仅管理员可用的 `scope=beta-access` 额外包含邮箱未验证账号；两种范围都排除正在注销的账号。测试：`room-invitations.test.ts`、`auth-routes.test.ts`、`room-invitations.spec.ts`。
- `lobby-my-rooms.ts` 为 `/api/lobby/my-rooms` 读取已提交快照，不恢复 Session。共享 `MyActiveRoom` 契约公开已占用座位的显示名、颜色、创建与开局时间、启用的扩展、游戏回合或开局阶段，以及 pending frame 的所有者或当前玩家。异步轮抽的等待座位列表只包含当前有牌包需要选择的玩家，排除等待传牌或已完成的座位，不返回私有状态、卡牌身份或账号 ID。快照无法解析时省略该房间从状态派生的详情。测试：`server/__tests__/lobby-my-rooms.test.ts`。
- 创建预检独立授权新的建局意图，不依赖连接之前显示的规则会话。离开非 active 的 Game Context 只移除其连接座位，不再通过旧 Room 的执行 stamp 或租约发布事件。
- 创建在持久提交回调中先采用新 Room，再分离原连接。旧房通知失败只记录故障，不回滚或释放已提交的新会话；初始化清理由提交边界决定。
- 正式单人使用登录后的 `createRoom(maxPlayers: 1)`，不进入公开发现。`game-creation-store.ts` 授权已完成来源的配置复用，不加载旧 Room 或 Replay。创建事务同时提交 Room、Step 0、元数据和回执，再查来源与工坊准入；显式卡源不可用时返回配置调整。恢复房间时重新加载已接受的配置，恢复后的重开沿用该配置。契约与测试见 `shared/contract/game-creation.ts`、`solo-room.test.ts`。
- `roomId` 标识一局游戏（[ADR 0009](../adr/0009-room-id-identifies-one-game.md)）。`newGame` 保留开局选项，在同一事务提交新 Session/UUID 和旧局退役后才迁移连接。只有权威 `gameOver` 才归档结果；失败保留终局状态供重试。协商结束使用 `terminated`；过期、取消和清理不产生结果。得分保留小数（[持久化测试](../../server/game/persistence/__tests__/postgres-replay.test.ts)）。
- 托管 Room 使用 PostgreSQL 和强制录制。`RoomPersistenceCheckpoint` 持久确认等待状态与座位，`GameContextStore` 统一裁定持久化期限，并保护在线连接、准入与未完成保存。管理员可配置离线保留期，默认等待 3 天、进行中 7 天。每次全员离线后固定截止时间，修改只影响下次离线周期；开发房不因闲置过期。`RoomAuthority` 将内存卸载与存档删除分开。缺失录制数据会阻断恢复。见 [ADR 0039](../adr/0039-runtime-room-retention-policy.md)。
- 开发槽 `dev2`–`dev6` 映射到跨重启保持的永久对局身份；重开或重置会分配新身份，completed、expired 或 removed 的 context 从不复活。开发账号可以持有多个座位，开发恢复需要座位提示或唯一归属的座位；普通 Room 的座位由已认证的归属推导。客户端的 `devMode` 标志不授予任何开发权限。`room_players` 以 `(room_id, player_index)` 存储归属。
- 候场命令 `setPlayerColor` 只修改发送者自己的座位。已入座和保留座位独占颜色；选择空位颜色时交换两处颜色。`GameSession.updatePlayerColors` 应用颜色变更。Room 队列串行处理竞争请求，checkpoint 把颜色与命令回执一同持久化后再广播；开局后锁定颜色。
- 普通 Room 等最后到达者发送 `confirmPlayerColor`，持久化的 `colorConfirmationPlayerIndex` 标识该玩家。Step 0 提交后才进入游戏。热座与开发 Room 自动开局，Room 状态是权威。测试见 `room-router.test.ts`、`room-invitations.spec.ts`。
- `room-queue.ts` 按 Room 串行化授权、规则、异步提交与发布；移动连接会同时占用两个 Room 队列与连接队列。实例排空已接受的工作后释放租约。 [应用关停](../HOW_TO_DEPLOY_zh.md#应用关停)
- **分布式 Room** 使用 PostgreSQL 租约和单调 epoch。提交和发布校验 owner 与版本。`RoomDirectory` 用一条 SQL 续租，并核对最近确认的租约，防止迟到的写入覆盖新租约。借连接和执行共用 8 秒截止时间，超时后在 5 秒定时器的下一拍重试。`POST /api/rooms/locate` 返回由 `ingress.ts` 转发的路由。`CommandStore` 记录命令指纹，并随 Room 状态转换提交可重用的回执。`InvalidationStore` 在执行和发布时设屏障，等受影响实例都确认或失去租约后才完成。见 [ADR 0022](../adr/0022-distributed-room-recovery.md) 和 `room-directory.test.ts`。
- **历史与恢复**（[ADR 0021](../adr/0021-room-owned-history-branches-and-recovery-snapshots.md)、[0071](../adr/0071-recovery-records-live-while-reachable.md)）。Room 在同一事务写入不可变历史节点和恢复记录，并删除快照不再引用的恢复记录。私有游标通过引用恢复活动作用域、仅供撤销的作用域及原玩家的换手检查点，无需解码回放。查询失败原样向上抛出，供存储重试。读取后解码或完整性检查失败则抛出 `RoomHistoryCorruptionError`。
- **快照所有权**：`serializeSessionSnapshot` 只捕获一次权威核心；`state` 与 `frame` 共享不可变值；`rehydrateState` 在规范化之前复制。`RoomCommitter` 持有已捕获的 Frame 与 payload，用于比较与重试。
- **首次加载**。进行中房间首次准备时，若刚读取的快照与房间及回放头版本一致，`RoomCommitter` 可复用原始帧，仍验证帧哈希。独立准备与失败重试重新读取。压缩快照可附带 `lobbyJson`，仅保存大厅显示用的轮次、扩展、版本和玩家姓名颜色等公开字段。缺少摘要的旧快照及选牌阶段仍使用完整状态。
- **历史窗口**：视角快照携带最近 20 个完整操作组，带稳定记录 ID、按视角绑定的分支 ID、`projectionHash` 锚点与更早一页的游标。`getHistory` / `historyPage` 使用活动座位授权与完整视角过滤；分支或投影变化时返回 `history_branch_changed` / `history_projection_changed`。读取从不写 Room。HTTP、本地与 debug payload 保持完整。

测试：`server/game/__tests__/`、`server/__tests__/session-recovery-data.test.ts`。

协商终止（[ADR 0036](../adr/0036-consensual-game-termination.md)）是独立的 Room 生命周期转换。`game-end.ts` 定义同意规则；Room 元数据检查点持久化待处理提议，不受游戏撤销影响。`PostgresRoomPersistence.terminate()` 在同一事务中写入终止记录、保留录制回放、完成命令回执并退出活动恢复。它不写正常 Game Result，也不改变规则层的 `gameOver`。未完赛重开复用同一归档事务，并为所有原参与者保留新局座位，包括离线玩家。

## Durable Room Commit、Game Context、Replay 与 Bug Report

```text
server/game/
├── room-committer.ts          Durable Room Commit 的唯一外部 seam
├── replay-codec.ts            canonical JSON、delta、gzip、Frame Hash
├── game-context-store.ts      lifecycle resolver
├── replay-store.ts            公开 manifest、Segment、Anchor read model
├── replay-viewer-build.ts     Viewer Build 完整性校验
└── persistence/
    └── postgres-adapter.ts      Room + Replay + Result 的原子事务
server/game-context-routes.ts  lifecycle resolver
server/replay-routes.ts        manifest、Segment、Anchor、Viewer/Asset 静态读取
server/bug-report-routes.ts    draft、GitHub connection、submit/status、audit
server/bug-report/
├── bug-report-store.ts        PostgreSQL draft/attempt/claim 状态机
└── github-issue-client.ts     GitHub App 唯一外部 adapter
```

`RoomCommitter` 是具体的深 module，也是发布 seam（[ADR 0014](../adr/0014-durable-room-commit-is-the-publish-seam.md)）；不要为它加单一实现的 interface。它唯一的提交操作返回：

```ts
type RoomCommitResult =
  | { kind: 'committed'; roomVersion: number; stepNo: number; frameHash: string }
  | { kind: 'unchanged' }
  | { kind: 'blocked'; error: string }
```

```text
ClientCommand
  → room-router：验证座位与 payload
  → GameSession：在进程内同步产生 SessionResponse
  → RoomCommitter：序列化一次，原子写 Room snapshot + Replay Step
  → Broadcaster：提交成功后生成各座位遮蔽 envelope 并发送
```

- 只有公开 Frame Hash 与私有会话游标都未变化、且未设置 `durableTransition` 时才是 `unchanged`；只改变游标的转换也会持久化，并重复同一个 Frame。重连与补拉不产生 Step。
- Replay Step 有 Room 全局单调递增的 `stepNo`，与 `roomVersion` 无关；同时提交按连续 Step 串行化，自动结算属于最后一份触发输入，规则结果从不依赖到达顺序。Step 0 在第一个交互命令之前存在。终局 Frame 归档逐座位得分摘要。
- Replay Intent 由穷尽的协议 switch 白名单化；从不保存 `requestId`、token、站点 `userId` 或未校验 payload。
- [回放增量](../adr/0011-bounded-authoritative-state-delta-replays.md)保留相同的日志后缀。v1 分段的 JSON 上限为 20 MiB，Manifest 和 Anchor 各为 8 MiB。
- 写入失败时冻结同一份 Frame 与 Intent，阻断 Room 并按退避重试；客户端等待，从不读取未提交状态。相同幂等 key 但 hash 不同会永久阻断并报警。
- 单实例默认准入 30 个普通 Room。`APP_ROOM_CAPACITY`（1–30）可降低上限；无效值阻止启动。`RoomDirectory` 对新建与首次恢复原子计算 OPEN 连接和 30 秒预留，包含缓存 Room。激活保留预留，直到正数在线 presence 消耗它。离线存档保留 owner，不占在线配额。满额 Room 可重连座位或通过 `newGame` 一换一替换。见 `room-directory.test.ts`、`session-capacity.test.ts` 与 `ws-server.test.ts`。
- Game Context 链接按生命周期解析（[ADR 0013](../adr/0013-lifecycle-routed-game-context-access.md)）：completed、expired、removed 以及公开 Replay 不需登录；活动描述、恢复、Bug Report、证据与维护者取证执行座位或管理员授权。错误使用 `{ ok:false, code, lifecycle?, message }`。
- 完赛和协商终止的 Replay 在对局结束后公开保留 7 天，之后 `replay-retention.ts` 将其标为 `expired`，每小时清理删除回放内容，只保留 Bug Report 证据片段；成绩归档保留（[ADR 0053](../adr/0053-replays-are-retained-for-seven-days.md)）。删除流程见 [ADR 0010](../adr/0010-public-replay-retention-and-erasure.md)。测试：`replay-retention.test.ts`。
- Bug Report（[ADR 0012](../adr/0012-github-issue-submission-identity-and-delivery.md)）是可恢复的 PostgreSQL 草稿，带稳定 `submissionId`、尝试记录与原子 claim。生产 GitHub App 客户端与测试 fake 是这一 seam 的两个 adapter。

测试：`server/game/__tests__/{room-committer,room-committer-private-cursor,replay-delta-shared-history}.test.ts`、`server/__tests__/{bug-report-routes,bug-report-store}.test.ts`、`e2e-tests/{replay-viewer,bug-report}.spec.ts`。

## 工坊代码执行

服务端从不执行工坊代码（[ADR 0052](../adr/0052-workshop-code-runs-only-in-the-browser.md)）。Room 与 HTTP 沙盒始终在进程内运行使用部署卡牌的 `GameSession`；交给服务端 Session 的自定义卡只注册定义。`workshop-draft-validation.ts` 只检查 Card Source 模块的结构而不运行它，`workshop-sandbox-contract.ts` 标识校验所对应的部署源码。浏览器运行时见 [`docs/CUSTOM_CARD_SANDBOX_zh.md`](../CUSTOM_CARD_SANDBOX_zh.md)。

测试：`server/__tests__/workshop-native-source.test.ts`。

## HTTP 端点

`auth-cookies.ts` 管理 Cookie 家族；`auth.ts` 验证 session 策略版本。迁移 046 废止旧认证。HTTP 分发入口默认 no-store，公开资源可显式覆盖。`request-auth.ts` 按来源及协议准入 HTTP/WS 请求，显式区分导航、服务及 ops 例外。测试：`{request-auth,auth-routes,postgres-auth,observability-http}.test.ts`。

HTTP 负责产品 API、运维与调试。WebSocket 命令仍是对局同步主链路；校验端点不写规则状态。

- `beta-access-{routes,store}.ts` 负责管理员 `/api/admin/beta-access` 授予；`experimental-features.ts` 以一次最新读取计算 `/api/auth/me` 资格。测试：`beta-access-routes.test.ts`。
- `game-preferences-routes.ts` 负责 `GET`/`PUT /api/account/game-preferences`：已登录用户的座位设置默认值，存在 `user_game_preferences`（迁移 052，随账号删除）。Room 开局或重开时，`game/game-preferences-store.ts` 把它们复制到各座位；进行中的对局只读自身状态（[ADR 0055](../adr/0055-same-timing-sources-resolve-by-a-seat-setting.md)）。测试：`game-preferences-routes.test.ts`、`connection/__tests__/seat-preferences.test.ts`。
- `GET /api/health`、`/api/rooms`、`/api/game/state` 与 `/cards-manifest.json` 提供健康、发现、快照与 metadata。
- `game-setup-options.ts` 映射 WebSocket 和 `/api/game/new` 的建局选项。房间和沙盒沿用[卡牌版本准入](session.md#card-edition-and-the-deal)。
- `oauth/{handler,store}.ts` 负责 provider 发起、回调与完成。PKCE 绑定账号关联，浏览器 challenge 绑定注册票据；显式无效凭证不回退 Cookie 身份。账号、身份、邀请与票据消费同事务提交。回调用 fragment，设置 `no-store` 与 `no-referrer`。
- `prerelease-sessions.ts` 拥有无凭据主体与绝对会话期限。浏览器回执先于身份投影提交；重试重新核对同一来源 grant。logout-all 阻断此前的回调。有界失效记录按主体收窄，读取保留调用方的数据库、时间和行锁。会话和 Cookie 响应持有原生共享行锁直至发送，跨实例退出不能穿过发布边界。`prerelease-access.ts` 在 HTTP、命令和下发前把关，撤销后断连。删除先于确认；原生 view 与无服务 key 的 `scripts/prerelease/identity-audit.ts` 负责恢复重绑。
- `prerelease-authority{,-routes}.ts` 拥有正式交接、目标 key 兑换/复核及持久事件。迁移 037/039 绑定来源撤销和 owner 代次审计；仅正式管理员可开放或退役代次。浏览器入口遵循统一 Origin/协议策略。测试：`{prerelease-authority,prerelease-retirement,auth-routes}.test.ts`；政策见 ADR 0042。
- `PRERELEASE_CLOSED_ROUTES`（`shared/contract/prerelease-runtime.ts`）列出 pre 不提供的正式站专属功能：Issue 提交和 What's New。`prerelease-routes.ts` 以 `prerelease_readonly` 拒绝这些路由；pre 客户端的 `bindPrereleaseRequest` 在发请求前就拒绝。测试：`prerelease-{access-routes,runtime}.test.ts`、`prerelease-session.spec.ts`。

认证测试：`auth-routes.test.ts`、`oauth/__tests__/store.test.ts`、`e2e-tests/{oauth-onboarding,account-link,platform}.spec.ts`。

Game Context、Replay 与 Bug Report 是版本化的产品 API：

创建配置读取只授权已完成单人局的原参与者，始终使用 `no-store`；公开 completed descriptor 和无需凭证的 Viewer 不附带这份私有元数据。

```text
GET    /api/v1/game-contexts/:roomId
GET    /api/v1/game-contexts/:roomId/creation-configuration
GET    /api/v1/replays/:roomId/manifest
GET    /api/v1/replays/:roomId/segments/:checkpointStepNo
GET    /api/v1/replays/:roomId/anchors/:stepNo?frame=<sha256>
GET    /api/v1/game-contexts/:roomId/evidence/:stepNo?frame=<sha256>
GET    /replay-viewers/:viewerBuildId/*
GET    /replay-assets/:sha256
POST   /api/v1/game-contexts/:roomId/bug-reports
GET    /api/v1/bug-reports/:submissionId
PATCH  /api/v1/bug-reports/:submissionId
POST   /api/v1/bug-reports/:submissionId/submit
DELETE /api/v1/bug-reports/:submissionId
POST   /api/v1/bug-reports/:submissionId/evidence/inspect
GET    /api/v1/issue-submission-connection
DELETE /api/v1/issue-submission-connection
POST   /api/v1/issue-submission-connection/github/start
GET    /api/v1/issue-submission-connection/github/callback
POST   /api/v1/issue-submission-connection/github/complete
POST   /api/v1/github-app/webhook
```

v1 公开 Replay 返回 JSON；新对局使用[公开包](replay-package_zh.md)。Segment 校验一条 checkpoint 链，达到大小上限时停止。Anchor 匹配 `stepNo + frameHash`。构建共用实例配额，客户端断开时停止，拒绝时返回 `Retry-After`。Segment 和 Anchor 共用按 IP 的配额。证据和报告按账号限流。

Viewer HTML 复验 CSP，不可变脚本仅允许 'self'。公开 Replay 允许已配置的 API 来源；pre 桥接 Build 允许 blob 图片。`replay-routes.test.ts` 与 `replay-viewer-csp.spec.ts` 覆盖这两种策略。

## 工坊后端

`server/workshop.ts` 与 `server/workshop-pr/` 提供自定义卡上传、编译、沙盒与 PR 投递。完整产品流程见 [Platform design](../PLATFORM_DESIGN.md)。

- 沙盒设置（`sandbox_settings`、`sandbox_cards`）持久化人数、牌组与变体开关；`POST /api/game/new-sandbox` 把它们传给 `createInitialState()`。
- `workshop-status.ts` 将审核与 `live` 发布分开。绑定和发布要求打开、非草稿且基于 `main` 的 PR、固定 Draft Version 与有权限的精确 head 批准。不一致或 GitHub 对账失败进入 `stale·offline`；绑定后首次刷新暂时失败保留 `in_review` 供重试。完整转换以状态代码和工坊测试为准。
- 已批准的 `main` 合入毕业为只读 `merged`；先观察到的合入等待有权限的精确 head 核对。其他 base 进入 `stale·offline`。`live` 只影响展示；`markBuiltInMergedCards` 在发版时让已合入卡成为内置卡。
- 对局只加载部署版本中的卡（ADR 0052）：创建时拒绝任何 `customCardIds`，仍列出工坊卡的保留配置需要调整。工坊卡只在作者的浏览器沙盒中试玩。
- 作者 `unpublish` 让已有对局继续完成；管理员下架会结束每个嵌入该卡的 Room，不计分也不产生 Replay。
- 投稿使用一个仓库范围的 GitHub App；`workshop_submissions` 在远端写入前冻结操作身份与 Draft Version，分支发布使用 expected-head CAS，不确定的 PR 创建会对账而不再盲目 POST，生成文件冲突会暂停投递。见 [GitHub App runbook](../operations/github-oauth-app-setup.md)。
- 能力源码是原生 Card Source 模块；已退役的 `CARD_DEF` / `CARD_IMPL` 格式以 `legacy_card_format` 拒绝。迁移 050 一次性转换了已存草稿。
- 工坊草稿错误暴露 `shared/contract/workshop.ts` 中的类型化 `code`；在线编辑守卫以 HTTP 409 返回 `live_edit_blocked`。

测试：`server/__tests__/{workshop-api,workshop-submissions}.test.ts`、`server/workshop-pr/__tests__/`。

## 数据库

- `server/db.ts` 通过 `pg` 持有异步 PostgreSQL 连接：transaction 跨 await 保持同一连接，嵌套 transaction 使用 savepoint，原生迁移在启动前于 advisory lock 下执行。运行时没有 SQLite 或 JSON 回退。
- `data_imports` 让失败的恢复停在启动屏障之后；`scripts/validate-backup.ts` 校验 PostgreSQL / S3 的恢复。
- `schema.sql` 与有序迁移定义产品表。回放片段由 `checkpointStepNo` 表示；证据 payload、配额和 webhook 投递不另建并行存储表。
- `game/prerelease-archive-{retention,cleanup}.ts` 负责 pre 到期、可靠删除与资源回收。保留数据政策见 `HOW_TO_DEPLOY.md`。

## GitHub 投递、安全与删除

Bug Report 投递遵循 [ADR 0012](../adr/0012-github-issue-submission-identity-and-delivery.md)：

- 草稿在确认报告者拥有原始座位后冻结 `roomId + stepNo + frameHash`；每个用户最多保留五份未投递的报告。公开 Issue 带清洗过的标题，正文不含截图、日志、Frame payload、其他玩家身份或隐藏信息。
- 诊断由 `shared/contract/bug-report-diagnostics.ts` 校验，随草稿保存并与认证的 Reporter site ID 一起投递。诊断只是客户端观察；校验拒绝未知字段、超限历史和 marker/mention 注入。投递、丢弃、删号时与现象说明一并清除。测试：`bug-report-{routes,store}.test.ts`。
- `github-issue-client` 在服务端固定仓库和安装 ID；对账只接受由指定 App 在尝试之后创建且以唯一 marker 结尾的 Issue，浏览器只轮询站内状态。本人投递使用加密 App 用户 token（AES-256-GCM、`keyId`）并确认公开身份；Hosted Issue Identity 使用安装 token。连接失效不切换作者。
- `bug-report/feedback-service.ts` 统一管理结论、站内信、根修复摘要和上线操作。通知对象将历史导入与原生取证权限分开，删除时仍由同一 App 匿名化公开站点 ID。写入按 1673001、排序账号、排序对象加锁；持久历史意图校验接收人/修复版本及范围，账号/根修复去重保留消息和已读状态。HTTP 检查 Origin；生产证明只经 owner 入口并保留原生/owner-local 类型，完整祖先集合支持晚到关联。当前修复可用性以最新部署为准，包含回滚；首次核验仍保留历史事实。测试：`bug-report-{feedback,feedback-routes,fix-links,release-feedback,historical-feedback,historical-deletion}.test.ts`。
- 删号时持久化 `deletion_pending`、登出所有会话，并通过安装 adapter 编辑已知 Issue 正文，持续重试直到 GitHub 确认站点用户 ID 已消失。
- 维护者读取证据需要填写理由，永久审计、限流，并重新应用当前参与者的 tombstone 投影。 参与者 Evidence 只读接口不依赖 Issue 凭据，解码后重查座位、已提交 Anchor、生命周期和期限。
- 删除（[ADR 0010](../adr/0010-public-replay-retention-and-erasure.md)）：`server/game/replay-removal.ts` 在删除 payload 前，用 ETag CAS 把每个批次追加到私有 S3 中独立的 `erasure/ledger.json`；启动与恢复会幂等应用它，格式错误的 ledger 会阻断恢复，资源读取与上传会查询其永久哈希拒绝规则。日志从不包含 token、Frame payload、现象文字或原始 GitHub 响应。

## 部署、回滚与观测

部署命令与指标目录见 [`HOW_TO_DEPLOY.md`](../HOW_TO_DEPLOY.md)。

- PostgreSQL 保存平台数据与共享资源目录；私有 S3 保存 `card-art/`、`replay-viewers/<viewerBuildId>/`、`replay-assets/<sha256>` 与 `erasure/ledger.json`。`server/storage/` 负责暂存上传、引用、完整性检查与清理 claim；写入前先持久化上传意图，新上传有 24 小时未引用宽限期，同一对象只有一个 claim 者删除。
- 在线备份（[ADR 0040](../adr/0040-online-daily-backup-preserves-game-availability.md)）不暂停游戏写入。`storage/backup-coordination.ts` 保护物理删除；`scripts/storage-archive.ts` 让 dump 与资源目录共用快照；`scripts/storage-restore.ts` 负责恢复、解除恢复出的旧路由租约并校验。`scripts/backup-*` 管理期限、完整归档与临时资源清理。测试：`online-storage-archive.test.ts`。
- 归档 CLI 的 `export`、`export-online`、`ledger-export`、`ledger-merge` 与 `cleanup-scratch` 不加载规则或对局代码，trusted-policy 工具镜像因此能按工具内容复用（#2024）。只有 `validate`、`restore`、`check-live` 懒加载 `scripts/storage-restore.ts`；账本记录校验在 `server/storage/replay-removal-ledger.ts`。`scripts/storage-tool-closure.ts` 计算静态闭包并声明运行时读取的文件。测试：`storage-tool-closure.test.ts`。
- 预发布备份把每个 storage-archive 步骤交给 owner 的归档适配器（`BACKUP_ARCHIVE_POLICY`，在 owner 仓库），由它区分固定可信 main 工具镜像和来源安装身份；没有适配器时脚本拒绝执行。候选工具只取得所选输入的只读挂载和私有 scratch；宿主 report 与 seal 保留在 owner 私有目录。原生 PostgreSQL 临时文件不修改归档输入。测试：`backup-storage.test.ts`、`backup-scratch.test.ts`。
- 普通多人对局中，需要回应的玩家变更时，Room Commit 在同一事务里记录新行动提醒并使上一次提醒过期。见[浏览器通知](../HOW_TO_DEPLOY.md#enable-or-pause-browser-notifications)。
- Durable Room Commit 需要 PostgreSQL、共享资源、`REPLAY_VIEWER_BUILD_ID` 与 `GAME_BUILD_ID`。创建 Room 时锁定两个 Build ID。Viewer Build ID 是其完整 manifest 的 SHA-256；版图美术、卡牌美术与字体来自 `public-assets.ref` 固定的素材站。Build 校验失败时创建 Room 失败，等待中的 Room 在 Step 0 存在之前拒绝对局写入。
- 只允许回滚到支持所有活动 Room `schemaVersion` 的兼容录制构建。缺少 Viewer 或持久化不可写会让 readiness 降级。在线 Room 容量只拒绝新准入，离线保留存档不降低 readiness。
- `operations/` 管理独立发布的监控 Compose project 和受限账户采集器。owner 的运维入口只固定发布运维源码并保留游戏容器身份；游戏部署只管理 app/Caddy。账户采集器统计现存账户及 UTC+8 自然日、滚动时间窗口的新增，不导入游戏初始化或运行迁移。
- `server/game/persistence/opening-facts.ts` 在现有带 owner fencing 的 Room 事务内记录不可回退的开局、首次正式游戏和开局账号事实。活动房间及 Replay 过期后仍保留这些事实，结局继续来自 `game_contexts.lifecycle`。账号删除与内容下架清除新增身份关联。owner 安装的固定聚合函数读取标量事实和 `operations_current_openings`；独立 exporter 登录只有聚合执行权，没有原始表和列读取权。其无参数函数使用数据库控制的 Unix 分钟截止时间；带时间参数的重载仅供 owner 调用。`operations/database-access.ts` 负责此权限边界与幂等初始化，生产、本地监控和真实数据库夹具共用同一路径。完整覆盖从迁移起点开始，无法证明的历史首次正式游戏时间保持未知。测试入口：`opening-facts.test.ts`、`operations-openings.test.ts`、`operations-dashboard.spec.ts`。
- `server/observability/` 负责有界数值指标、采集、管理员网关与总览健康状态，从不写规则状态。指标不带 Room、账号、命令、卡牌、payload 或异常身份，指标失败不会改变对局结果。命令耗时覆盖从分发到本地发布；投影、编码与发送是独立阶段。
- 私有 Prometheus 采集器通过 bearer 认证的 ingress 发现实例；ingress 负责全局 Room 聚合与在线用户。Grafana 只在 `/ops/` 后读取聚合数据，每次请求都通过一次性交接 cookie 检查当前站点会话与 `ADMIN_USERS`。
- 浏览器发送抽样、限流的计时批次（命令 RTT、首个快照、快照到布局），服务端视为不可信的观测输入。


## Beta 资格与输入边界

`experimental-features.ts` 读取最新 `beta_access`，并从 `ADMIN_USERS` 派生管理员。迁移 `036-beta-access.sql` 保存资格，不改写保留对局。helper 为 `/api/auth/me` 提供资格；管理员授予控件与正式预发布权威读取同一份资格数据。测试：`beta-access-routes.test.ts`、`experimental-features.test.ts` 及权威测试。[ADR 0042](../adr/0042-experimental-feature-availability.md) 保留已被替代的 main 功能 registry 决策。

`game-setup-options.ts` 在分配房间或替换状态之前拒绝已移出业务的配置。已移出命令按未知命令失败，不改变 Room 版本或 Replay。通用客户端能力声明、socket WeakMap、HTTP header 和 CORS 支持继续保留。测试：`experimental-feature-transport.test.ts` 和 `auth-routes.test.ts`。

pre 的生命周期、存储 guard 和网关是 owner 仓库中的工具，网关从本仓库的 `scripts/prerelease/browser-policy.ts`（正式身份边界的输入）加载正式浏览器策略，负责 HTTP/WS 门禁。请求头未到齐的连接没有权限，已分类流持续受撤权约束；只有网关加入代理网络。操作见 `HOW_TO_DEPLOY.md`。

只有预发布 WebSocket 房间允许 Team；HTTP 创建与加载仍只支持普通对局。`team-room.ts` 在 host 开局前持久化等待成员，不提前分配座位；执行权限、账号删除及原生身份审计覆盖这些主体。Multihand 控制全部自有座位，Team 共享可见集合不扩大命令权。验证入口为 `team-network.test.ts` 与 `team-scoring-session.test.ts`。
