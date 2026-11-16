# `shared/cards/`: Card Source closure

[English](cards.md) | [中文](cards_zh.md)

This module owns every card's single source and the generic seams a card plugs into: hooks and listeners ([hooks](hooks.md)), local state, Card Fields and capability metadata. A card's ability stays closed inside its own file. To implement a card, start from the [card authoring guide](../CARD_AUTHORING.md), which maps card text to these seams with example cards and tests.

## Card Source and projections

A card author maintains one Card Source ([ADR 0002](../adr/0002-card-source-manifest-projection.md)):

```ts
export const CardName = defineOccupationCard({   // the constant shares the file name
  meta: { id, name, deck, number, category, desc, cost, players },
  impl: { modifiers, listeners, effect, prerequisiteCheck, reaches },
})
```

| Concept | Form | Readers |
|---|---|---|
| Card Source | `shared/cards/{A..E,M,major,community}/{Card}.ts`, containing `meta` and optional `impl` | Server, sandbox and tests; forbidden from the main client bundle |
| Card Display | `public/cards-manifest.json`, built from Card Source `meta` | Main client bundle through `client/services/card-meta` |
| Card Impl | Card Source `impl`, collected into the generated `ALL_CARD_IMPLS` (`shared/cards/register-all.ts`, majors included) and `CardRegistry` | Server and sandbox; forbidden from the main client bundle |

- `meta` is the Card Definition: serializable, frontend-visible fields without runtime behavior. Declarative rule fields (`cost`, `prerequisite`, `*Prerequisites`, `cardField`, `isCookery`, capability metadata) are allowed; `modifier(s)`, `listeners`, `effect` and `prerequisiteCheck` are not. `desc` and `prerequisite` are printed text; optional localizable `rules` is a supplemental ruling with no runtime effect. Static conditions use `*Prerequisites`; dynamic ones use `impl.prerequisiteCheck`.
- `impl` holds `modifiers`, `listeners`, `effect`, `prerequisiteCheck`, helper calls and `reaches`. Builders may project `reaches` to the manifest top level, never into `meta`.
- `scripts/build-cards-manifest.ts` extracts `meta` statically with the TypeScript AST and never imports a Card Source at runtime; `meta` contains only JSON-like literals and simple same-file constants.
- The card encyclopedia is a second build-time projection: `scripts/build-card-encyclopedia.ts` runs after the language packs and writes content-addressed files under `public/card-encyclopedia/`. It reads published official sources (never community, Workshop, stub or fixture cards) and the scan-card display catalog, and runs no Card Impl. Official entry text references language-pack keys, so those card faces and the encyclopedia share one wording. Scan-card wording lives with the display catalog. The output is public display data with no game state, seat, hand or rule outcome, so the public route and the in-game panel read the same files ([client](client.md)). The file contract is `shared/contract/card-encyclopedia.ts`; display data shared with the boards lives in `shared/projections/`. Tests: `scripts/__tests__/card-encyclopedia-*.test.ts`.
- The encyclopedia build lists the F, G and H deck groups only when `FGH_DECKS_ENABLED` is on (ADR 0072); the catalog, lookups and the client manifest always include those cards.
- The encyclopedia build uses `CLASSIC_EDITION_ENABLED`. When enabled, it projects the ported Classic Card Definitions into one top-level group and carries each deck code for filtering. Classic text uses the source English when the pack omits it. Card faces and encyclopedia text and search recognize lowercase spellings of known icons on classic cards.
- Scan cards (`shared/scan-cards/`) are encyclopedia display data, not Card Sources, and never enter a deal pool. Each expansion keeps its cropped illustrations, frames and badges under its own `assets/` directory. The client draws titles and body text on those frames. Card backs stay out of face rendering.
- `definePlayerActionCard` declares `playerActionCardType`; the deal pool and UI use it rather than card numbers or i18n.
- Register one player Action Space with `createDefinition(ownerId)`; its ID is the registering card ID. For a space on each of several played cards, use `createDefinitions(state, ownerId)`. Each returned definition carries its `hostCardId` and the stable ID `${cardId}:${hostCardId}`. Placement access follows the registering card. Recovery rebuilds each definition by space ID and preserves its workers and resources.
- Production descriptions render resources, animals, terrain and points as `ResourceText` icon tokens; `__…__` marks exact card, action and space names. `scripts/__tests__/card-description-icons.test.ts` and `card-description-double-underscore.test.ts` gate this.
- Card faces, trigger labels, log previews and Replay share `client/components/common/cardText.ts`: official names and text fields come from the loaded language package; custom preview/room/replay metadata is normalized by the shared catalog per field, skipping empty authored translations, and card-owned prompts reference names with `{card:<id>}`. Player names follow the generated-name provenance in `client/utils/player-name.ts` ([client](client.md)).

