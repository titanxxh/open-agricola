# `shared/actions/`: Actions

[English](actions.md) | [中文](actions_zh.md)

This module owns action definitions, effects and internal actions, the farm-type commits and the anytime window policy. Its payment pipeline is described in [payment](payment.md), and the hook registry, Stage Dispatch and listener purity in [hooks](hooks.md). Rules for one card stay in that card's file and reach this module only through the seams below.

## Directory

```text
shared/actions/
├── index.ts               actionDefinitionLookup Map; discovers base plus internal actions
├── flow.ts                ActionFlow: leaf, seq, parallel, xor, or, plus optional metadata
├── hooks.ts               Hook registration and dispatch
├── hook-matrix.ts         buildHookMatrix() optimization matrix
├── internal-actions.ts    Internal engine actions such as mark-card-trigger
├── effects/               Base actions, one action per file
│   └── internal/          Internal effects
├── factories/             Action factories
├── helpers/               Shared payment, animal, and farm helpers
├── payment/               PaymentSolver and executors
└── __tests__/
```

## `ActionDefinition`

```ts
type ActionDefinition = {
  id: string
  nameKey: string
  descriptionKey?: string
  rulesKey?: string
  roundAvailable?: number
  gainPerRound?: Partial<Resource>
  canBeExecutedByPlayer?(state, player): boolean
  canBeOfferedByPlayer?(state, player): boolean
  originalActionCondition?(context): boolean
  isAlreadySatisfied?(context): boolean
  costPreview?(...): CostPreview
  isDoable?(...): boolean
  isAutomatic?(...): boolean
  execute(state, player, params?): ActionExecutionResult
  resolveChoice?(state, player, value, payload?): ActionExecutionResult
  emitLeafActionDetail?: boolean
  flow?: ActionFlow
  flowFactory?(planningContext): ActionFlow
  getBaseChoiceOptions?(...): ActionChoiceOption[]
  choicePromptKey?: PromptKey
  noChoiceLogKey?: string
}
```

