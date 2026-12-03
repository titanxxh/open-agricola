# Public Replay packages

[Architecture index](../ARCHITECTURE.md) · [ADR 0060](../adr/0060-ended-games-get-one-static-public-replay-package.md)

After a game that locked a public package version ends, the server builds one immutable package from its archive. Games without that version keep the v1 Replay interface in [server](server.md).

## Responsibilities

| Part | Owns |
|---|---|
| Game end transaction | Queues the job for a completed or terminated game |
| Background child process | Verifies the archive, replaces names, writes segments and the manifest data |
| HTTP endpoints | Check access, takedown and expiry; add the name table; send stored segment bytes |
| Replay Viewer | Decodes segments, filters perspectives, checks share links, skips what cannot be shown |
| Retention and removal | Delete the package with its Replay |

## Invariants

- **Archive first.** [ADR 0011](../adr/0011-bounded-authoritative-state-delta-replays.md) remains the source of truth, and its write format is unchanged. A package is derived and can be rebuilt. Bug Report evidence reads the archive.
- **Build once.** Generation runs in a child process, one game at a time across all instances. Job state survives restarts. Three failed retries make the Replay unavailable and raise an alert. Requests never decode the archive as a fallback.
- **Independent segments.** Each starts with a full state and then holds changes. The limit is 64 steps or 4 MiB uncompressed. One larger Frame is a segment of its own up to 20 MiB; beyond that it is unavailable.
- **No names in segments.** Segments hold seat placeholders. The manifest supplies current names. Every log parameter listed in `playerRefs` counts as a name. Card text that names players holds player ids, so it needs no placeholder. v1 responses fill that text on the server for their older Viewer Builds. One exception: after a rollback, the old release writes such text with names. A package keeps that text, because names inside free text cannot be told apart safely.
- **Verify once.** Generation checks every archive hash. The manifest lists each step's archive hash and the damaged segments. The Viewer compares links with that list and does not recompute hashes.
- **Immutable bytes.** Stored gzip segments have content-hash URLs and long cache lifetimes. The manifest is fetched for every playback, with no cache or a very short one.
- **Access is always checked.** Manifest and segment endpoints both refuse removed or expired Replays. Browser copies cannot be recalled.
- **Short-lived storage.** Packages live in PostgreSQL, expire with the seven-day retention of [ADR 0053](../adr/0053-replays-are-retained-for-seven-days.md), and stay out of daily backups. A restore queues packages again for games within that period.
- **Bounded playback.** The Viewer keeps the current Frame and patches. It prefetches at most one segment, and scrubbing cancels that request.

## HTTP interface

```text
GET /api/v1/replays/:roomId/package/manifest
GET /api/v1/replays/:roomId/package/segments/:segmentNo/:contentHash
```

- The manifest is `no-store`. Names come from the participant records at each read.
- A segment is the stored gzip body with `Content-Encoding: gzip`, whatever the client accepts. It is `private`, so shared caches do not keep it after removal, and `no-transform`.
- Both check access in the statement that reads the content, also before a `304`. Only a `ready` job is served.
- `replay_preparing` (503, `Retry-After`): not built yet. `replay_unavailable` (404): final failure, or a v1 game. `context_expired` / `context_removed` (410).
- The v1 segment and anchor routes answer `replay_unavailable` for a game with a package version, so no public request decodes its archive.
- The v1 read limits and build gate apply; package segments count in the v1 segment quota.

## Version lock and playback

- A Viewer Build's `manifest.json` declares the `replayPackageVersion` it reads, so its build id covers the version. `RoomCommitter` locks both together at Room creation. If storage cannot be read then, the Room stays unlocked and is locked when its game starts. A build without the field is from before packages: its Rooms lock no version and stay v1. No Room is created for a missing build or an unsupported version.
- Game Context `replay.packageVersion` tells the main-site shell which interface to use. The shell opens both; the Viewer reads packages only, besides Reported Evidence.
- The shell checks a link's step and hash against the manifest. Both readers wait for `Retry-After` on `replay_preparing`, 429 and a busy server. While preparing, the shell keeps the result visible.
- A step that cannot be shown resolves to the next one that can, or to the last one before it at the end. A segment that is missing or cannot be decoded is skipped the same way.
- Only the current segment is decoded. Returning to another one reads it again; the browser cache usually answers, but a private window may not keep it. Every read that reaches the server counts towards the limit of 30 a minute. Past it, the Viewer waits for `Retry-After`.
- Playback prefetches the next segment near the end of the current one (`replay-viewer/src/segment-prefetch.ts`). Stepping back, jumping or scrubbing cancels a running prefetch. A failed prefetch is silent.
- After a failed download, any selection asks for the segment again.

