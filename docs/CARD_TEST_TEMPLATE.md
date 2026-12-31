# Card Testing Template

[English](CARD_TEST_TEMPLATE.md) | [中文](CARD_TEST_TEMPLATE_zh.md)

## 1. Purpose

This document defines the standard testing approach for adding or changing a card implementation in Open Agricola.

Core principles:

- Use static gates for mechanical constraints, direct behavior tests for simple immediate effects, and the `GameSession` boundary for high-risk flows.
- Assert real behavior, not the existence of exports or object shapes.
- Session assertions should focus on the server response: `state`, `interaction`, `state.log`, and `scores`.
- Test frontend rendering, controls, and screenshots separately in rendering tests or E2E tests.

In short:

- Card correctness is primarily determined by backend state changes.
- Display correctness is primarily determined by frontend rendering tests and E2E tests.

## 2. Scope

Use this template for:

- Occupations
- Minor improvements
- Card effects attached to major improvements
- Action-triggered passive cards
- Round-phase-triggered cards
- Cards that introduce waiting interactions, follow-up actions, additional choices, or delayed effects
- Community cards under `shared/cards/community/`, which are native Card Source modules tested the same way

Find the mechanism and an example test for a card in the [card authoring guide](CARD_AUTHORING.md). Do not use this template for:

- Style-only changes
- Text-only translation changes
- General UI component tests unrelated to cards
- Acceptance of the Workshop generation tool itself (model round trips), which has its own local procedure

## 3. Test Layers

Choose the smallest test layer that proves the rule. Do not generate generic smoke tests that only verify exports, definitions, or object shapes.

### 3.1 Static Gates

Put mechanically verifiable constraints that do not require a running game in CI static gates. For example, a listener that returns `costs` must provide `costAttribution` in the same object. Static gates do not replace card behavior tests.

### 3.2 Direct Behavior Tests

For a simple immediate effect, call the card's public effect or listener directly and assert the returned `ActionFlow`, resource delta, source card, and non-triggering branches. Invoke listener handlers through `invokeListenerHandlerUnderGuard` or `guardedListener` from `shared/cards/__tests__/listener-purity-guard.ts` rather than `registration.handler(ctx)`, so the direct test proves the handler only reads state and returns copies; `executeCardListener` and every `GameSession` path are guarded automatically by the Vitest setup. Use this layer only when the effect does not pass through payment solving, choices or pending state, delayed phases, cross-player behavior, or a multi-step flow.

### 3.3 Session Tests

Cards involving payment, choices or pending state, delayed effects, cross-player behavior, multi-step flows, or the real action-candidate or payment pipeline must use `GameSession`. Call public commands such as `takeAction()`, `resolveChoice()`, and `commitSelectionChoice()` directly, then assert:

- `state`
- `interaction`
- `state.log`
- `scores`

### 3.4 Frontend Rendering Tests

This is a supporting layer.

Goals:

- Verify that a server state renders correctly.
- Verify button visibility, disabled controls, and log output.

Inputs:

- A fixed `stateUpdate`
- A fixed `GameApiResponse`
- A fixed `SerializedGameState`

### 3.5 E2E Tests

This layer verifies the complete path.

Goals:

- Confirm that the browser UI and real-time multiplayer synchronization path work end to end.
- Confirm that critical interactions can be completed in the real page.

E2E tests should not carry the primary rule assertions. They should focus on whether the action can be performed and whether multiple windows stay synchronized.

## 4. Required Test Information for Every Card

A card test description must explicitly provide the following information.

### 4.1 Basic Information

- `cardId`
- Card name
- Card type: occupation, minor improvement, or an effect attached to a major improvement
- Trigger timing, with the listener phase chosen from OA's lifecycle and Reaction Window semantics under [ADR 0033](adr/0033-card-listener-timing-follows-project-semantics.md):
  - `before`: assert that the reward is usable inside the same host action, for example to pay for or enable it.
  - `immediatelyAfter` / `after`: assert the order relative to other reactions at the same completion; every `immediatelyAfter` reaction completes before ordinary `after`.
  - Same-window sources: assert player-chosen order and reevaluation when another source supplies a required resource. Derive expectations from card requirements and OA semantics, not reference callback names or ordering.