Played-card modifiers are rebuilt from their current catalog definitions on recovery. `card-modifiers.ts` replaces that card’s existing group in place, preserves all distinct catalog entries, and retains other cards and external modifiers. This prevents old serialized definitions from stacking with updated definitions. Tests: `server/__tests__/fixed-room-prices-recovery.test.ts`.

Tests: `shared/cards/__tests__/card-source-representatives.test.ts`, `scripts/check-generated-cards-sync.ts`.

## Generated catalog and registry

| File | Role |
|---|---|
| `shared/cards/catalog.generated.ts` | Generated from Card Sources: `catalogCardDefinitions`, the card lists (`minorImprovementCardsList`, `occupationCardsList`, `implemented*CardsList`) and ID lists |
| `shared/cards/register-all.ts` | Generated `ALL_CARD_IMPLS`, the resolved Card Impl map (`scripts/generate-register-all.ts`) |
| `shared/cards/catalog.ts` | Catalog facade, such as `minorImprovementCards` / `occupationCards` without community cards |
| `shared/cards/active-registry.ts` | Temporary synchronous `CardRegistry` scope; no persistent default |
| `shared/cards/registry.ts` | `CardRegistry` with `loadByIds` and `unload` for per-room loading |
| `shared/cards/custom-registry.ts` | Server and sandbox runtime implementation, session context, effects, listeners and modifiers for `CUSTOM_*` cards |
| `shared/cards/custom-card-metadata.ts` | Frontend `CUSTOM_*` Card Display, artwork URL and O number |

- Production paths access cards only through the generated catalog and `CardRegistry`; tests may import a single Card Source. Card Definitions are plain data with `kind: 'minor' | 'occupation' | 'playerAction' | 'major'`.
- The generated catalog must stay in sync (`pnpm run check:generated-cards-sync`); Workshop PR generation patches fetched upstream generated files, never the deployment host's local tree.
- An implementation-bearing major source enters the backend through two generated paths: `scripts/generate-register-all.ts` adds it to `ALL_CARD_IMPLS`, and `major/runtime.generated.ts` supplies `majorCardSources`, whose `impl.effect` `shared/cards/major/index.ts` merges into the major Card Definitions.
- The server and sandbox register only custom runtime parts; the main client registers only display metadata and never imports the custom runtime registry.

