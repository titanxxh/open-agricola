# 58. A pledge belongs to the pledged improvement

- Status: Accepted
- Date: 2026-12-01

## Context

`CWM039_Pawnbroker` converts all printed points of an improvement in front of its owner into 3 food per point. Afterwards the owner "may not return or remove the Improvement and no longer receives its Victory points", and still loses the points if the Pawnbroker is turned face down or discarded ([#1998](https://github.com/titanxxh/open-agricola/issues/1998)). No mechanism let a card change another card's printed points or keep an improvement from leaving play. Improvements leave through the return-card pool of a purchase (`getReturnCardPool`), the `return-card-to-board`, `swap-improvement-with-board` and `pass-minor-card-to-left` effects, and the direct removals of `D060_LargePottery` and `M068_Church`.

A negative `computeBonusScore` on the Pawnbroker would count as a negative score entry, so `C031_WritingChamber` would pay bonus points for it and `C135_Constable` would withhold its bonus. Deriving the pledge as a Card Rule Contribution of the Pawnbroker would end it when the Pawnbroker leaves play.

## Decision

- **The pledge is state of the pledged improvement.** `CardState.pledge = { sourceCardId }` on `player.cardStates[improvementId]` is a platform field that core code reads for any card, as scoring already reads `counters.bonusVp`. The source card keeps no record. The `pledge-improvement` special effect writes it after checking that the improvement is in front of the player, has printed points and is not already pledged, and emits `card.pledged`.
- **The printed points become 0 as a Base Score Adjustment.** The improvement's `cards` entry scores 0 and names the source in `pledgedBy`. No negative entry is created, so ordinary negative-score checks do not see a pledge.
- **A pledged improvement cannot leave.** Every source that offers a return, swap or removal leaves pledged improvements out before offering it (Admission). `returnCardToBoard`, `swap-improvement-with-board` and direct removals assert the same rule and fail loudly, so a source that forgets the check is a test failure, not a silent rule break.
- **A card that always leaves cannot be pledged.** `M102_SavingsDeposit` passes itself to the left at every Harvest whatever it draws (revised card text, confirmed by the Japanese edition and its official errata). Its definition declares `passesOnFromPlay`, so it is never a pledge candidate and the pledge effect rejects it (maintainer ruling in #1998).
- **A forced discard becomes a fee.** A card that discards itself when its upkeep is unpaid keeps a pledged copy in play: `CWM102_Ram` must be fed, and a fee it cannot pay becomes 1 begging card (maintainer ruling in #1998).
- **The pledge is public.** `collectCardStatePresentation` adds `pledge` to the improvement's presentation for every pledged card; the card shows 0 points and a pledge badge.

## Consequences

- A pledge survives its source leaving play, as printed.
- New sources that move improvements out of play must check `canImprovementLeave()`, which also keeps a placed Irrigation mill in play ([ADR 0073](0073-irrigation-variant-behind-a-switch.md)); the assertion and its unit test catch omissions.
- The saved format gains an optional field; an absent field means not pledged, so retained games need no migration.

## Alternatives considered

- A negative card bonus on the source: wrong for negative-score cards.
- A Card Rule Contribution derived from the source's state: lost when the source leaves, and it changes another card's score from the source's private record.
- A top-level `PlayerState` list of pledged cards: Card State already holds per-card facts.
