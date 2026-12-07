# 66. Workshop decisions moved out of code comments

- Status: Accepted
- Date: 2026-12-06
- Builds on: [ADR 0061](0061-source-code-carries-no-comments.md)

## Context

These Workshop decisions lived in code comments until ADR 0061 banned comments. This record keeps the ones that [ADR 0052](0052-workshop-code-runs-only-in-the-browser.md), `docs/PLATFORM_DESIGN.md` and `docs/architecture/server.md` do not already state. The code is the source of truth for behaviour; this ADR is the source for the reasons.

## Decision

### Card review lifecycle (`server/workshop-drafts.ts`, `server/workshop-status.ts`)

- **Editing the content of an approved card voids its approval** and sets `review_status` to `stale`, because the pinned snapshot no longer matches what the author intends to ship (#628). Edits that keep the sandbox pass do not. `server/workshop-drafts.ts::saveDraft`.
- **`markReviewStale` also updates `stale` rows, and without an explicit `prStatus` it keeps the stored `github_pr_status`.** A later close of an already demoted retargeted PR must still be recorded, and callers without a snapshot (fail-closed paths, approve-validation failures) must not overwrite a persisted `closed` or `merged` fact with a default. `server/workshop-drafts.ts::markReviewStale`.
- **`goLive` holds the card row through validation and publication, and commits a stale downgrade before it reports its error.** The error is thrown after the transaction so the fail-closed state is never rolled back with it. `server/workshop-drafts.ts::publish`.
- **A review lookup that returns `unknown` or no head commit fails retryably and leaves the approval alone.** A rate limit or outage is not evidence of a mismatch. Only a decision that disagrees with the bound commits downgrades the card. `server/workshop-drafts.ts::publish`.
- **The client treats `githubPrStatus === 'merged'` on an `in_review` card as merged and never offers re-submission.** `refresh-pr-status` can learn of the merge before the review sync moves `review_status` to `merged` (#640, #642). `client/app/workshop/workshop-page-model.ts::getWorkshopPrActionState`.

### Graduation and built-in takeover (#642)

- **A merged card is read-only and a live one keeps its live flag.** The approved snapshot keeps serving through the release window until a release containing the card ships. `isLoadableLive` accepts `merged` only while `built_in` is 0, and the invariant that a card is live only while `approved` has this one exception. `server/workshop-drafts.ts::markCardMerged`; `server/workshop-status.ts::isLoadableLive`.
- **`markBuiltInMergedCards` reconciles `built_in` in both directions.** A rollback deployment whose registry lacks the card must fall back to the workshop snapshot, or the card disappears for the whole rollback window. It runs at startup and after any late merge or approval event, so a card shipped between those events takes over at once. `server/workshop-drafts.ts::markBuiltInMergedCards`; `server/index.ts::startup`.
- **When both the approval and the merge webhook were missed, `reconcileReviewSnapshot` graduates the card right after approval.** `approveReviewedVersion` has just reset `github_pr_status` to `open`, so `reconcilePendingMerges` would never see the row. `server/workshop-review/reconcile-snapshot.ts::reconcileReviewSnapshot`.
- **The webhook handler reads the pending-merge fact before the approval overwrites `github_pr_status`.** Otherwise reconciliation finds no pending row and the card stays `approved`. `server/workshop-review/webhook-handler.ts::handleWebhook`.
- **`handleRefreshPrStatus` runs `reconcilePendingMerges` and the built-in takeover unconditionally once the PR reads merged.** The graduation may already have happened inside `reconcileReviewSnapshot`, so the takeover cannot depend on this call having graduated the card. `server/workshop-pr/propose-handler.ts::handleRefreshPrStatus`.

### Administrator takedown (#641)

- **Takedown deletes the persisted room rows that embed the card in the same transaction as the card invalidation.** The match is an exact JSON element comparison, because `LIKE` treats `_` in nanoid ids as a wildcard. A crash can then never leave a card taken down with a restorable snapshot alive, or the reverse. `server/workshop-drafts.ts::adminTakedownCard`.
- **Takedown downgrades `approved` to `stale`, and is a no-op for a card that is neither live nor approved.** A merged card only loses its live flag, because its review axis belongs to the main repository. Unlike author unpublish, it does not need the author's consent. `server/workshop-drafts.ts::adminTakedownCard`.
- **Takedown clears the review binding (`review_commit_sha`, `review_version_id`) on every path.** `reconcileReviewSnapshot` accepts stale rows, so a stale GitHub approval snapshot could otherwise re-approve the card without a new review round. `server/workshop-drafts.ts::adminTakedownCard`.

### GitHub App

- **Read and write installation tokens are cached separately, and a write token never serves a read caller.** `server/workshop-pr/github-app.ts::WorkshopGitHubApp`.
- **The App reads the existing `WORKSHOP_REVIEW_GITHUB_*` variables.** The installed Review App gains submission permissions; it is not a new App, so deployed environments need no new names. `server/workshop-pr/github-app.ts::fromEnv`.

### Stored card data and identity

- **A Workshop card's TypeScript source and compiled JavaScript live in `card_json` under the private `_code` and `_compiled` fields.** Migration v7 dropped the `effect_code` and `compiled_code` columns, and API responses rebuild them from these fields. `server/workshop.ts::extractCodeFromCardJson`.
- **The sandbox contract id hashes the deployed `shared/` source, this file, `package.json` and the lockfile.** It is not GitHub `main` or an optional build label: Workshop code runs against the shared engine in the author's browser, so the id must change whenever that engine or its dependencies change, and a validation result is bound to the id it was issued under. No source corpus is served. `server/workshop-sandbox-contract.ts::runtimeDigest`.
- **The sandbox list and its 20-card quota count only cards the user still authors.** Rows for other authors' cards stay stored but are never listed or counted; adding a card no longer deletes them as a side effect (#2165). `server/workshop.ts::handleWorkshopRoute`.
- **Card art URLs identify managed objects by their `card-art/<file>` key, not by origin.** URLs saved before an API origin change must still resolve. The URL is never fetched as authority: bytes must pass the `ResourceStore` catalog, integrity and erasure checks, and the SQL reference extractor must stay in sync with this pattern. `shared/utils/card-art-url.ts::cardArtKey`.
- **`meta` in a Card Source must be an inline object literal.** Pull-request generation rewrites it in place, as it does for every built-in card. `shared/custom-code/card-source-admission.ts::admitNativeCardSource`.

### Draft editor recovery (`client/app/workshop/useWorkshopDraft.ts`)

- **After a rejected publish the editor hydrates the server state, then re-applies the edits typed while the request ran.** The rejected publish may have downgraded the card (for example stale after a failed snapshot re-check), so the UI must show the new review status without losing the author's text. This is the same merge as the success path. `client/app/workshop/useWorkshopDraft.ts::publishDraft`.
- **A pin request that returns after the draft changed fails, and the author pins again.** The returned version no longer matches what the author sees, and a sandbox test would run obsolete content. `client/app/workshop/useWorkshopDraft.ts::pinDraft`.
- **Unpublish bypasses a save conflict only for the live-guard 409, where the server revision has not advanced.** A conflict at a newer server revision is a real concurrent checkpoint and goes through normal resolution, or the stale local draft would silently overwrite the other tab's work. `client/app/workshop/useWorkshopDraft.ts::unpublishDraft`.
- **Unpublish applies the new live state without discarding the dirty local draft.** It is the escape hatch from the live edit block, so the author often arrives with unsaved edits, including a rejected live save. `client/app/workshop/useWorkshopDraft.ts::unpublishDraft`.

### Generation (`client/services/llm/generation/`, `shared/projections/workshop-generation.ts`)

- **The latest feasibility verdict wins.** A revised `needs-info` or `needs-platform` verdict outranks artifacts written before it, so the attempt finishes with that verdict, and the projection keeps the earlier failed candidate for display. `client/services/llm/generation/attempt.ts::GenerationAttempt`; `shared/projections/workshop-generation.ts::projectGenerationResult`.
- **Stream limits bound wire overhead separately from the assembled message.** SSE repeats ids and metadata per token, so a wire budget (`MODEL_STREAM_LIMITS.wireBytes`) is separate from the message budget, and reasoning text and signatures are never truncated to fit. `client/services/llm/generation/protocol.ts::MODEL_STREAM_LIMITS`.
- **The parser checks message size once per 64 KiB of frames, and checks the final output again before it becomes a complete turn.** Serializing the growing message for every token fragment is quadratic. `client/services/llm/generation/protocol.ts::readModelTurn`.
- **`mergeDelta` concatenates text, argument and reasoning fragments but never changes an identity.** Indexed provider arrays keep their order and every opaque field, including Gemini `extra_content` and OpenRouter encrypted reasoning and signatures, because the provider requires them back unchanged. `client/services/llm/generation/protocol.ts::mergeDelta`.
- **A provider usage frame replaces the previous usage and is never added.** Providers send cumulative usage, so summing frames would double count. `client/services/llm/generation/protocol.ts::readModelTurn`.

## Consequences

- Deleting these comments loses no recorded reason: each decision above carries its reason and a pointer to the symbol that implements it.
- Changing one of these behaviours means updating this ADR in the same change. Behaviour already stated in ADR 0052, `docs/PLATFORM_DESIGN.md` or `docs/architecture/server.md` is changed there.
- Pointers name functions, types and constants rather than line numbers, so they survive edits.
