# 59. Publish Known-Candidate Random after all Outcome Rehearsal paths succeed

- Status: Accepted
- Date: 2026-12-01

## Context

A player can choose three cards from their hand for `A003_PaperKnife`, then play the one drawn. In a mandatory renovation, playing the occupation can supply the missing clay. The draw and the choice to play it span two commands. At the end of the first command the renovation is still unguarded, even if every occupation would supply enough clay. Trying the real draw and rolling back an unfavorable result would reveal information and allow a reroll. [ADR 0015](0015-provisional-cross-player-continuation-resolution.md) requires a reusable permit to publish an observation in this situation.

## Decision

Outcome Rehearsal grants that permit. After `protectedObservationRejected`, the submitter can start from the restored pending interaction if its first Protected Observation was Known-Candidate Random. The offer and its candidate list use only information available before this first draw. Suppose only outcome A causes a second draw. Checking the observations that followed the first draw to decide whether to offer Outcome Rehearsal would tell the player whether the real command drew A.

For each candidate in order, the Session forks the rejected command's checkpoint, supplies that candidate in the card's pick cache, and replays the command. The submitter chooses how to proceed until every relevant Mandatory Continuation has a Continuation Guard or has completed. Anytime actions count toward that path. Step and action undo stop at the start of the current candidate. A new Protected Observation for the actor or a required handoff fails that candidate, including during the initial replay. This applies to a second Known-Candidate Random as well as a hidden deck draw. Playing a card already known to the actor is allowed. On failure or abandonment, the original pending interaction and its failure memory remain available.

Once every candidate passes, the authoritative Session draws with its real seed and tick. It follows the recorded commands for the selected candidate until the continuations are guarded or complete, then returns control. If a step differs, it records a card warning and hands control back at that step. If the draw command itself differs, its witnessed post-draw checkpoint retains the committed choice, payments and published history. Undo and rollback cannot cross the draw. Publication follows the draw's existing visibility rules.

## Consequences

- Every candidate must pass, including when a hand contains many candidates. Passing depends only on paths the player demonstrated.
- A failed handoff can disclose one bit about an opponent's hand. The actor can infer that a given outcome could require an opponent's decision. We accept this residual disclosure, consistent with the cross-player rollback in ADR 0015. Failure identifies the candidate and gives the same generic reason regardless of what stopped its path.
- Hypothetical commands use a seat-bound Outcome Rehearsal ID and a separate command entry point. Losing the in-memory branch on reconnect, restart or migration leaves the restored interaction in place. The private session cursor and Replay Step formats stay unchanged.

## Alternatives considered

- **Server-side search.** A bounded search can reject a legal path when its budget runs out. Unbounded exploration makes ordinary admission depend on the size of the future choice tree.
- **Declaring future choices before drawing.** Flow and payment options acquire their identities during execution. Describing those choices ahead of time would require a new intent language.

The decision follows the [first discussion](https://github.com/titanxxh/open-agricola/issues/2094#issuecomment-7313246815), [second discussion](https://github.com/titanxxh/open-agricola/issues/2094#issuecomment-7313315125) and [clarification on conditional draws](https://github.com/titanxxh/open-agricola/issues/2094#issuecomment-7313996742) in #2094.