## Prerelease

- Both package routes pass the current build, data generation, session and Beta checks before any read. Each response then checks the archive and 30-day deadline, the Viewer Build's bridge support, and the archive again before bytes leave. Nothing is cached: `no-store`, no `ETag`, no `304`, no CORS.
- The Viewer never fetches. It asks the parent through the [private bridge](shared-other.md) for `packageManifest` or `packageSegment`. The parent allows only a segment number and hash listed in the manifest it opened with, and checks the exact uncompressed size, package version and first step. A bounded `Retry-After` is forwarded for package reads only, because earlier builds reject unknown reply fields.
- `manifest.json` lists `bridge.replayPackageVersions`. On pre, `RoomCommitter` refuses a build that reads packages but does not list its version there. Rooms locked to earlier builds stay v1.
- Custom card images use the room's private asset route. Losing access, the lease or the page closes the bridge, aborts reads and clears the display.
- Tests: `server/__tests__/prerelease-replay-routes.test.ts`, `client/app/__tests__/replay-bridge*.test.ts`, `e2e-tests/prerelease-session.spec.ts`.

## Entry points

- `shared/replay-package/` holds the format, limits, name placeholders and the decoder the browser imports. It has no Node dependencies.
- `server/game/replay-package/job-store.ts` owns the job, package and segment tables. `queueReplayPackage` runs inside the transaction that completes a Replay.
- `package-generator.ts` starts one child process per job (`package-process.ts`) and sends it compressed archive rows one at a time. The child decompresses, builds (`package-builder.ts`: one Frame and one open segment at a time) and compresses. The app does every database read and write; the child gets no credentials and no listening sockets.
- The child runs at lower CPU priority so that live play goes first. Reaching its V8 heap limit or its total memory limit fails the attempt. On Linux, if the machine runs out of memory, the kernel ends the child before the app.
- Only the app ends the child; it ignores SIGINT and SIGTERM. The app kills it when the job ends, is cancelled or takes too long. When the app dies, the channel closes and the child exits after its current row. `init: true` in `docker-compose.prod.yml` then collects it.
- The supervisor and the `AgricolaIngressChildProcessMismatch` alert do not see the child: it belongs to an app process, not to ingress. App memory metrics do not include it.
- Every write of an attempt first locks the game context, then checks its own claim, so removed or expired Replays and lost attempts store nothing.
- Expiry and removal lock all affected contexts in database `room_id` order before writing Replay or package rows in the same transaction. Expiry locks newly due contexts together with retired contexts that still have cleanup work, rechecks eligibility, and cleans only locked rooms. Header deletion cascades to the package. Expiry also deletes the job explicitly because Bug Report evidence can keep the header.
- Removal applies entries in ledger order. A PostgreSQL deadlock retries only the rolled-back database transaction with the same persisted entries and timestamps. The independent ledger append, asset block, and subsequent object cleanup keep their own boundaries.
- `scripts/storage-archive.ts` leaves package rows out of backups. `restore.ts` queues the affected jobs again during a restore; the application does not call it.
- `package-store.ts` reads the manifest and segments; `server/replay-routes.ts` sends them.
- `scheduler.ts` runs jobs. `claimReplayPackageJob` takes a database lock and starts a job only when no job is running on any instance. The owner sends a heartbeat; after 60 seconds without one, another instance counts the attempt as failed and goes on.
- A job gets one attempt and three retries, after 1, 5 and 15 minutes. A child process that crashes or reaches a memory limit, and attempts over 10 minutes count as failures. A shutdown returns the job without using an attempt.
- Metrics cover queue time, generation time and failures. Alert rules are in `operations/prometheus/alerts.yml`.
- `client/services/replay-package.ts` reads packages for the shell (`client/app/ReplayShell.tsx`) and the Viewer (`replay-viewer/src/ReplayViewer.tsx`); `shared/replay-package/navigation.ts` decides which steps can be shown.
- Browser tests: `client/app/__tests__/ReplayViewer.recovery.test.tsx`, `e2e-tests/replay-viewer.spec.ts`. The completed-replay test route builds a package; its `replay` parameter selects other states.
- Tests: `server/game/__tests__/{replay-package,replay-package-jobs,replay-package-process,replay-package-removal,replay-package-routes}.test.ts`; dump and restore: `scripts/__tests__/storage-archive.test.ts`.
