# 55. Same-timing sources resolve by a seat setting

- Status: Accepted
- Date: 2026-11-24

## Context

[ADR 0008](0008-node-parallel-reaction-dispatch.md) moved same-timing card reactions into `ParallelNode(mode='trigger-select')` but left thirteen stage hooks serial: cards resolved one by one in play-zone order with no choice. The 2026-11-23 audit ([#2039](https://github.com/titanxxh/open-agricola/issues/2039)) found that the Stage Dispatch windows themselves differed in order, Pass and preview rules, and that cards with the same printed timing sat in different hooks. `CFL027_TrappistBeer` and `CFL061_BlacklegChicken`, both "at the start of each harvest", landed in two windows, so skipping the Harvest also cancelled the Chicken ([#2033](https://github.com/titanxxh/open-agricola/issues/2033)).

The reference `ParallelNode::getChoices` resolves an *independent* mandatory child (a gain without animals, a counter update) before the player orders the rest, auto-chooses a sole choice, and keeps Pass when every remaining child is optional. OA's selector asked for every order, including two plain gains.

## Decision

- **One window model.** Stage windows become frozen-order reaction windows: the player order is frozen at window entry, clockwise from the Start Player (Harvest windows leave out players who skip the Harvest); each player's sources are captured on entry and previewed on clones; optional sources can be passed together. The start-of-Harvest window was the first to use it; the work-end, Before-Harvest, field-phase and before-end windows followed, and the field-phase windows also leave out a player who skips the field and breeding phases, as the reference does. The four return-home windows and the two round-end windows followed next, then the after-reap, Harvest-conversion, feeding, end-of-Harvest and after-Harvest windows, where after-reap counts as field phase. Every stage hook now opens such a window.
- **A seat setting decides auto-resolution.** `PlayerState.preferences.autoResolveIndependentReactions` (absent means on) governs every trigger selector whose children are card activations, both stage windows and action reactions. When on, the first applicable mandatory independent source resolves before the player orders the rest. A sole applicable mandatory source resolves in either setting. Independence is a pure check of the previewed result: a mandatory flow of non-animal `gain`, card storage, bonus points or bookkeeping `special-effect` leaves, or a stage effect that only changes state.
- **Keeping a record never asks the player anything.** A source whose flow holds only bookkeeping `special-effect` leaves settles before every other source and leaves the selection, in either setting, whether its card is in hand or in play. It records what holds when its window opens; a card whose record depends on another source returns it only while its condition holds (`A095_Angler`).
- **The chooser's value is frozen on the selector** when it is first evaluated and kept in the engine cursor. The chooser is the reacting card's owner, so an opponent's independent reactions resolve inside the actor's command without a handoff.
- **An optional source requires consent.** When an ordinary `immediatelyAfter` or `after` window of an action opens with multiple listeners but only one applicable source, the player can confirm a fully previewed optional action or resource exchange directly. This includes a fixed payment or return to an Action Space followed by a plow or occupation. Show both steps together. The player still chooses the tile or occupation after accepting. The selector stays pending until that choice. Skipping passes the window without activating the listener or counting a use. Accepting confirms only the outer optional effect, then the selector reevaluates the remaining sources. Keep [card, Pass] for an ordering window already in progress, a saved selector awaiting an answer, or a source whose outer effect the preview cannot express.
- **Dedicated windows keep their own rules.** A selector that opens its own anytime window settles only records by itself while a dormant source remains. Extra-turn providers and injected windows never auto-resolve.
- **The setting is game state, not a live account lookup.** An account default (`user_game_preferences`) is copied into each seat when its game starts; the seat changes it through `setPlayerPreferences`, a recorded step that adds no undo history and that undo keeps. Rules never read accounts, so undo, restore and Replay stay deterministic.
- **Printed timing decides the window.** Cards with the same printed timing share one hook (the table in `CARD_AUTHORING.md` §4.3). Deliberate differences from the reference, which assigns each card on its own:
  - The returning home phase is split by wording: "at the start of the returning home phase" is `onStartReturnHome`, "in the returning home phase" is `onReturnHome`. `A152_NightSchoolStudent` and `C097_SeedResearcher` keep the reference's start of the phase.
  - `onReturnHome` runs before ordinary people come home; the reference's ReturnHome runs after. "Immediately after each returning home phase" gets its own `onAfterReturnHome` (`D018_SteamPlow`, ReturnHome in the reference).
  - `B140_FarmyardWorker` resolves at the end of the work phase as printed (AfterWorkPhase in the reference), so a good placed by an earlier source of that window counts.
  - `CWM023_ForestFarmer` ("after the work phase and before returning home") shares `onBeforeReturnHome` with `B117_Informant` and `D051_Archway`.
  - Three Harvest windows are cut differently: reactions to the reap results run in an after-reap window after the field-phase reactions (one parallel with REAP in the reference); the craft buildings' single Harvest conversions get their own window before feeding (feeding exchanges in the reference); and the feeding-phase window runs before feeding payment (one parallel with EXCHANGE and PAY in the reference).
- **A skip decided at the start of the Harvest takes effect after that window**, so the same window's other effects still fire; a skip scheduled earlier (`C108_Layabout`) still keeps its owner out of the window.

## Consequences

- Players no longer confirm reactions that only gain goods; the setting restores manual ordering, and tests that check an order turn it off.
- An auto-resolved independent source can change another source's condition before the player chooses; this is the reference trade-off.
- Bookkeeping that ran as a stage hook moved to round-keyed card state, and random draws moved into action leaves, so previews and selectors never mutate or roll.
- A card moved to the work-end window resolves before the undo boundary that opens returning home, like the cards already there.
- No stage hook resolves outside a window: the serial dispatch loop and its `resumeAfterCardId` / `cardIndex` resume fields are gone. `stage-window-dispatch-session.test.ts` checks that every stage hook belongs to one window kind and that the last round opens every reaction window; `printed-timing-hooks.test.ts` checks that printed stage timings sit on their hooks.
- Compatibility with retained games is waived (#2039): a game paused inside a migrated window when the change ships resumes it under the new rules and may be offered a source again or skip one; a game paused between a card's old and new window may miss or repeat that card once.

## Alternatives considered

- Always asking for an order: correct but slow for plain gains, and the reference does not ask.
- Reading the account preference during evaluation: undo, restore and Replay would change when the account changes.
- Activating a sole optional listener before the decision would count a use even if the player skipped the effect.
