# `server/`: Backend authority

[English](server.md) | [中文](server_zh.md)

The server owns connections, Rooms, durable commit, persistence and the product HTTP APIs. `GameSession` (`server/game/authoritative-session.ts`) is its rule command and query seam, and rule mutations run in the `GameCore` and action leaves it drives; connection, persistence and HTTP infrastructure never adjudicate rules outside it.

`frontend-hosting.ts` serves `/open-agricola/` and build metadata. Same-site external hosting redirects old app entries, preserves public Room/Replay parameters, and clears credential fragments; API namespaces keep their owners. Startup matches SHA, channel, and target to `GAME_BUILD_ID` and `RELEASE_CHANNEL`; legacy descriptors are stable-only. Formal Compose fixes stable. `auth-cookies.ts` uses PSL comparisons through `http-origin.ts` for host-only HttpOnly cookies without CHIPS. Tests: `auth-cookies.test.ts`, `frontend-hosting.test.ts`, `hosted-password-login.spec.ts`. See ADR 0035.


`community-qr.ts` owns the public read-only WeChat and Feishu image endpoints. It rereads the atomically replaced host file for every request with no-store caching. `operations/update-community-qr.mjs`, invoked by the owner's operations entry, validates original images and publishes them through owner SSH access; the application mounts only the persistent community directory read only. Coverage: `wechat-community.test.ts` and `wechat-community.spec.ts`.

`whats-new.ts` serves the newest host-maintained release notes from the same community directory, rereading `whats-new.json` per request and validating it with `shared/contract/whats-new.ts`. The owner's operations entry runs `scripts/update-whats-new.ts`, which applies the same parser before an atomic SSH replacement. Coverage: `whats-new.test.ts` and `whats-new.spec.ts`.


## `server/connection/`: WebSocket entry

```text
server/connection/
├── ws-server.ts      new WebSocketServer({ server, path: '/ws' })
├── room-router.ts    routes ClientCommand.type to GameSession or Lobby
└── broadcaster.ts    fans out StateUpdateEnvelope
```