- Affected player: self, opponent, or any player
- Whether the card creates a waiting interaction
- Whether the card modifies `cardStates`

### 4.2 Test Goals

At minimum, explain:

- The card's positive effect
- The prerequisites under which it triggers
- Cases in which it must not trigger
- Whether it writes a log entry
- Whether it changes a later action, flow, or interaction
- Whether the test uses a static gate, direct behavior test, or Session test, and why

### 4.3 Initial State Setup

For a Session test, state explicitly:

- That the test starts from a new two-player game
- Which player is under test
- The current round
- The player's resources
- Cards the player has already played
- Cards remaining in the player's hand
- Occupied action spaces
- Farmyard state
- Any required initial `cardStates`

Choose the fixture before constructing the Session (§5.2). A constructor can already produce an opening interaction, so replacing hands after construction is too late to isolate a work-phase test. Work fixtures fix every player's hands before loading; irrelevant hands use `['__test_placeholder__']`, since empty hands are re-dealt by `normalizeState`. Opening tests preserve the real deal and explicitly assert the resulting phase and interaction.

### 4.4 Multiple Reactions at the Same Timing

If the card is an action-reaction listener, harvest field-stage card effect, before-end card effect, or extra-turn provider, and another card may trigger at the same timing, cover `trigger-select`:

- Set up at least two cards that can trigger at the same timing.
- Assert that `interaction` offers selectable source cards instead of executing them in played-zone order.
- Select each source card in separate paths and assert the resulting flow, state, log, and recalculated remaining triggers.
- Cover deriving the same `trigger-select` again after `undoStep` or `undoAction`.
- Same-timing sources follow the seat's auto-resolve setting ([ADR 0055](adr/0055-same-timing-sources-resolve-by-a-seat-setting.md)). To choose every order, turn it off with `orderReactionsManually(state)` or `withManualReactionOrder(options)` from `server/__tests__/_helpers/trigger-select.ts`; also cover the default, where an independent source settles first and a sole remaining mandatory source runs without asking.

### 4.5 Session Cases by Card Ability

Use only the rows that apply to the card. Check the available options, then submit the command. Use `assertRejectedUnchanged` from `server/__tests__/_helpers/session-assertions.ts` to check that a rejection preserves state, interaction and scores.

| Ability | Scenario | Expected result |
|---|---|---|
| Fee before an action | Use D170 with G031 and 4 wood to enclose one pasture. | The owner of D170 needs 2 food. Another player needs 3 and cannot enter with 2. |
| Named action | Trigger E113 with Family Growth. Accept or decline the extra child from H127. | Both paths give exactly 1 vegetable. |
| Discard | Allow or forbid D107 to discard clay. | Discarding triggers no payment reward. A ban removes the offer. |
| Dynamic menu | With the menu open, split a pasture for CWM074 or build the last stable for CWM045 using an anytime action. | CWM074 accepts the new pasture. CWM045 offers only stop and rejects stale answers without changing state. |
| Extra placement | Preview placing the last family member, a Guest or a Supply Person. | Exclude the person being placed. A Supply Person leaves the family members at home available. |
| Space use and returns | Return goods after using a second space. Compare repeated collection with taking goods alone. | The preview and return event point to the second space. The repeat triggers use reactions and leaves returned goods in place. Taking goods alone triggers no use reaction. |
| Farm construction | Lock the last legal tile, then unlock it. Exhaust the supply of pieces in another run. | Block construction with no legal tile or no pieces. Restore the offer when both are available. |
| Free fences | Use A170 for a first pasture requiring 4 fences. Give the player no wood and 3 or 5 fences on E074. | Reject the build with 3. With 5, choose to spend 4 fences and no wood. One fence remains on E074. |
| Mandatory effect on play | Start C001 with 5 ordinary fences. Compare a maximum rebuild of 4 with a legal rebuild of 6 that houses all animals. | Reject the first play without charging, passing the card or removing fences. Allow the second. |
| Field restriction | Offer D115 an empty Card Field and a planting space that is not a field. | Only the Card Field and its permitted crops qualify. |
| Optional effect with one target | Accept or decline D115 with one field and one crop. | Accepting sows without another prompt. Declining leaves the seed in supply. |
| Action limit | Submit the maximum allowed by the card, then one more in a separate run. | Accept the maximum. Reject the excess even if resources suffice. |
| Discount per action | Build several fences with a discount that applies once per action. | Apply the discount once. Check availability, quoted price and actual payment agree. |
| Mixed pasture | House two permitted species at shared capacity, then try one extra animal. | Check each species count and reject the excess. |

