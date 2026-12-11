# Fallback scope room fixtures

`fallback-scope-room.json.gz` contains two stored rooms written by the Session that still opened the [ADR 0015](../../../docs/adr/0015-provisional-cross-player-continuation-resolution.md) `undoAction` fallback scope. The producer is commit `5b918a20d9bb4f45f33521fce7f6da05f092fcb1`; the fixture records the blob id of its `shared/session/session-core.ts`, the only source PR 4 of #2198 changed.

Each room is a row set produced by `RoomHistoryStore.prepare` and `write` from a snapshot reached through public `GameSession` commands: `stateJson` for `rooms.state_json`, plus the `room_history_nodes` and `room_recovery_nodes` rows. Both rest on an `engine-blocked` prompt for seat 0 with one unguarded scope carrying `fallbackCommand: 'undoAction'`. The fixture also records the producer's admission at the choice before the block and at the block.

| Case | Setup | Stops at |
| --- | --- | --- |
| `moonshine` | seed 42, four players, `B003_Moonshine` from Meeting Place, three stables already used | the blocked `B149_OpenAirFarmer` play after the revealed choice |
| `paper-knife` | seed 1, four players, `A003_PaperKnife` from Meeting Place over `B149_OpenAirFarmer`, `A116_WoodCutter`, `A117_WoodCarrier`, three stables already used | the blocked play of the revealed `B149_OpenAirFarmer` |

To regenerate, import `scripts/fixtures/generate-fallback-scope-room.ts` from a Vitest config whose load hook serves `git show <producer>:shared/session/session-core.ts`, and pass the output path in `FALLBACK_SCOPE_FIXTURE`. Run `pnpm run build:cards-manifest` first. The generator refuses to write unless each room rests with exactly one fallback scope and a seated history entry.

`server/__tests__/undo-history-migration.test.ts` stores each room in PostgreSQL, restores it with and without migration 55, leaves the block through `undoStep`, declines, saves, restores and confirms the next player. Since #2217 `B149_OpenAirFarmer` cannot be played without its stables, wood and pasture, so these blocks no longer arise in new games. After `undoStep` the `moonshine` room shows "play" disabled. The `paper-knife` room keeps its stored optional prompt: accepting it blocks again, because the occupation action no longer offers `B149_OpenAirFarmer`.
