# 63. Card rulings and implementation decisions moved out of code comments

- Status: Accepted
- Date: 2026-12-06
- Builds on: [ADR 0061](0061-source-code-carries-no-comments.md)

## Context

These decisions lived in comments in card files, card helpers and card tests until ADR 0061 banned comments. This record keeps the ones a maintainer would likely get wrong or undo. The code is the source of truth for behaviour; this ADR is the source for the reasons. Decisions already recorded in another ADR, `docs/architecture/`, `docs/CARD_AUTHORING.md` or `docs/card_implementation_status.md` stay there.

## Decision

### Rulings and reference alignment

- **`C032_AbortOriel` counts cards in front of every player, the owner included, before the card is played.** The card may be played as the fifth card, so the owner's own count excludes it; the card is unplayable once any player has five or more. `shared/cards/C/C032_AbortOriel.ts::C032_AbortOriel`.
- **`C080_RockyTerrain` treats playing a card with `isField` as plowing a field.** This is the reference ruling; the card listens after `plow`, `improvement-any` and `occupation`, and the latter two only fire for a played card with `isField`. Field-only occupations carry `isField` purely as metadata. `shared/cards/C/C080_RockyTerrain.ts::C080_RockyTerrain`, `shared/contract/cards.ts::isField`.
- **`buyableOnlyVia` mirrors the reference `isBuyable` gate.** A minor that sets it (`A010_WoodenShed`) cannot be bought through the `minor-improvement` space, only through `improvement-any` or direct card-effect plays. `shared/contract/cards.ts::buyableOnlyVia`.
- **`B159_LieutenantGeneral` infers "adjacent to an existing field" from the field count.** Once a player has a field, `getPlowableTiles` enforces adjacency, so having two or more fields after the plow satisfies the condition. `shared/cards/B/B159_LieutenantGeneral.ts::B159_LieutenantGeneral`.
- **`D100_LordoftheManor` scores over the reference whitelist only.** The categories are fields, pastures, grains, vegetables, sheep, pigs, cattle and fenced stables; the card text says the bonus point also applies to 4 fenced stables. `shared/cards/D/D100_LordoftheManor.ts::computeBonusScore`.
- **`D001_ZigzagHarrow` candidates are not limited to in-bounds or unoccupied tiles.** This matches the reference exactly; plow validation rejects unusable targets later. `shared/cards/D/D001_ZigzagHarrow.ts::computeZigzagCandidates`.
- **`B089_Groom` emits its optional stables leaf at round start even with no wood.** Like the reference, payability is checked only when the player chooses to act. `shared/cards/B/B089_Groom.ts::B089_Groom`.
- **`C053_GypsysCrock` counts only trades from cooking sources, through the `trade-applied` synthetic event.** Diffing exchange totals would count non-cooking exchanges such as selling stone for vegetables. `shared/cards/C/C053_GypsysCrock.ts::C053_GypsysCrock`.
- **Stone-house bonus cards are exclusive: only the highest-scoring one contributes.** This is the reference `bonusStoneRoom` rule; `C030_HalfTimberedHouse` and `D034_LuxuriousHostel` carry it. `shared/cards/helpers/stone-house-bonus.ts::getStoneHouseBonusScore`.
- **Dual-type minors keep their printed type for scoring.** `cardCountsAs` serves prerequisites, cookery and baking accounting, but scoring does not call it, so such a minor stays in `minorPlayed` and earns its VP once. `shared/cards/helpers/card-type.ts::cardCountsAs`.
- **`D025_WitchesDanceFloor` is a minor, an occupation and the Fireplace at once.** `countOccupations` already includes it through `extraOccupationsFromCards`, so one play increments both `totalMinorBuilt` and `totalOccupationBuilt`. `server/__tests__/D25_WitchesDanceFloor-stats.test.ts::file header`.
- **`B072_LoveforAgriculture` sown pastures are fields; `M111_NoTillFarming` planted spaces are not.** Field-reading cards see the pastures and their crops score. The 2018 text says the M111 spaces are "not considered fields but still unused". `server/__tests__/card-farmyard-fields-session.test.ts::farmyard fields`.
- **Farmers of the Moor costs follow the 2018 revised printings,** checked against the Japanese AgricolaDB revised entries, not the 2009 costs (#2068). `server/__tests__/moor-printed-costs-session.test.ts::CASES`.
- **`CWM004_BargainingBakerr` defines an Oven by its baking symbol and printed name,** as the printed rule does. `shared/cards/classic/CWM/CWM004_BargainingBakerr.ts::CWM004_BargainingBakerr`.
- **`CWM110_StorageShed` triggers on the Minor Improvement action, so a major played on it still counts** (WM ruling). `shared/cards/classic/CWM/CWM110_StorageShed.ts::CWM110_StorageShed`.
- **`CWM006_Borrower` returns consume feeding begging markers first, then markers the card issued.** `CWM056_Almshouse` reads begging cards received for feeding in order, so a discard before any feeding marker exists removes a card-issued marker, not a later feeding one. `shared/cards/classic/CWM/CWM006_Borrower.ts::CWM006_Borrower`, `shared/cards/classic/CWM/CWM056_Almshouse.ts::CWM056_Almshouse`.
- **`CWM036_MasterCook` does not count Guests or supply people** (Guest Room, Lady-in-Waiting) as family members. `shared/cards/classic/CWM/CWM036_MasterCook.ts::CWM036_MasterCook`.
- **`C025_SteamMachine` never consumes a Guest.** A Guest still to be placed on a legal space makes any later placement the last one, so the trigger is skipped. `shared/cards/C/C025_SteamMachine.ts::listener`.
- **`A026_SleepingCorner` counts a Guest as a placed person** on a space although it is none of the owner's family tokens. `shared/cards/A/A026_SleepingCorner.ts::computeArgsListener`.
- **`CFL013_GiftTable`: ordinary payments use other sheep first; paying the last sheep ends the gift.** `shared/cards/classic/CFL/CFL013_GiftTable.ts::onPay`.
- **`CFL017_BobbinTable`: skipping your own harvest does not change when a global harvest begins.** `shared/cards/classic/CFL/CFL017_BobbinTable.ts::CFL017_BobbinTable`.
- **`CFL047_FarmLawyer` keeps the face-down card identity in server-only `extraData`.** Even the owner must not learn it. `shared/cards/classic/CFL/CFL047_FarmLawyer.ts::CFL047_FarmLawyer`.

### Card flows and the engine seams they use

- **`C112_Thresher` buys grain in a `before` listener on its three trigger spaces and adds an `isDoable` listener on `sow`.** The reference raises sow/exchange doability when the player has 1 food. Without it a player with 0 grain, 0 vegetables, food and an empty field cannot start Grain Utilization at all, because `canSow` returns false. `shared/cards/C/C112_Thresher.ts::C112_Thresher`, `server/__tests__/C112_Thresher-session.test.ts`.
- **`C140_PackagingArtist` replaces the minor-improvement action with Bake Bread, not alongside it.** It registers `computeReplace` and `isDoable` on both `minor-improvement` and `improvement-any`; `computeReplace` returns decline plus an `alternativeFlow` bake-bread leaf, and `isDoable` forces doable so the space works with no minor in hand. Both handlers return early when `actionContext.checkedReplaceAction` is set, because `buildReplaceChoiceFlow` marks the original leaf with it but does not add this listener to `skipComputeReplaceListenerIds`; without the guard the XOR is inserted forever. `shared/cards/C/C140_PackagingArtist.ts::C140_PackagingArtist`.
- **`A092_AdoptiveParents` suppresses its anytime grow while the player is inside its own extra-turn XOR.** Otherwise a player could promote and park an offspring, then forfeit the extra turn, double-dipping a placement and bypassing the use/forfeit choice. The pull model itself is [ADR 0001](0001-a92-adoptive-pull-model-extra-turn-hook.md). `shared/cards/A/A092_AdoptiveParents.ts::anytimeGrowListener`.
- **`A123_FrameBuilder` splits construction into two `scope: 'unit'` TradeModifiers (one per house type).** Each room can then use the replacement at most once. Renovation stays a BonusModifier because a renovation is one action with mutually exclusive choices. `shared/cards/A/A123_FrameBuilder.ts::A123_FrameBuilder`.
- **`A151_Minstrel` uses `viaCardJump` in worker-less mode (`jumpLeaf` without `workerId`).** The engine then expands the target space's full flow, so accumulation clearing, third-party listeners, ReplaceHook, `computeCosts` and `isDoable` behave as for a direct placement. `shared/cards/A/A151_Minstrel.ts::A151_Minstrel`.
- **`B027_Toolbox` ignores builds made in the work-end window (`onAllWorkersPlaced`).** That window follows the last Turn, so a build there counts for no Turn. `shared/cards/B/B027_Toolbox.ts::setFlagHandler`.
- **`C051_FishingNet` enforces the opponent's mandatory food payment with an `isDoable` listener on the Fishing `collect` action.** The reference uses a PAY that must succeed. `applyIsDoable` serves both UI greying and `takeAction` rejection, so no main-path change is needed. `shared/cards/C/C051_FishingNet.ts::isDoableListener`.
- **`C126_Excavator`'s listener is marked mandatory.** The wood and clay gain is guaranteed and only the inner pay/stone branch is optional; the flag hides `__pass__` from the PARALLEL select-trigger prompt so the player cannot skip the guaranteed effect. `shared/cards/C/C126_Excavator.ts::listener`.
- **`C148_MudWallower` derives pigs held on the card as total boars minus pasture, house and stable boars.** Each pig that leaves the card permanently reduces capacity; pigs returning later do not restore it. The zone formula also stays correct on the reorganization path, where zones change but total boars do not. `shared/cards/C/C148_MudWallower.ts::computePigsInC148`.
- **`C150_ParrotBreeder` tracks the right neighbour's latest actual target, including moves.** Settlement of an enclosing use must not overwrite a later target. `shared/cards/C/C150_ParrotBreeder.ts::C150_ParrotBreeder`.
- **`B129_Seatmate` and `C150_ParrotBreeder` read seats from the `state.players` array index.** No persistent position field exists because nothing reorders the array after `createInitialPlayers`; any change that reorders `state.players` (unshift, splice, sort, reverse) must audit both cards. With 4 players the opposite seat `(ownerIdx + 2) % 4` blocks injection; with 3 every non-owner is a neighbour. `shared/cards/B/B129_Seatmate.ts::computeArgsListener`.
- **`D013_Trowel` renovates to stone through a renovate-house leaf with `selectedOption: 'stone'`.** `computeChoiceCandidates` injects the stone target for wooden houses, and `computeCosts` adjusts food and reed on the stone path. It also publishes a prohibitive cost on the sibling `clay` probe so the engine filters it and stone is the single auto-resolved target. `shared/cards/D/D013_Trowel.ts::D013_Trowel`.
- **`D060_LargePottery` reads post-solve remaining clay in `computeBonusScore`.** The solver has already subtracted costed-bonus reservations from `playerForBonus.resources`. `shared/cards/D/D060_LargePottery.ts::computeBonusScore`.
- **`D092_ChildOmbudsman` increments its negative-score counter through the `special-effect` leaf inside the optional SEQ.** The mutation then happens only if the player accepts; writing it in the handler would fire on a declined SEQ. `shared/cards/D/D092_ChildOmbudsman.ts::afterPlaceFarmerListener`.
- **`D134_OysterEater` stores the skipped placement as a remaining count in `extraData.skipNextPlacement`.** `onBeforePlayerTurn` consumes and decrements it and returns `skipTurn`, mirroring the reference `Globals::setSkipNext`. `shared/cards/D/D134_OysterEater.ts::listener`.
- **`D137_TradeTeacher` pre-enumerates its purchases as an optional XOR.** The 6 single and 15 distinct-pair options enforce "up to 2 different goods" without dynamic multi-select infrastructure. `shared/cards/D/D137_TradeTeacher.ts::D137_TradeTeacher`.
- **`D160_Midwife` relies on `recordRoundPlacement` running before the `after` hook.** The just-placed person is already counted, so the opponent's first person is exactly one placement. `shared/cards/D/D160_Midwife.ts::listener`.
- **`E053_BoarSpear`'s boar-to-food exchange has `triggers: []`.** It never appears in the ordinary anytime cookery window; only the acquisition listener can open it. `shared/cards/E/E053_BoarSpear.ts::E053_BoarSpear`.
- **`M085_OvenInstallation` counts as an oven for Oven Damper scoring (`ovenIdentity`) but is not a Firewood build trigger (`firewoodBuildTrigger` false).** `shared/cards/M/M085_OvenInstallation.ts::M085_OvenInstallation`.
- **`CFL004_EducationalBuilding` must handle re-entrant placements.** A recalled person may act again before the first space's after listeners have resolved. `shared/cards/classic/CFL/CFL004_EducationalBuilding.ts::CFL004_EducationalBuilding`.
- **`CFL034_FranciscanMonk`'s disclosure flow ends without a mandatory leaf.** A mandatory leaf after the disclosure would close the pre-scoring window. `shared/cards/classic/CFL/CFL034_FranciscanMonk.ts::CFL034_FranciscanMonk`.

### Shared card helpers and contracts

- **Card random rolls use one seed stream per roll, with `rngTick` incremented on each new roll.** Results are cached by `(cardId, key)`, so replay reads the cache without advancing `rngTick` and reproduces identical outcomes. The caller sets `state.pendingUndoBoundary` when the player sees the pick. `shared/cards/helpers/card-random.ts::rollCardRandom`.
- **Acquisitions count at the emitting host, not again in a parent's aggregate receipt.** Older retained activations carry only the original action/transaction receipt, so the lookup falls back to it. `shared/cards/helpers/event-provenance.ts::hasActionSpaceAcquisition`.
- **Major cards may not register `onBeforePlayerTurn`.** It returns `{ skipTurn?: boolean } | void`, while `applyMajorEffectForImprovement` assumes every hook returns an `ActionFlow`. `shared/cards/major/types.ts::MajorEffectHook`.
- **Unknown `players` formats fail open (eligible).** A malformed value must never silently remove a card from the pool. `shared/cards/player-count-filter.ts::cardAllowedForPlayerCount`.
- **The per-session Workshop overlay is a module-level variable scoped by `withSessionContext`, not `AsyncLocalStorage`.** This is safe because the engine is fully synchronous, and concurrent sandbox games stay isolated. `shared/cards/session-card-context.ts::withSessionContext`.
- **Stage callers append timed-rule flows after ordinary owned-card hooks and never call old standing hooks.** `shared/cards/timed-rule-obligations.ts::retainedTimedHookFlows`.
- **Listener stubs stay state-pure.** Listener handlers must not write `cardStates`, so listener stubs record firing in a test-side observation ledger; only stage-hook stubs may mutate state through the Card State helpers. `shared/cards/__stubs__/helpers.ts::observe`.
- **A requirement the reference enforces only through `isBuyable` is promoted to a prerequisite string plus a `prerequisiteCheck` handler.** This keeps the gate visible in the UI. `shared/cards/__tests__/prerequisite-alignment.test.ts::oaExtraKept`.

## Consequences

- Deleting the comments loses no recorded reason: each kept decision is here, and the rest is stated in the ADRs and documents named in Context or is visible in the code.
- Changing one of these behaviours means updating this ADR in the same change.
- Pointers name symbols, not line numbers, so they survive edits; a renamed symbol is fixed here in the same change.
