---
name: delete-comment
description: Classify the code comments in a scope, move decisions into ADRs, file issues for workarounds, strip the rest and lower the lint ratchet.
disable-model-invocation: true
argument-hint: "[paths...]"
---

# Delete comments

Every comment in the scope ends deleted; its kind decides what survives elsewhere. The policy, the tool directives that stay and the ratchet are in [ADR 0061](../../../docs/adr/0061-source-code-carries-no-comments.md). Scope: the paths given, else the files `pnpm run lint` reports under `comments/no-comments` plus the files listed in `eslint-suppressions.json`.

## Kinds

Each comment block gets exactly one kind.

- **Tautology**: repeats the code, its names, types or assertions. Section banners, test step narration, and a local "why" a reader infers in seconds.
- **Stale**: names code, files, issues or plans that no longer exist or no longer match the code beside it; commented-out code.
- **Excuse**: lets a knowingly non-ideal implementation pass review: workaround, TODO, "for now", a compatibility shim kept alive, a cast justification, a swallowed error, a test-only branch in production code, a sleep or raised timeout that dodges flakiness, acknowledged duplication.
- **Decision Record**: an important, non-obvious decision: a choice with its reason, a ruling or a deliberate difference from a reference implementation, an invariant callers rely on, a persistence, protocol or retained-game constraint, a security, privacy or performance reason. Important means a maintainer would get it wrong or undo it without the note.

Stale wins when the comment is wrong today. Excuse wins when the decision is to keep a hack. Between Tautology and Decision Record, ask whether losing the note would cause a regression or a wrong rules call.

## Steps

1. **List.** `pnpm comments list <paths>` prints each block with the code around it. Save it in the scratchpad. Done when the listing is saved; an empty listing ends the skill.
2. **Classify** every block. Past about 300 blocks, split the listing by file into batches of about 300 and give each batch to a subagent with the Kinds section, asking for JSONL `{block, kind, where: "path::symbol", note}`. Done when every block has a kind.
3. **Decision Records into ADRs.** Check each against the code and drop the ones `docs/adr/`, `docs/architecture/` or `docs/CARD_AUTHORING.md` already state. Add each kept one as a bullet (decision, reason, `path::symbol` pointer) to its area's ADR: 0062 rules engine, 0063 cards, 0064 server game and Replay, 0065 platform, 0066 Workshop, 0067 client, 0068 verification, release and tests. A rule that a module document or the Card contract states is updated there too, per Doc sync in `AGENTS.md`; a new cross-cutting decision gets its own ADR. Done when every Decision Record is a bullet or a drop with a reason.
4. **Excuses into issues.** Group them by area; one issue per group, a task-list item per hack: `path::symbol`, the problem, a suggested fix, the original comment condensed. Write it in Chinese per `docs/agents/issue-tracker.md` and label it `needs-triage`. Done when every Excuse is an item in an issue.
5. **Strip.** `pnpm comments strip <paths>`; edit by hand any file it refuses, since stripping that file would change its syntax tree. Then `pnpm run lint --prune-suppressions` lowers the ratchet. Done when `pnpm comments list <paths>` prints nothing and `pnpm run lint` reports no `comments/no-comments` error and no unused suppression.
6. **Verify.** `pnpm exec tsc -b`, `pnpm run lint`, and `pnpm verify focus` on the tests of the touched files. The pull request lists the count per kind, the lines removed (`git diff --shortstat`), the ADR bullets added and the issue links.

A scope too large for one change: finish steps 1–4 for part of it, strip that part, and record the rest with `pnpm exec eslint --suppress-rule comments/no-comments <rest>`. Counts in `eslint-suppressions.json` only fall.
