# 64. Server game and Replay decisions moved out of code comments

- Status: Accepted
- Date: 2026-12-06
- Builds on: [ADR 0061](0061-source-code-carries-no-comments.md)

## Context

These decisions lived in code comments in `server/`, `shared/` and `scripts/` until ADR 0061 banned comments. This record keeps the ones a maintainer would likely undo without a note. The code is the source of truth for behaviour; this ADR is the source for the reasons. Decisions already stated in another ADR or in `docs/architecture/` are not repeated.

## Decision

### Room creation, join and rematch

- **A hotseat connection gets the unredacted debug projection.** It holds every seat, so per-seat redaction would mask the hands, `private-prompt` placeholders and `cardAvailability` it needs to play the other seats. A dev room keeps per-seat redaction but shows the full round-card order that the `devMode` board preview relies on ([ADR 0020](0020-game-seed-is-server-private-and-unguessable.md)). `server/connection/broadcaster.ts::projectionModeFor`.
- **A hotseat room starts at creation, and `roomCreated` is sent only after the first deal succeeds.** Once the client sees `roomCreated` it stops listening for creation errors, so an early confirmation would strand a room that then fails to initialize in the waiting state. `server/connection/room-router.ts::handleCreateRoom`.
- **A failed or timed-out first `getState` of an executable community card discards the room with an error.** Starting anyway would leave the client in a ready game backed by a failed session, with the error never shown. `server/connection/room-router.ts::handleCreateRoom`.
- **Only the creator can rejoin a hotseat game.** It belongs to one device. An anonymous hotseat room has no owner to compare against, so it stays as open as any anonymous room instead of becoming unreachable. `server/connection/room-router.ts::handleJoinRoom`.
- **A rematch repeats the accepted choices, Card Edition and Classic Decks included, and counts as a new creation.** Classic admission therefore applies to it exactly as for `createRoom`. `server/connection/room-router.ts::rematchInitialStateOptions`.
- **A rematch swaps the Room identity with `Object.assign` only after the replacement and the retirement have committed together.** Connections retain the Room object, so changing it earlier would expose a half-switched Room. `server/connection/room-router.ts::handleRematch`.
- **Outcome rehearsal forks answer only to the connection that created them, even if another socket takes the seat.** The real transition records the retried submission with its normal replay intent ([ADR 0059](0059-publish-known-candidate-random-after-outcome-rehearsal.md)). `server/connection/room-router.ts::rehearsalOwners`.
- **Disconnect handling is queued behind work the connection already accepted**, so it cannot overtake an in-flight command. `server/connection/room-router.ts::finishConnection`.
- **Invalidation releases paused-command waiters before it enters the Room queue and acknowledges only after all work has drained.** Otherwise a waiter would block the queue the invalidation is waiting on. `server/connection/ws-server.ts::invalidateRooms`.
- **Participant names are presentation data layered on read.** Reconnecting must not rewrite a saved Frame. `server/connection/history-presentation.ts::withRoomParticipantNames`.
- **The Admin kill switch ([#641](https://github.com/titanxxh/open-agricola/issues/641)) ends every running game that embeds the taken-down card, dev rooms included**, because the point is that the card's code stops executing. `server/game/lobby.ts::endRoomsUsingCard`.
- **The lobby lists a Room from public fields only.** It reads only public configuration and turn fields through PostgreSQL JSON operators; recovery always decodes the complete body, never this query projection. `server/game/persistence/room-history-store.ts::store`.

### Commands, receipts and fencing

- **`assertCommandInput` runs only after the lookup of a previously completed command receipt.** A retried command then returns its receipt instead of failing as stale input. `server/game/command-input.ts::assertCommandInput`.
- **`CommandStore.complete` runs inside the same transaction that writes the Room, Replay or lifecycle metadata**, so the receipt and the state commit atomically. `server/game/command-store.ts::complete`.
- **`assertOwner` runs inside the transaction of the authoritative write or publication.** Fencing is only atomic with the write when they share it. `server/game/room-directory.ts::assertOwner`.
- **After completion the active recovery row is gone.** Only lifecycle retirement may use the final Step's version; ordinary writes still require a live row. `server/game/room-directory.ts::assertOwner`.
- **The ownership epoch exists only for placement and fencing and never enters Room state or undo data**, so rewinding cannot restore a stale epoch. Admission and publication compare the shared generation instead. `server/game/room-directory.ts::RoomDirectory`, `server/game/execution-access.ts::ExecutionAccess`.
- **A heartbeat survives a dropped connection whose commit may have succeeded.** Only the attempt holding the current lease advances it, and a retry may adopt a newer lease from an earlier commit whose reply never arrived. `server/game/room-directory.ts::heartbeat`.
- **The global shared advisory lock covers only short admission, write and publication checks.** Rule execution and retry waits never hold a database transaction. `server/game/execution-access.ts::assert`.
- **A pending command can still reach any instance to read its completed receipt after the final game transition retired the active context.** `server/game/room-discovery.ts::discoverRoom`.
- **Spectating needs a signed-in viewer.** Anonymous development actors keep rejoining their seats through a claimed route, as before spectating existed. `server/game/room-discovery.ts::discoverRoom`.
- **When publication fails after a durable commit, adoption callbacks are never replayed, and the sockets are closed with 1012 to release the command queue.** Reconnect recovers the committed receipt and snapshot without executing the command twice. `server/game/room-committer.ts::publishRecovered`.
- **A development room slot is chosen under the placement lock and never recycles Game Context IDs.** A rematch moves its slot in the same transaction that retires the Room. `server/game/development-room-slots.ts::selectDevelopmentRoom`, `::replaceDevelopmentRoom`.

### Room storage

- **A first Step is version zero whether it follows durable waiting metadata or creates a rematch directly.** Later Steps need the exact head version. `server/game/persistence/postgres-adapter.ts::commit`.
- **Startup cleanup keeps waiting rooms and any evidence of recording.** It discards only active games proven unrecorded. `server/game/persistence/postgres-adapter.ts::discardUnrecordedActiveRooms`.
- **A corrupt Room stays in storage for diagnosis, and only that Room becomes unavailable on restore.** `server/game/persistence/postgres-adapter.ts::listRestorable`.
- **Storage failures reach the committer unchanged so it can retry; only decoding and integrity validation signal corrupt Room data.** Single and batched reads share that boundary after their queries succeed. `server/game/persistence/room-history-store.ts::restore`, `::restoreRecords`.
- **Raw JSON Room bodies stay readable beside the compression envelope**, so rooms stored before compression keep loading. `server/game/persistence/room-body-codec.ts::parseRoomBody`.
- **Restore checks the Room history envelope and leaves the game body to the Session.** Before any history is read it verifies the version, the history references, the Frame delta, the Frame hash, the undo and checkpoint references and the recovery bodies' states. The `GameState`, cursor and recovery fields inside are then rebuilt by Session rehydration and normalization, which already own that schema and its upgrades; duplicating it here would add a second validator that must change with every state field (#2165). `server/game/persistence/room-history-store.ts::decodeRecords`.
- **Only successful outer Room transactions admit records into the write cache**, so a rolled-back transaction never leaves a record that was not stored. `server/game/persistence/room-history-store.ts::RoomHistoryStore`.

### Canonical encoding and history capture

- **The pre-#941 canonical encoder in the test is the byte oracle for persisted Frame hashes** and stays independent of the optimized encoder, including its behaviour on non-JSON input. `server/game/__tests__/replay-codec-compatibility.test.ts::previousCanonical`.
- **Private-cursor capture keeps array holes, and comparison treats a single hole as length zero.** The existing canonical encoder distinguishes a hole from `null` and encodes a single hole as `[]`; comparison must agree with it. `server/game/private-cursor-comparison.ts::capturePrivateCursor`, `::privateCursorEquals`.
- **Canonical encodings are cached per history record, not per growing array.** Retained memory then scales with live record content instead of duplicating every historical array prefix. `server/game/replay-codec.ts::canonicalHistoryRecords`.
- **Log deltas assume the newest entries are at the front and undo removes that prefix.** The whole suffix is compared because older frames need not share references. `server/game/replay-codec.ts::createReplayDelta`.
- **`inPlace` transfers ownership of the frame and operation values to `applyReplayDelta`.** Only single-pass sequential readers that discard the previous frame, such as storage validation, may use it. `server/game/replay-codec.ts::ReplayDeltaApplication`.
- **Only deeply frozen JSON data joins the immutable captured-record set.** Restoration normally supplies JSON-parsed data; externally supplied shallow-frozen objects and accessors stay outside the boundary. `shared/session/history-streams.ts::captureHistoryStreams`.
- **Capturing state preserves key order**, because failed-command snapshots are compared as JSON strings. `shared/session/history-streams.ts::captureStateWithHistory`.
- **History window hashes cover only the already-filtered public projection**, never hidden hands, counts or raw event values, so a hash leaks nothing private. Ordinary appends keep earlier prefix hashes stable, and names are normalized because their client projection already updates cached logs. `shared/session/history-window.ts::historyWindowHashes`.

### Replay package jobs, removal and serving

- **Missing-package queueing handles one game context at a time.** The lock makes a concurrent removal or expiry visible before the job is written, and holding several could deadlock with them. `server/game/replay-package/job-store.ts::queueMissingReplayPackages`.
- **Abort is wired with a per-call listener, not `Promise.race`.** One long-lived race promise would retain every row of the job in memory. `server/game/replay-package/package-generator.ts::generateReplayPackage`.
- **Package reads take the access check and the content from one statement and never touch the archive**, so removal or retention cannot race with serving. `server/game/replay-package/package-store.ts::ReplayPackageStore`.
- **After a backup restore every package job starts over.** Backups keep jobs but not packages, so a restored `ready` job has nothing to serve and a `running` one lost its process. Jobs whose Replay is no longer public are dropped. `server/game/replay-package/restore.ts::requeueReplayPackagesAfterRestore`.
- **Removal appends the ledger and persists the catalog barrier before any cleanup.** Public resource reads already consult the independent ledger, so no database reference can publish the content in the meantime. `server/game/replay-removal.ts::appendLedger`.
- **Removability accepts `replay_status` expired.** An archive past retention ([ADR 0053](0053-replays-are-retained-for-seven-days.md)) may have no header, but its result record and any evidence segment still accept whole-record removal. `server/game/replay-removal.ts::removalTargets`.
- **Expensive Replay reads (manifest, Segment, Anchor) pass a per-instance gate.** They are CPU-bound on the shared event loop, so a few run at a time, a short FIFO queue absorbs bursts, and the rest are refused immediately instead of piling onto the database pool ([#2110](https://github.com/titanxxh/open-agricola/issues/2110)). `server/replay-routes.ts::ReplayBuildGate`.
- **The shared removal barrier is checked even for conditional requests**, so a removed asset cannot be revalidated with `If-None-Match`. `server/replay-routes.ts::sendReplayAsset`.
- **Removal ledger records and validation stay pure data**, so backup export and ledger commands can read them without loading the game server ([#2024](https://github.com/titanxxh/open-agricola/issues/2024)). `server/storage/replay-removal-ledger.ts` + module.
- **Prepared asset references persist under the room preparation**, so they survive process exit and frozen-commit retries. The initial Replay commit converts them into permanent references atomically. `server/storage/replay-resources.ts::prepareAssets`.

### Replay package format and frozen Viewers

- **The package decoder keeps the first and current Frame, sharing unchanged parts, plus the patches.** Returned Frames are shared, so callers must not mutate them, and they still hold seat placeholders that `createReplayNameResolver` resolves. `shared/replay-package/decoder.ts::ReplayPackageSegmentDecoder`.
- **A Step's `frameHash` is the archive's hash of the original Frame, not of the name-free Frame the package serves.** Integrity checks must use the original. `shared/replay-package/format.ts::ReplayPackageStep`.
- **The stored index holds only the stored part of the manifest.** Names, custom cards and build ids come from their own records at serve time, and every step from `firstStepNo` to `lastStepNo` lies in exactly one segment or one unavailable range. `shared/replay-package/format.ts::ReplayPackageIndex`.
- **Seats that shared one name at recording time resolve as in the v1 Replay:** their common current name, otherwise a neutral one. `shared/replay-package/names.ts::createReplayNameResolver`.
- **Replay responses for v1 carry filled infobox text, not parts**, because Viewer Builds of v1 Replays read only plain text. `shared/projections/card-infobox.ts::fillEventInfoboxText`.
- **Log keys and occurrence ids of mapped rows stay stable.** Frozen Replay Viewers match a stored log row to its event by log key and occurrence. `shared/events/log-mapper.ts::mapCardActivationLog`.
- **`legacyReplay` drafts are projected back to the legacy progress fields.** Retained games keep their original Viewer, whose draft table reads those fields. `shared/draft/legacy-draft.ts::draftForLegacyReplay`.
- **The player summary's Guests entry is optional and defaults to zero pending.** Frames saved before Guests existed, and players without one, carry no entry. `client/components/board/FarmBoard.tsx::FarmBoard`.
- **`languageList` is embedded only for the main site.** Its build fixes the pinned list, while a Replay Viewer package reads the list published inside its own package at runtime and never carries one. `scripts/browser-data.ts::loadBrowserDataDefines`.

### HTTP sandbox

- **`setSession` installs a prepared `GameSession` as the anonymous HTTP session.** Only tests call it, to inject sessions that `/api/game/load` cannot express, such as a stubbed `getState`. It writes no rule; play still goes through the routes. `server/game-router.ts::setSession`.

### Rules events

- **A birth records only the newborns housed by the reorganization that settles it.** The committed birth event is rewritten in place, keeping its history identity, and its log rows are regenerated so live logs, recovery and Replay agree. `shared/actions/effects/reorganize.ts::recordHousedNewborns`.

## Consequences

- Deleting these comments loses no recorded reason: each bullet names the file and symbol it came from.
- Changing one of these behaviours means updating this ADR in the same change. Several bullets guard retained-game and frozen-Viewer compatibility, so a change there also follows [the retained-game compatibility rules](../HOW_TO_DEPLOY.md#compatibility-of-retained-games).
- Pointers name symbols, not line numbers, so they survive edits; a renamed symbol is updated here with the rename.
