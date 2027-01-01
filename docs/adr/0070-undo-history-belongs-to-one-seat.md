# 70. Undo history belongs to one seat

- Status: Accepted
- Date: 2026-12-11
- Amends: [ADR 0015](0015-provisional-cross-player-continuation-resolution.md) (Undo boundaries), [ADR 0062](0062-rules-engine-decisions-from-code-comments.md) (Session, handoff and undo)

## Context

A player may undo only their own answers, and never across information they have seen. Until this change the Session enforced both with boundaries written by hand wherever control moved: `appendHistoryWithUndoBoundary` at `confirm-player-switch`, at a stage hand-off and before an animal reorganization for another seat's farm; `sealHandOff` after the post-reap window, feeding and heating; the `handBackFromStageDispatch` hook; a boundary push at the round card reveal and at round end; `undoBoundary` and `postObservation` fields on history entries, read by `isRestorableUndoBoundary` and `latestUndoBoundaryIndex`. Every new path that moved control between seats had to remember its own boundary, and a path that forgot let one seat undo another seat's answer: a `D159_ReedSeller` seller could undo a buyer's answer once the prompt came back (#2198).

PR 1 of #2198 made `GameCore.undoTarget` the only undo judgment; PR 2 made the Session the only writer of `state.pendingUndoBoundary`. This record replaces the hand-written boundaries with one rule.

## Decision

- **R1 Seat.** `pushHistory` records `seat` on every history entry: the seat the Session waits on when the entry is pushed. That is the Interaction Player, or `state.currentPlayerIndex` when nothing is pending; the room router admits commands from the same seat (`interactionRecipientPlayerId`). It is not the lobby's Waiting Seat, which reads the frame owner. A turn-offer entry belongs to the offered seat. Under R4 an entry pushed onto existing history takes the top entry's seat instead, so a blocked prompt's history stays one seat's; a retained top entry without `seat` passes the missing seat on until the next seal. The command issuer is never used.
- **R2 Seals come only from the Session.** Sealing clears the history and the action start.
  - Time boundaries seal: work start, confirm-next-player, round end, the round card reveal and a rehearsed draw. Each keeps its previous effect on `pendingUndoBoundary`: confirm-next-player, round end and the reveal clear it, a rehearsed draw sets it.
  - After every authoritative command, the Session seals when the top entry's seat differs from the undo seat: the seat it waits on, or the top entry's seat under R4.
  - `pushHistory` seals before pushing an entry whose seat differs from the top entry's seat.
  - `undoTarget` refuses when the top entry belongs to another seat, so a response built before the command's final seal already offers no undo.
- **R3 Disclosure is flag-only.** While `pendingUndoBoundary` is set, `undoTarget` refuses with `cannot undo past boundary`. The next `pushHistory` seals, pushes an entry whose snapshot still carries the flag, and clears the flag. Restoring that entry re-arms the flag, so step undo reaches at most the first prompt after the disclosure.
- **R4 Blocked prompts.** While the pending interaction is `engine-blocked` or a before-action anytime window for an unsatisfied host (`isBlockedHostPending`), the undo seat is the top entry's seat, new entries take that seat (R1) and the post-command seal does not apply. The player whose action blocked can step back although the prompt is addressed to another seat; the router still admits the command from the waiting seat. A command that both sets the flag and ends blocked still strands, because the flag is checked first.
  - A host that has already met its obligation may still offer a payment window. The engine marks this window with `alreadySatisfied` in the pending envelope. It follows R2 on handoff. Once the responder confirms, the owner can undo their own exchange and cannot undo the responder’s answer. Older windows without this marker retain R4.
- **R5 One judgment.** Game over refuses. The text `cannot undo past boundary` appears only while the flag is set; every other refusal is `no history to undo` or `no action snapshot`.
- **Deleted:** `appendHistoryWithUndoBoundary`, `appendAnytimeHistory`, `clearHistory`, `setActionStartIndex`, `sealHandOff`, `handBackFromStageDispatch`, `isRestorableUndoBoundary`, `latestUndoBoundaryIndex`, the `undoBoundary` and `postObservation` entry fields, the `pushHistory` boundary parameters, the reorganization frame field `undoBoundaryOnResolve` and the stage dispatch `passedOn` record. `confirm-player-switch` now pushes a plain entry.
- **Unchanged:** provisional scopes and every `openProvisionalScopesForRisk` call, and Outcome Rehearsal.

## Consequences

- The first ordinary answer after a disclosure can be undone back to the prompt the disclosure left, with the flag re-armed and nothing redrawn.
- A `D159_ReedSeller` seller can no longer undo a buyer's answer after control came back.
- A seat that answers an animal reorganization for another seat's farm, and is still the waiting seat, can undo its own answer.
- An extra-turn offer issued inside another seat's harvest hand-off can be undone back to the offer by the offered seat.
- When automatic resolution hands control straight back to the last responder, that responder can undo its own answer.
- Refusals at hand-offs and seat changes now read `no history to undo` or `no action snapshot`; only disclosures keep `cannot undo past boundary`.
- `B003_Moonshine` with a blocked `B149_OpenAirFarmer` play offers only `undoStep`. It returns to the revealed choice with the flag re-armed and without failure memory, so `play` is not greyed out and can block again. `pass` reports a new observation to the next seat and stays sealed.
- A stored reorganization frame carrying `undoBoundaryOnResolve` rebuilds without it. Retained undo history has no `seat`, and no legacy code reads it. Migration 55 clears it once, except in a room waiting on `engine-blocked` or the before-action anytime window, judged by the same `isBlockedHostPending` as R4: there undo can be the only way out, and R4 keeps the kept entries reachable. Elsewhere the migration is storage hygiene: the Session already refuses entries without `seat`, and the first command after a restore seals them, through the `pushHistory` guard when that command pushes an entry and through the post-command seal otherwise. Browser sandbox saves are not migrated and follow the same rule ([Compatibility of retained games](../HOW_TO_DEPLOY.md#compatibility-of-retained-games)).

## Alternatives considered

- **Keep boundary entries and add the missing sites.** Every future hand-off would need its own boundary, which is how the leaks in #2198 arose.
- **Seal at the end of every disclosing command.** It would close undo to the first prompt after a disclosure as R3 does, through a second seal site. When this was decided it would also have removed the trigger of the ADR 0015 fallback scope, deleted since.
- **Take the seat from the command issuer.** The issuer of a confirmation or an anytime action is not always the seat the history serves; the router's waiting seat is.

## Fallback scope deleted (2026-12-11)

PR 4 of #2198 deleted the [ADR 0015](0015-provisional-cross-player-continuation-resolution.md) fallback scope: `openPostHostFallbackScope`, the scope field `fallbackCommand` and the scope branch of `undoTarget`. Under R3 and R4 it was a second path to the exit `undoStep` already reaches, so a choice that blocks right after a disclosure now offers only `undoStep`, and the blocked option is not remembered as failed. A stored scope that still carries `fallbackCommand` restores as an ordinary unguarded scope; its prompt allows only `undoStep`, which drops it, so migration 55 leaves it alone.

A save migration 55 never reaches keeps its seatless history and its `actionStartIndex`: a browser sandbox save, or a room the previous release writes after a rollback. At such a save's blocked prompt R4 takes the seatless top entry as the undo seat's own, so `undoAction` returns to the stored action start, before the disclosure. This is accepted under the one-time migration rule; no runtime branch reads the old format.
