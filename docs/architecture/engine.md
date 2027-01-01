# `shared/engine/`: Node-Tree Engine

[English](engine.md) | [中文](engine_zh.md)

The node tree is the only state machine: the engine cursor determines what input is awaited, and there is no `PendingAction` union.

## Files

```text
shared/engine/
├── engine.ts              Engine class
├── engine-stack.ts        EngineStack child-flow frame stack
├── engine-resolve.ts      resolveChoice path
├── engine-proceed.ts      step and progression path
├── dispatcher.ts          Hook and listener dispatch
├── tree.ts                Node-tree construction
├── registry.ts            ActionDefinition registration and lookup
├── log-store.ts           Buffered logs
├── types.ts               EngineContext, EngineFrame, EngineStackCursor
└── nodes/
    ├── base.ts            BaseNode and shared metadata/pending state
    ├── action-node.ts     Atomic action leaf
    ├── sequence-node.ts
    ├── parallel-node.ts
    ├── xor-node.ts
    └── or-node.ts
```

## Node Types

- Domain `ActionFlow` follows the reference node algebra and exposes only `leaf`, `seq`, `parallel`, `xor` and `or`. `optional`, `promptKey`, `sourceCard`, `choiceLabel*` and `targetPlayerId` are metadata, not node types; runtime-only nodes never enter card flows.
- The runtime tree has five concrete nodes: `ActionNode`, `SequenceNode`, `ParallelNode`, `XorNode`, `OrNode`. Cross-player ownership, optional state, trigger selection, listener activation and pending state are node metadata, internal leaves, pending envelopes and frame state, never wrapper nodes.
- `InternalActionChild.targetPlayerId` may name the executor of a follow-up internal action; omission inherits the host. Host payment and reaction order stay unchanged, and the cursor preserves the child owner.
- `targetPlayerId` compiles to `ownerPlayerId` on the target subtree; explicit child owners win. Every dynamic insertion path carries the current effective owner, and cursors persist owners instead of inferring them from `currentPlayerIndex`. `injectBeforeFlows()` drains only nodes owned by the current player and returns others to the Session driver.
- `XorNode` stores `selectedChildId` and drains only that branch; a leaf selected directly by OR/XOR stores `selectedBranchChoice`. When that leaf completes without a request of its own, its trailing reactions receive it as `choice`; a leaf with its own request completes with the submitted value. When the first leaf of a selected sequence branch runs on selection and returns a flow, that flow is inserted right after the leaf, before the branch's later siblings; its trailing reactions still follow the XOR. `ParallelNode(mode='trigger-select')` implements reaction selection ([Listener purity](hooks.md#listener-purity)); `resolveAfterSelection` makes it one-shot.
- **Auto-resolve** ([ADR 0055](../adr/0055-same-timing-sources-resolve-by-a-seat-setting.md), `trigger-auto-resolve.ts`): for card activations, a selector freezes its chooser's `preferences.autoResolveIndependentReactions` (default on) when first evaluated and keeps it in the cursor. When on, the first applicable mandatory independent child (`independent-reaction.ts`) runs before the player orders the rest; a sole applicable mandatory child runs in either setting. A child whose flow holds only bookkeeping `special-effect` leaves also runs in either setting, before all others, and leaves the selection. At the start of an ordinary `immediatelyAfter` or `after` window with multiple listeners, a sole applicable optional action or exchange can use its full preview as the confirmation. A fixed fee followed by a plow or occupation uses one confirmation showing both steps. Tile or card selection follows acceptance. Skip passes without activation. An existing ordering decision keeps [card, Pass]. A selector with its own anytime window and a dormant child runs only such a record by itself. Extra-turn providers and injected windows never auto-resolve. Tests: `server/__tests__/{reaction-auto-resolve,start-harvest-reaction-window}-session.test.ts`, `shared/engine/__tests__/independent-reaction.test.ts`.
- Shared metadata: `ownerPlayerId`; `optional` / `optionalActive` / `optionalPromptKey` (XOR and OR keep a direct `__skip__`); `mandatory`, inherited recursively by `afterHostCommit` children and dynamically returned flows, so a later unexecutable leaf reports a mandatory block to Session; `selectedChildId`; `pending: PendingEnvelope | null`.
- `bindSpaceBeforeGroups` binds ordinary and extra placements, moves and linked spaces to their own before listeners. Only a resolved activation or pending trigger selection admits that use at handoff. Older cursors match a following use in the same sequence, checking `useId` when present.
- Before a disclosure, probe each host with the same owner's required fixed payments in its before chain deducted from the probe state. The check ignores inactive optional branches and leaves the live state untouched. See [Actions](actions.md#effects-and-internal-actions).
- `continuation-host.ts` distinguishes the stable `hostId` from the current `nodeId`. Expansion, replacement and OR/XOR selection transfer the host to the first required entry in execution order. Optional prefixes leave the obligation pending. Siblings have separate identities. `OrNode.canFinish()` governs the Done option, probe eligibility and host inheritance. Once Done is available, further branch selections create independent obligations. Explicit before bindings determine ancestry. Probes, blocked steps, clones and restored cursors retain the host. Nodes without `continuationHostId` use their own ID. See [ADR 0015](../adr/0015-provisional-cross-player-continuation-resolution.md).
- `primary-body-nodes.ts` and `completion-runtime.ts` share primary-body membership and completion gates between Action Space Use and Moor Special Action. Each scope keeps a distinct domain frame on ordinary sequence nodes. Payment, commit, required onBuy work and animal handling finish before the final gates. Only unstarted terminal reactions move into these gates; earlier completions retain their timing. Nested scopes and reaction effects keep their own identities and receipts. Membership, frozen sources and progress survive expansion, replacement, cloning and cursor restoration. See [ADR 0031](../adr/0031-explicit-action-space-use-subscriptions.md), [ADR 0032](../adr/0032-unified-moor-special-action-lifecycle.md) and [hooks](hooks.md).
- Completion reactions carry only their ordinary `reactionPhase`; native listeners have no separate settlement mode or cursor field. A selected reaction and its descendants finish before the original trigger-select window resumes. Flow leaves may declare `completionBarrier`, which persists in private cursors. Solo Moor retention uses that independent barrier to hold terminal after reactions until discard/retention settles. `effect-source.ts` propagates actual space goods origin through returned flows without deriving it from card attribution. Regression: `server/__tests__/{space-reaction-settlement,standard-solo-moor}-session.test.ts`.
- Every request a leaf returns opens a pending envelope whose options come from `interactionRequestChoices()`; completion reactions run only after it is submitted. `InteractionRequest` is a protocol shape, not a node.
- When an injected anytime sequence completes, the engine marks the interrupted pending envelope before scheduling completion reactions. On the next visit to that host, the Session passes `afterAnytime` to the action's `projectInteractionRequest` once. Reads and undo preserve the issued prompt. Projections derive current options, limits and targets from the effective player's state and saved inputs. They must preserve previous answers, hidden information and random outcomes. Use `actionContextWrite` when validation also needs the refreshed targets. Never replay `execute` to refresh a prompt.
- `refreshPendingOptions()` runs before that projection and handles three kinds of engine-owned menus. OR and XOR recompute unresolved branches using the same rules as the initial prompt. Newly affordable choices become available, stale choices are disabled and an open optional menu retains its skip option. A `getBaseChoiceOptions` menu shows the options that can currently be paid for, and a submitted value must still be one of them. A payment whose host commits only afterwards is quoted again: the host names its choice through `committedChoice`, and the engine repeats that host's cost hooks and `resolveChoice`, then replaces the unpaid price and the deferred result. Declare `committedChoice` only when `resolveChoice` just builds the payment and changes no state. When the choice is no longer offered, every payment is disabled until an undo or another anytime action makes it available again. Tests: `server/__tests__/anytime-stale-resource.test.ts`.
- Until the anytime sequence ends, the interrupted prompt is a continuation host again ([ADR 0015](../adr/0015-provisional-cross-player-continuation-resolution.md)). `interruptedPrompts()` lists these hosts: started actions, branch menus that must be answered and before-action anytime windows for unsatisfied hosts. The Session checks each prompt as it would resume, then puts the issued prompt back. `hasNoAnswer()` judges a request by its enabled options, targets or goods. `canStillStart()` judges farm selections, branch menus and windows. Tests: `server/__tests__/interrupted-step-recovery-session.test.ts`.
- `before` reaction leaves may return `beforeHostContributions` keyed by namespace and source; the engine upserts them into the unstarted host's `actionContext` through `continuationParentHostNodeId`. A contribution without a valid before host fails, and repeating a source replaces its entry. They follow the host through pending, recovery and undo, and nested or independently granted actions do not inherit them.