- Classic sources live under `classic/{deck}/`. Their deck prefixes prepend `C` to the original deck, and card IDs use three-digit numbers. The runtime generator discovers every direct `classic/*` directory and rejects a classic source marked `implemented: false`, so ported and implemented classic cards are one set; only a classic game deals them (see the session module's Card Edition section). Their Card Definitions are generated into `classic-catalog.generated.ts` (`classic-catalog.ts`). Lookups by exact ID (`getMinorImprovementCard` / `getOccupationCard` and everything built on them: play, cost, prerequisites, type, scoring, dev draw / play) find them after the catalog. The catalog lists and revised deal pool contain revised cards. The client manifest always includes them with their classic `deck`, card type and `players`, so their faces render wherever a game holds them. `officialCardDisplayNumber` keeps the `C`-prefixed deck in the printed number, classic faces carry no revised deck badge, and the dev deck-number shorthand (`dev-card-id.ts`) accepts classic codes. See [ADR 0049](../adr/0049-classic-card-edition-behind-a-switch.md); tests: `classic-card-lookups-session.test.ts`, `build-cards-manifest.test.ts`, `card-display-number.test.ts`, `classic-card-face.spec.ts`.
- Classic Decks are queried in `classic-catalog.ts`. `getSelectableClassicDeckIds()` lists decks with a ported card; `getDefaultClassicDeckIds()` returns those of CE, CI and CK, or every selectable deck when none of them has cards. `normalizeClassicDeckIds()` trims, uppercases, filters and dedupes like sandbox decks and falls back to the default. `getEligibleClassicCardIds(decks, playerCount)` returns what a classic game deals and counts: implemented cards of the chosen decks whose `players` limit admits the count. `withClassicCardDefinitions(definitions, run)` is the test seam that replaces the ported definitions for lookups, decks and pool while `run` executes. Test: `shared/cards/__tests__/classic-decks.test.ts`.

## Local state in `cardStates`

- Persistent counters, one-time flags and local state live in `player.cardStates[cardId]`, never top-level `PlayerState`. History a card needs before it is played uses an explicit hand-zone listener ([Hook system](hooks.md#hook-system)), not a global statistic.
- Shared exceptions are facts several cards and the farm geometry rely on: `player.farmyardSpaceStates` (blocked spaces, farmyard and field goods tokens, non-field crop spaces; placement lock is distinct from used / unused) and `player.farmyardExtensions`.
- A later player choice is an explicit continuation: the card returns a flow whose leaf issues a request and waits in a `pending` envelope, never in a hidden shared slot.
- Held workers use `shared/cards/helpers/card-held-workers.ts`; return home releases them. `family-growth` may place a newborn directly on a card through `actionContext.holdNewbornOnCard`.
- Read-only UI markers (`extraData.farmTerrainMarkers`) and cross-player public markers (`extraData.publicCardMarkers`, displayed through independent `marker` score entries in `cardBonusVp`) are rendered generically. Marker scoring identity remains distinct from card bonuses, including when the holder has not played the source card.
- Public card markers may provide a `labelKey` for translation and retain `label` as the literal fallback. Projection preserves the key, and the client resolves it in the current locale without changing stored marker ownership or scoring.
- Public counters show resource keys as icons and any other key through its `ui.cardCounters.<key>` count template; a key without a label reads as a plain count, never as a raw key.
- **Text that names players**: `CardState.infobox` is plain text and never holds a player name. Text that names players uses `infoboxParts` (`{ text }` or `{ playerId }`) through `publishCardInfobox` or a `set-infobox` leaf; displays fill in names through `shared/projections/card-infobox.ts`. State and events store no name. A plain `infobox` wins over parts. The event keeps `text: ''` and carries parts in `trigger.infoboxParts`, because v0.13 event guards reject new top-level fields. Tests: `server/game/__tests__/replay-package.test.ts`, `shared/events/__tests__/guards.test.ts`.
- **Visibility** ([ADR 0023](../adr/0023-explicit-card-state-visibility-and-presentation.md)): card state is internal by default. Native `presentation` declarations and `getStatePresentation(player)` opt facts into public adapters; serialization records normalized `cardStatePresentation`, stripped on rehydration. Player-private `privateData` follows the storage player, not the current holder. Viewer snapshots, events, histories and seat-view Replay expose only public facts and the viewer's own private data, even to the card's owner; authoritative state, recovery, undo, debug full state and all-open Replay keep raw state. `card.stateChanged` events carry keys without values; the event guard rejects a `value` field.
- **Pledged Improvement** ([ADR 0058](../adr/0058-a-pledge-belongs-to-the-pledged-improvement.md)): `CardState.pledge = { sourceCardId }` is a platform field on the pledged card's own state, written only by the `pledge-improvement` special effect and read through `shared/domain/pledged-improvement.ts`. Scoring gives that card's `cards` entry 0 with `pledgedBy`, the return-card pool of a purchase leaves it out, every path out of play asserts it, and `collectCardStatePresentation` publishes it as `pledge` whatever the card declares. Tests: `server/__tests__/classic-wm-pawnbroker-session.test.ts`, `shared/actions/effects/__tests__/pledge-improvement.test.ts`.
- `getRuleContributions(player)` exposes read-only component reservations, card-held fences that own fence builds take once the ordinary supply runs out (`fallbackFenceSupply`, see [payment](payment.md)), scoring animal additions, animals held for scoring only and unused-space reductions; consumers combine unique sources, floor finite values, reject negatives and non-numbers, and cap deductions. Generic stable discovery and return dispatch by `sourceCardId`, and only the source changes its construction state. Query inputs and results are detached from storage, for native and Workshop cards alike.

Tests: `server/__tests__/card-state-visibility-session.test.ts`.

`shared/actions/plans/scoring-offer.ts` builds and validates each card's scoring choices from the same current candidates. It reuses the payment solver's per-resource cost comparison to remove offers with no better score at greater cost, or a lower score at equal cost. Zero-score decline choices and equal outcomes with different identities remain available. Payment and Scoring Reserve offers are separate, as are reserves with different card types. Refreshed pending choices use the same filter; already settled payments and scores remain unchanged on recovery. Coverage: `shared/actions/__tests__/scoring-offer.test.ts`, `server/__tests__/scoring-offer-pruning-session.test.ts`, `e2e-tests/exchange-choice-routing.spec.ts`.

## Helpers under `shared/cards/helpers/`

- `round-action-topology.ts` defines columns on the revised board. `getBoardActionSpaceBoard` groups them by physical board: the main board or the extension for this player count, including the six-player rail. A space's neighbors are the preceding and following spaces in its column, its left neighbor, and every space that has it as a left neighbor. Queries include only spaces present on the board and round cards already revealed. [ADR 0049](../adr/0049-classic-card-edition-behind-a-switch.md)
- `pay-gain-node.ts`: leaf and flow builders: `gainLeaf`, `payLeaf`, `bonusVpLeaf`, optional `payGainFlow` / `payGainNode`, mandatory `payGainActionFlow`, `payThenActionFlow` and return-then-gain templates.
- `reserved-resources.ts`: `evaluateWithReservedResources()` checks an action after subtracting a resource reservation; `evaluateWithGrantedResources()` checks it after adding a preceding reward. Both pass a copied player and matching state view to the evaluator without changing stored resources.
- `farmyard-events.ts`: `getActionFarmOperations()` reads the successful original host's typed farm receipts, including detached before/after layouts. Usage and terrain queries reuse those receipts; only absent receipts permit an event fallback. An empty receipt excludes nested child facts. Tests: `shared/cards/helpers/__tests__/farmyard-events.test.ts`.
- `stage-effects.ts`: stage-effect flags and optional once-per-card Harvest exchange recipes (not a pay-then-gain stage hook; see `pay-gain-node.ts`) through the existing exchange executor. A recipe provider supports dynamic eligibility; early offers and later catalog exchanges share the source's round usage.
- `card-state.ts`, `round-placement.ts`: one-time state, the raw Work Placement Chronology and Person Placement Order ([Turn Scope and Action-Execution Scope](session.md#turn-scope-and-action-execution-scope)).
- `turn-token.ts`: the active Turn Scope identity and a card's once-per-Turn records. `isUsedThisTurnOrGap` / `markUsedThisTurnOrGapLeaf` also give the gap between two of the player's Turns (other players' Turns, harvest, round end and start) one record of its own; only an explicit `turnScopeProjection` from ordinary-placement admission previews the next Turn as unused. Actual anytime, pending and replacement queries retain the current gap. `action-snapshot.ts`: the Turn start snapshot ([Turn Scope and Action-Execution Scope](session.md#turn-scope-and-action-execution-scope)).
- `card-held-workers.ts`, `card-field.ts`: held workers ([Local state in cardStates](#local-state-in-cardstates)) and Card Fields ([Card Fields and the Logical Field seam](#card-fields-and-the-logical-field-seam)).
- `guest-flow.ts`: native-only helpers for granting Guests through rotation or placing them within a card flow. The shared layer handles dispatch, forfeiture and return ([Rotation, extra turns and supply people](session.md#rotation-extra-turns-and-supply-people)).

## Card Fields and the Logical Field seam

See [ADR 0017](../adr/0017-logical-field-ownership-boundary.md).

```ts
cardField?: {
  allowedCrops: readonly ('grain' | 'vegetable' | 'wood' | 'stone')[]
  capacity: number
}
```

- `makeCardFieldImpl(cardId, def, options?)` registers the Card Field owner and derives sow integration; a card adds only configuration and optional `onReap` / `onCropRemoved` callbacks. `deriveVirtualTileCol(cardId, slotIdx)` preserves the existing A–E coordinates and places F–H after them. Classic Card Fields use a separate range for each deck and card number so their slots remain distinct in mixed games.
- The card-facing interface has three entries: `getLogicalFields(player)` (an immutable projection of Farmyard Fields plus every played Card Field, including empty fixed slots), `getFarmyardFields(player)` (geometry, fencing, adjacency, occupancy), and `mutateLogicalFields(state, player, options?)` with named `place`, `insertBottom`, `grow`, `remove` and atomic `replace`, which validates the target and then writes through the owning adapter.
- Storage accepts every legal field good. `allowedCrops` is the ordinary Sow capability, not the storage schema: `place` enforces it unless a card effect bypasses it explicitly; Sow and `replace` always enforce it; `insertBottom` adds a rule-granted crop under the top without a new slot or the Sow whitelist.
- A card that declares a farmyard space a field while the space holds its crops calls `registerCardFarmyardFields(cardId)` and plants with `plantCardFarmyardField`. The helper stores such a field in the card's state and returns it from `getLogicalFields` as a field at its real coordinates, with no `sourceCard`, so every card addresses it like a Farmyard Field. `getFarmyardFields` and base field scoring exclude it because it is not a field tile. It leaves the projection when its last crop is removed. The card declares `presentation: { farmyardFields: true }`, which publishes the crops as `farmyardCrops`; the farm board draws them on their spaces without turning those spaces into field tiles. Planted spaces whose card text says they are not fields remain `non-field-crop-space` states outside this seam; the farm board draws their crops from `farmyardSpaceStates` on unused ground.
- `fieldOperationFlow` `move` accepts `sourceCrops`; the destination continuation rechecks the source crop and quantity, destination occupancy and `allowedCrops` before storing positions or mutating.
- Card Field slots store a top `{ crop, remaining }` and optional `below` layers. Normal Reap takes one crop per occupied slot; extra and whole-field harvest continue through lower layers.
- A Card Field has one stable Logical Field id and one `groupKey`; its slots keep stable coordinates. Base field scoring counts Farmyard Fields only.
- `onReap` runs only for reap; `onCropRemoved` for every real removal. Each runs after the shared mutation, once per crop, and returned flows join the ordinary parallel reaction. A selection resolves a removal callback's flow before its next parent continuation.
- `reap` is the single reaping implementation for both storage owners ([Stage hooks](hooks.md#stage-hooks)). A multi-slot Card Field reaps every occupied slot but counts once per Logical Field and crop.
- The low-level adapter inside `card-field.ts` is the only Card Impl code that touches `PlayerState.fields`; `check:card-impl-boundaries` rejects any property or bracket access named `fields` in other production card and helper sources, whatever the receiver, with no allowlist.

Tests: `shared/cards/__tests__/{AB,CD,EM}-logical-field-boundary.test.ts`, `shared/actions/effects/__tests__/{reap,sow-permissions}.test.ts`, `server/__tests__/card-farmyard-fields-session.test.ts`, `e2e-tests/card-state-presentation.spec.ts`.

## Naming, capabilities and boundaries

- Card files use `{Deck}_{Number}_{Name}.ts` and export a constant with the same name; a major-family file such as `major/fireplace.ts` exports each physical card it holds.
- A card's ability stays inside its file. Core files such as `shared/actions/effects/pay.ts`, `shared/actions/effects/improvement.ts`, `shared/session/session-core.ts` and `server/game/authoritative-session.ts` never change for one card; there is no centralized card-effect registry and no frontend card rule.
- Extract a shared helper or generic mechanism only when it serves at least two current or near-term target cards; until then the logic stays in the card file.
- Cross-card identity and capability queries use typed metadata and played-card helpers: `getPlayedCardDefinitions(player)`, `collectCardDefinitionsAs(player, type)` and `playerHasCardCapability(player, capability, { asType? })`, reading only played zones; `asType` reuses `cardCountsAs` for dual-type identity. Registered capability metadata (the `CardCapability` union in `shared/cards/helpers/card-type.ts`, such as `fireplaceIdentity`, `joineryIdentity`, `wellIdentity`, `blocksRenovation` and `animalHolder`) lives in `meta` and adds no frontend behavior. `forbidsHarvestFieldPhaseSkip` requires the owner to reap when participating in a Harvest. The owner may still skip a whole Harvest. `ovenIdentity` is OA's oven-family identity and does not imply a baking exchange; an upgrade can keep scoring identity and opt out of build triggers with `firewoodBuildTrigger: false`.
- `offerMajorSupplyImprovement(id, cardType)` grants a purchase from the major supply with an explicit acquired type. On a Minor Improvement action, Ambition grants a major purchase and Kindling grants a minor purchase. The action can offer both for the same Fireplace or Cooking Hearth. The acquired type drives the purchase event and build stats. The physical card stays in `player.improvements` for supply, exchanges and returns. `improvementTypeOverrides` records a type that differs from the printed type for prerequisites, scoring and played-card presentation. See [Improvement purchase authorization](domain.md#improvement-purchase-authorization).
- For a Fireplace upgrade to a standard Cooking Hearth, check both cards on the same `card.played` event. The returned card must have `fireplaceIdentity` and the built card must have `standardCookery: 'cooking-hearth'`. The broader `cookingHearthIdentity` includes variants.
- `check:card-impl-boundaries`, part of `pnpm run check:architecture`, rejects runtime reads of another non-major card's ID in production Card Sources. Explicit exceptions are `Major_*`, `reaches`, `allowedPurchases` and prerequisite candidate lists.
- A card whose printed text names another card may declare it as a named printed target in `reaches` and read only its public facts (existence, owner, played status), never its private state. The checker allows a declared target only inside a public played-card membership check or as an operand of `===` / `!==`.
- Metadata audits must cover new metadata fields with fixtures.

## Minor-improvement passing

`CardDefinition.passing?: boolean` marks a minor that is passed after purchase. The improvement host completes payment through its internal `pay` child, then commits the purchase in `completeInternalChildren`: the card goes to the next player's `minorHand` (not `minorPlayed`), does not count toward `totalMinorBuilt`, adds no modifiers, emits `card.passed` instead of `card.played`, and `onBuy` still runs through `activate-card-effect` in `afterHostCommitListeners`. Card-entered-play reactions skip it naturally. The client animates `card.passed` and the mapper derives `log.cardPassed`.

`actions/helpers/minor-card-passing.ts` owns the passing destination and public event for purchases and the explicit `pass-minor-card-to-left` action. With one actual participant, the card leaves the game and emits `card.destroyed` with reason `passed`; it never returns to its owner's hand or enters the ordinary draw supply. Payment and the full `onBuy` continuation still execute once. Existing-game recovery preserves an exhausted hand. With multiple participants, passing uses the actual next participant and retains the ordinary hand-transfer event. Session regressions live with Clay Embankment, Shifting Cultivation and Savings Deposit.


- Build grants declare `targetFarmPolicy: 'own'` when their text or reserved pieces bind the owner's farm. Special-stable and palisade capabilities declare the same ownership policy. Cost listeners use `resolveBuildPlayers`; reactions retain truthful actor/target facts. Tests: `card-own-farm-builds-session.test.ts`, `partner-build-reactions-session.test.ts`.
