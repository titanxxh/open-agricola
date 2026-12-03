# 公开回放包

[架构索引](../ARCHITECTURE_zh.md) · [ADR 0060](../adr/0060-ended-games-get-one-static-public-replay-package.md)

锁定了公开包版本号的对局结束后，服务端从归档生成一份不可变的公开包。没有该版本号的对局继续用 [server](server_zh.md) 中的 v1 回放接口。

## 职责

| 部分 | 负责 |
|---|---|
| 对局结束事务 | 为正常完赛或协商终止的对局登记生成任务 |
| 后台子进程 | 核对归档、替换名字、写分段和清单数据 |
| HTTP 接口 | 检查权限、下架和到期；加上名字表；发出存好的分段字节 |
| Replay Viewer | 解码分段、过滤视角、核对分享链接、跳过不能显示的部分 |
| 到期和下架 | 公开包随回放一起删除 |

## 不变量

- **以归档为准。** [ADR 0011](../adr/0011-bounded-authoritative-state-delta-replays.md) 的归档仍是事实来源，写入格式不变。公开包由归档得出，可以重做。Bug Report 取证读归档。
- **只生成一次。** 生成在子进程里做，所有实例合计一次一局。任务状态在重启后保留。重试 3 次仍失败，回放就标为不可用并告警。请求不会退回到现场解码归档。
- **分段独立。** 每段开头是完整状态，后面是变化。上限是 64 步或解压后 4 MiB。更大的单帧自成一段，最多 20 MiB；再大就不可用。
- **分段里没有名字。** 分段只有座位占位符，当前名字由清单提供。`playerRefs` 列出的日志参数都算名字。带玩家名字的卡牌文字只存玩家 id，不需要占位符；v1 响应由服务端替旧查看器填好这段文字。有一个例外：退回旧版本期间，旧版本会把名字直接写进这段文字。公开包会原样保留，因为无法可靠地从普通文字里认出名字。
- **只核对一次。** 生成时核对全部归档哈希。清单列出每步的归档哈希和损坏的段。Viewer 用清单核对链接，不重算哈希。
- **字节不变。** 存好的 gzip 分段使用带内容哈希的 URL，长缓存。清单每次播放都取，不缓存或极短缓存。
- **每次都检查访问。** 清单和分段接口都拒绝已下架或到期的回放。浏览器里已有的副本收不回。
- **短期存储。** 公开包存在 PostgreSQL，按 [ADR 0053](../adr/0053-replays-are-retained-for-seven-days.md) 的 7 天保留期删除，不进每日备份。恢复后，7 天内的对局重新排队生成。
- **播放有上限。** Viewer 只留当前帧和补丁。最多预取一段，拖动时取消。

## HTTP 接口

```text
GET /api/v1/replays/:roomId/package/manifest
GET /api/v1/replays/:roomId/package/segments/:segmentNo/:contentHash
```

- 清单是 `no-store`，每次读取时从参与者记录取名字。
- 分段原样发出存好的 gzip 字节，始终带 `Content-Encoding: gzip`。缓存标 `private`，共享缓存不会在下架后继续提供；标 `no-transform`，代理不得重新编码。
- 两个接口都在读取内容的同一条语句里检查权限，返回 `304` 前也检查。只有 `ready` 的任务可以发出。
- `replay_preparing`（503，带 `Retry-After`）：还没生成好。`replay_unavailable`（404）：最终失败，或是 v1 对局。`context_expired` / `context_removed`（410）。
- 对局有公开包版本号时，v1 的分段和 Anchor 接口返回 `replay_unavailable`，公开请求不会解码它的归档。
- 沿用 v1 的读取限流和构建闸门；公开包分段计入 v1 的分段配额。

## 版本锁定与播放

- Viewer Build 的 `manifest.json` 写明它能读的 `replayPackageVersion`，所以构建 ID 也覆盖这个版本。`RoomCommitter` 在创建 Room 时把两者一起锁定。当时读不到存储，Room 就先不锁，开局时再锁。没有这个字段的构建早于公开包，用它的 Room 不锁版本，仍走 v1。构建缺失或版本不支持时，不能创建 Room。
- Game Context 的 `replay.packageVersion` 告诉主站外壳用哪套接口。外壳两种都能打开；Viewer 除 Reported Evidence 外只读公开包。
- 外壳用清单核对链接的步号和哈希。遇到 `replay_preparing`、429 和服务繁忙，外壳和 Viewer 都按 `Retry-After` 等待。准备期间外壳仍显示对局结果。
- 不能显示的步跳到后面第一个能看的步；后面没有，就回到前面最后一个。缺失或无法解码的段也这样跳过。
- 只解码当前段。回到别的段要重新读取，通常直接来自浏览器缓存，但无痕窗口可能不留缓存。凡是到达服务端的读取都计入每分钟 30 次的限额；超出后 Viewer 按 `Retry-After` 等待。
- 播放接近段尾时预取下一段（`replay-viewer/src/segment-prefetch.ts`）。后退、跳转或拖动会取消进行中的预取。预取失败不报错。
- 下载失败后，选择任何一步都会重新请求该段。

