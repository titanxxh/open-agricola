# 15. Mandatory continuations use nested provisional scopes and guards

- Status: Accepted
- Date: 2026-08-29

## Context

An action can be unreachable until another player responds, as when A132 Publican enables an opponent's Sow. A nested action can also hand control to another player before its mandatory parent is known to remain reachable, as when D014 Hammer Crusher builds a room, triggers D128 Building Tycoon, and then can no longer renovate. Treating every foreign confirmation as a permanent undo boundary either rejects the first case or strands the second in an unrecoverable block. A flat checkpoint cannot isolate nested failures, and a random result or newly revealed hidden information cannot be taken back once players have seen it.

A committed occupation or improvement can also start a mandatory `afterHostCommit` continuation after a Protected Observation, where ordinary undo cannot cross the observation and restoring before it would let the player reroll.

Separately, an exhaustive preflight of every flow (Issue #830) was replaced by current-step admission (Issues #834–#837), and rejected input had to be distinguished from an accepted continuation that blocks (#1257).

## Decision

**Settlement boundary.** Every public mutating `GameCore` command crosses one atomic settlement boundary with a normalized command identity and a complete command-entry checkpoint. Set-valued fields, such as `commitSelection` farm elements and animal-reorganization `choice.payload.zones`, are normalized independently of order.

**Provisional scopes.**

- An unresolved mandatory continuation opens a Provisional Continuation Scope when its pre-resolution chain first switches control to another player or produces a Protected Observation. The checkpoint of that command is the scope's rollback point.
- A committed Action Space Use can hand off during its space-level `before` chain, before the space expands ([#2227](https://github.com/titanxxh/open-agricola/issues/2227)). The Engine keeps the host ID on the first required entry through expansion, replacement, branch selection, cloning and cursor restore. A later use in the same flow waits for its own before chain to start, even when both uses target the same space. Later siblings keep their own identities. A nested helper points to its immediate host. A seat can withdraw an unconfirmed handoff by undoing to its exact checkpoint.
- Scopes follow mandatory-host ancestry: helpers of one host share a scope; a genuinely nested host creates a child. Child failure restores only the child checkpoint, child success merges into the parent, and an unguarded parent failure restores the whole subtree. Activation descendants suppress only the `before` listener that produced them.
- A mandatory `afterHostCommit` continuation and everything it returns or injects stays mandatory. If it blocks after its host choice came from an interaction published after a Protected Observation, `undoStep` returns to that choice with the cached observation, never before it ([ADR 0070](0070-undo-history-belongs-to-one-seat.md) R3, R4).
- The session must end in one of two outcomes: the host validates and provisional effects become final, or the checkpoint is restored and control returns to the host player's prior choice.

**Guards.** At every command boundary the session strictly probes active mandatory hosts with `skipBeforeTriggers=true`, without mutating state. A successful probe guards the host: later commands must keep it executable, and a command that breaks a guard is restored before publication. A scoped `isDoable` gate whose `before` already paid or unlocked must step aside in the probe; replacement alternatives run full `isDoable`. The guard ends when the host enters its core execution. A host still unreachable at the end of its pre-resolution chain restores its scope.

The waiting seat can still cook its own unassigned animals during reorganization. The server checks the current offer and the submitted batch, runs the usual Exchange activation, and rechecks the guard. The general anytime menu stays closed while guarded.

**Failure memory.** A restored command is remembered on the restored pending, so the same normalized command stays unavailable until rule-relevant state changes (compared before and after, not by a global revision). Only keys matching the current state and pending are projected to the recipient as `rejectedCommandKeys`. An exhausted optional flow declines through a nested command settlement, because `__skip__` can run further effects.

If every offered plow tile breaks a guard and the responder cannot undo, the Session can restore the handoff checkpoint when the scope has seen no Protected Observation. This prevents a forced payment following another seat's plow from trapping that seat. The private cursor records permission to restore on exhaustion only for a clean handoff and clears it on disclosure.

**Protected Observations.** Random results and newly disclosed hidden information are reported explicitly by the generic random and hidden-zone primitives, including dev commands that reveal a hand card, and are buffered in the command. They are published only when every active ancestor scope is guarded; a host completed in the same command no longer counts. A rule that needs to reveal before a later command can guard must introduce a reusable permit, never leak the observation or add a card exception. New observations also protect unstarted required steps and mandatory choices of continuation owners.

A player may reveal a card from their own hand and immediately hand off in the same command. Only the scope opened by that handoff can disregard the preceding reveal when the card was already known to the host owner who submitted the command. An existing unguarded scope, any further disclosure, a draw from a hidden deck or a random result still requires the usual protection. [Outcome Rehearsal](0059-publish-known-candidate-random-after-outcome-rehearsal.md) can authorize a known-candidate random result. Other seats supply their own answers.

**Durability.** Provisional does not mean unpublished. Every successful command still goes through Durable Room Commit; change detection compares the public Frame and the private session cursor, and commands that persist failure memory carry `durableTransition`. A durable rejection sends its error only to the submitter while peers receive an error-free snapshot, and a reason-specific log explains the restoration. A scope abort commits the restored Frame as a new Replay Step with its own log and never rewrites earlier Steps. Scopes, checkpoints, guards and failure memory live in the private session cursor, never in Replay Frames.

**Undo boundaries.** Undo history belongs to one seat ([ADR 0070](0070-undo-history-belongs-to-one-seat.md)): a foreign confirmation, or any other change of the Interaction Player, seals the history of the seat that handed over, so a player never undoes another seat's answer. Scope abort is a separate system rollback that may cross these seals, and they become permanent once the scope and every ancestor are guarded or complete. Undo history keeps the restored host frame's identity and rejects an undo that would break an established guard.

An undo entry references the scopes active when it was taken. Once a host starts, its scope stops restricting play. The private cursor keeps a single copy for as long as undo history or a reachable checkpoint still refers to it. Undoing back into the before chain restores the guard, including after a Room restart. For example, a fourth seat that funded Lessons through Dairy Crier can return to animal placement after completing Lessons. The next undo cannot remove the food that guarantees Lessons. A seat change releases unreachable scopes. Checkpoints use the existing Room recovery records ([ADR 0021](0021-room-owned-history-branches-and-recovery-snapshots.md)).

**Current-step admission and explicit undo.** Entry checks the current atomic action with its parameters, source, owner, cost modifiers and replacement alternatives; an applicable `before` that can start also permits an attempt. SEQ checks its next step, OR/XOR its branch entries; vetoes and placement, phase and ownership restrictions stay binding. No query drives a cloned engine through future choices. Accepted roots and continuations keep required descendants mandatory; a failure exposes `engine-blocked` and keeps earlier effects until `undoStep` or `undoAction`. Before its body, an unavailable mandatory host offers a Continue window only when the legal anytime list is non-empty; Continue rechecks strictly without replaying `before`. Payment, fence geometry and supply remain atomic checks.

**A failed command changes nothing.** Rejected external input (pending-input validation, retryable `resolveChoice` rejection) and every other `ok:false` response without `durableTransition` restore the complete command checkpoint, including undo history, action-start metadata, engine cursor, private response buffers and interaction, return the original `allowedCommands`, and create no undo entry, so nothing is persisted or broadcast. This covers an answer, including a selected OR/XOR branch, that fails within the command that gave it (#2203). A failure after a Protected Observation is a durable rejection with failure memory, so the restore neither leaks nor rerolls it. Accepted blocking is the `ok:true` outcome in which an accepted answer leaves a later mandatory step impossible.

This is Engine / Session semantics with no card or action ID special cases. Cards return ordinary flows; the Session owns checkpoints and observation buffering, and the Engine supplies host ancestry and strict probes.

## Consequences

- Cross-player assistance and nested mandatory hosts recover without stranding a player, and revealed information is never taken back.
- Every command pays for a checkpoint and a probe of active hosts.
- Players see explicit restoration logs instead of a dedicated scope UI.

## Alternatives considered

- A single flat checkpoint: cannot isolate nested failures.
- Publishing observations and restoring later: leaks player knowledge.
- Preparing and reserving every flow before execution, or pre-disabling host choices: needs an exact execution witness, dry-run semantics and protocol changes for every action.
- Changing payment order: alters card semantics.
- Exhaustive preflight with completion scopes: replaced by current-step admission and explicit undo.
