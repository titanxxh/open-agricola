# Legacy undo history fixtures

`legacy-undo-history.json.gz` contains stored rooms and one browser sandbox save written by the undo code that predates seat-owned history (#2198, ADR 0070). The producer is commit `de7050a99f65ae3623b0abf6b275b4e8ba6401e7`; the fixture records the blob ids of its `shared/session/session-core.ts`, `shared/session/phases/round.ts`, `shared/session/stage-dispatch.ts` and `shared/engine/engine-stack.ts`.

Every room is a row set produced by `RoomHistoryStore.prepare` and `write` from a snapshot reached through public `GameSession` commands: `stateJson` for `rooms.state_json`, plus the `room_history_nodes` and `room_recovery_nodes` rows. No history entry, pending node or recovery row was inserted by hand.

| Case | Setup | Stops at |
| --- | --- | --- |
| `mid-action` | seed 42, two players, `C146_WorkshopAssistant` | seat 1 choice after seat 0 accepted the card offer |
| `feeding-queue` | seed 5401, three players, round 4 | seat 1 feeding after seat 0 confirmed |
| `post-disclosure` | seed 42, `B003_Moonshine` from Meeting Place | exchange menu opened after the disclosure |
| `engine-blocked` | seed 2201, three players, `B138_ForestGuardian` | engine-blocked forest payment |
| `before-action-window` | seed 2201, three players, `B138_ForestGuardian`; the payer holds only `CFL034_FranciscanMonk` and cannot pay | before-action anytime window of the forest payment |
| `turn-offer` | seed 9201, `A092_AdoptiveParents` | the newborn turn offer for seat 0 |
| `provisional-scope` | seed 563, `D014_HammerCrusher` and `D128_BuildingTycoon` | seat 1 choice with one checkpoint row |
| `reorganize` | seed 77, Sheep Market with three sheep | animal reorganization frame |

The `sandbox` case is a `LocalSandboxCore` save (seed 42, two players) waiting on the Lessons occupation choice.

To regenerate in a detached checkout of the producer, copy both `generate-legacy-undo-history.ts` and `capture-room-history.ts` into its `scripts/fixtures/` directory. Run `pnpm run build:cards-manifest`, set `LEGACY_UNDO_HISTORY_FIXTURE` to the output path, and import the generator from a temporary Vitest test so Vite resolves the sandbox's `import.meta.glob`.

Alternatively, use a Vitest load hook to serve `git show <producer>:<path>` for the four session sources and the producer's `server/__tests__/_helpers/session-fixtures.ts` and `session-assertions.ts`. The generator checks that every captured history entry has a boolean `undoBoundary` and no `seat`. It also verifies that all history and recovery node IDs match the snapshot.

`server/__tests__/undo-history-migration.test.ts` stores the rooms in PostgreSQL, runs migration 55, checks the stored cursor, then restores, undoes where allowed, plays the next real command and restores again. One case stores a room after migration 55 already ran, as an older release would after a rollback, and checks that its first command seals the old entries. `client/local-sandbox/__tests__/local-core.test.ts` restores the sandbox save without migration.