## 5. Recommended Backend Entry Points

Drive Session card tests through a backend boundary. Room gameplay uses WebSocket as its primary rule path; HTTP `game-router` is only for development, sandbox, and test support. Session tests call `GameSession` directly.

### 5.1 Three Recommended Drivers

From lightest to heaviest:

1. **Create a `GameSession` with the shared test fixtures (§5.2) and call methods directly.** Use the constructor directly when its construction or snapshot-loading behavior is the subject of the test.
   - It avoids the network and runs fastest.
   - It is the preferred way to assert whether a card triggers and how state changes.
   - See section 5.3 for entry-point methods.
2. **Drive an in-memory room through `server/connection/room-router.ts`.**
   - Use this when testing multiple-window synchronization, `stateUpdate` broadcasts, or reconnects.
   - Reuse the `RoomRegistry`, `Broadcaster`, in-memory persistence, and `dispatch` arrangement in `server/connection/__tests__/room-router.test.ts`.
3. **Playwright E2E in `e2e-tests/*.spec.ts`.**
   - Use this only for the browser UI path or multi-window synchronization. Keep rule assertions out of this layer.

### 5.2 Preparing State

Session public commands and queries bind their own rules. Do not wrap a Session scenario or its whole file in an official-card registry fixture: that hides public entries which fail to bind their own owner. When a test directly queries rules for a Session, wrap only that query in `session.withCtx(() => ...)`. Register injected effects and listeners in that same owner scope.

Standalone direct behavior tests that read official card rules explicitly call `installOfficialCardRegistry()` from `shared/cards/__tests__/card-environment.ts`; this fixture installs a fresh registry before each test and restores the prior environment afterward. In a mixed suite, scope an official registry only around standalone direct queries. Tests for a missing environment must omit the fixture. Never install a process-wide rule default in test setup. `pnpm check:test-rule-environments` rejects blanket registry fixtures in server or Session-mixed tests, non-null registry publication from lifecycle hooks, and explicitly async temporary scopes. This static gate does not prove ownership across arbitrary helper aliases or thenables.

Action execution and query context objects must explicitly include `actionHooks`. Use `session.actionHooks` when exercising that Session, or a test-owned `ActionHookRegistry` for standalone generic rules. Pure calls that do not query generic rules may explicitly use `actionHooks: undefined`; this is not a fallback for rule consumers. The field does not replace the temporary card environment.

Use `server/__tests__/_helpers/session-fixtures.ts` for new Session scenarios. Both helpers default to two players and dispose the Session if their initial assertions fail; the caller disposes successful Sessions after use.

