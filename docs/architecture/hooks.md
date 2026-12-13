# Hooks, stage dispatch and listener purity

[English](hooks.md) | [中文](hooks_zh.md)

For action definitions, see [shared/actions/](actions.md).

## Hook system

- Each `GameCore` owns and rebuilds its runtime `actionHooks: ActionHookRegistry`, never saved state/cursor data. Dispatch, availability, costs and rule queries receive it explicitly; no process default exists. Contexts require `actionHooks`, with `undefined` only for rule-free pure calls.
- `CardRegistry` also has no process default: synchronous `withCtx` scopes restore bindings after nesting or exceptions; unbound lookups fail. Custom-code adapters strip `actionHooks`.

```text
isDoable                 change whether an action is executable
computeReplace           replace an entire action
computeCosts             adjust costs, including fencing and card-purchase discounts
computeArgs              append extraOptions (first per unseen value) unless authoritativeChoiceOptions or getBaseChoiceOptions is set
computeChoiceCandidates  add candidates before admission in improvement or getBaseChoiceOptions
computeExchanges         inject runtime CardExchange values
before / immediatelyAfter / after
anytime                  register additional anytime actions
```

- `ActionHookContext` is `{ actionHooks, state, player, space, actionId, phase, result?, choice?, doable? }`; during execution `ActionMutationContext.eventSink` records events. `ActionHookResult` (`shared/actions/hooks.ts`) is `{ doable?, actionId?, extraData?, extraOptions?, extraExchanges?, followUpActions?, flow?, costs?, trades?, bonuses?, paymentResourceProviders?, costAttribution?, reserveResources?, sourceCard?, countCardUse?, labelKey?, labelParams?, decline?, alternativeFlow? }`. `extraExchanges` injects runtime exchanges, `countCardUse` controls activation accounting, `labelKey` / `labelParams` label the contribution, and a `computeReplace` result with `decline` + `alternativeFlow` offers that flow as an alternative next to the original action instead of replacing it. A top-level `flow.sourceCard` is copied to child leaves that lack one.
- Card listeners match played cards by default; only an explicit `zones` scans the hand. The match carries `ownerCardId` / `ownerCardZone`. A hand listener stays state-pure, and per-viewer serialization hides everything derived from the hidden card.
- `listener-contract.ts` owns subscription targets and phases. A registration selects exactly one of explicit `actions`, `actionSpaces` (`before`, `immediatelyAfter`, `after`, `isDoable`, or `computeReplace`), committed-host `events` (`after` only), or `globalQuery: true` (`isDoable` only), with nonempty phases. `actionSpaces` accepts a nonempty board ID array or the explicit `'all'` selector; handlers can filter space categories without enumerating every card-created space. Board IDs are selector data, not action subscription identities. `anytime` and `compute-exchanges` are explicit query identities. All registry paths snapshot and freeze selectors, including retained timed listeners and Workshop overlays; clone/merge and getters cannot alter them. The architecture gate checks the fully expanded `ALL_CARD_IMPLS` with the same contract, and a Workshop Card Source uses it unchanged.
- Native `previousIds` resolves retained activation IDs (current IDs first), not subscriptions; arrays are copied and frozen.
- Listener `scope` is `player`, `opponent` or `any`. Matching enumerates by listener ID; trailing nodes group by owner (global, active player, others) and sort stably by play order. Reaction listeners use trigger-select; compute / query listeners aggregate deterministically.
- Action-space use reactions select `actionSpaces`; rule actions retain `actions`, including person-placement rules on `place-farmer`. An explicit space-use context identifies actual entry, queries and whole-space replacement. An internal rule action carrying the same `space` or `targetSpaceId` never opens a space-use window. A whole-space redirect to another rule action clears the space selector context for that action, while the enclosing use keeps its completion window. See [ADR 0031](../adr/0031-explicit-action-space-use-subscriptions.md).
- `before` runs after legal target selection and before costs. `space-use-nodes.ts` wraps each complete use in an engine sequence with a primary body and completion phases. Normal placement, extra placement, movement and workerless use enter this boundary; placement-only effects do not. The body includes payment, choices, replacement descendants and mandatory subflows. Only primary-body events enter the use's receipt; reaction rewards and nested uses retain their own identities.
- Accepted-use history and work qualification: [domain facts](domain.md#action-space-use-facts).
- At the final body completion, space and already captured rule reactions share the existing owner/trigger-select scheduler: every `immediatelyAfter` reaction completes before ordinary `after`. Earlier rule completions within a multi-step body keep their existing order. `space-use-runtime.ts` captures space sources separately at each phase entry, so an immediate reaction can introduce a source for the later after phase without replaying an earlier rule reaction. Sources already captured for a phase stay fixed while their handlers read current state. Scope metadata and receipts live in the private engine cursor and survive pending, restore and undo.
- Completion reactions use ordinary phases without a separate listener settlement mode. Same-window sources share the owner/trigger-select scheduler. A selected source and its newly triggered reactions finish before returning to the original window; remaining sources then read current state. Reaction rewards keep their own receipts and never inherit primary-body membership merely to force their order. Phase priority applies among peers at the same completion boundary.
- Actual space bodies stamp `actionContext.sourceLocation` with the action space, including card-provided spaces. Static expansion and flows returned after choices retain this goods origin; a granting card's `sourceCard` remains separate attribution. Reaction, onBuy and replacement rewards keep their own card origin. An explicitly repeated original option may retain its space origin. `resource.moved.from` is the authoritative acquisition fact; neither a shared space context nor primary-body membership proves space origin.
- Acquisition reactions use `collect` / `gain` after, not whole-use completion. `hasActionSpaceAcquisition()` reads direct `ownActionEvents`; separate takes have separate windows. See [actions](actions.md).
- A card's phase follows OA's lifecycle and Reaction Window semantics under [ADR 0033](../adr/0033-card-listener-timing-follows-project-semantics.md). Card text, official rulings and recorded Project Rule Interpretations establish the required resource availability and order. Reference callback names, order and flow nesting do not select OA phases. Same-window sources use player choice and live reevaluation. A `before` reward is usable inside the same host. Its [contribution to admission](#current-step-admission-and-blocked-recovery) is independent of its timing.
- Reap captures listener sources after crop removal. `shared/actions/helpers/reap-listener.ts` plans owned `activate-card` groups without evaluating handlers. All per-crop immediate reactions finish before one ordinary after batch. The batch receipt contains `reapedCropAmounts` and its harvest/private-field trigger; activation reads live state and retains the receipt through pending and restore. Natural harvest has no enclosing Reap action node, so the helper owns its after batch. An explicit `reap` action leaves ordinary after dispatch to its engine completion and returns the same receipt, including when it returns an immediate reaction flow. Empty harvests create no manual batch. Tests: `server/__tests__/{card-timing-after-order-session,reap-completion-session,private-field-phase-session}.test.ts`.
- Moor before discovery retains all matching sources without invoking handlers. It shares owner/play-order planning with rule reactions; single captured sources expand directly. Multi-source groups auto-enter a sole applicable mandatory source on first owner entry; optional sources retain Pass, and dormant siblings remain available for later reevaluation. Before has no commit snapshot.
- Moor Special Action subscriptions use `actions: ['moor-action']` with only `before` / `after`. Native `CardListenerContext.moorAction` preserves the concrete action, actor, special-action card, payload and after result. Activation params and the completion frame carry these facts through preview and restore. Both listener preview and execution reconstruct their concrete Moor space from these facts; ordinary child actions never inherit them through `actionContext`. Concrete IDs remain execution and event-source data, and the shared contract rejects them as subscriptions. The apply leaf separately retains its granting `sourceCard`; this never substitutes the special-action card identity.
- Moor Special Action uses the same primary-body completion scheduler with its own domain frame. It captures after sources immediately after base commit, before improvement, onBuy and animal follow-ups. The fixed frame includes event listeners, owner/card/zone, concrete action, payload, original receipt and trigger snapshot. Handlers run on current state at the final gate; later cards never join that window. Terminal rule reactions retain their own snapshots and receipts in the shared owner group. Selected reactions finish their follow-ups before the next source is offered. No action-space use or placement is synthesized. See [ADR 0032](../adr/0032-unified-moor-special-action-lifecycle.md) and `server/__tests__/moor-completion-window-session.test.ts`.
- A real `place-farmer` wrapper retains its own rule-action completion, including worker and workerless jumps. Top-level placement and `place-farmer-on-space` have no such wrapper; their scopes add only the placement-action subscriptions to the common after pool. Native scope scheduling metadata prevents double completion for extra placement. Movement creates no placement callback. Synthetic completion does not redispatch body event subscriptions. Turn-limited cards use the existing Turn Scope identity rather than depending on which reaction is selected last.
- `events` subscriptions match captured host `actionEvents`, not unrelated transaction facts, and use existing after owner/trigger-select. Events create no new completion boundary. Returned-flow receipts can include descendants: this is not per-event exactly-once delivery.

**Events are the source of rule facts.** `EventStore` opens a transaction per public action or internal leaf, commits only on success (failure, cancel, rollback and skip append nothing), resequences against `state.nextEventSeq`, validates visibility, JSON safety, size and known fields, and appends a `publicEvents.committed` packet. `state.log` is a UI cache derived by the event mapper. Listeners read `transactionEvents` / `eventQuery`, never uncommitted global `state.events` or `context.result` for resource facts.

- Collection thresholds retain the host's gross receipt after returns.
- Farm mutation events (`farm.fieldPlowed`, `farm.roomBuilt`, `farm.stableBuilt`, `farm.fenceBuilt`) carry `newlyUsedTiles`, captured around the mutation before trailing reactions. Fence commits also carry `newlyEnclosedPastureTiles`. Every common farm operation emits `farm.spacesUsed` for its newly used coordinates; blocking-state mutations use the same fact. Terrain operations also emit `farm.terrainChanged` with layer changes and new fields. A scheduled room receipt emits `farm.roomBuilt` too.
- Room, stable, plow, fence and terrain action results retain `farmOperations` at their original host completion. Receipts survive payment children and persisted waits alongside the same host's `actionEvents`; nested actions keep separate results and never republish a child's operation. Reactions use the existing owner/phase trigger-select, with no operation-local dispatcher. See `server/__tests__/farm-operation-session.test.ts`.
- Terrain consumers use `getActionTerrainOperations()`: the original result receipt takes precedence over events so returned-flow siblings cannot expose nested children as parent changes. Deferred Moor special-action reactions serialize their own captured fact. Usage consumers subscribe to `farm.spacesUsed` and read their original result receipt through `getActionNewlyUsedTiles()`, with only this host's committed `actionEvents` as fallback / `getNewlyEnclosedPastureTiles()`, filtered by player. They never reconstruct a difference from later geometry, keep a before-action cache, or fall back to the wider Turn.
- Printed fence counts and triggers count only ordinary `type='fence'` segments (`hasOrdinaryFenceBuiltEvent()`).
- Animal exchanges deduct through the exchange / trade path so placed animals stay in sync. Per-trade thresholds use `immediatelyAfter.trade-applied` and `extraData.preResources`.

**Trigger frame.** Host commit freezes `transactionEvents`, `actionEvents`, `triggerSnapshot` and trailing sources/order before `afterHostCommitListeners`. Continuations reuse the frame without rematching or rechecking card zones. Only immediate/after contexts have `triggerSnapshot`: each player's occupation/minor/major/improvement/played lists at commit. Nth-card queries use it; the boundary gate rejects live lengths. `activate-card` persists the frame. Returned-flow reactions extend `preservedTransactionEvents` / `preservedActionEvents` across commits, while `ownActionEvents` retains direct emissions. See [engine](engine.md).

- Cost previews (`previewComputeCosts`) evaluate `computeCosts` without cloning state under the query-purity contract.

Tests: `shared/engine/__tests__/{event-transaction,trigger-snapshot,hook-dispatch,continuation-event-scopes}.test.ts`, `shared/actions/effects/__tests__/farm-action-events.test.ts`, `shared/cards/__tests__/card-listener-zones.test.ts`.

### Public `ActionNode` execution order

`computeReplace → before → strict isDoable → computeCosts → execute → immediatelyAfter → after`

1. `computeReplace` runs first, after `actionContext.targetSpaceId` resolves `context.space`. Changing only `actionId` carries through every later phase.
2. Every matching `decline + alternativeFlow` contributes one complete subtree. `buildReplacementChoiceNode()` inserts an ordinary XOR before the original's optional prompt with `requiresExplicitChoice=true`, so even a single replacement waits for the player; the original branch keeps its optionality and no branch's `before` runs while offered. A chosen branch re-enters this pipeline skipping its own producer and every producer guard inherited from enclosing replacements; the original carries `checkedReplaceAction`, which only the dispatcher interprets. `resolvedReplacement` freezes the decision across restore; producer guards reset when placement or movement grants a new opportunity.
3. `before` listeners compile to `activate-card` leaves before the original leaf, in trigger-select per owner. Before-use eligibility is collected once at the actual space use (`collectBeforeActionSpaceUseFlows`); `requiresNewPlacement` excludes worker moves.
4. Strict `isDoable` reads the state after real `before` mutations: base `canBeExecutedByPlayer`, cost preview, hook and listener `isDoable`. If it fails, only an already accepted mandatory continuation may resolve through `isAlreadySatisfied` against facts emitted earlier in the same transaction; the body and trailing listeners then do not run. [Card choice admission](actions.md#effects-and-internal-actions) also dispatches `isDoable` for each candidate.
5. `computeCosts` fills `executionContext.costs`, `costTrades`, `costBonuses`, `paymentResourceProviders` and `costAttribution`.
6. The body runs (`getBaseChoiceOptions` or `execute()`); `resolveChoice` revalidates doability and costs before continuing.
7. `immediatelyAfter` and `after` run from the frozen trigger frame ([Hook system](#hook-system)). Internal `activate-card` bypasses this pipeline and hands any returned flow back to the engine.

Composite actions select replacement before expansion and keep a deferred-expansion marker; children then make their own replacement decisions ([ADR 0027](../adr/0027-composite-actions-use-existing-replacement-selection.md)). `EngineTree.insertBefore()` / `insertAfter()` preserve the parent OR/XOR selection. Direct `cancel` of a protected atomic action (`plow`, `sow`, `construct`, `stables`, `fence`, `reorganize`, `selection`) is rejected recoverably; optionality comes from `optional` metadata and `__skip__`, reversal from history.

Tests: `server/__tests__/action-replacement-session.test.ts`, `server/__tests__/space-use-boundaries-session.test.ts`, `server/__tests__/space-use-listener-lifecycle-session.test.ts`, `shared/engine/__tests__/engine-pipeline.test.ts`, `shared/actions/__tests__/flow-replacement-admission.test.ts`.

### Current-step admission and blocked recovery

Availability and authoritative entry share `GameCore.applyIsDoableCheck()` and the flow admission helpers; normal and card-granted placement share `isPlacementActionDoableInFlowContext()`. See [ADR 0015](../adr/0015-provisional-cross-player-continuation-resolution.md).

- By default an action can start when its current atom is executable or an applicable `before` can start. SEQ checks its next step and OR/XOR any branch entry. Payment, animal capacity and fence geometry stay atomic checks. Entry does not promise completion.
- `beforeAdmission: 'triggerOnly'` skips the listener during admission. `'afterCollect'` checks a single legal `collect` leaf with an explicit source space and the actor as recipient. It copies the source and actor resource balances, transfers the goods on those copies and retries the host with the listener suppressed. Both policies preserve normal `before` dispatch.
- Queries never consume resources, activations, events or the private cursor, and use no availability cache.
- `originalActionCondition` is a structural condition of the original branch: an empty accumulation space cannot be reopened by fixed or bonus gains, while explicit replacements stay eligible.
- Card-created Action Spaces use Strict Action Entry by default; standard composite spaces opt in ([ADR 0018](../adr/0018-future-schedule-and-authoritative-action-entry.md)).
- The recursion key includes consumed replacement producer IDs, so a same-named alternative may progress while loops without progress stop.
- Accepted roots and mandatory continuations keep their obligation through composite descendants; explicit optional nodes stay skippable before acceptance. An XOR choice accepts its optional child, which does not ask again. An unavailable mandatory node exposes `engine-blocked` and keeps earlier effects until `undoStep` / `undoAction`. Invalid input restores the command checkpoint and keeps the interaction; a stale option of an issued menu is rejected recoverably.
- Before its body, an unavailable mandatory host offers a Continue window only when the legal anytime list is non-empty; Continue rechecks strictly without replaying `before`.

Tests: `server/__tests__/{anytime-admission-session,empty-accumulation-admission-session,moor-admission-deep-session}.test.ts`.

### Pay-child invariants

- `pay` is an internal settlement child. The public host action owns business mutation, events and completion. Forbidden shapes: `seq:[pay, apply-*]`, top-level `apply-*` effects, a `PlayerState` payment scratchpad or any cross-action payment slot.
- `beforeHostListeners`, `afterHostCommitListeners` and `afterHostListeners` encode where each host pays. Mandatory payment for renovation, improvement, occupation, construct, fencing and stables settles before trailing effects, so a reaction cannot spend resources still owed to the host.
- Improvement and occupation `onBuy` run in `afterHostCommitListeners`: payment completes, the host commits the card, `onBuy` runs, then trailing reactions. One-time own-play benefits belong in `onBuy`; a played card does not match its own `occupation` / `improvement` trailing reactions, and still counts in the trigger snapshot. Effects "after a card is played" listen to the committed host, not its `pay` child.
- `shared/actions/helpers/improvement-purchase-lifecycle.ts` owns the post-payment commit of purchases (returned card, passing, `card.played` / `card.passed`, hand change). `params.allowedPurchases` restricts every candidate source; `purchaseActionCardId` passes this purchase node's source into `onBuy`; `playedFromHand` is frozen before the hand changes.
- A mandatory `afterHostCommit` continuation, and anything it returns or injects, stays mandatory; an impossible descendant blocks with ordinary undo. `mandatory: true` on a listener propagates even without a trigger menu.
- An `animal-reorg` request hands reorganization to a Session subflow while the host keeps its own reactions: `before` once, then `immediatelyAfter` / `after` once after the subflow.
- `activate-card-effect` reads `paymentInfo` from the internal result map and runs `onBuy` or a stage hook; stage activations carry owner, target and stage metadata.

Tests: `shared/actions/effects/__tests__/pay-child-context.test.ts`, `shared/engine/__tests__/internal-children.test.ts`, `server/__tests__/action-hook-continuations-session.test.ts`.

## Stage hooks

```text
Preparation: onBeforeStartOfTurn -> advance round / action.revealed -> onAfterRevealAction -> onPreparation
  -> accumulate -> onRoundStart (StartOfTurn) -> onEndPreparation -> onBeforeWork -> onWorkStart -> work.started
Work:        PlaceFarmer -> atomic actions -> onEndTurn -> allWorkersUsed -> onAllWorkersPlaced
Return home: onBeforeReturnHome -> work.ended -> return temporary workers
  -> onStartReturnHome -> onReturnHome -> return ordinary workers -> onAfterReturnHome
Round end:   onRoundEnd -> onAfterRoundEnd
Harvest in rounds 4/7/9/11/13/14:
  onBeforeHarvest -> harvestPrepWindow -> onStartHarvest
  -> onStartHarvestFieldPhase -> onHarvestFieldPhase -> reap [dispatch 'reap'] -> reap reaction parallel
    -> onAfterReap -> onEndHarvestFieldPhase -> onHarvest
  -> postReapAnytimeWindow -> onStartHarvestFeedingPhase -> onHarvestFeedingPhase
    -> feed -> onEndHarvestFeedingPhase
  -> breed -> onEndHarvest -> onAfterHarvest
Before game end: after round 14 onAfterRoundEnd, without round-15 preparation,
  onBeforeEndGame -> preScoringWindow -> gameover
```

Stage hooks return `ActionFlow` and run as resumable subflows through `EngineStack`. **Stage Dispatch** ([ADR 0008](../adr/0008-node-parallel-reaction-dispatch.md)) covers every stage window:

- Each window but turn end freezes its player order clockwise from the Start Player and, on each player's entry, captures a fixed tree of `activate-card-effect` sources using ownership, hand-enabled hooks and the pure `stageEligibility` query. Discovery never filters by current affordability.
- One source expands directly; several enter `ParallelNode(mode='trigger-select')`. Handlers, payment and mandatory / pass state are recomputed from a live cloned-state preview after each selection. Completed sources never replay; cards played inside a window join only later windows.
- Window context, player order and tree cursor persist in `stageResume`; restoration never rescans zones or rereads a changed marker.
- Nested optional branches keep exchange opportunities without weakening a mandatory root. `requiresExplicitChoice` keeps a purchase choice open while a live exchange could fund it.
- At stage completion, unsettled animals nest the existing `reorganize` flow before the frame resumes.
- Private events from stage subflows are held until the outermost response.

Window-specific invariants:

- **Preparation**: `onRoundStart` is StartOfTurn; `onBeforeStartOfTurn` runs before the round increments and receives `nextRound`; reveal context keeps the actual `actionId` / `roundSlot`. Work order (`roundFirstPlayerId`) freezes before StartOfTurn. `startFirstRoundAfterSetup()` is the single fresh-game entry: bootstrap never pre-accumulates and loading a work state never re-prepares.
- **StartOfTurn**: round-start activations, scheduled receipts, payment-gated offers and scheduled actions share one player tree. Mature ordinary goods settle in one `receive` per player that keeps each entry's source and does not trigger Gain; an entry with `roomType` or `actionContext.resourceCondition` gets its own `receive`, keeping its own eligibility and dependencies; `futureMeeple.resolved` commits only after the actual receipt.
- **Future schedules** ([ADR 0018](../adr/0018-future-schedule-and-authoritative-action-entry.md)): an Exact Future Target keeps its round and is dropped outside `current round < target <= 14`; a Future Prefix keeps its surviving contiguous suffix. One-time future offers use the `scheduled-offer` action and `cardStates[cardId].extraData.scheduledOffers`, not resource tokens. Cards queue future tokens instead of writing a `targetRound` state machine.
- **Turn end**: ordinary rotation and card-driven Turns share one frozen source tree from `buildEndTurnReactionFlow()`; window completion closes the Turn Scope once. Cards record once-per-Turn receipts against the existing Turn identity.
- **Work end**: no Turn is open; `roundPhase` is still `'work'`.
- **Before-Harvest**: player order freezes before Harvest skips activate; every player participates.
- **Whole-Harvest skip**: activates after `onBeforeHarvest`, or after the start-of-Harvest window if decided there; it then excludes the player from every later Harvest step, stage hook and listener that round.
- **Harvest preparation**: `harvestPrepWindow` offers only payable, use-limited Harvest exchanges that produce a demanded good, from `preHarvestGoodsWanted` / `preHarvestGoodsWantedBeforeReap` / `maySkipHarvestFieldPhase` metadata. Usage is recorded per source and round.
- **Field phase**: its windows, after-reap included, also exclude players skipping field and breeding.
- **Reap**: `reap` is an internal action. A full Harvest uses `trigger: { phase: 'harvest' }`; a private field phase reaps without Harvest summaries. `computeHarvestCount()` returns counts with `sources` / `tags` / `scope`, changed only through `registerHarvestCountModifier()`. Per-crop `reap` events accumulate into one parallel flow before `onAfterReap`.
- **Post-reap anytime**: offered in Harvest order before feeding is computed; rebuilt after each flow.
- **Feeding**: `computeHarvestFeedingRequirement()` changes only through `registerHarvestFeedingRequirementModifier()`. The feed request carries an authoritative exchange catalog ([Anytime window policy](actions.md#anytime-window-policy)); `handleFeedResolved()` validates the whole ordered plan before any mutation.
- **Breeding**: `getBreedThreshold()` takes the smallest played-card threshold; `computeHarvestBreedOrderPriority()` reorders breeding only.
- **Harvest summaries** are rule facts: `harvestReapSummary` (crops, positions, count applications) and `harvestBreedSummary` (placed newborns, settled after placement) last until `onAfterHarvest`; cards compose them through `getHarvestOutcome()`.
- **Before end**: in `onBeforeEndGame` an `allPlayers`-scope card is a source of every target; `handHooks` cannot use it. `preScoringWindow` then offers `preScoring: true` or `'only'` anytime listeners per player before `gameOver`. `'only'` excludes earlier windows at menu and execution admission; `true` retains ordinary availability. Pre-scoring spending uses explicit flows; Scoring Reserve never deducts real resources.
- **`onBeforePlayerTurn`** is the one non-flow hook: skip-control only, `{ skipTurn?: true } | void`, never an `ActionFlow`, never pending.
- **Timed rules**: `CardEffect.timedRules` declares a closed `TimedRule` / `RuleBody` that native registration compiles into existing hooks; `timed-rules.ts` reads no runtime registry. Execution-time formulas come from `rule-queries.ts`.

Tests: `server/__tests__/{preparation-bga,before-harvest-reaction-dispatch,stage-animal-settlement,parallel-trigger-multi,stage-window-dispatch}-session.test.ts`, `server/__tests__/stage-hook-flow.test.ts`, `shared/actions/__tests__/future-meeples-entries.test.ts`, `shared/cards/__tests__/printed-timing-hooks.test.ts`.

## Listener purity

`CardListenerRegistration.handler` builds flows without mutating state during dispatch, preview and doability checks.

- A handler may read state and events and return `ActionHookResult`, `ActionFlow`, costs, doability or options. Every mutation, including writes to its own `cardStates[cardId]`, is a returned leaf (`gain`, `pay`, `special-effect`, `exchange` or a reusable internal action).
- Rule-action, space-use, placement and Moor reaction discovery builds ordinary internal `activate-card` leaves carrying listener, card, event, owner and trigger player. Space-use and placement sources share one owner group; their concrete space and use kind survive selection and restore. Discovery freezes matching sources without evaluating handlers. Activation reads live state and counts the owner card only when an effect is returned, unless `countCardUse: false`; queries and empty results do not count. Pending retains completion and undo restores the count.
- **Gate**: every Vitest project that dispatches listeners installs `shared/cards/__tests__/listener-purity-guard.ts`, which hands each invocation deep read-only proxies and fails on any write or returned live reference. `pnpm run check:card-impl-boundaries` statically rejects explicit context writes in every resolved handler and `deriveCardCostCandidate`. There is no exemption list.
- **Trigger-select** (`ParallelNode`) owns select, pass, mandatory and independent semantics; there is no listener-specific node. A structurally inapplicable child is hidden for this iteration and re-evaluated after siblings run; an applicable but unaffordable child stays visible and disabled. `mandatory: true` disables Pass only while a mandatory child is applicable and executable. Card-listener applicability comes only from the returned result; stage card effects still preview on clones. Auto-resolve: [engine](engine.md).
- All `before` reactions use captured `activate-card` sources and the owner/trigger-select scheduler. Their handlers read live state when selected; dormant siblings remain available for reevaluation and optional reactions retain Pass. Space/placement before flows retain their former obligation: nonoptional returned flows disable Pass, while an optional root remains skippable. Untargeted returned effects run as the actor in space/placement before flows and as the owner in every other reaction; the owner owns selection and usage accounting. New cards do not join the captured window. Rule-action reachability overrides step aside under `skipBeforeTriggers`; Pass checks the actual host and actor with that flag, then generic replacement fallbacks. Space-use admission retains the current-step policy from ADR 0033.
- **Per-recipe dispatch**: `trade-applied` runs non-optional `special-effect` and `gain` leaves in deterministic `seq` / `parallel` flows (`executeImmediateSpecialEffectFlows()`). Complete feeding batches use ordinary `exchange` reactions, including payment and interactive flows, before feeding settlement resumes.
- **Owners and switches**: owner and trigger player are explicit; runtime owns cross-player confirmation, and the Session seals undo history whenever the Interaction Player changes ([ADR 0070](../adr/0070-undo-history-belongs-to-one-seat.md)). `confirm-player-switch` is submitted by the outgoing player. In a Stage Dispatch the outgoing player is the Handoff Source on `stage-hook` frames; it confirms before another player's choice. Without one, or to house animals, control passes directly. A finished stage frame never returns to its owner.
- Commands buffer Protected Observations during settlement. Scopes, guards and failure memory persist in the private cursor ([ADR 0015](../adr/0015-provisional-cross-player-continuation-resolution.md)). Only `rollAndCacheCardPick` reports actor-known candidates for [Outcome Rehearsal](session.md#outcome-rehearsal).
- `CardListenerRegistration` has no `order` field; stable fallback order comes from `playOrderIndex`.

Tests: `shared/cards/__tests__/listener-purity-guard.test.ts`, `shared/cards/__tests__/listener-purity-wave*.test.ts`, `server/__tests__/authoritative-command-settlement.test.ts`, `server/__tests__/stage-hook-player-switch-boundary.test.ts`.