## Engine Public API

`Engine` exposes a small interface to `GameCore`:

- `step(ctx)`: advance to the next unresolved node and stop at pending input.
- `resolveChoice(value, ctx, payload?)`: supply player input and continue.
- `peekPendingEnvelope()`: the current `PendingEnvelope`, or null.
- `getPendingBlockedAnytimeIds()`: restrictions from unresolved pending requests, including suspended decisions. Session policy combines them across frames without opening a closed window.
- `peekPendingHost()`: the node hosting that envelope, for `sourceCard`, `actionContext` and owner lookup.
- `injectBeforeFlows(flows, ctx?)`: insert hook flows.
- `refreshPendingOptions(ctx)`: after an anytime action, quote the interrupted payment again and return the current options of an engine-owned menu, or undefined when the action's projection decides.
- `snapshot()` / `restore(snapshot)`: serialize and rebuild the tree, including node states, pending envelope, owner, optional and trigger metadata.
- `describe()` / `describeFlow()`: pure descriptions ([ActionChoiceOption and Previews](contract.md#actionchoiceoption-and-previews)).

`GameCore.engineDeps()` and every engine `proceed` share `syncDynamicActionSpaces()`, which registers board spaces whose definitions are missing from the execution directory; cards create spaces through public mechanisms and never touch the Session registry. A missing definition is an internal invariant error that rolls back the authoritative command.

Mutation callbacks receive `completedTransactionEvents` in `execute`, explicit `resolveChoice` and single-option resolution, including facts not yet flushed by Session. This shared read context does not replace the current host's own receipt. `continuation-events.ts` separately records direct emissions as `ActionNode.ownActionEvents` and carries them into activation frames; aggregate completion receipts remain unchanged. Direct receipts freeze execute/resolve/commit emissions and survive requests, returned flows, internal children, cloning, pending, restore and undo without absorbing child facts. Older retained frames lacking them keep their original captured receipts; restoration neither rewrites accepted history nor rematches frozen sources. Regression: `shared/engine/__tests__/{event-transaction,resource-acquisition-scope}.test.ts`.

The prompt of a Continue window ([blocked recovery](hooks.md#current-step-admission-and-blocked-recovery)) commits the live transaction. `EventStore` holds those events, also across save and restore, so `isAlreadySatisfied` still reads them after Continue. The next flush without an open window releases them.

A handoff can also commit events before the host starts. When checking `isAlreadySatisfied`, the engine merges the host's own `before` steps' recorded events with the current and held events, counting each event once. A declined response therefore preserves a field plowed earlier in the same space use. An empty transaction after handoff alone does not imply that the owner declined an exchange. A payment window marked `alreadySatisfied` uses ordinary seat handoff and creates no obligation to keep the exchanged resources.

Tests: `shared/engine/__tests__/{engine,engine-flow,tree-selected-branch,restore-regressions,optional-node-context,resolve-choice-continuations,space-use-clone,moor-completion-clone}.test.ts`.

When an already satisfied host needs only payment, its Continue window keeps the unchosen replacement candidates that could not start. The private cursor stores the flows, sources and listener guards in `resolvedReplacement.deferredAlternatives`. Continue checks those candidates against current resources without matching new listeners. A saved decision stays fixed. `retained-replacement.ts` recovers a guarded menu whose only option began with a usage flag if the same producer now starts with the original action. An accepted choice stays in place until the player undoes it.

## EngineStack

`EngineStack` in `engine-stack.ts` owns `EngineFrame[]`:

```ts
type EngineFrame = {
  engine: Engine
  source: SubFlowReason
  ownerPlayerIndex: number
  spaceId?: string
  stageResume?: StageResume
  reason: SubFlowReason
}
```

- Its API is `push`, `pop`, `current`, `depth`, `peekPendingEnvelope`, `peekPendingHost` and `toCursor`. `push` / `pop` create and leave nested frames (subflows and confirmations); hook and anytime flows enter the current frame through `Engine.injectBeforeFlows()`, and a farm action's `farm-select` request stays a pending envelope on its action node in the current frame. Nothing mutates `pending` directly.
- A feeding or heating frame keeps its typed payment continuation in `harvestSettlementResume` through reaction choices and animal reorganization. Feeding opportunities inherit that continuation. Heating settles after its batch completes. The continuation is consumed only when settlement closes.
- `EngineStackCursor` is serialized into `PersistedSessionSnapshot.sessionCursor.engineStackCursor`; public and Replay `SerializedGameState.engineStack` stays empty.
- Undo history stores a detached cursor of the complete stack (every frame, its identity, reason, stage continuation, Handoff Source and deferred switch); `undoStep()` / `undoAction()` rebuild it without advancing.
- `SubFlowKind` is one of `choice`, `animal-reorg`, `confirm-next-player`, `confirm-player-switch`, `feed`, `farm-select`, `selection` or `card-draft`. Synthetic windows such as `post-reap-anytime` appear in both `SubFlowReason` and `PendingSyntheticKind`.

Tests: `shared/engine/__tests__/engine-stack.test.ts`.

