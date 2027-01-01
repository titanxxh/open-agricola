# 15. Mandatory continuations use nested provisional scopes and guards

- Status: Accepted
- Date: 2026-08-29

## Context

An action can be unreachable until another player responds, as when A132 Publican enables an opponent's Sow. A nested action can also hand control to another player before its mandatory parent is known to remain reachable, as when D014 Hammer Crusher builds a room, triggers D128 Building Tycoon, and then can no longer renovate. Treating every foreign confirmation as a permanent undo boundary either rejects the first case or strands the second in an unrecoverable block. A flat checkpoint cannot isolate nested failures, and a random result or newly revealed hidden information cannot be taken back once players have seen it.

A committed occupation or improvement can also start a mandatory `afterHostCommit` continuation after a Protected Observation, where ordinary undo cannot cross the observation and restoring before it would let the player reroll.

Separately, an exhaustive preflight of every flow (Issue #830) was replaced by current-step admission (Issues #834–#837), and rejected input had to be distinguished from an accepted continuation that blocks (#1257).

## Decision

### One obligation, three settlement rules

| Situation | What the Session does |
|---|---|
| The same seat can still undo and has seen no new information | Keep the accepted effects. If a later mandatory step blocks, offer explicit undo. |
| Another seat responds before the host starts | Persist a provisional scope. If the unguarded host fails, restore its owner's choice. A normal undo never retracts another seat's answer. |
| A command would publish information that cannot be taken back | Require every relevant host to be strictly executable or complete. For Known-Candidate Random, [ADR 0059](0059-publish-known-candidate-random-after-outcome-rehearsal.md) also permits publication after every candidate passes a private rehearsal. A branch requiring another seat's answer fails. |

The information rule applies across seats. Recovery must return control to a player who can change the outcome. Restoring a compulsory response that leads to the same block leaves the obligation unresolved.

**Settlement boundary.** Every public mutating `GameCore` command crosses one atomic settlement boundary with a normalized command identity and a complete command-entry checkpoint. Set-valued fields, such as `commitSelection` farm elements and animal-reorganization `choice.payload.zones`, are normalized independently of order.

### Host identity and handoffs

The Engine reports both the stable `hostId` of each mandatory continuation and the current execution `nodeId`. Expansion, replacement and OR/XOR selection transfer the obligation to the first required entry, including for a standalone choice. Optional prefixes do not discharge it. A flow with no required entry has no outstanding host after expansion. Other required steps have their own identities. After one OR branch resolves, the player can choose Done. The open menu carries no further obligation. Choosing another branch commits that branch under its own identity. Cloning, undo and cursor restoration preserve this relation. A retained node without an inherited identity uses its own ID.

**Provisional scopes.**

- A mandatory continuation opens a Provisional Continuation Scope when its pre-resolution chain first switches control or produces a Protected Observation. Keep that first checkpoint through all helper responses. There is no local retry after those responses.
- Ordinary placement, extra placement, a moved person and a linked space bind the same kind of space-level `before` listeners ([#2227](https://github.com/titanxxh/open-agricola/issues/2227)). A handoff admits only uses whose listeners have started. A later visit to the same space waits for its own chain. The owner may undo an unconfirmed handoff.
- A committed step can start its chain inside another seat's command. Until the owner gets control back, the private cursor retains the owner's handoff checkpoint for that frame. It creates no guard or warning by itself. A later handoff in the chain can then restore the owner's original choice. For example, if one seat places a sheep before a linked Lessons fails for the actor, the actor can select a different space. The other seat keeps no failed placement on its record. A new disclosure retires the earlier checkpoint.
- Scopes follow mandatory-host ancestry: helpers of one host share a scope; a genuinely nested host creates a child. Child failure restores only the child checkpoint, child success merges into the parent, and an unguarded parent failure restores the whole subtree. Activation descendants suppress only the `before` listener that produced them.
- A mandatory `afterHostCommit` continuation and everything it returns or injects stays mandatory. If it blocks after its host choice came from an interaction published after a Protected Observation, `undoStep` returns to that choice with the cached observation, never before it ([ADR 0070](0070-undo-history-belongs-to-one-seat.md) R3, R4).
- An anytime action at an open prompt puts that step back in front of its answer. Until the action ends, the prompt is a host of its own. This covers a started action, a branch menu and the before-action anytime window. A handoff opens its scope. A Protected Observation that is new to the prompt's owner requires that the prompt, refreshed on the resulting state, still has an answer. The prompt gets no guard while its checkpoint can be restored, so other seats keep their answers and anytime actions. If the prompt resumes without an answer, the scope restores its owner's choice, including goods the owner traded away after the handoff. For example, a seat that sells its last reed while choosing a renovation target gets the reed and the menu back once the buyers have answered. A guard cannot restore the owner's choice, so goods the owner gains must never remove the last answer. A menu that depends on having few goods offers Continue then, as `CFL047_FarmLawyer` does. The before-action window always resumes, because a further anytime action can still make the step payable. Its scope ends once the step can start, and `continue` before that restores the checkpoint.
- The session must end in one of two outcomes: the host validates and provisional effects become final, or the checkpoint is restored and control returns to the host player's prior choice.

**Guards.** At every command boundary the session strictly probes active mandatory hosts with `skipBeforeTriggers=true`, without mutating state. Resources committed to an unsettled trade ([ADR 0019](0019-resource-commitments-preserve-unsettled-trades.md)) count as spent. A successful probe guards the host: later commands must keep it executable, and a command that breaks a guard is restored before publication. A scoped `isDoable` gate whose `before` already paid or unlocked must step aside in the probe; replacement alternatives run full `isDoable`. A host whose payment has settled only has to commit, so the probe leaves it out. The guard ends when the host enters its core execution. A host still unreachable at the end of its pre-resolution chain restores its scope.

**Unfinished optional responses ([#2492](https://github.com/titanxxh/open-agricola/issues/2492)).** A foreign player's optional `before` response can make the host payable while the responder still owes a mandatory step. Defer the new guard while that step is pending and the same seat can undo to the offer. An exchange menu keeps the underlying step pending. For example, the Plow Deal Maker can undo the transfer while choosing a field, or exchange grain to cover the winter fee. The responder may undo an unconfirmed handoff. Confirming it seals that seat's history.

Keep guards already in force at the offer. The strict check still applies before publishing a Protected Observation and during Outcome Rehearsal. For a retained response with an early guard, check the saved offer to distinguish an existing guard from one created by the unfinished response. Only the latter permits retrying a rejected step undo.

Rollback, the owner-only switch warning and Outcome Rehearsal all use the Engine's strict check and the same end of the obligation. Only the outgoing owner sees a warning about an unguarded host. An interrupted prompt causes this warning only while it has no answer. Other seats receive the ordinary confirmation.

Before revealing new information to the host owner, the strict check accounts for mandatory fixed payments in that owner's `before` chain on a private copy. For example, 2 food cannot cover a fixed 2-food payment and a subsequent 2-food occupation. Reject the draw before publication. With 4 food the draw may proceed, and only actual execution charges the player. This check covers direct, unconditional flat `pay` steps. An unchosen optional branch, a payment by another seat or a cost with alternative solutions makes no such commitment. No check chooses a future answer for a player.

Guarded play closes ordinary anytime actions. The seat reorganizing its own animals can still use its current `cook-reserve` offer. The server validates the batch, runs Exchange, applies the anytime observation restriction to its effects and rechecks the guard.

**Failure memory.** A restored command is remembered on the restored pending, so the same normalized command stays unavailable until rule-relevant state changes (compared before and after, not by a global revision). Only keys matching the current state and pending are projected to the recipient as `rejectedCommandKeys`. An exhausted optional flow declines through a nested command settlement, because `__skip__` can run further effects.

Reject a command that breaks a guard even if another seat issued it. If the responder has no step or action undo and failure memory covers all enabled answers, the Session can restore the first handoff checkpoint when no Protected Observation has been published since it was taken. This covers plain choices, trigger choices and single-tile selections. A rejected free-form input cannot establish exhaustion. Keep the seat's own undo when available. Never infer that a different answer is impossible merely because the first one failed.

Room drafts may include positions reachable only through a second room. A rejected single-room command cannot remove a tile from a larger payable plan. If no larger plan is affordable, count only individually adjacent positions when checking whether the replies have run out. An invalid geometry submission adds no failure memory.

When an existing unguarded host blocks during a command that also drew a card, discard the unpublished draw and restore the scope. When the command opened that scope itself, reject the command before disclosing anything. A rejected draw does not expire the earlier checkpoint. A published draw does.

**Protected Observations.** Random results and newly disclosed hidden information are reported explicitly by the generic random and hidden-zone primitives, including dev commands that reveal a hand card, and are buffered in the command. They are published only when every active ancestor scope is guarded; a host completed in the same command no longer counts. A rule that needs to reveal before a later command can guard must introduce a reusable permit, never leak the observation or add a card exception. New observations also protect unstarted required steps and mandatory choices of continuation owners.

A player may reveal a card from their own hand and immediately hand off in the same command. Only the scope opened by that handoff can disregard the preceding reveal when the card was already known to the host owner who submitted the command. An existing unguarded scope, any further disclosure, a draw from a hidden deck or a random result still requires the usual protection. [Outcome Rehearsal](0059-publish-known-candidate-random-after-outcome-rehearsal.md) can authorize a known-candidate random result. Other seats supply their own answers.

**Durability.** Provisional does not mean unpublished. Every successful command still goes through Durable Room Commit; change detection compares the public Frame and the private session cursor, and commands that persist failure memory carry `durableTransition`. A durable rejection sends its error only to the submitter while peers receive an error-free snapshot, and a reason-specific log explains the restoration. A scope abort commits the restored Frame as a new Replay Step with its own log and never rewrites earlier Steps. Scopes, checkpoints, guards and failure memory live in the private session cursor, never in Replay Frames.

**Undo boundaries.** Undo history belongs to one seat ([ADR 0070](0070-undo-history-belongs-to-one-seat.md)): a foreign confirmation, or any other change of the Interaction Player, seals the history of the seat that handed over, so a player never undoes another seat's answer. Scope abort is a separate system rollback that may cross these seals, and they become permanent once the scope and every ancestor are guarded or complete. Undo history keeps the restored host frame's identity and rejects an undo that would break an established guard.

An undo entry references exactly the scopes active when it was taken. The private cursor retains each completed scope while undo history or a reachable checkpoint still refers to it. Undoing back into the before chain restores the guard, including after a Room restart. For example, a fourth seat that funded Lessons through Dairy Crier can undo Lessons back to animal placement. The next undo cannot remove the food that guarantees Lessons. Old entries can omit the reference list. An explicit reference to a missing scope is a recovery error. Checkpoints use existing Room recovery records ([ADR 0021](0021-room-owned-history-branches-and-recovery-snapshots.md)).

**Current-step admission and explicit undo.** Entry checks the current atomic action with its parameters, source, owner, cost modifiers and replacement alternatives; a startable `before` permits an attempt by default, subject to its [admission policy](0033-card-listener-timing-follows-project-semantics.md#consequences). SEQ checks its next step, OR/XOR its branch entries; vetoes and placement, phase and ownership restrictions stay binding. No query drives a cloned engine through future choices. Accepted roots and continuations keep required descendants mandatory; a failure exposes `engine-blocked` and keeps earlier effects until `undoStep` or `undoAction`. Before its body, an unavailable mandatory host offers a Continue window when any anytime action besides discarding goods and rearranging animals is legal. A satisfied host that lacks only payment offers it too. Nothing predicts whether that action helps. While the host cannot start, Continue is disabled if `undoAction` is available, or `undoStep` for an unsatisfied host. A window that holds its own provisional scope keeps Continue enabled, because there it restores the checkpoint. Otherwise Continue rechecks strictly without replaying `before`. Payment, fence geometry and supply remain atomic checks.

**A failed command changes nothing.** Rejected external input (pending-input validation, retryable `resolveChoice` rejection) and every other `ok:false` response without `durableTransition` restore the complete command checkpoint, including undo history, action-start metadata, engine cursor, private response buffers and interaction, return the original `allowedCommands`, and create no undo entry, so nothing is persisted or broadcast. This covers an answer, including a selected OR/XOR branch, that fails within the command that gave it (#2203). A failure after a Protected Observation is a durable rejection with failure memory, so the restore neither leaks nor rerolls it. Accepted blocking is the `ok:true` outcome in which an accepted answer leaves a later mandatory step impossible.

This is Engine / Session semantics with no card or action ID special cases. Cards return ordinary flows; the Session owns checkpoints and observation buffering, and the Engine supplies host ancestry and strict probes.

## Consequences

- A failed provisional response returns to the first recoverable decision. Published information remains visible. The checks do not prove every future combination of choices.
- Every command pays for a checkpoint and a probe of active hosts.
- Players see explicit restoration logs instead of a dedicated scope UI.

## Alternatives considered

- A single flat checkpoint: cannot isolate nested failures.
- Publishing observations and restoring later: leaks player knowledge.
- Preparing and reserving every flow before execution, or pre-disabling host choices: needs an exact execution witness, dry-run semantics and protocol changes for every action.
- Changing payment order: alters card semantics.
- Exhaustive preflight with completion scopes: replaced by current-step admission and explicit undo.