| Helper | Contract |
|---|---|
| `createOpeningSession({ seed, options?, customCards?, expected })` | Runs the real constructor and setup lifecycle. Requires a finite numeric seed or explicit `'random'`. Requires `expected.phase`, `expected.roundPhase`, and `expected.interaction.stateId`; optionally checks waiting request `kind`, `playerIndex`, and exact `hands`. Never clears hands or consumes pending choices. |
| `createWorkSession({ seed?, options?, customCards?, configure? })` | Builds a fresh state, fixes all hands to placeholders, applies `configure(state)`, then loads the Session and rebuilds modifiers. Defaults to seed 42. Asserts `playing` / `work` / `idle` and unchanged configured hands. Rejects empty hands, draft, and parent setup. It skips opening effects and cannot prove first-round lifecycle correctness. |

Numeric seeds also fix the independent ordinary-deck and parent-selection streams to 42 unless explicitly overridden in `options`. Random opening tests must say `seed: 'random'`; production randomness is unchanged. Put target hands, played cards, resources, and other scenario prerequisites in `configure`, before loading:

```ts
const session = createWorkSession({
  configure: state => {
    state.players[0].occupationHand = ['E096_Elder']
    state.players[0].resources.food = 3
  },
}) // playing / work / idle: ready for an ordinary occupation action

const opening = createOpeningSession({
  seed: 12,
  options: { deckIds: ['E'] },
  expected: {
    phase: 'playing', roundPhase: 'preparation',
    interaction: { stateId: 'wait', kind: 'choice', playerIndex: 0 },
  },
}) // Elder's real round-one choice remains pending
```

For startup regressions, drive draft, parent selection, and opening choices through public commands. Check `state` and `interaction` before proceeding; do not call `loadState` to erase an unexpected wait. `assertSessionFixture(session, expected)` can check the contract again after setup commands. See `first-round-start-session.test.ts` and `session-fixtures.test.ts` for complete examples.

`server/__tests__/_helpers/session-assertions.ts` holds shared Session checks: `assertRejectedUnchanged` requires a rejected command to leave the returned and live `state`, `interaction` and `scores` unchanged; `confirmNext` and `getChoiceOptions` drive waits; `undoRuleSnapshot` and `assertUndoRestored` compare undo results. To keep failure evidence, call `createScenarioEvidence(import.meta.url)` from `server/__tests__/_helpers/scenario-evidence.ts` in the suite, register each Session with `track(session)`, and freeze intermediate data with `record(label, value)`. The helper disposes tracked Sessions and writes a bounded checkpoint only when a test fails. `AGRICOLA_TEST_DIAGNOSTIC=1` also writes passing diagnostics, and `AGRICOLA_TEST_EVIDENCE_DIR` selects a directory outside Git (default: the system temporary directory). Concurrent tests in one suite are rejected.

Copy observed `GameState` values with `captureStateWithHistory` from `shared/session/history-streams`. `normalizeState` is an explicit bootstrap normalizer and can hide differences in returned values. `cloneState` and `cloneStateWithHistory` preserve existing-game data but also attach executable definitions. Keep observation expectations on pure capture, and use these three helpers only to build state that a real `GameSession` / `GameCore` loads. Capture undo expectations before the command from the live Session or a pure observation copy. A live response state also carries executable action-space definitions that the pure copy omits, so capture the live side too before comparing it with a copy. `check:test-state-copies` rejects the three normalizing helpers in tests, except as the `state` of `new GameSession({ … })` and in tests of the helpers themselves.