- `descriptionKey` is the printed action text; `rulesKey` is a separate localized supplemental ruling with no effect on legality or execution.
- Hooks are not part of `ActionDefinition`. Generic variant rules register with the current Core's `ActionHookRegistry`; card reactions use Card Listeners.
- `getBaseChoiceOptions` is an opt-in choice pipeline: base options, injected `computeChoiceCandidates`, de-duplication by `value`, narrowing to a preset `params.selectedOption`, `costPreview.canExecute` filtering. Zero candidates fail, one resolves directly, two or more prompt. It is mutually exclusive with the `execute() → choice → computeArgs.extraOptions` path.
- `flowFactory` is a pure, data-only plan used by both execution and descriptions.
- `canBeOfferedByPlayer` separates non-payment eligibility from affordability for explicit optional offers: an eligible but unaffordable offer stays visible with Accept disabled, and eligibility never authorizes execution.
- `originalActionCondition` and `isAlreadySatisfied` are described in [Public ActionNode execution order](hooks.md#public-actionnode-execution-order) and [Current-step admission and blocked recovery](hooks.md#current-step-admission-and-blocked-recovery).

Tests: `shared/engine/__tests__/engine-choice-candidates.test.ts`, `shared/actions/effects/__tests__/improvement-offer.test.ts`.

## Effects and internal actions

- `shared/actions/index.ts` imports only top-level base effects and `effects/internal/` to build `actionDefinitionLookup`. `scripts/check-effects-file-list.ts` is the single allowlist of top-level effect files, reused by `shared/actions/effects/__tests__/architecture-guard.test.ts`.
- One action per file. An effect file never accumulates logic for several cards: host-action substeps use `internalChildren`, internal effects live in `effects/internal/`, and pure helpers in `shared/actions/helpers/`.
- Room drafts use the geometric selection limit. A failed guard blocks the exact room submission through `rejectedCommandKeys` and leaves the tiles available for other plans. During automatic recovery, check payment for larger batches only if undo is unavailable, every adjacent single has failed and the draft permits at least two rooms.
- A mandatory flat `pay` in a host's before chain can already commit the owner's resources. For a new disclosure, `applyFixedPaymentToProbe` uses the payment solver on the Engine's private copy. The live payment still runs once in its normal position. Typed costs and alternative payment plans keep their own selection rules. See [ADR 0015](../adr/0015-provisional-cross-player-continuation-resolution.md).
- A listener that needs a state change with no existing leaf gets a reusable internal action, never a mutation inside its handler ([Listener purity](hooks.md#listener-purity)).
- **Card-private actions.** A card whose state change no standard leaf expresses registers its own `ActionDefinition` with `registerAdHocAction()` (`helpers/ad-hoc-action-registry.ts`) and returns a leaf with that id. The id starts with `card_` and carries the card ID; another prefix or a duplicate id throws. `getActionDefinition()` falls back to this registry after the built-in lookup, and each `GameCore` registers every card-private action in its `ActionRegistry`. The body runs on live state like any leaf: it writes the card's own state, changes the farm through the farm operations, adjusts people or occupancy, issues a request, or returns a flow of standard leaves. Goods still enter and leave supplies and Action Spaces through the standard leaves below, because resource listeners and statistics subscribe to those. When a second card needs the same change, it becomes an internal action under `effects/internal/` ([cards](cards.md#naming-capabilities-and-boundaries)).

Generic internal actions and their contracts:

| Action | Contract |
|---|---|
| `collect` | Takes goods from `actionContext.targetSpaceId`, defaulting to the current Action Space. Omit quantity fields for the whole pile or choose one mode in the same context. `resource` and `amount` take one exact quantity, `resources` maps goods to exact quantities, and `resourceTypes` takes all goods of the listed types. Admission, live previews, `collectTakeAmount()` and execution check the same source and stock. Exact quantities must be positive integers. An invalid target, conflicting modes or a shortage prevents the entire transfer, except that a whole collect from the space being used takes nothing once its last goods left the space after that use started. An empty accumulation space is refused at placement, not during a use. One `resource.moved` records the actual source, goods and recipient. A standalone take creates no placement or Action Space Use. Card-provided accumulation spaces declare `gainPerRound` and store goods in `ActionSpace.resources`. |
| `breed` | Every eligible animal type produces its Litter; breeding never checks room, and the following animal reorganization decides which newborns are housed. Season and card breeding use this action too: `nonHarvestBirths` keeps their litter until that reorganization settles it like a harvest litter, and meanwhile, as in a harvest breeding phase, animal-to-food trades cannot take a species below its recorded parents plus newborns ([ADR 0069](../adr/0069-cook-surplus-animals-in-any-reorganization.md)). The preview lists each type's newborns. After parent eligibility, `CardEffect.computeBreedOffspringCount()` folds played-card queries over the default one newborn. Its runtime context includes `breedableCount`, after hosted-animal breeding ownership and card adjustments. Finite results are rounded down and clamped at zero; `undefined` leaves the count unchanged. Availability and execution use the same query; resources, the birth record, summaries and events use its resulting count. Each unsettled birth is one record per player, `harvestBirths` or `nonHarvestBirths`: the player's own parents and the newborns per species, plus the newborns kept off the farm. Card-added breeders and hosted animals of other players reduce the parents, and animals excluded from breeding are never parents. The record changes only for a stated reason: a payment that is not cooking spends the other animals first and then the parents, a newborn moved to a card stays in the litter and stays housed but leaves the farm count, and reorganization keeps the newborns that fit beside the parents and drops the rest. Cooking and later gains never change it, so an animal acquired during the placement is neither parent nor newborn. The cooking floor and the housed-newborn count both read this record. `restoreSessionState` converts the previous placement-minimum format ([ADR 0069](../adr/0069-cook-surplus-animals-in-any-reorganization.md)). Coverage: `shared/actions/effects/__tests__/breed.test.ts`, `server/__tests__/harvest-breed-placement-session.test.ts`, `server/__tests__/breeding-without-room-precheck-session.test.ts`. |
| `gain` | Resolves recipients before settlement. A payer-backed gain checks the full transfer before moving anything; events keep the payer as source. Explicit resource parameters are distinguished from an Action Space's configured base gain. Named gain factories delegate direct execution to this standard leaf with explicit fixed goods and preserved card attribution; they do not infer goods or origin from an enclosing space. For a board action that draws from the supply, `params.sourceActionId` preserves the action on the event and attributes the goods to the board even when a card granted that action. |
| `return-to-space` | Moves goods from the player's supply back to the space named by `actionContext.targetSpaceId`; payment and the movement event use the same target. Animal returns use `applyAnimalPayment()` to keep supply and animal zones consistent. The return is a separate movement and does not reduce the original collection receipt, its thresholds or collection statistics. Partial collection counts only the goods taken; collection followed by return retains both movements. |
| `place-farmer-on-space` | Places an additional worker on a fixed target and normally expands that target's flow; `params.executeTarget: false` places the worker without expanding it. `allowOccupied` relaxes only occupancy, never blocking, round availability, executability or worker supply. Admission is `canPlaceWorkerOnSpace` in `shared/actions/helpers/placement-availability.ts`, the same checklist ordinary placement uses, and the person comes from `selectWorkerForMoorAction`, so a Farmers of the Moor sick person stays home. Cards that place a person themselves check admission with the same function. Cards never write `ActionSpace.takenBy` in a handler. |
| action space use by a placed person | A use entered through `place-farmer` (including `viaCardJump`), `place-farmer-on-space` or `move-farmer-to-space` takes that space's action: placement admission and the space use run with `trueAction: true` (`personSpaceUseContext`). `trueAction: false` on the placing leaf covers only the placement. Test: `server/__tests__/card-placement-space-action-session.test.ts`. |
| ordinary placement (`takeAction`) | Entry checks `canEnterSpace`, as the availability projection and card placements do: a round space opens in the round of its `roundActionOrder` slot, or at `roundAvailable` when it is not in that order. Only an exclusive-use owner enters earlier. Test: `server/__tests__/take-action-reveal-gate-session.test.ts`. |
| worker-less use and fixed-target jumps | A card may run a full Action Space flow without placing or consuming a person (`place-farmer.actionContext.viaCardJump`), or jump a bound worker to a fixed target (`jumpLeaf`). Query and execution bind the same worker; costs, vetoes, linked blocks and recursion guards still apply. A use without a person needs a target the player could enter: open in this round or held exclusively by that player, and not blocked by a linked space; occupancy does not matter. Test: `server/__tests__/workerless-space-use-session.test.ts`. |
| granted rule actions | A card that grants a rule action invokes that action directly; granting an action does not expand the whole Action Space that normally offers it. |
| `pass-minor-card-to-left` | Moves a played minor to the left player's hand, clears its card state and emits public `card.passed` plus a private hand change. Later triggers consume `card.passed`. |
| `individual-food-cost` | An occupation's mandatory individual food cost, separate from the Occupation Cost and PaymentSolver: pays available food, begs for the shortfall, needs explicit confirmation on a shortage, and reads live inventory at preview and settlement. |
| `store-on-card` | Adds goods to card counters. With `fromPlayerSupply: true`, checks all quantities and available stock before moving any goods. The preview and the single `resource.moved` event identify the player and destination card. Deposits use personal inventory and need ordering with other reactions. |
| `take-from-card` | Deducts the source card's counters, then hands the credit to a `receive` child, so Receive reactions observe goods moved off a card and Gain reactions do not. |
| `pop-card-stack` / `claim-farmyard-goods-tokens` / `claim-field-goods-tokens` | Remove a card's stack top or its claimable farm goods tokens and hand real goods to a `receive` child. Farmyard tokens are claimed by source and, optionally, committed coordinates; a non-goods stack item only changes the stack. |
| `special-effect` | The generic mutation dispatcher for listener-returned leaves: counters, flags, infobox, card stacks, supply tokens and farmyard space states. It never credits goods to a supply. `countCardUse: false` marks housekeeping that must not count as a card use. `silent: true` on `set-extra-data` emits no event: a hand card that can pass to another hand keeps its count this way, because its events would name the card to third players after the pass. |
| `receive` | The only credit for existing goods entering a supply ([ADR 0030](../adr/0030-existing-goods-enter-supply-through-receive.md)). It settles mature future goods for one player in one transaction (see [Stage hooks](hooks.md#stage-hooks)) and credits goods a source action already removed from its card (`params.fromCard`). `gain` only brings new goods from the general supply. |
| `activate-card` / `activate-card-effect` / `activate-extra-turn` | Activation leaves for listeners, stage effects and extra-turn providers; see [Stage hooks](hooks.md#stage-hooks) and [Listener purity](hooks.md#listener-purity). |
| `guest` | Guest bookkeeping for native flows: `grant` adds a Guest for the leaf's source card, `grant-immediate` adds one placed in the same flow, `void` drops one its owner declines. See [Rotation, extra turns and supply people](session.md#rotation-extra-turns-and-supply-people). |
| `reap` | Ordinary and private-field harvest; see [Stage hooks](hooks.md#stage-hooks). A crop covered by `registerHarvestSupplySubstitution()` stays on the field and out of the reap amounts and Harvest summaries. The player gets its yield from the general supply: through a `gain` leaf in the Harvest, and inside the `reap` action in a private field phase, where a child `gain` would reach listeners that read the action's events twice. Card Field callbacks of that reap already see those crops in the supply. `plannedReapCrops()` lists what the next reap takes from each field. |

- Occupation availability, choice submission and direct or free play share one prerequisite gate. Improvement cost preview and payment use the granting `sourceCard` or physical action-space ID as `actionCardId`.
- Occupation and improvement candidate queries pass the card ID as `choice`. Occupations carry `reserveResources` into the payment leaf. Improvements check the purchase price with those goods set aside at admission and submission. A `before` listener may spend them before the payment leaf runs.
- Selection follow-ups carry semantic provenance in `actionContext`; later cards read the marker, never the source card ID.
- Action-space acquisition listeners use standard `collect` / `gain` after completions and `hasActionSpaceAcquisition()` (`cards/helpers/event-provenance.ts`). Direct-host facts determine actual origin and one acquisition, independently of whole-space use. Tests: `server/__tests__/action-space-acquisition-session.test.ts`, `shared/engine/__tests__/resource-acquisition-scope.test.ts`.
- On cursor restore, `shared/engine/retained-collect.ts` reads the old stock source from `spaceId` on saved collect steps, including pending choices, captured listeners and continuations. It takes precedence over an inherited outer `targetSpaceId`. Event locations and label parameters keep their own `spaceId`. See `server/__tests__/retained-collect-session.test.ts`.
- A resource listener subscribes to the action that credits the goods (`gain`, `collect`, `receive`, `reap`, `exchange`), never to a source action that hands its credit to `receive`; one movement must not reach the same listener twice. A listener about a card's own counters or stack may subscribe to the source action.

Tests: `shared/actions/effects/__tests__/{collect,gain,place-farmer-on-space,place-farmer-jump,take-from-card,pop-card-stack,special-effect,farmyard-goods-claim}.test.ts`, `server/__tests__/{empty-accumulation-admission,receive-existing-goods}-session.test.ts`.

## Target players

`ActionFlow.targetPlayerId` and `actionContext.targetPlayerId` route an effect to its authorized player. Card listeners keep the card owner as the recipient; ordinary cross-player rewards, payment and pending choices retain that identity. See `helpers/target-player.ts`, `server/__tests__/before-placement-owner-target-session.test.ts` and the Custom Code admission and execution tests.

Own-farm card-granted construction, card-held components and pending recovery are covered by `server/__tests__/own-farm-card-session.test.ts`.

## Farm-type commit

Each farm type closes its logic inside its own `ActionDefinition.resolveChoice` under `shared/actions/effects/`:

- **Room** (`construct.ts`): `room-payment.ts` derives affordability and material from the executing player. `FarmInteraction` receives an explicit maximum and owns only geometry. `actionContext.allowedRoomTypes` constrains the target material at availability and commit. Placement, preview and restored prompts share `constructFarmSelection`. House animals persist per real room in `houseAnimals`.
- **Stable / plow** (`stables.ts`, `plow.ts`): typed-flat payment; stable pricing derives one unit fee from the default, `exactCost` or `costOverride` and one complete farm-choice query. `plow.actionContext.adjacencyPolicy` affects only that plow. `actionContext.allowedTiles` limits one `plow`, `construct` or `stables` leaf to the listed tiles in selection, admission and commit; `autoResolveSingleSelection` commits a `construct` or `stables` leaf whose selection holds one tile.
- **Plow settlement**: `farm.fieldPlowed.payment` retains the selected typed-flat payment and actual seasonal surcharge. Its `sourceActionId` identifies the host space, so the complete field event replaces the host's fallback detail log without another payment fact. An unavailable mandatory host is already satisfied only by an actual field for that player in the current transaction, independently of the host's source name. Card provenance remains on `sourceCardId`. Tests: `server/__tests__/seasonal-plow-payment-session.test.ts`, `server/__tests__/future-meeple-action-session.test.ts`.
- **Fence** (`fencing.ts`): validate edges, sources, connectivity and regions; compute cost through the farm-choice `computeCosts` pass; pass trades, bonuses, providers and budget into `pay:fence:*`. `before` contributions write back to the host by source: wood discounts add no entity, and card-held fences are chosen explicitly and consumed only for ordinary fences built in this action.
- **Fence payment ownership**: the host reserves `paymentId` on `farm.fenceBuilt` and passes it to its internal pay child. Only an actual `resource.paid` with the same identity, actor and fencing purpose supplies costs and seasonal adjustments to that construction's log row. An empty payment without an actual cost or adjustment emits no payment fact.
- **Sow** (`sow.ts`): no payment combination. `maxSelections` counts Logical Fields, `maxSeedSelections` caps crop slots; action crop permissions intersect the field owner's; `isUnconditionalSow` keeps explicit restrictions. Grants that require a field set `fieldsOnly: true`. This excludes non-field crop spaces in both the prompt and validation, including retries after a rejected submission. Several cards may open the same space: the prompt lists it once with the crops of all of them, and the first of the player's cards whose `onSowExtraField` accepts the crop plants it.
- **Sow amount** (`helpers/sow-amount.ts`): before placement, the sower's played cards adjust each target through `CardEffect.modifySowAmount` → `{ delta, optional? }`. Final amount = base + fixed + chosen optional deltas, at least 1, independent of card order; it feeds farmyard fields, Card Fields, `onSowExtraField` and `farm.sown.added`. A card that grants sowing on an occupied field uses its original coordinates. Modifiers see the underlying Farmyard Field or Card Field slot, and the granting card handles the new planting through `onSowExtraField`. Before offering an optional yield bonus, Sow verifies that a copy of the player can accept the complete planting. The same extra-field handlers enforce remaining space and per-Sow limits on the preview and on commit. Each optional source is one more `selection` prompt inside the same Sow (min 0, `promptParams.triggerCardId`), carried in `actionContext.sowPayload` and removed on placement. A one-Sow modifier checks `sourceCard`. Cards never correct sown amounts in Sow `after` listeners. Tests: `shared/actions/__tests__/sow-amount.test.ts`, `server/__tests__/sow-amount-modifier-session.test.ts`.

First-round payloads are `fence: {edges, palisadeEdges, fenceSources?}`, `room: {rooms}`, `stable: {stables}`, `plow: {tile}`, `sow: {crops}`, submitted as `{type:'choice', value:'confirm', payload}`. Fence prices come only from server-owned base costs, `fencePolicy` and cost hooks; clients submit geometry and token sources, never surcharges. A second payment round persists the payload in `pending.actionContext.farmPayload`. Entry doability for construct and fence rejects states with no reachable commit.

### Fence segments and policy

- `FenceSegment.type` (ordinary fence or palisade) and `FenceSegment.source` (whose token) are independent. A borrowed fence is an ordinary segment with `source.kind='borrowed'`.
- The fencing main path never branches on card IDs or per-card flags. Card behavior uses `fencePolicy`: `allowedSegmentTypes`, `sourcePolicy`, `segmentBounds`, `newPastureBounds`, `newRegionBounds`, `pastureBounds`, `connectionPolicy`, `allowedNewRegionTiles`, `allowTerrainInNewRegions`, `suppressTerrainRegions`, `costPolicy`, `paymentBudget`, `cancelPolicy`, `preserveAnimalTotals`, `promptHintKey`.
- `sourcePolicy: { kind: 'borrowed', donorCaps }` requires `fenceSources` covering every new ordinary edge; the server reclamps caps against live donor reserve and consumes donor supply.
- `newPastureBounds` / `newRegionBounds` bound the count and total size of new pastures or regions. `pastureBounds` is a separate check: `newPastures` bounds the net pasture-count increase, `changedPastures` the number of new or reshaped pastures, and `newPastureSize` the size of each of those pastures.
- `preserveAnimalTotals` rejects fences after which the whole farm, card capacity included, cannot house every animal ([ADR 0057](../adr/0057-fencing-never-removes-animals.md)). `canStartFencing` leaves this check out: the layout before the rebuild already houses them.
- `segmentBounds.total` limits ordinary fences plus palisades together. `canStartFencing` preflights at least one legal commit with `validateFenceSelection()`, which stays the final atomic validator.
- `costPolicy` sets only this action's base unit cost; `computeCosts.fence` discounts still apply. `paymentBudget` filters only final payment, never geometry. `promptHintKey` is copy only.

Tests: `shared/actions/__tests__/fencing.test.ts`, `shared/actions/effects/__tests__/{fence-resolveChoice,fencing-entry-guard,construct-resolveChoice,sow-permissions}.test.ts`.

## Anytime window policy

`computeAnytimePolicy()` in `shared/session/anytime-policy.ts` computes card-listener anytime availability once per `buildInteraction()`; clients never import it. `GameCore.getAnytimePolicyInput()` supplies the active context, `stageResume`, the request kind and the request's `anytimeWindow`.

- A flow or request may declare `{ allowed: true, blockedIds? }` or `{ allowed: false }`. The declaration belongs only to the current waiting node; parents, siblings and continuations confer nothing.
- A request may add `blockedAnytimeIds` to narrow an already open window. The session combines restrictions from every unresolved pending request across engine frames, so nested anytime actions cannot bypass a suspended payment or bake choice. Restrictions never open a closed stage or explicit window. Payment choice requests block `discard-goods`; construction, stable, fence and plow wrappers preserve the complete request.
- Priority: no context; heating; engine-blocked; next-player confirmation (exchange blocked); player-switch confirmation; animal reorganization; the explicit current window; the default stage-hook-chain block; ordinary allowance. Metadata cannot override an earlier hard block; malformed windows close.
- Three consumers share the snapshot: `buildAnytimeEntries()` filters entries; `buildInteraction()` exposes `takeAnytimeAction` only when allowed and non-empty; `takeAnytimeAction()` enforces the policy before injection.
- Card entries share current-step admission ([Current-step admission and blocked recovery](hooks.md#current-step-admission-and-blocked-recovery)); a root `optional` does not bypass it, and the new action uses its own source, parameters, costs and actor.
- Nested anytime flows insert ahead of the current pending tree; the parent returns as the same `PendingEnvelope`.
- Re-entry: while an Anytime Ability's sequence is running, the same entry is excluded for that player across frames. `allowAnytimeReentry` lifts only this restriction and is set only by the system `exchange`. Goods or target options inside one ability share its entry.
- Each accepted command freezes its Turn affiliation and parent activation ID on its existing `anytimeActionId` sequence. The sequence emits `anytime.completed` only after all descendants and required reorganization finish, including same-frame injections. Its fact uses the ordinary captured `actionEvents` and `after` trigger-select; nested completion does not finish the parent activation. Identity, affiliation and parent link survive the session cursor and undo; cleanup leaves carry no completion marker. See `server/__tests__/anytime-completion-session.test.ts`.
- A turn-replacing anytime action (`replacesTurn`) is available only from an idle work phase and rotates after its whole flow and end-turn hooks.
- **Exchange Batch**: `executeExchangeBatch()` in `effects/exchange.ts` validates exact ordered quantities, recipe and source limits, resources and placed-animal balances before any payment. Earlier recipe credits can fund later recipes; unclaimed reaction rewards cannot. An invalid item rejects the whole submission without clamping or partial settlement. Ordinary direct, single, bulk and submitted feeding or heating recipes share the executor; each receipt captures its own pre-payment inventory. The engine runs batch reactions before any needed reorganization. Recipes may block anytime use in named interaction kinds (`blockedAnytimeInteractionKinds`); animal cooking recipes never leave a species below its protected parents plus newborns during harvest breeding or while births outside the harvest are unsettled. Compact values such as `bulk:` use the request's `structuredChoicePrefixes`.
- **Exchange catalog**: `getExchangeCatalog()` resolves declared and runtime recipes for explicit windows. Declaration lookup and the Harvest usage ledger live in `helpers/exchange-recipes.ts`, shared by ordinary exchanges, Harvest craft opportunities and feeding; cancellation consumes no use. Each resolved recipe owns its Harvest usage round, so anytime-only entries do not acquire a Harvest limit from the enclosing feed. Ordinary anytime exchanges include Harvest recipes only during the feeding phase or with explicit `harvestExchangeRound` authorization; the broader Harvest phase does not grant access. Variant-gated wood-to-fuel conversion belongs to this catalog as a basic anytime recipe. The `feed` and `heating` requests publish `exchangeCatalog` entries keyed by `(sourceId, exchangeIndex)`; submission matches both the offered and live catalog.
- Every animal reorganization can offer surplus cooking. The acting player submits recipes and the proposed layout in the current Anytime Window. Recipes share a per-species limit equal to the animals the layout leaves unassigned, minus breeding protection. The Exchange Batch pays from the reserve first, then from the farm. Normal exchange events and reactions run before the original reorganization resumes. [ADR 0069](../adr/0069-cook-surplus-animals-in-any-reorganization.md)
- Reorganize is a system subflow, never an anytime entry. Idle work turns and `confirm-next-player` are acting-player windows; `confirm-player-switch` and stage-hook chains are blocked unless the current node opens a window. `computeResourceCommitments()` limits are enforced at the command boundary ([ADR 0019](../adr/0019-resource-commitments-preserve-unsettled-trades.md)).
- **Supply discard**: `discard-goods` returns wood, clay, reed, stone, grain, vegetable, or food from the acting player's personal supply to the general supply. Animals stay on reorganization. People, fences, stables, field crops, and goods stored on cards are outside this action. A played card may block resource types with `blockedVoluntaryDiscardResources`. Committed amounts stay unavailable. The action is offered in ordinary anytime windows, including round preparation, and once before `onBeforeWork` when discarding one building resource would make a before-work effect applicable. The quantity submission uses `resource-quantity-select`. The fact is `resource.moved` with `reason: 'discard'`. Tests: `server/__tests__/discard-goods-session.test.ts`. Before-work eligibility probes clone each candidate independently, preserve mutation-only effects, and remove only uncommitted goods in hypothetical discards.

- Bake Bread recipe and quantity requests block both `exchange` and `discard-goods` so the grain required by their offered choices remains available.
- A Bake Bread recipe is one use of a baking card's `bake-bread` exchange: it pays the whole `from`, which holds grain and may hold other goods, and its quantity limit counts the uses those goods and `max` allow (`getPlayerBakeRates()`, `affordableBakeCount()`).

Tests: `shared/session/__tests__/anytime-policy.test.ts`, `server/__tests__/{anytime-reentry-session,anytime-nested-pending,anytime-policy-negative,anytime-admission-session,exchange-batch-session}.test.ts`.