## 预发布

- 两条公开包路由在读取前都先检查当前构建、数据代次、会话和 Beta 资格。每次响应再检查归档和 30 天期限、Viewer Build 是否支持桥接，发出字节前再查一次归档。不做任何缓存：`no-store`，没有 `ETag`、`304` 和 CORS。
- Viewer 从不自己发请求。它通过[私有桥](shared-other_zh.md)向父页要 `packageManifest` 或 `packageSegment`。父页只允许打开时那份清单里列出的段号和哈希，并核对未压缩大小、包版本和首步。有上限的 `Retry-After` 只随公开包读取转发，因为旧 Build 会拒绝带未知字段的回复。
- `manifest.json` 用 `bridge.replayPackageVersions` 列出支持的版本。在 pre 上，能读公开包却没在这里列出其版本的 Build 会被 `RoomCommitter` 拒绝。锁定旧 Build 的房间继续用 v1。
- 自定义卡图走本房间的私有图片路由。失去资格、租约到期或离开页面会关闭桥、中止读取并清空画面。
- 测试：`server/__tests__/prerelease-replay-routes.test.ts`、`client/app/__tests__/replay-bridge*.test.ts`、`e2e-tests/prerelease-session.spec.ts`。

## 入口

- `shared/replay-package/` 放格式、上限、名字占位符和浏览器用的解码器，不依赖 Node。
- `server/game/replay-package/job-store.ts` 负责任务、包和段三张表。`queueReplayPackage` 在完赛事务里执行。
- `package-generator.ts` 为每个任务启动一个子进程（`package-process.ts`），逐行发送压缩的归档行。子进程负责解压、构建（`package-builder.ts`，同一时间只保留一帧和一个未完成的段）和压缩。数据库读写都由应用进程做；子进程拿不到数据库凭据，也不继承监听 socket。
- 子进程以较低的 CPU 优先级运行，让对局先用 CPU。达到 V8 堆上限或总内存上限，这次尝试记为失败。在 Linux 上，如果机器内存耗尽，内核会先结束子进程，再轮到应用。
- 只有应用能结束子进程，它忽略 SIGINT 和 SIGTERM。任务结束、取消或超时，应用就杀掉它。应用死亡时通道关闭，子进程处理完当前行后退出，由 `docker-compose.prod.yml` 的 `init: true` 回收。
- 监管进程和 `AgricolaIngressChildProcessMismatch` 告警都看不到这个子进程：它属于应用进程，不属于 ingress。应用的内存指标不含它。
- 每次写入都先锁对局上下文，再核对本次尝试的 claim。已下架、已到期的回放和失去任务的尝试都写不进数据。
- 到期清理和下架先在同一事务内按数据库的 `room_id` 顺序锁定涉及的上下文，再写回放或公开包。清理将本轮新到期和仍有待清理数据的旧上下文一并加锁，复核资格后只清理已锁定的房间。删除回放头会级联删除包；Bug Report 可能保留回放头，所以到期还显式删除任务。
- 下架按原 ledger 顺序应用各条记录。遇到 PostgreSQL 死锁时只重试已回滚的数据库事务，沿用已持久化的条目和时间。独立 ledger 的追加、素材禁令与后续对象清理各自保留原边界。
- `scripts/storage-archive.ts` 备份时不含公开包的行。`restore.ts` 在恢复时把受影响的任务重新排队，应用本身不调用它。
- `package-store.ts` 从数据库读清单和分段，`server/replay-routes.ts` 发出。
- `scheduler.ts` 运行任务。`claimReplayPackageJob` 先取数据库锁，所有实例都没有任务在运行时才开始一个。持有者定期发心跳；60 秒没有心跳，另一个实例就把这次尝试记为失败并继续。
- 每个任务先试 1 次，失败后隔 1、5、15 分钟各重试 1 次。子进程崩溃或内存超限，以及单次超过 10 分钟都算失败。关停时归还任务，不占次数。
- 指标记录排队时间、生成时间和失败次数。告警规则在 `operations/prometheus/alerts.yml`。
- `client/services/replay-package.ts` 供外壳（`client/app/ReplayShell.tsx`）和 Viewer（`replay-viewer/src/ReplayViewer.tsx`）读取公开包；`shared/replay-package/navigation.ts` 决定哪些步能看。
- 浏览器测试：`client/app/__tests__/ReplayViewer.recovery.test.tsx`、`e2e-tests/replay-viewer.spec.ts`。完赛回放测试路由会生成公开包，`replay` 参数可选其他状态。
- 测试：`server/game/__tests__/{replay-package,replay-package-jobs,replay-package-process,replay-package-removal,replay-package-routes}.test.ts`；备份与恢复：`scripts/__tests__/storage-archive.test.ts`。