For recovery, holder and input rejection regressions (ADR 0028/0029 and #1257), choose Session tests: real purchases must exhaust occupation and minor hands before a later action is undone, and return/live snapshots must preserve the empty hands and raw optional-field representations. Keep ordinary new-game dealing and nonempty-hand controls separate. Input-rejection tests compare the full state, interaction, scores and executable undo metadata before and after each rejected command; repeat a rejection before a legal retry to detect accumulated history or effects. Accepted mandatory blocking and durable guard violations need separate controls because a failed response alone does not establish input rejection. Expanded animal-capacity tests must confirm the actual layout, read its persisted quantities through the public zone query, and complete the ordinary handoff; checking a capacity value or resource total alone is insufficient. Payment, capacity changes and snapshot recovery must retain the same per-holder quantities.

Many card Session files end with `describe('ae-negative-…')` blocks: scenarios from the A–E negative rule audit, moved verbatim into the card they test. Their shared setup lives in `server/__tests__/_helpers/audit/<source>.ts` and `server/__tests__/_helpers/negative-rule-audit.ts`. They are ordinary regression tests; update them when a rule change alters the behavior they assert. Their probe files are written only when `AGRICOLA_TEST_DIAGNOSTIC=1`. `assertRuleOutcome` with a recorded observation marks a deferred rule question. Only C131 N3 uses one: it expects the current vegetable result `0`, while the earlier expectation `1` stays under discussion in [#1175](https://github.com/titanxxh/open-agricola/issues/1175) and [#1181](https://github.com/titanxxh/open-agricola/issues/1181). `AGRICOLA_NEGATIVE_RAW=1` asserts the rule expectation instead.

Do not assume that `POST /api/game/dev/*` exists. Available setup mechanisms are:

- **`GameSession.loadState(state)`** — load a `SerializedGameState` defined in `shared/session/serialization.ts`.
- **WebSocket commands `devSetResources`, `devSetRound`, `devDrawCard`, `devPlayCard`, and `devCreatePasture`** — adjust a development room as needed.
- **Direct mutation on a GameSession instance**, only in unit and Session tests, never across a network path:
  - Change `session.state.players[i].resources`.
  - Push `CARD_ID` into `session.state.players[i].minorPlayed`.
  - Push `{ playerId, workerId }` into `session.state.actionSpaces[k].takenBy`.

### 5.3 Common GameSession Entry Points

| Method | `interaction.allowedCommands` name | WebSocket `type` | Purpose |
|---|---|---|---|
| `takeAction(playerIndex, spaceId)` | `takeAction` | `action` | Place a worker and trigger the main action |
| `takeAnytimeAction(playerIndex, actionId)` | `takeAnytimeAction` | `anytime` | Trigger an anytime card effect |
| `resolveChoice(playerIndex, value, payload?)` | `resolveChoice` | `choice` | Answer choice, confirm, feed, or animal-reorg while `interaction.stateId === 'wait'` |
| `commitSelectionChoice(playerIndex, payload)` | `commitSelection` | `commitSelection` | Submit fence, room, stable, plow, sow, farm-position, occupation-hand, or resource selections |
| `performRoundEnd()` | — | `roundEnd` | Advance the round; normally triggered by the engine |
| `undoStep()` / `undoAction()` | `undoStep` / `undoAction` | `undoStep` / `undoAction` | Undo one step or the whole action |

> **Protocol names versus engine names:** WebSocket `ClientCommand.type` values do not exactly match `interaction.allowedCommands` strings. See [InteractionState](architecture/contract.md#interactionstate-frontend-rendering-authority). Use the first column when calling `GameSession` directly and the WebSocket column when driving a room.

### 5.4 WebSocket Commands for Room Tests

Treat the `ClientCommand` definition in `shared/contract/protocol/ws.ts` as authoritative. Common commands:

- `createRoom` / `joinRoom` / `dissolveRoom`
- `getState`
- `action` / `choice` / `anytime`
- `roundEnd`
- `commitSelection`
- `undoStep` / `undoAction`
- `newGame` / `loadGame`
- `devSetResources` / `devSetRound` / `devDrawCard` / `devPlayCard` / `devCreatePasture`

For `ServerEvent`, card rule assertions primarily inspect `stateUpdate.payload`, which contains `state`, `interaction`, and `scores`; logs are in `state.log`. Other handshake events are outside the scope of card rule assertions.

## 6. Fields to Assert After Each Step

Assert the following groups after every critical interaction.

### 6.1 Player State

- `state.players[n].resources`
- `state.players[n].minorPlayed` / `occupationPlayed` / `improvements`
- `getPlayedCardKeys(state.players[n])`, which aggregates those three zones
- `state.players[n].cardStates[CARD_ID]?.{ flagged, counters, extraData, stack, ... }`
- `state.players[n].workers`, where each Worker identity slot has `id`, `isActive`, and `isNewborn`
- `familySize(player)` / `workersAvailable(state, player)` / `workersAtHome(state, player)` from `shared/domain/player.ts`. These are helpers, not fields. Reading `player.workers` directly returns every slot, including supply slots; use the helpers for game-level family size and workers at home.
- `state.players[n].fields` / `pastures` / `stableTiles` / `roomTiles`
- `state.players[n].fenceSegments`, an array of `FenceSegment`
- `getFenceCount(player)` / `getPalisadeCount(player)`
- `countFields(player)` / `countOccupations(player)`, which aggregate owned and card-provided virtual identities for prerequisites

### 6.2 Global State

- `state.currentPlayerIndex`
- `state.round`
- `state.gameOver`
- `state.availableMajorImprovements`
- `state.actionSpaces[*].takenBy`, which is a `WorkerRef[]` containing `{ playerId, workerId }`, not player IDs alone
- `state.actionSpaces[*].resources`
- `state.actionSpaces[*].players`, the player-count filter used by `createActionSpaces(playerCount?)`

### 6.3 Interaction State

`InteractionState` is the frontend's interaction authority:

- `interaction.stateId`: `idle`, `wait`, or `gameover`
- `interaction.playerIndex` for `wait`: the player who must respond
- `interaction.sourceCard` for `wait`: the source card ID
- `interaction.request.kind` for `wait`: `choice`, `farm-select`, `selection`, `animal-reorg`, `feed`, `confirm-next-player`, `confirm-player-switch`, or another concrete request
- `interaction.allowedCommands`: the allowlist of engine command names available to the current player
- `interaction.request.options` in choice mode
- `interaction.request.farm` in farm-select mode: `farmType` plus its payload schema
- `interaction.request.selection` in selection mode: selection type and candidates
- `interaction.promptKey` / `promptParams`: i18n key and parameters

### 6.4 Logs and Scores

- `log[0].key`
- `log[0].params`
- Whether the expected log was added, without mistaking a different listener's entry for the target
- `resp.scores`, or `stateUpdate.payload.scores` on the WebSocket path

## 7. Card Test Description Template

Every card test description should follow this structure.

---

## Card Test Description

### A. Card Information

- `cardId`: `CARD_ID`
- Name: `CARD_NAME`
- Type: occupation, minor improvement, or an effect attached to a major improvement
- Trigger timing: `TRIGGER_TIMING`, as a hook phase or listener `actions` plus `phases`
- Scope: self, opponent, or any player, matching the `registerCardListener` scope
- Waiting interaction: yes or no; if yes, name `interaction.request.kind`
- Writes `cardStates`: yes or no; if yes, list the `flagged`, `counters`, `extraData`, or `stack` keys
- Declares `handHooks`: yes or no; list hooks that trigger from hand, for example `E096_Elder` and `F118_ParquetSetter`
- Must propagate `sourceCard`: yes or no; card-triggered choice, farm-select, and selection interactions should carry it

### B. Test Goals

- Verify `EXPECTED_PRIMARY_EFFECT`.
- Verify `EXPECTED_NEGATIVE_CASE`.
- Verify `EXPECTED_LOG_BEHAVIOR`.
- Verify `EXPECTED_PENDING_BEHAVIOR`.

### C. Initial State Setup

#### C.1 Start the Game

1. Choose `createOpeningSession` for real startup or `createWorkSession` for a prepared work scenario (§5.2). Both default to two players; pass `options: { playerCount }` for three or four.
2. State the expected phase, interaction, hands, and player count. Configure work prerequisites before loading; preserve and resolve real startup choices in opening tests.

#### C.2 Select the Current Player or Advance to the Target Phase

1. Set `state.currentPlayerIndex = X`, or consume unrelated players with `takeAction`.
2. To jump to a round, set `state.round = R` and call `performRoundEnd()` if needed to align the phase.

#### C.3 Set Resources

Mutate `state.players[X].resources` directly:

```ts
state.players[0].resources = {
  ...state.players[0].resources,
  food: 0,
}
```

On the WebSocket path, send `devSetResources`.

#### C.4 Set Cards

- In a Session test, push `CARD_ID` into `state.players[X].minorPlayed`, `occupationPlayed`, or `improvements`.
- To trigger `onBuy`, use `takeAction` and the real purchase path.
- On the WebSocket path, use `devPlayCard` or `devDrawCard`.

#### C.5 Set the Board, Action Spaces, and Special Preconditions

Add only what the card needs:

- Occupy an action space with `state.actionSpaces[k].takenBy.push({ playerId: state.players[X].id, workerId: state.players[X].workers[i].id })`.
- Set pastures, fields, stables, or rooms by mutating `pastures`, `fields`, `stableTiles`, or `roomTiles`, or use `commitSelectionChoice` to exercise the real path.
- Preload `cardStates` with `state.players[X].cardStates[CARD_ID] = { flagged: true, counters: {...}, extraData: {...} }`.
- Set the round or phase with `state.round = R` and `performRoundEnd()`.

#### C.6 Reading Global `completedFeedingPhases` in Tests

`state.completedFeedingPhases` is the global completed-harvest count. Cards such as A148 Woolgrower and B086 Truffle Searcher use it for effects based on completed feeding phases plus one. A Session test does not need to run a complete harvest; override the field during setup:

```ts
const session = createWorkSession({
  seed: SEED,
  configure: state => {
    state.completedFeedingPhases = 3
    state.players[0].occupationPlayed.push('A148_Woolgrower')
  },
})
// onComputeAnimalZones(player, zones, state) now reads cap = 3
```

To test that a real feeding phase increments the count, run the complete harvest through `performRoundEnd()` and subsequent `resolveChoice()` calls, then assert that `session.state.completedFeedingPhases` increases monotonically.

### D. Test Steps

#### D.1 Step 1: Trigger the Main Action

```ts
const resp = session.takeAction(X, 'ACTION_ID')
```

Assert:

- `resp.ok === true`, or `false` plus `resp.error` for a negative case
- `resp.state.players[X].resources`
- `resp.state.players[X].cardStates[CARD_ID]`
- `resp.state.actionSpaces[*].takenBy`
- `resp.interaction`
- `resp.state.log`

#### D.2 Step 2: Submit a Waiting Interaction by Request Kind

First assert `interaction.stateId === 'wait'`, then call the corresponding method for `interaction.request.kind`:

- `choice`: `session.resolveChoice(X, 'CHOICE_VALUE')`
- `animal-reorg`: `session.resolveChoice(X, 'confirm', interaction.request.zones)`
- `feed`: `session.resolveChoice(X, 'confirm', { selections: [...] })`
- `confirm-next-player`: `session.resolveChoice(interaction.request.nextPlayerIndex, 'confirm')`
- `confirm-player-switch`: `session.resolveChoice(interaction.request.fromPlayerIndex, 'confirm')` (the outgoing player confirms)
- `farm-select` / `selection`: `session.commitSelectionChoice(X, payload)`

Assert:

- Whether `interaction.stateId` returns to `idle` or enters another `wait`
- `state.players[X].resources` and `cardStates`
- `state.log`

#### D.3 Step 3: End the Round

Call `performRoundEnd()` when needed. The engine normally invokes it automatically; a test calls it directly mainly to assert an end-of-round hook.

For every step, record:

- Request parameters
- The response `interaction`
- Critical state changes in the response
- New log entries

### E. Required State-Change Assertions

State each expected change explicitly:

- Which resources change for which player
- Which action-space state changes
- Whether a card is added or removed
- How `cardStates[cardId]` changes
- How `interaction` changes
- Which entries are added to `log`

### F. Log Assertions

At minimum, assert:

- Log `key`
- Log `params`
- Whether it contains `cardId`
- Whether it contains the resource change
- Whether any forbidden log entry appears

### G. Negative Tests

Add at least one negative case:

- The card must not trigger when prerequisites are not met.
- State must not change when the wrong player acts.
- An invalid choice must return an error or leave state unchanged.
- An unrelated action must not trigger the card.

### H. Rendering Tests

Keep rendering tests separate from rule tests. Verify:

- Correct buttons, prompts, and logs are displayed.
- The current player is interactive while other players are read-only.
- The appropriate controls appear for a `wait` interaction.

### I. E2E Tests

If the card affects the multiplayer synchronization path, add an E2E test:

1. Join the same room in two windows.
2. Player A triggers the card effect.
3. Player B automatically receives the latest state.
4. Both windows display the same result.

---

## 8. Recommended Assertion Order

Assert each step in this order:

1. `resp.ok`
2. `resp.interaction`
3. `resp.state.currentPlayerIndex`
4. `resp.state.players[targetPlayerIndex]`
5. `resp.state.actionSpaces`
6. `resp.state.log[0]`
7. `resp.scores`

This confirms command success first, then the interaction phase, state changes, and finally supporting outputs such as logs and scores.

## 9. Recommended Test File Split

For each card, consider these test files using current repository naming conventions:

- `shared/cards/__tests__/CARD_ID.test.ts`
  - Direct behavior tests for simple immediate effects. Call public effects or listeners and assert real flows and deltas; do not write definition-existence smoke tests.
- `server/__tests__/CARD_ID-session.test.ts`
  - `GameSession` integration tests for payment, choices or pending state, delayed effects, cross-player behavior, and multi-step flows.
- `e2e-tests/CARD_ID.spec.ts`
  - Playwright tests only when the real UI or multi-window synchronization must be verified, as in `e2e-tests/card-play-lifecycle.spec.ts`.

Not every card needs all three layers, but every card must meet these minimums:

- Direct behavior or Session tests cover rule correctness; static gates cover mechanical constraints.
- Rendering or E2E tests cover complex UI interactions.

## 10. Minimal Example

Replace all placeholders with real values in an actual test description.

```ts
// server/__tests__/CXX_SomeCard-session.test.ts
import { describe, it, expect } from 'vitest'
import { createWorkSession } from './_helpers/session-fixtures'

describe('CXX_SomeCard', () => {
  it('gives the player 1 additional food for using Fishing', () => {
    const session = createWorkSession({
      configure: state => {
        state.players[0].resources.wood = 0
        state.players[0].resources.food = 0
        state.players[0].minorPlayed.push('CXX_SomeCard')
      },
    })

    const resp = session.takeAction(0, 'fishing')

    expect(resp.ok).toBe(true)
    expect(resp.state.players[0].resources.food).toBe(EXPECTED_FOOD)
    expect(resp.state.players[0].cardStates.CXX_SomeCard).toBeDefined()
    expect(['idle', 'wait']).toContain(resp.interaction.stateId)
    expect(resp.state.log[0].key).toBe('EXPECTED_LOG_KEY')
  })

  it('does not add the effect when the card has not been played', () => {
    const session = createWorkSession({
      configure: state => { state.players[0].resources.food = 0 },
    })

    const resp = session.takeAction(0, 'fishing')

    expect(resp.ok).toBe(true)
    expect(resp.state.players[0].resources.food).toBe(BASE_FISHING_FOOD)
  })
})
```

## 11. Relationship to the Architecture Document

This template implements the test-layering strategy described in [`docs/architecture/testing.md`](architecture/testing.md).

- The architecture document defines testing principles.
- This document defines how to write card test descriptions and cases.

If the two conflict, follow the system-boundary principles in the architecture document and then update this template.
