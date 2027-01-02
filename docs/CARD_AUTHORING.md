# Card Authoring Guide

[English](CARD_AUTHORING.md) | [中文](CARD_AUTHORING_zh.md)

Use this guide to implement one card: keep the Card contract, map the printed text to an existing mechanism, copy the closest example card, and copy that card's Session test. Each section names example cards and tests; read them for the exact field names. The [architecture index](ARCHITECTURE.md) and its module documents explain the mechanisms. This guide only points from card text to them.

## Card contract

Every card keeps every rule below. Check each rule against the card before calling it done, and again when reviewing one. A rule states what the card does; its link is the module document or ADR that defines the mechanism, and the named cards show it in code.

- **Closure.** The card is feasible as §1 defines: one closed file that changes no core path and adds no hook point, phase, action or engine node. It reaches other cards through capabilities and typed metadata. See [cards: boundaries](architecture/cards.md#naming-capabilities-and-boundaries). Gates: `pnpm run check:card-impl-boundaries` rejects a card reading another card's ID, `pnpm run check:card-state-boundaries` rejects core code reading one card's state.
- **Local state.** Counters, flags and markers persist in `player.cardStates[cardId]` and stay internal until `presentation` declares them public. A public counter whose key is not a resource needs a `ui.cardCounters.<key>` label in the language source. See [cards: local state](architecture/cards.md#local-state-in-cardstates). Card text never stores a player name: it stores player ids as infobox parts (§4). Gate: `client/components/board/__tests__/card-counter-label.test.ts`.
- **Purity.** A listener reads state. Returned flows, costs and options must contain no references to objects in that state. `filter` copies only the array. Copy retained entries and their nested resources too (`G104_MasterOfNone`). Every mutation, including a write to the card's own state, is a returned leaf. See [hooks: listener purity](architecture/hooks.md#listener-purity). Gate: the listener-purity guard in every test project.
- **Timing.** The subscription and the phase follow the printed text through the tables in §3 ([ADR 0033](adr/0033-card-listener-timing-follows-project-semantics.md)). A stage effect uses the hook of its printed timing in §4.3; cards with the same wording share it ([ADR 0055](adr/0055-same-timing-sources-resolve-by-a-seat-setting.md)). Gate: `shared/cards/__tests__/printed-timing-hooks.test.ts`.
- **Admission.** Check the printed prerequisite and each offered branch's own target and fee. A space must be revealed (`CWM061_BackDoor`). A granted action must be able to start with the resources left after its fee, using the same limits and action context as execution, with cost hooks where available (§4.15). Check a mandatory on-play target before purchase. By `onBuy` the player has already committed the card and may have passed it on (§4.2). The engine checks later host steps as they arise. If an accepted choice leaves a later mandatory step unpayable, the Session opens a Continue window for a player with an anytime action and otherwise shows `engine-blocked`. The player makes the step payable there or uses `undoStep` / `undoAction` (`D014_HammerCrusher`, `CWM042_Remodeler`). See [current-step admission](architecture/hooks.md#current-step-admission-and-blocked-recovery) and [ADR 0015](adr/0015-provisional-cross-player-continuation-resolution.md).
- **Named actions.** Match both sides of the printed wording. A grant that produces the same result without granting the named action sets `actionContext.trueAction: false` (§4.15). A listener that rewards taking that action sets `requiresTrueAction: true` (§3). A listener that counts the result reads the corresponding events (§4.18). See `shared/cards/card-listeners.ts`.
- **Random picks.** A card never writes `state.pendingUndoBoundary`. It reports what it rolls or reveals through the standard helpers, and the Session seals undo: `rollAndCacheCardPick` with the observation reporter its handler receives (`M104_WildHarvest`), the `draw-ordinary-cards` leaf for cards drawn from a deck (`C171_YoungArtist`). To qualify for Outcome Rehearsal, the roll's candidate IDs must already be known to the acting player; draws from hidden decks are always ineligible. See [ADR 0059](adr/0059-publish-known-candidate-random-after-outcome-rehearsal.md). Gate: lint rejects a write to the flag outside `shared/session/`.
- **Standard leaves.** Use the leaf for the printed movement. Create goods with `gain`, collect from a space with `collect`, store with `store-on-card`, withdraw with `take-from-card` and `receive`, and convert with `exchange` (`exchangeLeaf` in `helpers/pay-gain-node.ts` for a printed rate, `W085_FreshProduceStall`). Pay costs with `pay`, discard with `discard-goods` (§4.14), and return goods to the triggering space with `returnToSpaceLeaf` (§4.19). Other cards and statistics distinguish these movements (`CWM055_WoodWorker`, `CWM066_Brazier`). A reaction to getting goods subscribes to every leaf that can credit them (§4.1). See [effects and internal actions](architecture/actions.md#effects-and-internal-actions).
- **Action parameters.** `params` and `actionContext` keys are copied from the action's effect file or from a card that uses it, because an unknown key is ignored without an error: `shared/actions/effects/construct.ts` limits rooms with `maxRooms`, `shared/actions/effects/stables.ts` limits stables with `max` (`C149_ResourceRecycler`, `CWM037_MasterStableman`). The Session test submits one more than the limit and expects a rejection.
- **Optionality.** Printed "may", "can" and "up to" give the player the choice: the node is `optional`, or its menu carries a stop option (`CWM069_ChangingPlans`, `CWM045_StableDeliveryman`). A non-optional leaf returned from a hook runs without asking. See [engine: node types](architecture/engine.md#node-types) and §4.4.
- **Minimal prompts.** Prompt only when a real decision remains: return the sole child instead of a one-branch `xor`, set `mandatory: true` on reactions with no decline (`CWM018_ExpertBuilder`), set `autoResolveSingleSelection: true` when an accepted `sow` fixes one field and one crop (`E070_CropRotationField`, `CWM014_CropRotator`) or an accepted `construct` or `stables` leaves one tile (`H002_HouseExtension`, `G089_BarnMaster`), and leave `requiresExplicitChoice` off unless a live exchange can change the single option. See [engine: node types](architecture/engine.md#node-types) and §4.16.
- **Dynamic choices.** Recompute a card's open options from current state when an anytime action or another player's answer changes the targets. Show new choices, disable invalid ones and reject stale answers without changing state (§4.16). See `shared/actions/helpers/refresh-choice-options.ts`.
- **Scope.** The card reads the lifetime it prints. "This action" is the handler's `actionEvents` / `eventQuery`; "this turn" is the Turn Scope, through `helpers/turn-token.ts` (`A074_StableTree`); "this round" is `state.round`. `state.events` is the committed log of the whole game, and events of the action still running may be missing from it. A card never searches it for what happened before the card was played: that fact comes from the state, or from the card's own record in hand, which counts nothing from before the card entered a hand (§4.20). See [session: Turn Scope](architecture/session.md#turn-scope-and-action-execution-scope) and [hooks: events](architecture/hooks.md#hook-system).
- **Identity.** The card remembers a farm thing by its coordinates, a tile or a fence segment. `pasture.id` is positional and renumbered when fences change, and array indexes shift (`CWM074_Donkey`). Reading its marker, the card confirms the marked thing still stands (`CWM005_BeeKeeper`). See the Farmyard paragraph of [domain](architecture/domain.md).
- **Pasture animals.** The card reads the species in a pasture through `getPastureAnimalCounts()`, not `pasture.animalType`, which is null while several species share it (`B168_PastureMaster`). See [ADR 0056](adr/0056-pastures-retain-counts-per-species.md).
- **Edition.** The card stays correct when classic and revised cards share one game, and declares its own edition difference; no rule reads the game's Card Edition ([ADR 0050](adr/0050-rules-code-does-not-assume-one-card-edition.md)).
- **Game Variants.** A variant adds goods, animals, crops, scoring categories and ways to get goods. The card calls the shared function for each instead of its own list or test: any good `goodsForState(state)` (`C104_Collector`); any animal `animalKeysForState(state)` (`G167_BargainingHarvester`); a scoring category with a maximum of 4 points `isFourPointCategory`, `scoringCategoryOptions` (`G135_Capitalist`); whether a field phase would do anything `hasFieldPhaseYield(player)` (`E025_BumperCrop`); goods got from an action space `givingSpaceId(event)`, `sumGoodsGivenBySpace(context, resource)` (`B015_CarpentersBench`, `H157_Dancer`), while text about taking them counts only what lay on the space (`D146_Porter`). Crops are grain, vegetables and `fruit`, in the supply (`H100_ChoirBoy`) and on fields: `isCrop` (`E073_Scythe`); `FIELD_CROPS` lists what can be sown. See [ADR 0073](adr/0073-irrigation-variant-behind-a-switch.md).
- **Supply limits.** Fence and stable limits come from the supply-token helpers and the payment pipeline, such as `getAvailableStableSupplyCount()`. See the supply-token paragraph of [payment](architecture/payment.md).
- **Pledged improvements.** A source that returns, swaps or removes an improvement offers only what `canImprovementLeave()` accepts (`G027_Negotiation`, `H036_MadonnaStatue`), its own card included (`C060_SmallPottersOven`, `CWM102_Ram`, `M032_PeatHut`): a Pledged Improvement and a placed Irrigation mill stay in play. A card that leaves play by its own text whatever happens declares `passesOnFromPlay` and cannot be pledged (`M102_SavingsDeposit`). `returnCardToBoard`, `swap-improvement-with-board`, `pass-minor-card-to-left` and direct removals assert it ([ADR 0058](adr/0058-a-pledge-belongs-to-the-pledged-improvement.md), [ADR 0073](adr/0073-irrigation-variant-behind-a-switch.md)). Gate: `shared/actions/effects/__tests__/pledge-improvement.test.ts`.
- **Card text.** `meta.cost`, `vp`, `prerequisite` and `passing` come from the printed card (sources in §1), not from a reference implementation or backup branch. The `meta` of the F, G, H and W decks already holds the printed data; keep it when you add or change an impl ([ADR 0072](adr/0072-fgh-decks-behind-a-switch.md), [ADR 0073](adr/0073-irrigation-variant-behind-a-switch.md)). `meta.desc` writes goods, animals, terrain and points as icon tokens (`<FOOD>`, `bonus <SCORE>`) and exact action, space and card names as `__Name__`. See [cards: Card Source](architecture/cards.md#card-source-and-projections). Gate: `scripts/__tests__/card-description-icons.test.ts` and `card-description-double-underscore.test.ts`.
- **No comments.** The card file carries no comments: a ruling or a reason goes into an ADR, a workaround into an issue ([ADR 0061](adr/0061-source-code-carries-no-comments.md)). Gate: `pnpm run lint` (`comments/no-comments`).
- **Evidence.** The card has a positive test, where the effect fires, and a negative test, where it must stay silent (§5, [CARD_TEST_TEMPLATE](CARD_TEST_TEMPLATE.md)).

## 1. Decide feasibility first

A card is **feasible** when it fits in one closed card file:

- it uses only the mechanisms in §4, the helpers in `shared/cards/helpers/`, the existing read-only queries exported by `shared/domain/` and `shared/actions/` (`B039_Loom` reads `getAssignedAnimalsByType`), and Card Definition fields; it calls such a query as it is and does not change it;
- persistent counters and markers live in `player.cardStates[cardId]`, written by returned leaves;
- later choices use the existing optional nodes, trigger-select and continuations;
- it changes no core path, such as `shared/actions/effects/pay.ts`, `shared/actions/effects/improvement.ts`, `shared/session/session-core.ts` or `server/game/authoritative-session.ts`, and adds no hook point, phase, action or engine node.

The card **needs a platform change** when it needs any of those core changes, or a mechanism that neither §4, the module documents nor any existing card provides. Report the missing seam with evidence: the files and symbols you checked, the closest existing card, and what it cannot express. A platform change is an extension point that any card can declare, not a field or branch for one card. Extend the existing point of the same kind first; where several cards can serve one step, the player chooses among them. Heating takes fuel from cards this way, through `paymentResourceProviders` (`Major_Moor_BiogasPlant`, #2452). A platform change that adds a value or state to shared data, such as a crop kind, a field that may be null or a lock, lists every reader of that field or literal (`rg`), including client draft hooks and `shared/session/farm-choice-validation.ts`; it updates each one or says why it is unaffected, and puts the list in the PR description (#2059, #2060, #2066). A reader the audit finds already wrong before the change is listed as pre-existing with a link to the separate `fix:` PR that corrects it; the platform PR does not take that fix in.

The card **needs more information** when the printed text leaves the timing, the choosing player or an edge case open, and the rules in §3 do not settle it. Ask one precise question.

Before asking, a repository agent with network access checks the rule sources below. It quotes the passage it relies on, names the edition, and labels unofficial sources as such. Authority runs from the printed card text and icons, to publisher rulebooks, errata and rulings, to maintainer decisions recorded in issues and [the status document](card_implementation_status.md). Reference implementations are implementation evidence only. Classic (2007/2009) and revised (2016/2018) texts of the same card can differ: the 2009 No-Till Farming restricts "not a field" to scoring, while the revised `M111_NoTillFarming` applies it always. Use the edition the card ID names.

- Revised base rulebook and appendix: <https://www.lookout-spiele.de/upload/en_agricolare.html_Rules_Agricola-RE_EN.pdf>, <https://www.lookout-spiele.de/upload/en_agricolare.html_Appendix_Agricola-RE_EN.pdf>. Farmers of the Moor 2018: <https://www.lookout-spiele.de/upload/en_agricolare_farmers_re.html_Rules_Agricola-RE-Farmers_EN.pdf>. Classic base rulebook (2008): <https://www.lookout-spiele.de/upload/de_agricola.html_Rules_Agricola_EN.pdf>. Extract the PDFs with `pdftotext -layout`.
- Irrigation (2026): rules on p. 16–27 of <https://awakenrealms.com/images/download/agricola-special-edition/EN/EN_AGRI_CB_Expansions_%5B48%20pages%5D_lowres.pdf?dl=1>; mills, action spaces and terms on p. 41–47 of <https://awakenrealms.com/images/download/agricola-special-edition/EN/EN_AGRI_CB_Guidebook%26Appendix_%5B48%20pages%5D_lowres.pdf?dl=1>.
- Card texts of classic decks and of the revised decks A–D and M (not E–H or W) are in the AgricolaDB master CSV: `gh api -H "Accept: application/vnd.github.raw" "repos/AgricolaDevJP/agricoladb-server/contents/internal/initdb/masterdata/agricoladb-master%20-%20cards.csv"`. IDs `1xxxxx` are classic and `2xxxxx` revised; rows with `is_official_ja=1` quote the official Japanese product or errata. Trust it for the Japanese text, not for English names or costs.
- Classic card texts and numbered rulings: Unofficial Agricola Compendium v9.0, <https://m.alavigne.net/Gaming/Agricola/agricola-comp-v9.0.html>. Its italic notes are the compiler's own rulings, not official ones.

In the Workshop, record this verdict with `report_feasibility` before writing artifacts; a `needs-platform` verdict lets the author prefill a GitHub issue with your evidence and gaps.

Absence of evidence is not evidence of absence. Before declaring a gap, search the card text pattern in §4, the hook list in `shared/cards/card-effects.ts`, the subscription contract in `shared/cards/listener-contract.ts`, and a similar existing card.

## 2. Card Source shape

A native card is one module, `shared/cards/<Deck>/<Id>_<Name>.ts` (community cards: `shared/cards/community/<CARD_ID>.ts`). It exports `defineMinorCard({ meta, impl })` or `defineOccupationCard({ meta, impl })` from `shared/cards/card-source.ts`. `impl` holds `listeners`, `effect`, `modifiers`, `prerequisiteCheck`, `getBaseCosts` and `reaches`, typed in `shared/cards/registry.ts`. `reaches` lists other card IDs the source may name.

**Workshop source** is this same module (ADR 0052), written as the file its pull request adds. The author's browser Worker resolves its `shared/` imports to its own engine modules, and the server checks only its structure without running it (`shared/custom-code/card-source-admission.ts`): one export named after the card, relative imports of shared engine modules and card helpers (not other cards or tests), and an inline literal `meta` with `deck: 'community'`. The retired `CARD_DEF` / `CARD_IMPL` sandbox format no longer runs; a draft still in it must be regenerated as a module ([CUSTOM_CARD_SANDBOX](CUSTOM_CARD_SANDBOX.md)).

## 3. Choose the timing

Card text, official rulings and recorded project interpretations decide the timing. Reference implementations do not ([ADR 0033](adr/0033-card-listener-timing-follows-project-semantics.md), [ADR 0031](adr/0031-explicit-action-space-use-subscriptions.md)). "Each time" alone selects no phase: the trigger and its dependence on the result do.

First check whether the text describes a reaction at all. These "each time" texts use another mechanism and need no listener phase:

| Card text | Mechanism | Examples |
|---|---|---|
| "instead", or declining an action to get something else | a `computeReplace` listener returning `decline` with an `alternativeFlow`, decided before the action runs | `A097_Freshman`, `B026_AgrarianFences`, `B103_FieldMerchant`, `D138_PetLover` |
| A discount, "do not have to pay", "replace X with Y" in a cost | a cost modifier or `computeCosts` (§4.14) | `A014_CarpentersHammer`, `A088_HedgeKeeper`, `B095_MasterBricklayer`, `E060_WorkingGloves` |
| A point of the round or harvest: goods placed in preparation, a space revealed, people returning, harvesting, newborn animals | a stage hook on `impl.effect` (§4.3) | `A049_NestSite`, `C021_HeartofStone`, `C097_SeedResearcher`, `A106_SlurrySpreader`, `E133_ChampionBreeder` |
| A state rather than an event, such as "both … are occupied" | an availability condition on a card action space or an anytime ability (§4.9) | `A162_ForestTallyman`, `D178_SubstituteTeacher`, `E014_WoodSaw` |

Otherwise choose the subscription from the trigger:

| Card text | Subscription |
|---|---|
| "Each time you use action space X" | `actionSpaces: ['x']`, or `'all'` with a category helper |
| "Each time you place a person" (not a move) | `actions: ['place-farmer']` with `requiresNewPlacement: true` |
| "Each time you take the X action" (plow, sow, bake, build …) | `actions: ['x']` with `requiresTrueAction: true`. The extra child from `H127_MotherOfTwins` gives no second reward to `E113_Godmother`. |
| "Each time you build Canals", "each time you plant a Fruit Tree" | `actions: ['build-canals']` or `['plant-fruit-trees']`. Both match every building and planting, also one that a card grants; for one Action Space, check `isUseOfSpace(actionContext, spaceId)` (`W065_ManuredPit`) |
| "When you cut down a Fruit Tree" | `actions: ['receive']`, read with `getCutFruitTrees` (§4.18). Cutting is an anytime action, and its wood arrives in this leaf (`W025_GraftingKnife`) |
| "Each time you get goods from an action space" | an acquisition: `actions: ['collect', 'gain']`, `phases: ['after']`, filtered by `hasActionSpaceAcquisition` |

Then choose the phase. These are the defaults from ADR 0033:

| Card text | Subscription | Phase |
|---|---|---|
| Printed "immediately before" or "before" | as printed | `before` |
| Printed "immediately after" | as printed | `immediatelyAfter` |
| Printed "each time after" or "after" | as printed | `after` |
| An extra benefit for using a space (also get, can buy, can exchange) that does not depend on that use's result | `actionSpaces` | `before` |
| Taking at least N goods from an accumulation space | `collect`, an acquisition | `after` |
| A rule action performed by the owner, another player or any player: plowing, building, renovating, fencing, sowing, family growth or exchanging for food | that rule action, with the matching `scope` | `after` |
| An extra benefit for taking a Moor Special Action | `moor-action` | `before` |

- A `before` reward is usable within the same action, so it can pay for or feed into that use.
- A startable `before` permits entry by default. Use `beforeAdmission: 'triggerOnly'` when the listener should never open the action itself (E148, A132). Use `'afterCollect'` for a single `collect` with explicit `actionContext.targetSpaceId` and `targetPlayerId` when the actor must be able to start after collection (D101, C173). See [admission](architecture/hooks.md#current-step-admission-and-blocked-recovery).
- Without printed timing, use `immediatelyAfter` only when the effect depends on this use's result and must settle before ordinary `after` reactions.
- Several sources in one window are ordered by the player, and each choice re-reads current state. Add no fixed order and no `during` phase.
- A `before` reward never makes an empty accumulation space enterable, and a card adds no `isDoable` override to force that.

Listener defaults:

- `scope: 'player'` (also `'opponent'` and `'any'`);
- `zones: ['played']`; a hand listener needs `zones: ['hand']`, and one that keeps recording once the card is played needs `zones: ['hand', 'played']` (§4.20);
- always set `cardIds: [CARD_ID]`.

A registration has exactly one selector: `actions`, `actionSpaces`, `events` or `globalQuery` (`shared/cards/listener-contract.ts`).

Handlers are pure. Every mutation, including writes to the card's own `cardStates`, is a returned leaf such as `gain`, `pay` or `special-effect`, and a guard fails tests on writes. Stage hooks and `onBuy` are not listeners: they run on live state, and some cards write there directly (`E140_Carter`).

Action-space IDs are defined one per file under `shared/cards/action/` (for example `round-western-quarry.ts` has `id: 'western-quarry'`), except the Irrigation spaces in `shared/irrigation/action-spaces.ts`. Category helpers are in `shared/cards/helpers/action-space-categories.ts`. Handlers compare `context.space?.id`.

## 4. Card text patterns

Leaf helpers live in `shared/cards/helpers/pay-gain-node.ts`:

- `gainLeaf(cardId, gain)` drops `score`;
- `bonusVpLeaf(cardId, n)` grants bonus points;
- `payLeaf` pays a cost;
- `payGainActionFlow` is a mandatory pay-then-gain;
- `payGainFlow` / `payGainNode` are the optional pay-then-gain (it adds `bonus-vp` for `score`);
- `payThenActionFlow` pays, then runs an action.

### 4.1 "Each time you use space X, you also get …"

```ts
{ id: 'my-card-fishing', cardIds: [CARD_ID], actionSpaces: ['fishing'], phases: ['before'],
  handler: ctx => ({ flow: gainLeaf(CARD_ID, { wood: 1 }), sourceCard: CARD_ID }) }
```

- Examples: `A042_ForestLakeHut` (`before`, with `'all'` and a space check) and `C051_FishingNet` (explicit `actionSpaces`).
- "After you use" uses `phases: ['after']` (`D101_SugarBaker`).
- "Each time you get food from an action space" is an acquisition: `E118_KindlingGatherer`, with `hasActionSpaceAcquisition` in `helpers/event-provenance.ts`. A `collect` reaction that needs the actual accumulation space and its transferred goods uses `getAccumulationCollection` from the same module, including when a card takes goods from elsewhere.
- "Adjacent to space X" and "in the same column" use the revised board layout for both card editions. In `helpers/round-action-topology.ts`, use `getAdjacentBoardActionSpaceIds` for neighbors (`CWM080_FishHook`, `CWM025_Godfather`), `getBoardColumnSpaceIds` for one space's column, and `getBoardColumns` for all columns. Use `getBoardActionSpaceBoard` to distinguish the main board from its player-count extension and from the Farmers of the Moor and Irrigation boards between them. Revealed round cards follow the same left/right relation as `A171_Sidekick`. [ADR 0049](adr/0049-classic-card-edition-behind-a-switch.md)
- Test: `A42_ForestLakeHut-session.test.ts`; empty-space admission in `empty-accumulation-admission-session.test.ts`.

### 4.2 When played, and Card Definition fields

`effect.onBuy(state, player, paymentInfo?, ctx?)` runs after payment and the card commit, before trailing reactions. The just-played card does not match its own `occupation` / `improvement` reactions. Examples are `A016_RammedClay` and `C143_StoneBuyer`, which offers an optional purchase. Its test, `server/__tests__/C143_StoneBuyer-session.test.ts`, plays the card from hand through `lessons`.

For a mandatory on-play action, project any unavoidable changes on a copy before testing its target. `prerequisiteCheck` has no `actionHooks`. Use a domain validator for geometry and supply. If the validator cannot assess a source such as palisade wood, let the action check it. If no plan exists there, the step blocks until undo. When other cards can change the price, check the improvement in a `zones: ['hand']` listener on `improvement` at `isDoable`. Match `choice === CARD_ID`, use the available hooks, and return `{ doable: false }` if no plan can start. Use `reserveResources` to keep the required goods available when pricing the purchase (`G002_BorrowedPlow`).

For a mandatory fence purchase, `effect.purchaseFence` projects the farm and fence policy. The player can cancel to return to the menu. Check the submitted layout and reserve its payment before charging or passing the card. Forward `ctx.preparedFence` to the fence leaf in `onBuy`. Overhaul removes only the owner's ordinary fences in the projection and requires room for all animals. See [ADR 0074](adr/0074-fence-boundaries-and-adjacency.md).

| `meta` field | Effect |
|---|---|
| `cost` / `altCosts` | Cost or alternative costs (`shared/contract/cards.ts`) |
| `vp` | Printed points |
| `extraVp` | Display flag only; bonus points come from `computeBonusScore` or `bonus-vp` |
| `prerequisite` | Printed text parsed into checks. An unrecognized clause passes, so use `occupationPrerequisites` / `improvementPrerequisites` (`{ min, max }`), `maxRound` or `impl.prerequisiteCheck` for anything else |
| `players` | Deal-pool filter such as `'3+'` |
| `category` | Display only: the printed icon, one of `CARD_CATEGORIES` (`shared/contract/cards.ts`); also an encyclopedia filter |
| `exchanges` | Declarative conversions (§4.9) |

### 4.3 At a stage of the round or harvest

Declare `impl.effect.<hook>: (state, player, ctx?) => ActionFlow | void`. The hook names and their order are listed in `shared/cards/card-effects.ts` and in [hooks](architecture/hooks.md#stage-hooks). Every stage hook opens a Stage Dispatch window: one trigger-select per player, with sources frozen at window entry.

The same printed timing goes on the same hook ([ADR 0055](adr/0055-same-timing-sources-resolve-by-a-seat-setting.md)):

| Printed timing | Hook |
|---|---|
| "At the end of each work phase", "at the end of the work phases of rounds N" | `onAllWorkersPlaced` (`E023_Apiary`) |
| "After each work phase", "immediately before the returning home phase" | `onBeforeReturnHome` (`B117_Informant`) |
| "At the start of the returning home phase" | `onStartReturnHome` (`A157_Bohemian`) |
| "In the returning home phase (of each round)" | `onReturnHome` (`D107_Bellfounder`) |
| "Immediately after each returning home phase" | `onAfterReturnHome` (`D018_SteamPlow`) |
| "During each harvest feeding phase", "in the feeding phase of each harvest" | `onHarvestFeedingPhase` (`CWM005_BeeKeeper`) |
| "At the end of each round", "at the end of round N" | `onRoundEnd` (`B053_SculptureCourse`) |
| "After each round" | `onAfterRoundEnd` (`D167_PureBreeder`) |

The gate `shared/cards/__tests__/printed-timing-hooks.test.ts` checks these wordings and the Harvest and preparation ones. A field-phase effect sits before or after the reap by what it reads; a timing served by another mechanism, such as a feeding exchange, is listed there with that mechanism.

- Preparation windows filter sources with the pure `effect.stageEligibility[hook]` (`E111_Recluse`).
- `handHooks` lets a hand card fire, except for `onBuy`, `onEndTurn` and `onBeforeEndGame` (§4.20).
- A harvest-start example is `E110_Dentist` (`onStartHarvest`).
- With the seat setting on (the default), a mandatory effect that only gains non-animal goods or stores goods on a card resolves before the player orders the rest; one that only keeps a record does so in either setting ([ADR 0055](adr/0055-same-timing-sources-resolve-by-a-seat-setting.md)); do not rely on play-zone order. Keep per-harvest bookkeeping in round-keyed card state (`C062_CookeryExtension`; a field selection tagged with its round, `A112_ScytheWorker`) and random draws in an action leaf (`M104_WildHarvest`), never in the stage hook itself.
- A stage hook flow with an optional root makes the whole activation skippable, and a skipped activation never runs the hook, so its writes are lost. To keep a write such as clearing a counter, return the optional leaf inside a `seq` (`G151_BuildingPlanner`).
- Tests: `E090_E127-parity-session.test.ts` reaches the round-4 harvest (§5); `harvest-late-reaction-windows-session.test.ts` orders two same-timing cards both ways.

### 4.4 "You may pay X to get Y"

Return `payGainNode({ cardId, cost, gain })` or `payGainFlow(...)`, an optional `seq` of `pay` then `gain`. The player sees the option plus `__skip__`.

- For a simple optional payment followed by a gain, the engine skips the root if the payment cannot start. If payment buys an action, check the action after reserving the fee before offering the choice (§4.15).
- Return `undefined` when the printed condition fails.
- A card-level `seq[pay, gain]` is the approved shape; the "forbidden shapes" in [hooks](architecture/hooks.md#pay-child-invariants) are about a host action's own `pay` child.
- Examples: `D101_SugarBaker` (with `followUp`) and `E110_Dentist`.
- Test: `D101_SugarBaker-session.test.ts`, with `resolveNonSkipChoice` / `resolveSkipChoice` from `_helpers/trigger-select.ts`.

### 4.5 Reacting to another player

`scope: 'opponent'` or `'any'`. In the handler context, `player` is the acting player and `ownerPlayer` is the card owner. The owner always chooses, and Pass is the owner's.

| Subscription | Untargeted returned flow runs as |
|---|---|
| `actionSpaces` or `place-farmer`, `before` | the actor |
| Rule `actions` `before`; every `immediatelyAfter` / `after` | the owner |

Ways to target a player:

- `targetPlayerId` on a flow node re-owns the whole subtree (actor, payer and chooser). This is the phase-independent form; see `D149_CasualWorker` and `E160_KelpGatherer`.
- `gain` params: `recipientPlayerId` sets the recipient, `payerId` transfers from that player, `recipientMode: 'others'` gives to every other player (`B138_ForestGuardian`, `C051_FishingNet`).
- `actionContext.targetPlayerId` on a leaf works only for `special-effect` and `bonus-vp`.

Tests: `E160_KelpGatherer-session.test.ts` (with `confirmPlayerSwitch`) and `A132_Publican-session.test.ts`.

### 4.6 Persistent modifiers

| Card text | Mechanism | Example |
|---|---|---|
| Pastures hold more animals | `effect.computePastureCapacityModifiers` returning `{ sourceCard, kind: 'additive', apply }` | `A012_DrinkingTrough` |
| Anything costs less, more or something else | the payment pipeline (§4.14) | `A088_HedgeKeeper`, `A143_Stonecutter` |
| Harvest yields more | `registerHarvestCountModifier`; it does not filter ownership, so check the card is played, that its field choice carries this Harvest's round, and that `state.roundPhase` is `field`. Return `crop` when the card names one, because a card field can hold two crops; `harvestExtraFieldCrop` does all of this for "1 more of a crop from each chosen field" | `E073_Scythe`, `W022_VegetableCart` |
| Take a field's crops from the general supply instead | `registerHarvestSupplySubstitution`; it does not filter ownership either. The crops stay on the field, the player gets the amount the field would yield, and those crops do not count as harvested. A choice offers only the fields `plannedReapCrops()` says the reap takes that crop from, asked in `onHarvestFieldPhase` so that start-of-phase count choices are settled | `G067_GiantScarecrow`, `H113_Gardener` |
| Feeding costs less | `registerHarvestFeedingRequirementModifier` (played-only) | `E159_OldMiser` |
| Breeding threshold | `effect.computeBreedThreshold`; the smallest wins | `E084_DollysMother` |
| Animals outside pastures breed (Irrigation) | `effect.computeBreedingPlaces`: animal zones with their water, optionally fewer parents, chosen species, or one birth for all places that share `oneBirthFor`; `getWateredStables()` lists stables with water | `W090_UpgradedStable`, `W060_BreedingStable` |
| Extra room capacity | `effect.computeExtraRoomCapacity` | `B010_Caravan` |

### 4.7 Once per turn, round or harvest

- **Once per Turn:** `isUsedThisTurn` / `markUsedThisTurnLeaf` from `helpers/turn-token.ts` (`A074_StableTree`).
- **Once per round:** check `isUsedThisRound` and return `markUsedThisRoundLeaf` from `helpers/round-token.ts` with the effect; the record holds the round number, so it needs no reset (`W023_HouseBrew`, `W076_ConveyorChute`). Other `special-effect` kinds are `set-extra-data`, `increment-extra-data`, `set-counter` and `increment-counter`.
- **Once per harvest exchange:** `createSingleHarvestExchange` in `helpers/stage-effects.ts` (`B101_FurnitureCarpenter`).
- Test: `D122_ClayCarrier-session.test.ts`.

### 4.8 End-game points

- `effect.computeBonusScore(state, player, { categories })` returns a number (`A098_StableArchitect`).
- Points earned during play use `bonus-vp` leaves.
- Negative points a card waives: `getRuleContributions().negativeScoreCategories` lists the only categories that still score negative. Scoring raises every other negative entry to 0 before other cards read the scores, and skips negative points other cards give that player (`H132_YeomanFarmer`).
- In tests, assert the `cardBonusVp` category of `resp.scores`.

### 4.9 Anytime abilities and conversions

- **Static conversion:** `meta.exchanges: [{ from, to, max?, sourceId, triggers: ['anytime' | 'harvest' | 'bake-bread'] }]` (`C109_SchnappsDistiller`). A `bake-bread` recipe may pay other goods with its grain; each use pays the whole `from`, and `max` counts uses (`G061_PaperOven`).
- **Conditional recipe:** `actions: ['compute-exchanges'], phases: ['computeExchanges']` returning `{ extraExchanges }` (`B101_FurnitureCarpenter`).
- **Restricted exchanges.** Set `actionContext.tradeIds` on the `exchange` leaf to the allowed source IDs. Set `maxTradeTimesBySourceId` for any use limit. Check that preview and menu show the same trades. If the player can afford only an unrelated trade, the optional prompt must stay hidden (`E053_BoarSpear`).
- **Free-form anytime flow:** `actions: ['anytime'], phases: ['anytime']`. The listener `id` is the anytime action ID passed to `takeAnytimeAction` (`D122_ClayCarrier`).
- **Before scoring:** `preScoring: true | 'only'`.

### 4.10 Future goods and offers

- Goods on future round spaces: `futureMeeplesNode` (`A046_ClawKnife`).
- Stables, fences or rooms on future round spaces: entries with `resources: { stable }`, `resources: { fence }` or `roomType`. At that round start the core offers each stable as an optional build, free unless the entry sets `actionContext.exactCost`; other stable discounts still apply (`CWM045_StableDeliveryman`). A `fence` entry only marks the round space: the card holds the fences back with `getRuleContributions().reservedSupply.fence` and offers the build from `onRoundStart` (`G151_BuildingPlanner`).
- A card whose text places Goods on future round spaces declares `meta.placesFutureRoundGoods: true`, also when it places them only later or from the player's own supply. Stables, fences, fields, rooms, people, guests and tiles are not Goods. A reaction to such a card reads the played card's definition (`G047_CrystalBall`).
- Extra food each time the owner places food from the general supply on future round spaces: `getRuleContributions().futureRoundFoodBonus`. The queue point adds that food to every space the placement gives food, as the card's own entries, so the placing card's conditions and removals do not touch it. A request whose food comes from the player's own supply sets `fromPlayerSupply: true` and gets no extra food (`B093_Confidant`, `G140_Acater`).
- A one-time future purchase: `scheduleOffersNode` in `onBuy`, with `scheduledOffersRoundStartFlow` on `onRoundStart` (`D069_SmallGreenhouse`).
- A single-round formula: `effect.timedRules` (`C155_FoodDistributor`).

### 4.11 Taking part of an accumulation space

- `createPartialTakeFromSpaceLeaf({ sourceCard, targetSpaceId, resource, amount })` in `helpers/partial-take.ts` (`B081_Handcart`, `E005_NightLoot`).
- A `collect` leaf takes from `actionContext.targetSpaceId` or the current space when omitted. With no quantity fields it takes the whole pile. For all goods of selected types, use e.g. `actionContext: { targetSpaceId, resourceTypes: ['wood', 'clay'] }`. Taking goods alone creates no placement or space use.
- When a repeated space use collects a fixed amount, pass the goods eligible for that repeat to `createRepeatedCollectionLeaf`. This keeps use reactions and leaves newly returned goods on the space (`CWM048_SundayWorker`). A `collect` listener that requires a space use can check `isSpaceUseCollection(actionContext)` in `helpers/partial-take.ts`.
- For several quantities from one space, pass `resources: { reed: 2, stone: 2 }` in place of `resource, amount`. Include only positive integers. The leaf checks all quantities before taking any goods and emits one `resource.moved` for the whole take.
- Goods a card places on a non-accumulation space go to the next user, even when the text does not say so. Register `nextUserCollects(CARD_ID, resource)` from `helpers/next-user-goods.ts` (`G119_TimberWorker`). If the card then uses that space itself, pay first and place the goods after the use (`H028_DaycareCenter`).
- An empty accumulation space is closed only to placement. When the space had goods as its use started and an effect removed the last of them, the user's own `collect` still runs and takes nothing, and the reactions to that use run as usual. Who removed the goods does not matter: another player's take (`H074_Spinney`) or the user's own card (`E166_Roastmaster`). A card that removes goods this way tests both a space with one good left and one with more.

### 4.12 Goods, animals or crops on the card

- **Goods:** a `store-on-card` leaf, read back with `getStoredResource` and `take-from-card` (`E052_Cubbyhole`). "Take its goods at any time" is `cardResourceWithdrawal` in `helpers/card-resource-withdrawal.ts` (`CWM096_OakCask`). Goods that the card's own `exchange` puts on the card are stored by its mandatory `immediatelyAfter` listener with `fromPlayerSupply: true`: as a later step of the flow, the goods would lie in the supply while an ordinary reaction waits, and the player could spend them (`Major_Moor_BiogasPlant`). `returnCardToBoard` discards the goods still on a card that leaves. Goods on a mill go through `helpers/mill.ts`: `millBonusFlow` puts the bonus of a mill on it, once in a harvest cycle and only while it is empty, and `unloadMillsFlow` brings in the goods of loaded mills and builds their canals (`W039_MillwrightsTools`, `W108_BeatenPath`).
- **Deposits from personal supply:** use `store-on-card` with `params: { fromPlayerSupply: true, food: 1 }` for a transfer to the card (`E027_PiggyBank`). The leaf checks all quantities before moving any goods and emits one `resource.moved`. It accepts positive whole amounts of non-animal goods only.
- **Goods on the farmyard:** a token on an unused space is `farmTokenSelection` in `helpers/farm-token-selection.ts` (`CWM064_Bonre`); one marker per room is `roomFoodMarkers` in `helpers/room-food-markers.ts` (`CWM071_Cookies`).
- **Animals:** `meta.animalHolder: true` with `effect.onComputeAnimalZones` adding a `card:<id>` zone (`B012_Stockyard`).
  Use `buildFarmyardCardAnimalZone()` for capacity supplied entirely by physical farmyard spaces. Pass a `farmPosition` for a holder tied to one tile (`M034_HomeWood`), or supply aggregate capacity (`A011_MudPatch`). See [animal zones](architecture/domain.md).
- **Animals off the farm that only scoring counts:** move them from the supply onto the card's own state with a card-private action that takes only unplaced animals and emits `resource.moved` and return them as `getRuleContributions().heldAnimals`; scoring adds them back for every category and bonus (`CWM057_AnimalNursery`). Newborns are offered in a `reorganize` `before` listener, before the reorganization that settles their birth: `breed` completion reactions run only after it.
- **Crops on a card that still count as the player's:** move them with `pay` plus `store-on-card` and return them as `getRuleContributions().heldCrops`. The grain and vegetable categories add them, and a card that counts a player's crops beyond the supply adds `getHeldCropCount()`; payments and "in your supply" conditions never see them (`G153_HenKeeper`).
- **Crops:** use `makeCardFieldImpl` for revised or classic Card Fields. A card can restrict when its field is sowable (`CFL006_EndiveField`; [cards](architecture/cards.md#card-fields-and-the-logical-field-seam)). A farmyard space that counts as a field while it holds the card's crops uses `registerCardFarmyardFields` and `plantCardFarmyardField` (`B072_LoveforAgriculture`); a planted space the text calls a non-field stays a `non-field-crop-space` state (`M111_NoTillFarming`). In an Irrigation game a Card Field holds no food, except one that passes `water` to `makeCardFieldImpl`: sowing a crop puts that much food on the card, and the food leaves by the rules for a field tile (`W034_Floodplain`).

### 4.13 People left to place and "place another person"

- **People left, last person, all people placed:** read `peopleLeftToPlace()` from `actions/guest-turns.ts`, never `workersAvailable()` alone: a pending Guest is a person left to place (`E131_MarketMaster`, `M057_Taps`).
- **"Place another person":** gate on `peopleLeftToPlace() > 0` and return a `place-farmer` leaf with the card as `sourceCard`, or `spend-worker` for a person on the card. The placement itself offers a family member or a pending Guest (`C042_RavenousHunger`, `D103_CanalBoatman`). When another step comes first, check the `place-farmer` leaf with `canStartGrantedAction` instead (`W076_ConveyorChute`). Constraints come from `computePersonPlacements`, which includes the spaces cider opens in an Irrigation game, and pass `ignoreWorkerAvailability` when no family member is left.
- In both `isDoable` and `computeReplace`, count who will remain **after** the pending placement. Reserve one family member for a normal placement. For a Guest, check eligibility with `findDispatchableGuest` and `guestMayEnter` and exclude that Guest from the projected count. A person from the supply consumes no family member. Once the placement has resolved, count directly (`A094_LazySowman`, `A94_LazySowman-session.test.ts`).
- **Newborns.** Offer payment to put a newborn to work this round only during `work` (`A092_AdoptiveParents`). If growth is allowed during harvest, keep the growth option but omit `holdNewbornOnCard` after workers return home. Use the same context for admission and execution. Check availability next round (`H085_VillageBeauty`).
- Test: `guest-mixed-edition-session.test.ts`.

### 4.14 Costs and payment

Every cost runs through one payment pipeline ([payment](architecture/payment.md)). A card changes a cost by declaring a modifier or answering `computeCosts`; the pipeline then enumerates the payments, so the card never subtracts resources itself. `appliesTo` and `costType` take `construct`, `renovation`, `fencing`, `stables`, `plow`, `occupation`, `major-improvement` or `minor-improvement`.

| Card text | Mechanism | Example |
|---|---|---|
| "Pay X instead of Y", "N of them are free" when building, renovating, fencing, building stables or plowing | `impl.modifiers` with `type: 'trade'`, `appliesTo`, `from`, `to` and `max`. `scope: 'unit'` applies per room, fence or stable, `'action'` once per action | `A016_RammedClay`, `CWM011_Contractor` |
| A discount restricted to a named action | Set `requiresTrueAction: true` on the `computeCosts` listener so granted builds that do not count as actions skip it during cost matching. Use the same `actionContext` when checking and executing the granted build. | `A088_HedgeKeeper`, `A170_Hayward` |
| "You no longer need X" | `impl.modifiers` with `type: 'remove-resource'` | `C014_StrawThatchedRoof` |
| A room price that depends on the house, or a discount per room | `actions: ['construct'], phases: ['computeCosts']` returning `trades` built by `helpers/construct-cost.ts` (`constructUnitPriceTrade`, `constructUnitDiscountTrade`, `constructedRoomMaterial`) | `B126_Carpenter`, `CWM027_Heiress` |
| A renovation discount | `actions: ['renovate-house'], phases: ['computeCosts']` returning `bonuses` built by `helpers/renovation-cost.ts` (`sourcedMandatoryBonus`, `sourcedMandatoryBonusChoices`, `selectedRenovationTarget`) | `D081_RoofLadder`, `B128_Plumber` |
| A flat discount or surcharge on fencing, plowing or another action | `computeCosts` returning a `costs` delta together with `costAttribution` for the same amount; a static gate rejects `costs` without it. Fencing asks once per layout and passes it as `params.newFenceEdges` and `newPalisadeEdges`: count a discount on particular fences from those, and return no estimate when they are absent. Declare on a fence listener what its price change depends on, `fenceCostVariesBy`: `'nothing'` (the same for every layout), `'count'` (how many fences are built), `'edge'` (where each fence stands) or `'pasture'` (a surcharge per new pasture). The check before a fence action then skips layouts whose price it already knows to be unpayable, and knows when two areas or a divided pasture can cost less; without the declaration it prices every single area and can miss a cheaper layout. The check asks whether a price is payable only when its earlier answers do not settle it, and prices each layout with as few palisades as the fence supply and the action allow. So a lower price must never be harder to pay (a trade worth 2 wood needs a second trade for one odd wood, as in `F116_Stonepiler`), and a palisade must never cost less than a fence | `C016_FieldFences`, `C088_CarpentersApprentice`, `G031_ScorchedEarth`, `C037_DwellingMound` |
| Improvements or occupations cost less, or cost something else | `actions: ['improvement']` or `['occupation']`, `phases: ['computeCosts']` with `deriveCardCostCandidate`, built with `PaymentSolver.discountCardCostCandidate`. For the same printed fee the solver drops every payment that costs more of the same goods, so a reduction applies in full and the player sees no smaller one, even when several candidates are returned | `A143_Stonecutter`, `E060_WorkingGloves`, `D096_Furnisher` ("up to 1 <WOOD> less") |
| The card's own cost depends on the game state | `impl.getBaseCosts` | `B036_Bottles` |
| A printed choice between costs | `meta.altCosts` | `A004_Baseboards` |
| "You can use goods from … to pay" | return `paymentResourceProviders` from `computeCosts`. Use `consume.type: 'actionSpace'` for a space or `'cardCounter'` for a resource counter on a player's card. The solver debits the selected source and records the goods actually spent | `B155_ArtTeacher`, [payment](architecture/payment.md) |
| "Use the <FUEL> on this card to heat your House", or other goods as fuel | the same `paymentResourceProviders` from a `computeCosts` listener with `actions: ['heating']`. Each good must cover one `fuel` (`costAmount: 1, paymentAmount: 1`). The heating dialog lists the source in a row of its own, and the player chooses how much each source pays. Card sources pay for the House only, not for fuel that another card demands on top. Heating reads nothing else from `computeCosts`: a card that changes the demand declares `heatingRoomDiscount` or another heating field | `Major_Moor_BiogasPlant`, [Game Variants](architecture/shared-other.md#game-variants) |
| A discount paid for by giving something up, such as returning a room for free fences | `computeCosts` returning a `bonuses` entry whose `choices` include `{ discount: {} }` for declining, with `trackChoiceIndex` and `choiceAffectsState`; a plain `optional` bonus is pruned as the dearer payment. An `after` listener on `pay` reads `bonusChoiceIndex` and gives the thing up | `CWM075_Downsizing` |
| Returning a played card instead of paying the whole cost | `computeCosts` returning `returnInstead: { sourceCard, cardIds }`; the pipeline offers one payment per card, and returning and building stay one purchase. A `pay` listener reads `returnedCardId` and `bonusSources` to spend a once-only use | `G027_Negotiation` |
| Fences kept on the card that "cost you nothing" when you build fences | `getRuleContributions` returning `reservedSupply.fence` and `fallbackFenceSupply` with the counter key; a fence build takes them free once the ordinary supply runs out, including fences granted on play. An optional `before` xor of `reserve-fence-supply` leaves lets the player take them first ([payment](architecture/payment.md)) | `E074_AshTrees` |
| "Discard" goods | For a fixed quantity, pass the goods in `params` to `discard-goods`. Check the same action with `canStartGrantedAction` so a ban on discarding blocks the offer. If only excess goods must go, skip that step when there is no excess. Payment rewards stay silent. | `D107_Bellfounder`, `D129_LumberVirtuoso`, `E086_PenBuilder` |
| "Each time you pay …", "each time another player pays …" | `actions: ['pay'], phases: ['after']`; the context's `costType` names the purpose, and `sumActualPaidResource` / `sumResourcePaid` in `helpers/event-provenance.ts` read the amounts, the first including goods paid from other sources such as a card. Building a room pays through this same `pay`, so do not also reward the payment from a `construct` listener. A discard is not a payment: listen to `events: ['resource.moved']` and check `reason: 'discard'` and the player in `from` | `E122_Cottar`, `D171_SeniorTeacher` |
| Points for goods held at scoring, where each good counts for one card only | `effect.computeCostedBonus` returning `{ cost, score }` levels | `Major_Pottery`, `CWM086_GlassblowersShop` |

For a card that offers or prices fences, check the whole action:

1. Pass the same `actionContext` and `sourceCard` to the fencing admission check and to the leaf. See §4.15 for reserved fences.
2. Check the accept button’s `fencePlan`. Only card cost listeners with `fenceCostVariesBy: 'nothing'` contribute before selection. Show fixed savings, trade rates and limits. Mark optional discounts separately (`G016_ImportedTimber`, `H016_CarpentersBrace`, `F082_VillageSchool`). Check the quote and final payment after selecting edges. When `suppressTerrainRegions` applies, enclosing only terrain creates no chargeable pasture (`G031_ScorchedEarth`).
3. Test a payment choice that reduces wood to zero alongside a second mandatory discount (`CWM075_Downsizing` with `H076_Sawhorse`). Use `capDiscountAtCost` for a reduction that stops at zero. The first choice and its consequence must survive without crediting the second discount. Keep exact substitutions and cost bounds intact.

Tests: `A123_FrameBuilder-construct-session.test.ts`, `E60_WorkingGloves-session.test.ts`, `workshop-timing-payment-session.test.ts`.

### 4.15 Granting an action

A card grants a rule action by returning that action's leaf: `plow`, `sow`, `construct`, `stables`, `fence`, `renovate-house`, `family-growth`, `bake-bread`, `improvement` or `occupation`, and in an Irrigation game `build-canals`, `plant-fruit-trees`, `grow-fruit-trees`, `cut-fruit-trees` or `press-fruit`. The leaf runs that action only; it does not use the Action Space that normally offers it ([actions: effects and internal actions](architecture/actions.md#effects-and-internal-actions)). For all effects of one Action Space without a use of it, return `spaceEffectsFlow` from `helpers/space-effects.ts` (`W059_WaterWheel`, `W030_WaterYoke`).

Check each branch with the same `actionId`, `params` and `actionContext` as its leaf. The helper's `cardId` is the leaf's `sourceCard`. See [card helpers](architecture/cards.md#helpers-under-sharedcardshelpers).

| What the card grants | How to check it |
|---|---|
| An action | Call `canStartGrantedAction` with the current hooks (`helpers/granted-action.ts`). |
| An action after a fee | Use `canStartAfterFee` with `fee` (`D017_DrillHarrow`). Where the target query takes `reserve`, pass the fee there (`CWM023_ForestFarmer`, `C150_ParrotBreeder`). Reserve it once. |
| A custom space with an entry fee | Use both projected arguments from `evaluateWithReservedResources` in `helpers/reserved-resources.ts`. With `G031_ScorchedEarth` and four wood, a visitor to `D170_FoldBuilder` needs three food for one new pasture. The owner needs two. |
| A new one-space pasture | Use `canFenceOneNewSpace` in `helpers/one-space-fence.ts` with the card's restrictions (`CWM099_PigWallow`, `B002_MiniPasture`). |
| Fencing with an optional free supply | Use `canStartFencingWithCardSupply` in `helpers/fence-admission.ts` to try reservations without committing the player's choice (`A170_Hayward`). Count `fallbackFenceSupply` (`E074_AshTrees`). Exclude withheld pieces (`CWM021_FenceDealer`) and pieces given away (`CFL060_VirtuousHero`). |

Pass the same `fencePolicy` to the check and the build. Let the domain validator judge enclosure and shared sides. A natural border can close a pasture without using a piece (`G012_EelFarm`). A player can build on that border now or later. The fence costs a piece and its usual price but creates no new pasture by itself. Count new pastures separately from pieces built (§4.18, [ADR 0074](adr/0074-fence-boundaries-and-adjacency.md)).

- **Price:** `exactCost: {}` makes it free and `exactCost: { food: 1 }` fixes the price. Farm actions read it from `actionContext` (`C149_ResourceRecycler`, `A001_Shelter`); `occupation` reads it from `params` (`C028_TeachersDesk`). The `exactCost` of `build-canals` also holds the limit: `{ wood: 1, max: 3 }`, or `{ max: 1 }` for one free canal. For `improvement`, `params.returnOnlyPurchases` makes the listed purchases require a card from the cost's card alternative and drops other cards' return-instead options; with `exactCost: {}` the returned card is the whole payment, as when `F027_Heatwave` upgrades a Fireplace to a Cooking Hearth.
- **Limits:** `allowedTiles` for `plow`, `construct` and `stables` limits that one leaf to the listed tiles (`G002_BorrowedPlow`, `H002_HouseExtension`, `G089_BarnMaster`), `maxRooms` for `construct`, `max` for `stables` (its `zoneFilter` accepts only `pasture-1`, the 1-space pastures of `A001_Shelter`), `fieldsOnly: true` for a `sow` whose text names a `<FIELD>`, which leaves out planting spaces that are not fields (`D003_Furrows`, `D115_FodderPlanter`), `types` and `params.allowedPurchases` for `improvement` (`A027_OvenSite`), `fencePolicy` for `fence` (`B002_MiniPasture`; [actions: fence policy](architecture/actions.md#fence-segments-and-policy)), `skipRoomCheck` for `family-growth` without room (`B127_Seducer`), `params.selectedOption` (`clay` or `stone`) for the `renovate-house` target, which then offers no target choice even when other cards add targets (`D013_Trowel`). `computeLockedFarmTiles` locks tiles for every farm action, so while it is active it also blocks a plow that another card grants before the build (`B038_FutureBuildingSite`); use `allowedTiles` when only the card's own leaf is limited.
- **Counting as the action:** `actionContext.trueAction: false` says the effect does not count as taking the named action, so "each time you take the X action" reactions stay silent. Leave it out when the card text grants the named action itself ([session: Turn Scope](architecture/session.md#turn-scope-and-action-execution-scope)). On a `place-farmer` leaf it covers only the placement: the person still takes the action of the space it enters.
- **One person using two spaces:** After the first use, call `canUseLinkedSpace(context, use)` before offering the second. Return `createLinkedSpaceUseLeaf(use)` with the same `sourceCard`, `targetSpaceId` and original `personUse` receipt. The second space runs its own actions, costs and use reactions. Both spaces remain occupied until that person leaves. See `helpers/linked-space-use.ts` and `C023_JobContract`.
- **A person on a space:** `place-farmer-on-space` places another person on a fixed space (`CWM061_BackDoor`); `jumpLeaf` in `helpers/jump-leaf.ts` moves a placed person (`A129_Swagman`); `recall-placed-worker` takes one back (`D094_HenpeckedHusband`).

### 4.16 Choices and farm selections

- **One of several effects:** an `xor` flow; give each child a `choiceLabelKey` so the options read differently (`B026_AgrarianFences`). When dynamic filtering leaves one child, return it directly (`CWM018_ExpertBuilder`).
- **A menu of values:** an `emit-choice` leaf with `params.options: [{ value, labelKey, labelParams }]`; `requiresExplicitChoice: true` asks even when one option remains. The answer arrives in `effect.resolveChoice(state, player, choice)`, which may return the next flow, including another `emit-choice` (`B003_Moonshine`, `CWM114_WineCloset`, `CWM045_StableDeliveryman`).
- **Dynamic menus.** Use the same candidate function when opening a card's menu and in `projectInteractionRequest`. For `emit-choice`, pass the issued and current options to `refreshChoiceOptions`. It retains the order, disables stale options and appends new ones. After an anytime action, `CWM045_StableDeliveryman` can run out of stables and keep only Stop enabled. `CWM074_Donkey` can gain a new pasture. If extra goods from an anytime action or a sale completed by another seat remove the final target, `CFL047_FarmLawyer` checks `afterAnytime` and offers Continue to finish without a target.
- **Farmyard tiles:** a `selection` leaf with `actionContext: { selectionKind: 'farm-position', selectionEffect, minSelections, maxSelections, selectableTiles }`, and `registerSelectionEffect` / `registerSelectionValidator` from `shared/actions/helpers/selection-effect-registry.ts` for what the pick does and which picks are legal (`A070_LiftingMachine`, `CWM103_Raspberries`). If the pick is an unused space, add `registerSelectionCandidates`, so that the offer and the open prompt follow spaces that an anytime action frees or fills (`M064_FamilyBurialPlot`). Tests answer with `commitSelectionChoice(i, { positions: ['row-col'] })`. When an accepted optional `sow` already fixes one field and one crop (`minSelections: 1, maxSelections: 1`), set `actionContext.autoResolveSingleSelection: true` so accepting sows immediately (`E070_CropRotationField`, `CWM014_CropRotator`).

### 4.17 Making an action possible or forbidden

| Card text | Mechanism | Example |
|---|---|---|
| "You can no longer use …" | `phases: ['isDoable']` with `globalQuery: true`, returning `{ doable: false }` when `context.actionId` names the space | `D050_ForeignAid`, `CWM020_FarmSchoolGraduate` |
| "You can take action X even without …" | `phases: ['isDoable']` on that action, returning `{ doable: true }` only when `context.doable` is false and the card supplies what is missing | `A065_SeedPellets`, `D014_HammerCrusher` |
| "You can use an occupied space", other extra placement targets | `actions: ['place-farmer'], phases: ['computeArgs']` returning `extraOptions` whose value starts with `OCCUPIED_SPACE_CHOICE_PREFIX`. An accumulation space its occupant emptied stays closed to `isDoable`; a different reward there is a `computeReplace` on that space, which tells the arriving person by `actionSpaceUse.personUse` | `A025_Bassinet`, `CWM016_Diplomat`, `CWM013_Cowboy` |
| "You cannot play this improvement", or goods required before buying it | An `improvement` `isDoable` listener checks `context.choice` (the card ID) and returns `{ doable: false }` or `{ reserveResources }`. A `before` listener on `pay` moves any goods owed before purchase. | `B176_VillageIdiot` |
| "You can also buy … there" | Only `computeChoiceCandidates` on `improvement` can add purchase candidates. Return them in `extraOptions` for the usual admission checks. | `C027_Blueprint` |

### 4.18 Reading what happened

| The card needs | Read | Example |
|---|---|---|
| Rooms or stables this action built | `helpers/construction-events.ts` (`getRoomsBuiltThisAction`, `getActionRoomConstructions`, `getActionStableConstructions`) | `A093_BedMaker`, `CWM060_Attic` |
| Fences this action built, tiles newly fenced | `helpers/fence-events.ts` (`hasOrdinaryFenceBuiltEvent`, `countNewFenceEdges`, `getActionNewlyEnclosedPastureTiles`) | `CWM026_HedgeMaster` |
| Canals this action built, the farm before and after | `helpers/canal-events.ts` (`countCanalsBuilt`, `getActionCanalOperations`; `positions` holds the spaces beside the new canals) | `W082_DrainageGrate`, `W059_WaterWheel` |
| Fruit trees planted or cut | `helpers/fruit-tree-events.ts` (`getPlantedFruitTreeTiles`, `getCutFruitTrees`, `wasCutByCard`). A "level-4" tree is one that `isFullGrown(player, tree)` in `shared/domain/fruit-trees.ts` accepts, because a card can lower the full level | `W065_ManuredPit`, `W025_GraftingKnife`, `W075_PruningShears` |
| Fruit this action turned into food or cider | `countFruitTurnedInto` in `helpers/fruit-exchange.ts`; fruit baked as bread counts only for a listener that also names `bake-bread` | `W102_FruitCores`, `W106_HandPress` |
| Farmyard spaces that became used | `events: ['farm.spacesUsed']` with `getActionNewlyUsedTiles` in `helpers/farmyard-events.ts` | `A040_PottersYard`, `CWM103_Raspberries` |
| An amount gained or paid over the work phase, including before the card was played | `workPhaseTallyListener` and `readWorkPhaseTally` in `helpers/work-phase-tally.ts` (§4.20) | `A053_Claypipe`, `F117_WoodGatherers` |
| What was built earlier in this Turn | `helpers/action-snapshot.ts` | `A074_StableTree` |
| Which person of the round uses the space | `getSpaceUsePersonPlacementOrdinal` and the other queries in `helpers/round-placement.ts` | `A163_BuildingExpert` |
| Cards a player has in play, by type or capability | `helpers/card-type.ts` (`collectCardsAs`, `playerHasCardCapability`); counts frozen at the trigger use `helpers/trigger-snapshot.ts` | `B133_VillagePeasant`, `B049_Scales` |
| Whether a space is a Lessons space | `isLessonsSpaceId` in `helpers/lessons-spaces.ts` | `D171_SeniorTeacher` |
| Whether a space has a mill on it | `isMillSpace` in `helpers/action-space-categories.ts` | `W072_HopperFloor` |
| The minor improvement drawn by drinking with a friend | `recordHandBeforeDraw` and `getCardDrawnWithFriend` in `helpers/drink-with-friend.ts` | `W117_ToolLoan` |
| The card's own counters, flags and data | `helpers/card-state.ts` (`readCardExtraData`, `isCardFlagged`) | `D122_ClayCarrier` |
| Used and unused farmyard spaces | `getUsedFarmyardTileKeys` in `shared/domain/farmyard-usage.ts`; a card never counts the grid by hand. To place something on an unused space, offer `getUsableFarmyardTilePositions(player)` from the same file, which leaves out spaces that a card locks | `B038_FutureBuildingSite`, `CWM103_Raspberries`, `H118_LandscapeArchitect` |
| The animals a player has placed, by type | `getAssignedAnimalsByType(player, state)` in `shared/domain/animals.ts`, which includes animals on cards and those another player's card holds for them. `farmyardAnimalCounts` in `helpers/farmyard-animals.ts` leaves out animals on cards that are not part of the farmyard | `B039_Loom` |
| Whether the player can house their animals | `canAccommodateAllAnimals` and `computeAnimalZones` in `shared/domain/animal-zones.ts` | `D036_BreedRegistry` |
| Events of this action or of the whole transaction, and who triggered the reaction | `context.actionEvents`, `context.transactionEvents`, `context.eventQuery`; `context.triggerPlayer ?? context.player` | `D171_SeniorTeacher`, `A132_Publican` |
| Goods a player got, by any route | `actions: ['collect', 'gain', 'receive', 'exchange', 'reap']`, `phases: ['after']`. All but the exchange emit `resource.moved` (`hasResourceMovedToPlayer`); an exchange emits only `resource.exchanged` (`hasExchangeGained`). Check the recipient, not the acting player; `hasExchangeGained` leaves that to its predicate (`gainedTo`). `reap` covers only an extra field phase; for a Harvest also answer `onAfterReap` and read `harvestReapSummary[player.id].resources` | `B021_HayloftBarn` |
| What a reap took | `actions: ['reap']`: `immediatelyAfter` runs once per crop with `extraData.crop` and `amount`; `after` runs once with `extraData.reapedCropAmounts`. `getReapedCropAmount` in `shared/actions/helpers/reap-listener.ts` reads the latter. In an Irrigation game the amounts include the `fruit` of trees, without an `immediatelyAfter` of its own; `getTreeFruit` reads that part (`W074_PolePruner`). Food taken from fields is no crop: it is `fieldFood`, here and in `harvestReapSummary[player.id]`. `countReapedGoods` adds up everything harvested. A plain `gain` of a crop is not a reap | `B132_EstateMaster`, `G167_BargainingHarvester` |
| A card handed into a player's hand by another player, by any action (passing on play, `pass-minor-card-to-left`, a card such as `H025_Dismissal`) | `events: ['card.passed'], phases: ['after']`; read `fromPlayerId`, `toPlayerId` and `cardId` of each `card.passed` in `context.ownActionEvents ?? context.actionEvents`, one event per card | `M093_FarmhandsQuarters` |
| A played card that moves in front of the player to the left | the `pass-minor-card-to-left` leaf with `params: { cardId, intoPlay: true }`. The points it earned stay with the player who leaves it; the new owner gets a fresh card state whose `ENTERED_PLAY_ROUND_KEY` holds the round. `card.passed` carries `intoPlay`, so a card that waits for cards reaching a hand skips it | `W101_SaucerOfMilk` |

### 4.19 Less common seams

| The card needs | Seam | Example |
|---|---|---|
| An Action Space on this card or one per host card | `registerPlayerActionSpace` with `createDefinition` or `createDefinitions`. Registration only defines the space: `onBuy` adds the missing spaces from `createPlayerActionSpaces(state)` by ID, and so does acquiring a new host. Without that the space appears only after a saved game is reloaded, so test that it can be used right after the card is played (`A039_Chapel`). | [Player Action Spaces](architecture/cards.md) |
| An extra turn or person this round | `effect.contributeExtraTurn`, with `extraTurnBeforeWorkers` when it comes before the player's own people; `timedRules` for one scheduled in a later round | `E093_Motivator`, `A022_Telegram` |
| A Guest | `grantGuestLeaf` / `grantImmediateGuestLeaf` in `helpers/guest-flow.ts` | `CZ314_Keg`, `CI073_Guest` |
| Points that several players can earn | `effect.computeSharedPostScore` returning `{ playerId, score }` entries | `A135_AnimalReeve`, `CWM087_GoldMedal` |
| A limit on which animals a card zone keeps | `effect.getInvalidAnimals` | `B011_Feedyard` |
| Pastures that hold several species | `effect.onComputeAnimalZones` setting `allowedAnimalType: null` and `maxAnimalTypes` on the pasture zones ([ADR 0056](adr/0056-pastures-retain-counts-per-species.md)) | `CWM084_FriendlyPastures` |
| Extra places in pastures or stables for one species only | `effect.onComputeAnimalZones` adding to `reservedCapacity` of the zone | `H011_ShepherdsPipe` |
| A farmyard space that needs no fence between it and a pasture | `addFarmyardSpaceState` with `pastureBorder` ([Farmyard](architecture/domain.md)) | `G012_EelFarm` |
| Sowing another good on ordinary fields, as if it were grain | `effect.getRuleContributions` returning `farmyardFieldCrops`; Card Fields keep their own crops | `CWM104_ReedNursery`, `G116_VineyardLabor` |
| Sowing another crop wherever vegetables can be sown | `effect.getRuleContributions` returning `cropsSownLikeVegetable`; it also opens Card Fields for vegetables, but not a sow action limited to named crops | `W087_BerryBushes` |
| Field tiles that need no water, or need not touch other fields (Irrigation) | `effect.getRuleContributions` returning `fieldTileRules` with `dryTilesSowable` or `wateredTilesStandAlone` | `W089_FertileSoil`, `W057_SurveyorsChain` |
| Another last level, or more fruit, for fruit trees | `effect.getRuleContributions` returning `fullTreeWood` (the smallest wins) or `harvestFruitPerFullTree` (the largest wins, in the field phase of a Harvest only) | `W116_PlumOrchard`, `W044_SpringBlossom` |
| Other payments for canals or fruit trees | `computeCosts` on `build-canals` or `plant-fruit-trees` returning trades. For a price on one Action Space, test `isPartOfSpaceUse(actionContext, spaceId)`: it holds in the use and in the check whether the space can be entered, but not for the same effect granted by a card. `scope: 'unit'` replaces the price of each canal or tree; `scope: 'action'` with `max` counts per use of the space | `W093_SolidSubstitute`, `W043_NaturalPhilosophy` |
| Taking canals away, for goods or to lay them again | the `reroute-canals` leaf ([Farmyard](architecture/domain.md)) | `W131_EelTraps`, `W111_CanalRealignment` |
| Sowing on other tiles, or a different amount | `effect.onComputeSowableFields` with `onSowExtraField`; `effect.modifySowAmount` | `B072_LoveforAgriculture`, `CFL001_FarmCart` (occupied field at its original coordinates), `E071_CowPatty` |
| The owner must take the field phase of each Harvest | Declare `meta.forbidsHarvestFieldPhaseSkip`. Check this capability before offering a field-phase skip. | [Card capabilities](architecture/cards.md#naming-capabilities-and-boundaries) |
| Goods the player may want to keep until the harvest | `effect.preHarvestGoodsWanted` | `A061_WinnowingFan` |
| A read-only fact that shared rules add up, such as reserved pieces or a score adjustment | `effect.getRuleContributions` | `E159_OldMiser`, `CWM021_FenceDealer` |
| Rewriting a request the card's own action raised | `effect.projectInteractionRequest` | `C127_Lover` |
| A stack of goods on the card | `push-to-card-stack` / `pop-card-stack` leaves with `presentation: { stack: true }` | `CWM022_FoodConnoisseur` |
| Putting goods back on an Action Space | Pass the triggering space's ID (`context.space.id`) as `targetSpaceId` to `returnToSpaceLeaf` or `returnToSpaceThenGainFlow` in `helpers/pay-gain-node.ts`. An extra placement can trigger on a different space from the original one. For a partial take from another space, use the source on the movement receipt. | `A164_WoodWorker` |
| Returning a built stable | `helpers/stable-removal.ts` | `CWM069_ChangingPlans` |
| Pledging an improvement: its printed points score 0 and it can no longer leave play | a `special-effect` leaf with `kind: 'pledge-improvement'` | `CWM039_Pawnbroker` |
| Returning an empty field tile or a room built this game | `helpers/field-removal.ts`, `helpers/room-removal.ts`; a card that marked the tile subscribes to `farm.tilesRemoved` | `CWM099_PigWallow`, `CWM075_Downsizing`, `CWM060_Attic` |
| Rehousing animals after the card changes where they may live | a `reorganize` leaf | `CWM074_Donkey`, `E083_ShepherdsWhistle` |
| A cooking improvement | `meta.isCookery: true` with `exchanges` | `A060_OrientalFireplace` |
| Public markers on the card or the farm | `presentation`, or `effect.getStatePresentation` for computed markers | `CWM050_TapestryWeaver` |
| Text shown on the card | a `set-infobox` `special-effect` leaf; text that names players passes `{ text }` / `{ playerId }` parts, never `player.name` | `A173_ClayThief`, `D159_ReedSeller` |
| A state change of the card's own that no standard leaf expresses | a card-private action: `registerAdHocAction` in `shared/actions/helpers/ad-hoc-action-registry.ts`, with an id that starts with `card_`; goods still move through the standard leaves ([actions: effects and internal actions](architecture/actions.md#effects-and-internal-actions)) | `A040_PottersYard`, `E073_Scythe` |

### 4.20 What happened before the card was played

Some effects read what happened before the card was played, such as the goods gained so far in the work phase. The card records it itself while in hand; never search `state.events` or add a global statistic for it. A fact the state already keeps, such as the people placed this round (`helpers/round-placement.ts`) or the ovens in play, needs no record.

| To record | Write | Example |
|---|---|---|
| An amount gained or paid over the work phase | `workPhaseTallyListener` with the `actions` to count, read with `readWorkPhaseTally` | `A053_Claypipe`, `F117_WoodGatherers` |
| An amount at the start of the work phase | `startWorkPhaseTally` returned from `onWorkStart`, with that hook in `effect.handHooks`; read with `readWorkPhaseTally` | `F118_ParquetSetter` |
| Which action spaces were used this round | `spaceUseRecordListener`, read with `readRoundRecord`; for the last space only, `lastWorkPhaseSpaceListener` with `readLastWorkPhaseSpace` | `F102_CowboyAndMother`, `D176_Woodshacker`, `H112_Returnee` |
| What stood when the round began | `keepRoundRecord` returned from `onPreparation`, with that hook in `effect.handHooks`. A card drawn during the round has no such record, so a hand listener also makes it before the action that changes the fact. Read with `readRoundRecord` | `F029_Birthstone` |
| Whether an action was taken this round | a listener with `zones: ['hand', 'played']` and `mandatory: true`, returning `countCardUse: false` | `G021_StoryBooks` |
| Whether something was built and has since left play | the same listener; it records while `ownerCardZone` is `'hand'` and pays out once played | `F109_BreadCarrier` |
| Begging markers that came from other sources | `beggingSourceListeners`, read with `returnableBegging` (`helpers/begging-sources.ts`) | `CWM006_Borrower` |

The helpers for one work phase are in `helpers/work-phase-tally.ts`, those for one round in `helpers/round-record.ts`.

- Record with a returned `special-effect` leaf (`kind: 'set-extra-data'`). For a fact of one round, put `state.round` in the value and compare it when reading, so nothing needs a reset. The value holds ids and amounts, never an object taken from the state (Purity).
- In hand the card only records: the other players would notice goods or a prompt. A record settles by itself as soon as its window opens ([ADR 0055](adr/0055-same-timing-sources-resolve-by-a-seat-setting.md)), so return it only while its condition holds (`A095_Angler`). `onBuy` writes the infobox when the card is played.
- An occupation can change hands before it is played (`B003_Moonshine`), and its record stays with the earlier holder. In hand it records every player and reads the records of all holders. The leaf sets `silent: true`, or its events name the card after the pass. The helpers in the table do all of this.
- Accepted limit: what happened before the card entered a hand is not counted, as when `PS03` draws it during the work phase.
- Only the listed `actions` count; §4.18 lists every route goods can take. When another card changes `player.resources` directly, fix that card (Standard leaves).
- A listener that records in the `before` phase of an action space also sets `beforeAdmission: 'triggerOnly'`, or the record opens a space the holder cannot use, and writes through `ownerSpecialEffect`, because that flow runs as the acting player. `spaceUseRecordListener` does both.
- Tests: `work-phase-tally-session.test.ts` and `round-record-session.test.ts` play the card mid-round, pass it on and undo a counted action. Add the card to `hand-card-state-privacy-session.test.ts`, which compares what the opponent receives with and without the record.

## 5. Session tests

Every card test covers at least one **positive** scenario, where the effect fires and changes state, and one **negative** scenario, where it must not fire: the card is not in play, another player triggers it, the player declines, or the cost cannot be paid. [CARD_TEST_TEMPLATE](CARD_TEST_TEMPLATE.md) lists what to record and assert. Workshop browser tests name each case `positive: …` or `negative: …`; a run passes only with at least one passing test of each kind.

Choose the [Session cases for the card's abilities](CARD_TEST_TEMPLATE.md#45-session-cases-by-card-ability). For a denied action, check both the offer and the submitted command. Assert that rejection leaves state unchanged. For a dynamic menu, open it, take an anytime action, try a stale answer if one exists, then submit a current choice or finish (`anytime-stale-resource.test.ts`).

**Repository Session tests** (`server/__tests__/*-session.test.ts`):

- Build with `createWorkSession({ seed, options: { playerCount: 2 }, configure })` from `_helpers/session-fixtures.ts`. In `configure`, set `occupationPlayed` / `minorPlayed` or the hands, resources, `cardStates` and `round`. Irrelevant hands are `['__test_placeholder__']`.
- To reach the round-4 harvest, set `state.round = 4`, give food, call `markAllWorkersUsed` for every player, then call `autoAdvanceRoundEnd(session, { onChoice })` (`_helpers/round-end.ts`) or `performRoundEnd()`. `enterFeeding` stops at feeding.
- To answer prompts, call `resolveChoice(i, value)`. `'__skip__'` declines an optional node and `'__pass__'` passes a trigger-select. `confirmPlayerSwitch` submits as `request.fromPlayerIndex`. Farm selections use `commitSelectionChoice`.
- When a listener consumes one item from a list, start with at least two. Check the remaining item and its resources, and repeat with the other player acting (`G104_MasterOfNone-session.test.ts`).
- Assert `ok` / `error`, players' `resources` and `cardStates`, `interaction.stateId` / `request.kind` / `playerIndex`, `resource.moved` events with `sourceCardId`, `log` and `scores`.

**Workshop browser tests** run in `client/local-sandbox/card-test-runtime.ts`:

- The runtime injects `test(name, fn)`, Chai `expect`, `createSession()` and `helpers` (`emptyResources`, `setActiveWorkerCount`, `setWorkersAtHome`). Imports are rejected.
- `createSession()` returns a two-player `GameCore` at round 1, work phase, idle, seed 42, with placeholder hands.
- Put the card in play with `session.devPlayCard(0, CARD_ID)`. Adjust state with `getState()` and `loadState(state)`.
- A failed command's error is appended to the failing test's message. Examples: `client/local-sandbox/__tests__/card-test-runtime.test.ts`.
