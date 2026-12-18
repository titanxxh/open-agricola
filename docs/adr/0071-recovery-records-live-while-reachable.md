# 71. Room recovery records live only while a snapshot reaches them

- Status: Accepted
- Date: 2026-12-18
- Amends: [ADR 0021](0021-room-owned-history-branches-and-recovery-snapshots.md)

## Context

Issue #2305. ADR 0021 stores undo entries and command checkpoints as Room recovery records. Each is written once and referenced by id from the Room snapshot, and nothing removed one before its Room was deleted. Since ADR 0070 seals the undo history at every seat change, almost all of them become unreachable within a few commands. A read-only measurement of 77 production games on 2026-12-17 found 3 of 858 recovery records (39 KB of 12.08 MB) still referenced; the largest game held 201 records (3.46 MB) and referenced none. A cold load read every record of the Room, and migration 55 left the undo records it emptied in place.

Unreachable undo records were the only stored copy of the private engine cursor at past prompts, and production investigations used them. The owner decided on 2026-12-18 not to keep them for that purpose.

## Decision

- **Reachable set.** A Room snapshot reaches the undo records in its `undoHistory`, the checkpoints in its three scope lists, and the undo records each of those checkpoints lists. `RoomHistoryStore.prepare` returns this set with the snapshot it packs. For a checkpoint written by an earlier commit, the store takes the nested undo ids it remembered when it wrote or restored that checkpoint, so they match the stored body.
- **Reclaim at commit.** A Replay commit that keeps its Room deletes, in the same transaction and after the Room row and new records are written, the Room's recovery records outside the reachable set. The same statement counts the reachable records present, and a shortfall aborts the transaction. A commit that ends the game leaves the records to the Room deletion cascade. `save()` does not reclaim; the next Replay commit does.
- **Known records.** After a committed Replay commit, the store's set of recovery records known to be stored is exactly the reachable set. Every other outcome (idempotent, conflict, error) clears it, so the frozen retry writes every reachable record again under `ON CONFLICT DO NOTHING`. A record that disappeared from storage is written again instead of leaving a dangling reference, and an entry or checkpoint that becomes reachable again is written again. `save()` adds records only when its transaction wrote them, and a restore replaces the set with the records it decoded. History nodes keep their append-only known set.
- **Restore reads references.** `restore()` reads the undo and checkpoint records the snapshot references, then the undo records those checkpoints list, by id. A missing or corrupt record is still a corruption error.
- **Web Push reads the stored state.** The draft push check takes phase, draft and players from the Room body. It no longer restores the Room's history and recovery records outside the Room queue.
- **Migration 56** deletes, once and with the Room rows locked, the recovery records no Room snapshot reaches. It decodes each Room as a restore would and keeps every record of a Room that does not decode: an unreadable or unversioned body, or a missing or corrupt referenced record. A broken Room keeps its evidence.
- **History nodes stay append-only** until the Room is deleted (#2305 question 3). Abandoned branches totaled 0.19 MB across the 77 games, and one missing history root makes a Room unrecoverable.

## Consequences

- A Room's recovery records are bounded by its current undo history and open scopes instead of growing with the game. A cold load through `restore()` reads only the records it decodes; the batch restore used without a Room directory, in development and tests, still reads every row of a Room.
- A reader outside the Room owner must read `rooms.state_json` and the Room's recovery records in one database snapshot. With separate reads, a commit in between can delete records the earlier body references.
- Undone branches and abandoned prompts are not stored past the next commit. Investigating an undone step relies on the Replay Frames, which record every committed step, including undone ones, without the private engine cursor.
- PostgreSQL reuses the freed table space and returns it only after `VACUUM FULL`; backups shrink at once.
- A rollback to the previous release needs no reverse migration. That release also decodes only referenced records, and it stops reclaiming; the first commit of each Room after upgrading again deletes what it left unreachable.

## Alternatives considered

- **Keep unreachable records for investigations** with a documented bound: rejected by the owner.
- **A periodic sweep:** needs the same reachability, must lock each Room against its commits, cannot update the owner process's known set, and would change rows across a restart, where end-to-end tests compare them.
- **Content-addressed records:** deduplicate equal entries but keep unreachable ones.
- **Only reading referenced records on restore:** fixes the cold load but not the storage growth.