- One Room owns exactly one `GameSession`. The WebSocket handler awaits `dispatch()` through the Room and connection queues, and the Room's `ready | blocked` gate sits at command entry.
- `room-router` calls `GameSession`; `payload-validation.ts` normalizes input. `room-viewer.ts` derives control from socket membership and saved ownership, with all seats for hotseat. Commands, undo and consent use that set; Replay records the actor. Envelopes grant commands only to an owned actor; presence covers owned seats. Tests: `controlled-seats.test.ts`, `hotseat-room.test.ts`.
- A rejection without `durableTransition` replies privately without a version or Replay Step. Durable rejections commit. Only the actor receives the error and any [Outcome Rehearsal offer](session.md#outcome-rehearsal). See [ADR 0015](../adr/0015-provisional-cross-player-continuation-resolution.md).

## `server/game/`: Room and GameSession

```text
server/game/
├── room.ts                    Room { id, session, players, maxPlayers, startedAt }
├── room-registry.ts           RoomRegistry
├── lobby.ts                   lobby, room list, and automatic join
├── room-persistence-checkpoint.ts  awaited waiting/seat metadata and discard lifecycle
├── authoritative-session.ts   GameSession extends GameCore; command-execution center
└── persistence/
    ├── room-persistence.ts    abstract persistence contract
    ├── postgres-adapter.ts    PostgreSQL rooms.state_json
    └── memory-adapter.ts      test injection
```

- `RoomPlayer { ws, playerIndex, name, userId? }` is a connection seat, not `PlayerState`.
- `room-spectators.ts` holds seatless subscriptions and reads online routes without admission. Spectators receive public join/disconnect events as well as empty-visible-seat snapshots and history; `room-router` rejects writes before reserving receipts. Viewing never changes presence, expiry or Replay. Disconnect, completion, termination and rematch end viewing. See [ADR 0040](../adr/0040-public-live-spectating.md), `live-spectating-network.test.ts` and `live-spectating.spec.ts`.
- Ordinary admission uses `resolveJoinPlayerIndex` for random free seats and saved-seat resume. Rematches preserve names/colors and publish new bindings before snapshots. Dispatch refreshes bindings from the Room; dev, solo and hotseat keep their assignment. Tests: `room-router.test.ts`, `draft-opening-order.spec.ts`.
- `room-access.ts` owns invitation admission and `rooms.invited_user_ids`. Lobby, Context, locate and WS enforce it; invitation IDs stay outside GameState, Replay and public summaries. `GET /api/lobby/players?prefix=` requires login, two characters, excludes self and returns at most ten eligible accounts. Admin-only `scope=beta-access` adds email-unverified accounts; both scopes exclude accounts pending deletion. Tests: `room-invitations.test.ts`, `auth-routes.test.ts`, `room-invitations.spec.ts`.
- `lobby-my-rooms.ts` projects committed lobby metadata without restoring sessions or exposing cards/account IDs. Unreadable snapshots omit derived details. Only pre WS rooms allow Team; HTTP stays ordinary. `team-room.ts` stores waiting members before host seating; execution/deletion/native identity audit cover those accounts. Multihand ownership controls all assigned seats; shared-team visibility grants no commands. Tests: `team-network.test.ts`, `lobby-my-rooms.test.ts`.
- Creation preflight authorizes the new intent independently of the connection's previous rules session. Detaching from a non-active Game Context only removes its connection seat; it never publishes through that old Room's execution stamp or lease.
- Creation adopts the new Room at its durable commit callback before detaching the previous connection. Previous-room notification failures are recorded and cannot roll back or dispose the committed session; initialization cleanup depends on the commit boundary.
- Formal solo uses authenticated `createRoom(maxPlayers: 1)` and stays absent from public discovery. `game-creation-store.ts` authorizes completed-source reuse without loading its old Room or Replay. Creation atomically commits Room, Step 0, metadata and receipt, rechecking source and Workshop admission. Unavailable explicit sources return configuration adjustments. Room restoration reloads the accepted record so recovered rematches keep it. Contracts/tests: `shared/contract/game-creation.ts`, `solo-room.test.ts`.
- `roomId` identifies one game ([ADR 0009](../adr/0009-room-id-identifies-one-game.md)). `newGame` retains options and atomically commits a fresh Session/UUID and old retirement before adopting connections. Only authoritative `gameOver` archives results; failure retains the final state for retry. Agreed endings use `terminated`; expiry, cancellation and cleanup produce no result. Scores preserve fractions ([persistence tests](../../server/game/persistence/__tests__/postgres-replay.test.ts)).
- Hosted Rooms use PostgreSQL and mandatory recording. `RoomPersistenceCheckpoint` confirms waiting state and seats. `GameContextStore` owns persisted expiry; online connections, admissions and pending saves are protected. Administrator retention defaults to three days waiting and seven days playing. Each offline cycle freezes its deadline; updates affect the next cycle. Development games never idle-expire. `RoomAuthority` unloads idle caches separately from stored games. Missing recorded data blocks recovery. See [ADR 0039](../adr/0039-runtime-room-retention-policy.md).
- Development slots `dev2`–`dev6` map to permanent game identities that survive restarts; rematch or reset assigns a fresh identity, and completed, expired or removed contexts never revive. A development account may hold several seats, and development resume needs a seat hint or a uniquely owned seat; ordinary Rooms derive the seat from authenticated ownership. A client-side `devMode` flag grants no development privilege. `room_players` stores ownership by `(room_id, player_index)`.
- Waiting-room colors remain unique across occupied and reserved seats. `GameSession.updatePlayerColors` applies them; the Room queue and checkpoint commit each change before publication. Colors lock after start.
- Ordinary Rooms wait for the final arrival to issue `confirmPlayerColor`; persisted `colorConfirmationPlayerIndex` identifies that player. Step 0 commits before gameplay. Hotseat and development Rooms start automatically. Room status is authoritative. Tests: `room-router.test.ts`, `room-invitations.spec.ts`.
- `room-queue.ts` serializes authorization, rules, asynchronous commit and publication per Room; moving a connection reserves both Room queues and the connection queue. Shutdown stops input, drains accepted work and closes the pool.
- **Distributed Rooms** ([ADR 0022](../adr/0022-distributed-room-recovery.md)): `RoomDirectory` leases and monotonic epochs bind Rooms to instances; commit and publication check owner and expected version. `/api/rooms/locate` returns `/nodes/<instanceId>/ws` for read-only ingress forwarding. HTTP dissolution authenticates before `room-http-routing.ts` forwards to the owner, which repeats admission and creator checks. `CommandStore` reserves fingerprints and commits receipts with Room transitions; retries return that receipt. `InvalidationStore` persists card / user barriers and instance tasks checked on execution and publication; completion requires acknowledgements or expired leases.
- **History and recovery** ([ADR 0021](../adr/0021-room-owned-history-branches-and-recovery-snapshots.md)): immutable history nodes and recovery records are Room-owned rows written in the Room transaction. Recovery restores the authoritative session, undo history and provisional checkpoints without decoding Replay payload. Query failures propagate unchanged for storage retry; only decoding and integrity failures of data that was read fail closed as `RoomHistoryCorruptionError`.
- **Snapshot ownership**: `serializeSessionSnapshot` captures the authoritative core once; `state` and `frame` share immutable values; `rehydrateState` copies before normalization. `RoomCommitter` owns the captured Frame and payload for diffing and retries.
- **History window**: viewer snapshots carry the latest 20 complete operation groups with stable record IDs, a visible-seat-set-bound branch ID, `projectionHash` anchors and an older-page cursor. `getHistory` / `historyPage` use active seat authorization and full viewer filtering; branch or projection changes return `history_branch_changed` / `history_projection_changed`. Reads never write a Room. HTTP, local and debug payloads stay complete.

Tests: `server/game/__tests__/`, `server/__tests__/session-recovery-data.test.ts`.

Consensual termination ([ADR 0036](../adr/0036-consensual-game-termination.md)) is a separate Room lifecycle transition. `game-end.ts` defines agreement; Room metadata checkpoints persist the pending proposal independently of rule undo. `PostgresRoomPersistence.terminate()` atomically writes termination metadata, preserves the recorded Replay, completes the command receipt and retires active recovery. It never writes a normal Game Result or changes rule-based `gameOver`. Unfinished rematches use the same archive transaction and reserve all original participants, including offline players, in the new Room.

## Durable Room Commit, Game Context, Replay and Bug Report

```text
server/game/
├── room-committer.ts          only external seam for Durable Room Commit
├── replay-codec.ts            canonical JSON, delta, gzip, and Frame Hash
├── game-context-store.ts      lifecycle resolver
├── replay-store.ts            public manifest, Segment, and Anchor read model
├── replay-viewer-build.ts     Viewer Build integrity checks
└── persistence/
    └── postgres-adapter.ts      atomic Room, Replay, and Result transaction
server/game-context-routes.ts  lifecycle resolver
server/replay-routes.ts        manifest, Segment, Anchor, and Viewer/Asset static reads
server/bug-report-routes.ts    draft, GitHub connection, submit/status, and audit
server/bug-report/
├── bug-report-store.ts        PostgreSQL draft/attempt/claim state machine
└── github-issue-client.ts     sole external GitHub App adapter
```

`RoomCommitter` is a concrete deep module and the publish seam ([ADR 0014](../adr/0014-durable-room-commit-is-the-publish-seam.md)); do not add a one-implementation interface. Its one commit operation returns:

```ts
type RoomCommitResult =
  | { kind: 'committed'; roomVersion: number; stepNo: number; frameHash: string }
  | { kind: 'unchanged' }
  | { kind: 'blocked'; error: string }
```

```text
ClientCommand
  -> room-router: validate seat and payload
  -> GameSession: in-process, synchronously produces SessionResponse
  -> RoomCommitter: serialize once and atomically write Room snapshot plus Replay Step
  -> Broadcaster: after commit, build viewer-filtered envelopes and send them
```

- `unchanged` only when both the public Frame Hash and the private session cursor are unchanged and `durableTransition` is unset; a cursor-only transition persists with a repeated Frame. Reconnect and refetch create no Step.
- Replay Steps have a Room-global monotonic `stepNo`, independent of `roomVersion`; simultaneous submissions serialize into consecutive Steps, automatic settlement belongs to the last triggering input, and rule results never depend on arrival order. Step 0 exists before the first interactive command. A terminal Frame archives per-seat score summaries.
- Replay Intent is allowlisted by an exhaustive protocol switch; never store `requestId`, tokens, site `userId` or unvalidated payloads.
- [Replay deltas](../adr/0011-bounded-authoritative-state-delta-replays.md) preserve matching log suffixes. JSON limits are 20 MiB per v1 Segment and 8 MiB per Manifest or Anchor.
- A write failure freezes the same Frame and Intent, blocks the Room and retries with backoff; clients wait and never read uncommitted state. The same idempotency key with a different hash blocks permanently and alerts.
- Each instance defaults to 30 online ordinary Rooms. `APP_ROOM_CAPACITY` (1–30) can lower the limit; an invalid value stops startup. `RoomDirectory` atomically checks OPEN connections and 30-second reservations on creation and first resume, including cached Rooms. Activation keeps its reservation until positive presence consumes it. Offline saves retain ownership without using online quota. Full Rooms may reconnect seats or replace themselves one-for-one with `newGame`. See `room-directory.test.ts`, `session-capacity.test.ts` and `ws-server.test.ts`.
- Game Context links resolve by lifecycle ([ADR 0013](../adr/0013-lifecycle-routed-game-context-access.md)): completed, expired and removed contexts and public Replay need no login; active descriptors, recovery, Bug Report, evidence and maintainer forensics enforce seat or administrator authorization. Errors use `{ ok:false, code, lifecycle?, message }`.
- Completed and terminated Replays are public for seven days after the game ends, then `replay-retention.ts` marks them `expired` and the hourly cleanup removes the payload except Bug Report evidence segments; result archives stay ([ADR 0053](../adr/0053-replays-are-retained-for-seven-days.md)). Erasure follows [ADR 0010](../adr/0010-public-replay-retention-and-erasure.md). Test: `replay-retention.test.ts`.
- Bug Reports ([ADR 0012](../adr/0012-github-issue-submission-identity-and-delivery.md)) keep PostgreSQL drafts, stable `submissionId`, attempts, atomic claims, and GitHub App/test adapters.

Tests: `server/game/__tests__/{room-committer,room-committer-private-cursor,replay-delta-shared-history}.test.ts`, `server/__tests__/{bug-report-routes,bug-report-store}.test.ts`, `e2e-tests/{replay-viewer,bug-report}.spec.ts`.

## Workshop code execution

The server never executes Workshop code ([ADR 0052](../adr/0052-workshop-code-runs-only-in-the-browser.md)). Rooms and the HTTP sandbox always run an in-process `GameSession` with the deployed cards; custom cards given to a server Session register their definitions only. `workshop-draft-validation.ts` checks a Card Source module's structure without running it, and `workshop-sandbox-contract.ts` identifies the deployed source that a validation belongs to. [`docs/CUSTOM_CARD_SANDBOX.md`](../CUSTOM_CARD_SANDBOX.md) describes the browser runtime.

Tests: `server/__tests__/{workshop-native-source,workshop-legacy-draft-migration}.test.ts`.

## HTTP endpoints

`auth-cookies.ts` owns cookie families; `auth.ts` validates session policy versions. Migration 046 retires legacy authentication. The dispatcher defaults to no-store; public resources may override it. `request-auth.ts` admits HTTP/WS requests by origin and protocol, with explicit navigation/service/ops exceptions. Tests: `{request-auth,auth-routes,postgres-auth,observability-http}.test.ts`.

HTTP owns product APIs, operations and debugging. WebSocket commands remain the game synchronization path; validation endpoints never write rule state.

- `beta-access-{routes,store}.ts` owns administrator `/api/admin/beta-access` grants. `experimental-features.ts` derives `/api/auth/me` eligibility from one fresh read. Tests: `beta-access-routes.test.ts`.
- `GET /api/health`, `/api/rooms`, `/api/game/state` and `/cards-manifest.json` expose health, discovery, snapshots and metadata.
- `game-preferences-routes.ts` owns `GET`/`PUT /api/account/game-preferences`: the signed-in user's defaults for seat settings in `user_game_preferences` (migration 052, deleted with the account). `game/game-preferences-store.ts` copies them into each seat when a Room's game or rematch starts; a running game reads only its own state ([ADR 0055](../adr/0055-same-timing-sources-resolve-by-a-seat-setting.md)). Tests: `game-preferences-routes.test.ts`, `connection/__tests__/seat-preferences.test.ts`.
- `game-setup-options.ts` maps WebSocket and `/api/game/new` setup. See [Card Edition admission](session.md#card-edition-and-the-deal) for Rooms and sandboxes.
- `oauth/{handler,store}.ts` owns provider start/callback/completion. PKCE binds account linking; a browser challenge binds registration tickets. Explicit invalid credentials never fall back to Cookie identity. Account, identity, invite and ticket consumption commit together. Callbacks use fragments, `no-store` and `no-referrer`.
- `prerelease-sessions.ts` owns principals and leases. Browser receipts commit before projection; retries refresh the same grant. Logout-all fences earlier callbacks. Scoped fences are bounded; reads preserve caller DB/time/locks. Session/Cookie publication holds a native shared row lock through send. `prerelease-access.ts` gates HTTP/commands/publication and disconnects revocations. Erasure precedes ACK; native views and key-free `scripts/prerelease/identity-audit.ts` own restore remapping.
- `prerelease-authority{,-routes}.ts` owns formal handoff, target-key exchange/status and durable events. Migrations 037/039 bind source revocation and owner generation audits; only formal administrators activate or retire generations. Browser entry uses the shared Origin/protocol policy. Tests: `{prerelease-authority,prerelease-retirement,auth-routes}.test.ts`; policy: ADR 0042.
- `PRERELEASE_CLOSED_ROUTES` (`shared/contract/prerelease-runtime.ts`) lists formal-only features pre does not offer: Issue submission and What's New. `prerelease-routes.ts` refuses them as `prerelease_readonly`; the pre client's `bindPrereleaseRequest` refuses them before any request. Tests: `prerelease-{access-routes,runtime}.test.ts`, `prerelease-session.spec.ts`.

Auth tests: `auth-routes.test.ts`, `oauth/__tests__/store.test.ts`, `e2e-tests/{oauth-onboarding,account-link,platform}.spec.ts`.

Game Context, Replay and Bug Report are versioned product APIs:

Creation configuration reads require the completed solo's original participant and always use `no-store`; public completed descriptors and the credentialless Viewer never include this private metadata.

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

v1 Replay serves JSON; new games use [packages](replay-package.md). A Segment verifies one checkpoint chain and stops at the size cap. An Anchor matches `stepNo + frameHash`. Builds share per-instance limits, stop on disconnect, and refuse with `Retry-After`. Segments and Anchors share a per-IP quota. Evidence and reports are limited per account.

Viewer HTML revalidates CSP; immutable scripts stay 'self'. Public Replay allows the configured API origin. Pre bridge builds allow blob images. `replay-routes.test.ts` and `replay-viewer-csp.spec.ts` cover both policies.

## Workshop backend

`server/workshop.ts`, `workshop-drafts.ts` and `workshop-pr/` own draft revisions, compilation, sandbox configuration and PR delivery. [Platform design](../PLATFORM_DESIGN.md) describes the product flow.

- `sandbox_settings` and `sandbox_cards` persist test setup for `POST /api/game/new-sandbox`.
- `workshop-status.ts` separates review from publication. Binding/publishing require an open, non-draft `main` PR, a fixed Draft Version and authorized exact-head approval. Mismatch or failed reconciliation becomes `stale·offline`; transient initial refresh failure preserves `in_review` for retry.
- Approved `main` merges become read-only `merged` after exact-head reconciliation; other bases become stale/offline. `live` only affects gallery display; `markBuiltInMergedCards` makes merged cards built-in at release.
- Games load only deployed cards (ADR 0052): creation rejects any `customCardIds`, and a retained configuration that still names a Workshop card needs adjustment. Workshop cards play only in the author's browser sandbox.
- Author unpublish permits existing games; administrator takedown ends affected Rooms without scoring or Replay.
- Ability source is a native Card Source module; the retired `CARD_DEF` / `CARD_IMPL` format is rejected with `legacy_card_format`. Migration 050 converted stored drafts once.
- `workshop_submissions` freezes operation/version before GitHub writes. The repository-scoped App uses expected-head CAS, reconciles uncertain PR creation and pauses generated-file conflicts. See the [GitHub App runbook](../operations/github-oauth-app-setup.md).
- Draft errors use `shared/contract/workshop.ts`; live edits return HTTP 409 `live_edit_blocked`.

Tests: `server/__tests__/{workshop-api,workshop-submissions}.test.ts`, `server/workshop-pr/__tests__/`.

## Database

- `server/db.ts` owns the asynchronous PostgreSQL connection through `pg`: transactions keep one connection across awaits, nested transactions use savepoints, and native migrations run under an advisory lock before startup. There is no SQLite or JSON runtime fallback.
- `data_imports` keeps a failed restore behind a startup barrier; `scripts/validate-backup.ts` validates a PostgreSQL / S3 restore.
- `schema.sql` and ordered migrations define product tables. Replay segments use `checkpointStepNo`; evidence payloads, quotas and webhook delivery have no parallel storage tables.
- Games completed before recording are `legacy_no_replay`: they keep their result summary but have no Replay header or Frames.

## GitHub delivery, security and deletion

Bug Report delivery follows [ADR 0012](../adr/0012-github-issue-submission-identity-and-delivery.md):

- Drafts freeze the authenticated Reporter seat and Anchor and enforce five undelivered reports per user. Public Issues contain sanitized symptoms and approved locators, never hidden state or other players' identity.
- `shared/contract/bug-report-diagnostics.ts` validates bounded client observations, rejecting unknown fields, injection and oversized histories. Delivery, discard and deletion clear symptoms and diagnostics. Tests: `bug-report-{routes,store}.test.ts`.
- `github-issue-client` fixes repository/installation IDs. Retry reconciliation requires configured-App provenance, attempt-time bounds and a unique terminal marker. Encrypted App user tokens and public-identity consent serve self-authored delivery; Hosted Issue Identity uses installation tokens. Invalid connections never switch authors.
- `bug-report/feedback-service.ts` owns assessments, inboxes, root fix summaries and deployment operations. Notification subjects isolate imports from native evidence; deletion anonymizes their public IDs through the same App. Writes lock 1673001, sorted users, then subjects. Durable intents fence historical recipients/fix versions/scope; account/root dedup preserves messages/read state. Owner-only native/owner-local proof keeps its type, separate from HTTP. `github-fix-verifier.ts` reads merged proof; raw ancestry supports late links. Current fix availability follows the latest deployment, including rollbacks; first verification remains historical. Tests: `bug-report-{feedback,feedback-routes,fix-links,release-feedback,historical-feedback,historical-deletion}.test.ts`.
- Account deletion persists `deletion_pending`, signs out sessions and edits known Issue bodies through the installation adapter, retrying until GitHub confirms the site user ID is gone.
- Maintainer evidence reads require a reason, are audited permanently, are rate-limited and reapply the current participant tombstone projection. Participant Evidence reads need no Issue secrets.
- Erasure ([ADR 0010](../adr/0010-public-replay-retention-and-erasure.md)): `server/game/replay-removal.ts` appends each batch to the independent `erasure/ledger.json` in private S3 with ETag CAS before deleting payloads; startup and restore apply it idempotently, a malformed ledger blocks restoration, and resource reads and uploads consult its permanent hash deny rules. Logs never contain tokens, Frame payloads, symptom text or raw GitHub responses.

## Deployment, rollback and observability

Deployment commands and the metric catalog live in [`HOW_TO_DEPLOY.md`](../HOW_TO_DEPLOY.md).

- PostgreSQL stores platform data and the shared resource catalog; private S3 stores `card-art/`, `replay-viewers/<viewerBuildId>/`, `replay-assets/<sha256>` and `erasure/ledger.json`. `server/storage/` owns staged uploads, references, integrity checks and cleanup claims; upload intent is durable before writing, new uploads keep a 24-hour unreferenced grace period, and only one claimant deletes an object.
- Online backup ([ADR 0040](../adr/0040-online-daily-backup-preserves-game-availability.md)) leaves game writes live. `storage/backup-coordination.ts` protects deletion; `scripts/storage-archive.ts` shares the dump/catalog snapshot; `scripts/storage-restore.ts` restores, detaches restored leases and validates. `scripts/backup-*` own deadlines, complete sets and scratch cleanup. Test: `online-storage-archive.test.ts`.
- The archive CLI's `export`, `export-online`, `ledger-export`, `ledger-merge` and `cleanup-scratch` load no rule or game code, so the trusted-policy tool image can be reused by tool content (#2024). Only `validate`, `restore` and `check-live` import `scripts/storage-restore.ts`, lazily; ledger records validate in `server/storage/replay-removal-ledger.ts`. `scripts/storage-tool-closure.ts` computes the static closure and declares its runtime file reads. Test: `storage-tool-closure.test.ts`.
- A prerelease backup hands every storage-archive step to the owner's archive adapter (`BACKUP_ARCHIVE_POLICY`, owner repository), which separates the trusted-main tool image from the installed build; the shell refuses to run without it. Candidate tools receive selected read-only inputs and private scratch; reports and seals stay owner-private. PostgreSQL temporary files never modify archive inputs. Tests: `backup-storage.test.ts`, `backup-scratch.test.ts`.
- When the responder changes in multiplayer, one Room Commit expires the old turn reminder and queues the new one. See [browser notifications](../HOW_TO_DEPLOY.md#enable-or-pause-browser-notifications).
- Durable Room Commit requires PostgreSQL, shared resources, `REPLAY_VIEWER_BUILD_ID` and `GAME_BUILD_ID`. Room creation freezes both Build IDs. The Viewer Build ID is the SHA-256 of its complete manifest; board art, card art and fonts come from the asset site pinned by `public-assets.ref`. Room creation fails when Build validation fails, and a waiting Room rejects game writes until Step 0 exists.
- Rollback is allowed only to a recorder-compatible build supporting every active Room `schemaVersion`. A missing Viewer or unwritable persistence degrades readiness. Online Room capacity rejects new admissions; retained offline saves do not reduce readiness.
- The pre lifecycle, storage guard and gateway are owner tools in the owner repository; the gateway loads the formal browser policy from `scripts/prerelease/browser-policy.ts` here, an input of the formal identity boundary. Header-pending sockets have no authority; classified streams stay revocable. See `HOW_TO_DEPLOY.md`.
- `operations/` owns the independently deployed monitoring Compose project and restricted accounts exporter. The owner's operations entry pins only operations source and preserves game container identity; game deployments manage app/Caddy only. The exporter counts existing accounts and UTC+8/day and rolling creation windows without importing game initialization or running migrations.
- `server/game/persistence/opening-facts.ts` records immutable start, first gameplay and authenticated start-account facts inside the existing fenced Room transaction. These facts survive active-room and Replay expiry; outcomes still come from `game_contexts.lifecycle`. Account deletion and content removal erase the new identity associations. Owner-installed fixed aggregate functions read scalar facts and `operations_current_openings`; the independent exporter login has only aggregate execution access, with no raw table or column reads. Its zero-argument functions use a database-controlled Unix-minute cutoff; timestamp overloads are owner-only. `operations/database-access.ts` owns this permission boundary and idempotent provisioning; production, local monitoring and real database fixtures share it. Coverage begins at the migration epoch; unknown historical first-gameplay times remain unknown. Entry tests: `opening-facts.test.ts`, `operations-openings.test.ts`, `operations-dashboard.spec.ts`.
- `server/observability/` owns bounded numeric metrics, collection, the administrator gateway and overview health, and never writes rule state. Metrics carry no Room, account, command, card, payload or exception identity, and a metrics failure cannot change a game. Command duration spans dispatch through local publication; projection, encoding and send are separate stages.
- A private Prometheus scraper discovers instances through bearer-authenticated ingress; the ingress owns global Room aggregates and online users. Grafana reads only aggregates behind `/ops/`, which checks the current site session and `ADMIN_USERS` on every request through a one-use handoff cookie.
- The browser sends sampled, rate-limited timing batches (command RTT, first snapshot, snapshot-to-layout) that the server treats as untrusted observations.


## Beta qualification and input boundaries

`experimental-features.ts` reads current `beta_access` and derives administrators from `ADMIN_USERS`. Migration `036-beta-access.sql` stores qualification independently of retained games. The helper supplies `/api/auth/me`; administrator grant controls and the formal prerelease authority read the same qualification. Tests: `beta-access-routes.test.ts`, `experimental-features.test.ts`, and the authority tests. [ADR 0042](../adr/0042-experimental-feature-availability.md) records the superseded main feature registry.

`game-setup-options.ts` rejects removed business configuration before room allocation or state replacement. Unknown removed commands fail without changing Room version or Replay. The generic client capability declaration, socket WeakMap, HTTP header and CORS support remain. Tests: `experimental-feature-transport.test.ts` and `auth-routes.test.ts`.
