# `shared/contract/`: Protocol Layer

[English](contract.md) | [中文](contract_zh.md)

Shared frontend, backend and sandbox types contain no rules. The main frontend bundle may read only `shared/contract/`, `shared/i18n/`, `shared/domain/` and manifest-backed `client/services/card-meta`.

## Key Files

| File | Contents |
|---|---|
| `contract/types.ts` | `GameState`, `PlayerState`, `ActionSpace`, `Resource`, `InteractionState`, `InteractionRequest`, `ActionDefinition` |
| `contract/workshop.ts` | Workshop Design Drafts, Workspaces and generated candidates |
| `contract/protocol/ws.ts` | `ClientCommand`, `ServerEvent`, `RoomSummary` |
| `contract/room-access.ts` | Active Room admission policy and player search display identities |
| `contract/game-creation.ts` | Solo creation config and browser-safe guard for stored records and owner responses |
| `contract/game-variants.ts` | Normalization of dependent Game Variant choices |
| `contract/protocol/game.ts` | `GameSyncPayload`, `StateUpdateEnvelope`, `StateUpdateCause`, `ActionDetailEffects` |
| `contract/protocol/app-location.ts` | Public location, frontend build, release channel and target |
| `contract/cards.ts` | `CardDefinition`, the public card shape |
| `contract/prompt-keys.ts` | `PromptKey` enum used as the i18n anchor |
| `contract/state-constants.ts` | Action-space and board constants without rule code |
| `contract/seasonal-adjustments.ts` | Typed season identity and signed actual settlement adjustments |
| `session/serialization.ts` | `SerializedGameState`, `serializeState`, and `rehydrateState` |

## GameState: Domain Truth

Selected fields:

```ts
{
  round, currentPlayerIndex, gameOver,
  players: PlayerState[],
  actionSpaces: ActionSpaceState[],   // { id, resources, takenBy }
  log: LogEntry[],
  events: GameEvent[],
  nextEventSeq: number,
  publicEventArchive: PublicEventArchivePacket[],
  nextPublicEventArchivePacketSeq: number,
  roundActionOrder: (string|null)[],
  gameSeed: number | string,          // Explicit Seed | wide seed, never sent to viewers
  availableMajorImprovements: string[],
  futureMeeples, pendingFutureMeeples,
  completedFeedingPhases: number,
}
```

- `actionSpaces[*].takenBy` is `WorkerRef[]`. Card-created linked occupancy adds `synthetic: { kind: 'linked-occupancy', sourceCard, linkedWorkerId }`, so cleanup reads semantic metadata instead of another card's ID. A Guest's ref carries `guest: true` and a `guest:<n>` worker ID.
- `spend-worker` puts a Card-held Person on a non-interactive `card-worker:<sourceCard>` holder created by the pure factory in `shared/domain/card-worker-space.ts`. Its WorkerRefs are placement facts until return-home cleanup, even if the source card leaves the played zone; recovery recreates the holder definition from code and never accepts stored callbacks.
- `completedFeedingPhases` is a shared fact cards read instead of keeping per-card counters.
- `farm.animalMoved.newlyPlacedOnFarmyard` counts newly placed reserve animals in physical farmyard zones. The player's own card zones qualify with a `farmPosition` or with aggregate capacity marked `farmyardBacked`. `addFarmyardSpaceState(..., eventSink)` emits positive goods additions to a physical field as `resource.moved`. Logical card fields stay separate locations.

**Events and logs.**

- `events` is the public structured rule-event stream. Backend rules write `GameEvent`s; mappers derive the text log, notifications, highlights, animations, audit and Replay. `log` is a cache and never a rule source. Only named cache boundaries write it (`appendImmediateEvents()`, `GameCore.flushEngineLog()`); `pnpm run check:direct-session-log` enforces this.
- Every public `GameEvent['type']` appears in `shared/events/event-mapping-policy.ts`, marked mapped, conditionally mapped or intentionally silent per consumer. Adding an event type adds its policy entry, mapper fixtures and documentation. `eventsToLogEntries()` writes no generic fallback rows.
- Settlement events carry typed `SeasonalAdjustment` facts separately from card statistics. `action.accumulated.resources` remains the net addition; affected events also retain `normalResources` and actual signed seasonal differences, including zero-result settlements. The original event derives one explained log; notifications and resource animations still use the net resources. See [ADR 0034](../adr/0034-seasonal-adjustments-belong-to-settlement-events.md).
- `buildLogPresentationPlan()` is the single source of Action Log relationships (`rows`, `consumedEvents`, `suppressedEvents`); the client never infers relationships from names, counts or card IDs. Feeding conversion rows consume the corresponding exchange facts. A fence construction consumes its actual payment by the shared `paymentId`, retaining construction counts, payment and seasonal adjustment in one row. Missing payments are never inferred from adjacent facts.
- `EventStore` gives each new event an opaque `occurrenceId`, kept through snapshots, rebasing, cancellation and projection. Derived log rows carry `LogEntry.sourceEvent = { occurrenceId, rowIndex }`; cache matching uses it plus the log key, and older records without these fields keep parameter-count matching.
- Card purchases carry `PaymentInfo.publicPayment` into `card.played.payment` with a `paymentId` shared by the exact `resource.paid` event; a free play carries an explicit empty receipt.
- Seasonal grants carry `seasonalGrant: { season }` on the existing `resource.moved` or `farm.stableBuilt` result and its derived `ActionDetailParts`. The owning fact supplies the actual quantity; presentation never infers the source from the current season or treats it as a card.
- Seasonal cost explanations belong to `resource.paid.seasonalAdjustments` and its public receipt, with the signed actual cost change carried into `ActionDetailParts` or the owning purchase row ([ADR 0034](../adr/0034-seasonal-adjustments-belong-to-settlement-events.md)). The selected cost candidate alone supplies a purchase adjustment. Mappers and the client preserve the fact even when the paid total is zero; they never infer missing historical provenance or route seasons through card statistics. Tests: `server/__tests__/{seasonal-fence-payment,seasonal-major-payment}-session.test.ts`, `client/components/board/__tests__/seasonal-payment-log.test.tsx`.
- `farm.animalBred.animals` records the Placed Newborn Animals of a birth from any source ([ADR 0034](../adr/0034-seasonal-adjustments-belong-to-settlement-events.md)). The reorganization that settles the birth rewrites the fact and regenerates the log rows it owns; a birth with no housed newborn shows no row. Season and card births keep one row with their recorded source; harvest births keep their summary rows. The birth's event identity owns its log association through undo, recovery and Replay. Tests: `server/__tests__/{through-the-seasons-spring,breeding-without-room-precheck}-session.test.ts`.
- `harvest.heated.seasonalWaiver` freezes the season, normal requirement and actual waived requirement on the player's heating settlement. An exemption changes no payment or sickness facts; a normal zero requirement creates no claimed seasonal benefit.
- A typed-flat plow settles in `farm.fieldPlowed.payment` instead of emitting `resource.paid`. Its receipt carries actual resources and seasonal cost adjustments into the same operation detail as the field count. Tests: `server/__tests__/seasonal-plow-payment-session.test.ts`, `client/components/board/__tests__/seasonal-plow-log.test.tsx`.
- `publicEventArchive` is append-only metadata: `publicEvents.committed` and `publicEvents.canceled` packets, validated before writing. Rules and listeners never read it. Runtime `publicEventCancellations` are restoration-response metadata only, filtered and remapped per viewer like the archive; reconnect and `getState` never replay them.
- Only `visibility: 'public'` events enter `GameState.events`. `privateEvents` is a per-viewer synchronization layer for private prompts and hand or draft changes; it never enters Replay or rules.

**Seed and viewer projection.** Game Seed is server-private ([ADR 0020](../adr/0020-game-seed-is-server-private-and-unguessable.md)); `shared/utils/rng.ts` owns wide and Explicit Seeds. `filterSerializedStateForPlayer` accepts `visiblePlayerIds: readonly string[]`; an empty collection is a spectator. Hands, declared private card state, current draft packets, Parent Selection and private draw candidates are visible only for seats in that collection. Events and log rows about a card in another seat's hand are withheld until it leaves that hand; the other events and archive packets are renumbered (`id`, `seq`) as if those had never been committed, so no gap gives the card away. No other public id may count events: `useId` counts space uses. It drops `gameSeed` for every viewer and returns `null` for each Unrevealed Round Card, in `roundActionOrder` and in the `actionId` of goods scheduled on it (a card can reveal one early through the public `action.revealed` event). Live sync, Bug Report evidence and the Replay seat perspective share this projection. Dev-room `dev-viewer` sync keeps round-card order visible but still drops the seed; `debug` is the full state for hotseat rooms and the dev-room unredacted read.

**Persistence shapes.** `SerializedGameState` is the public network and Replay representation; its `engineStack` is always empty. `PersistedSessionSnapshot` stores authoritative `state`, public `frame` and a server-private `sessionCursor` (engine restoration data, history, provisional continuation metadata) that never reaches a viewer. Synchronization versions and connections are not part of `GameState`.

**Played Card Chronology.** Snapshot players expose `playedCardChronology` as type-prefixed card keys in display order. Serialization derives each currently played card's latest entry from complete effective `card.played` and `card.swappedWithBoard` history before applying the History Window. Current played zones determine presence; state changes and ability triggers retain position. Live viewers and the Replay Board use this same projection. It is stripped during authoritative rehydration, and undo/recovery derive it again from restored effective history. Dev/setup cards with no entry event remain visible as an undated prefix; that prefix supplies no temporal evidence. Parent Cards remain separate. Tests: `server/__tests__/played-card-chronology-session.test.ts`, `e2e-tests/played-card-chronology.spec.ts`.

Tests: `shared/events/__tests__/{event-mapping-policy,log-mapper}.test.ts`, `shared/session/__tests__/{serialization-filter,serialization-visible-seats,serialization-archive-projection}.test.ts`, `server/__tests__/hand-card-state-privacy-session.test.ts`.

## PlayerState by Responsibility

- Identity: `id`, `name`, `color`
- Economy: `resources`, `familySize`, `workersAvailable`, `rooms`, `houseType`
- Farm: `fields` with multiple `CropStack[]`, `roomTiles`, `stableTiles`, `fenceSegments`, `canals`, `fruitTrees`, `pastures`, Moor `farmTerrain` (top `kind`, optional `covered`), `farmyardExtensions`, `farmyardSpaceStates`
- Animals: `houseAnimals` (room-position assignments), `stableAnimals`, `newbornCount`
- Played cards: `improvements`, `minorPlayed`, `occupationPlayed`
- Hands: `minorHand`, `occupationHand`
- Persistent effects: `majorEffects`, `activeModifiers`
- Supply tokens: `supplyTokensConsumed` records permanently consumed fence or stable components; helpers calculate the remaining limit
- Card-local state: `cardStates` ([Local state in cardStates](cards.md#local-state-in-cardstates))
- Worker identity: `workers: Worker[]` with five fixed slots `'1'..'5'`; `isActive` / `isNewborn` describe permanent family members, and optional `supplyUse` records a reserved, pending or temporarily placed supply person and its disposition
- Guests: optional `guests: GuestRecord[]`, apart from the worker slots and absent until the first grant, so retained games need no migration ([Rotation, extra turns and supply people](session.md#rotation-extra-turns-and-supply-people))

`PlayerState.fields` stores Farmyard Fields (bottom stack first). Card-facing rules use the Logical Field seam ([Card Fields and the Logical Field seam](cards.md#card-fields-and-the-logical-field-seam)); only geometry and occupancy rules ask for Farmyard Fields.

## ClientCommand

```ts
type ClientCommand = (
  | { type: 'auth'; token }
  | { type: 'createRoom'; maxPlayers?, access?: RoomAccess, name?, customCardIds?, enableCommunityDeck?,
      enableParentCards?, draftParents?, enableThroughTheSeasons?,
      enableFarmersOfTheMoor?, enableMoorBalanceRules?, allowIncompleteFarmersOfTheMoorMinorDeal?,
      enableSnakeOpening?, draftMode?, draftPoolSize? }
  | { type: 'joinRoom'; roomId; intent?: 'join' | 'resume'; requestedPlayerIndex?; name? }
  | { type: 'dissolveRoom' }
  | { type: 'proposeGameEnd'; intent: 'end' | 'rematch' }
  | { type: 'respondGameEnd'; proposalId: string; agree: boolean }
  | { type: 'withdrawGameEnd'; proposalId: string }
  | { type: 'getGameEndProposal' }
  | { type: 'getState' }
  | { type: 'action'; spaceId }
  | { type: 'choice'; value; payload? }
  | { type: 'anytime'; actionId }
  | { type: 'commitSelection'; playerIndex; payload: {
      cancel?, positions?, cardIds?, resourceCounts?, resourceBatchExchange?,
      edges?, palisadeEdges?, fenceSources?, rooms?, stables?, specialStable?, tile?, crops?
    } }
  | { type: 'roundEnd' }
  | { type: 'undoStep' } | { type: 'undoAction' }
  | { type: 'newGame'; seed? } | { type: 'loadGame'; state }
  | { type: 'devSetResources' | 'devSetRound' | 'devDrawCard' | 'devPlayCard' | 'devCreatePasture'; ... }
  | { type: 'draftSubmit'; playerId; pick }
) & { requestId? }
```

- `newGame.seed` is honored only in a dev room; elsewhere it is ignored and a wide seed is drawn. `loadGame` and `dev*` commands are rejected outside a dev room.
- There are no separate `reorg`, `feed`, `nextPlayer` or `confirmPlayerSwitch` commands: every wait shape submits through `choice`, with `payload` determined by `InteractionRequest.kind`.
- `commitSelection` is only for structured targeted selections: `interactionSubmitChannel()` (`shared/session/interaction-command-policy.ts`) routes `farm-select`, `selection` (farm-position, occupation-hand), `resource-quantity-select` and `resource-batch-exchange-select` to it. Occupation-hand selections must be unique subsets within the declared limits, validated before any effect or random observation. Farm-position may use server-validated `validPositionGroups`; positions carrying `sourceCard` / `cardFieldSlot` / `groupKey` count by group and are canonicalized by the backend.
- HTTP, Room WebSocket and the browser-local sandbox parse the payload with `parseCommitSelectionPayload()` (`shared/contract/protocol/commit-selection.ts`) before the session; an unknown or malformed field rejects the command as `invalid payload`. Fence quotes use `parseFenceSelectionPayload()` with the same fence field checks and also reject unknown fields. Tests: `shared/contract/__tests__/commit-selection.test.ts`, `server/connection/__tests__/fence-selection-quote.test.ts`.
- Game Variant flags (`enableParentCards` / `draftParents`, `enableThroughTheSeasons`, `enableFarmersOfTheMoor` / `enableMoorBalanceRules`, `enableSnakeOpening`) are Room options persisted across `newGame` and restarts; `draftParents: false` deals each player a parent pair without `parent-selection`. Moor balance requires both Moor and balance to be boolean `true`; other or absent values normalize to `false`.
- `RoomAccess` is public by default or invited with stable account IDs. Invitation permission allows joining an active Room; it never assigns a seat or changes public completed Replay access. `RoomSummary.access` exposes only the mode, never the invitation list.
- `customCardIds` is retained for stored configurations and must be empty: games load only merged community cards, which `enableCommunityDeck` deals (ADR 0052).

## ServerEvent and StateUpdateEnvelope

`StateUpdateEnvelope.connectedPlayerIndexes` carries live seat presence separately from durable game state and Replay. It is refreshed on full snapshots and by existing join/disconnect events; connection presence never determines draft choice availability. A draft submission carries an `opportunityKey` in addition to the Room input-window identity.

`setPlayerColor { color }` is an authenticated, journaled waiting-room command with no client-supplied seat. It changes the caller's color only, persists before publication, and creates no Replay Step.

`setPlayerPreferences { playerIndex, preferences }` changes one seat's settings in a running game ([ADR 0055](../adr/0055-same-timing-sources-resolve-by-a-seat-setting.md)). Only a seat the connection controls may be named, as for `commitSelection`. It is a Replay Step (`cause: 'preferences'`) but adds no undo history, and undo keeps the change; the HTTP sandbox uses `POST /api/game/preferences`.

`confirmPlayerColor` has no payload and starts a full ordinary Room only for the seat named by `colorConfirmationPlayerIndex` in `roomJoined` and `roomWaiting`. The server commits the initial Frame and confirmation receipt before publication. Earlier seats can still choose colors while waiting, but cannot confirm for the last arrival.

Waiting-room events carry `playerColors` from the authoritative player state; roster entries include `connected` so reserved seats retain their names when a player disconnects.

```ts
type ServerEvent =
  | StateUpdateEnvelope
  | { type: 'error'; error; requestId? }
  | { type: 'authOk'; userId; username }
  | { type: 'roomCreated' | 'gameStarted'
      | 'playerJoined' | 'playerDisconnected' | 'roomDissolved'; ... }
  | { type: 'roomJoined'; roomId; playerIndex; status; players; maxPlayers; playerColors }
  | { type: 'roomWaiting'; roomId; players; maxPlayers; playerColors }

type StateUpdateEnvelope = {
  type: 'stateUpdate'
  roomId: string
  version: number
  sync: 'snapshot'
  cause: StateUpdateCause
  requestId?: string
  payload: GameSyncPayload
  emittedAt: number
}

type GameSyncPayload = {
  state: SerializedGameState
  interaction: ClientInteractionState
  privateEvents?: PrivateGameEvent[]
  waitingSeatIndexes?: number[]
  scores: PlayerScoreSummary[] | null
  pastureCapacities?: Record<string, Record<string, number>>
  historyLength: number
  hasActionStartSnapshot: boolean
  ok: boolean
  actionAvailability?: Record<string, boolean>
  cardAvailability?: Record<string, boolean>
  error?: string
  cardWarnings?: string[]
  customCardDefs?: CustomCardDef[]
}
```

- With `history-reuse-v1`, `sync: 'history-reference'` replaces the history window and its three streams with `baseVersion` and `branchId` only when viewer branch, cumulative hashes, lengths, groups, cursor and names match. The client restores a snapshot from the preceding version of that room and branch on this socket before dispatch. Mismatch triggers reconnect and receipt recovery. Undo, dev, direct and reconnect snapshots stay full.
- `stateUpdate`, `roomWaiting`, `gameStarted`, `playerJoined`, `playerDisconnected` and `roomDissolved` are broadcasts; `roomCreated`, `roomJoined`, `authOk` and request errors are unicasts.
- `error.code='room_capacity_reached'` is followed by WebSocket close 1013 so the client rediscovers capacity before retrying an expired or unavailable admission.
- One visible seat set filters state, prompts, `privateEvents`, cancellations and the hand-dependent action and card availability. Other prompts become `private-prompt`. Cursors bind to the unordered set. HTTP sandbox requests with `X-Viewer-Player` apply the same filters and seat guard. Others stay unfiltered.
- Participant handshakes and `RoomViewer` separate authority (`controlledPlayerIndexes`) from visibility (`visiblePlayerIds`). Both default to the primary seat and exclude account IDs and rules. Commands and anytime actions require actor ownership. Presence covers all owned seats.
- `cardWarnings` appears only in HTTP debugging and sandbox payloads. HTTP envelopes carry `gameInstanceId`, rotated after a state load; it is neither authorization nor model input.
- `waitingSeatIndexes` lists waiters independently of viewer and Interaction Player. Lobby `MyActiveRoom` exposes `waiting_player_indexes`, `owned_player_indexes` (default primary seat) and `hotseat`. Marks and reminders match any owned waiter without granting commands. See [session](session.md#unified-sessionresponse).
- Private `outcomeRehearsalUpdate` may name the required action before drawing. Requests bind seat, version and offer or rehearsal ID. Only settlement changes the Room. Reconnect clears requests. See [ADR 0059](../adr/0059-publish-known-candidate-random-after-outcome-rehearsal.md).
- Hosted `commandContext` carries scope, stable command ID, Room ID and expected version. Simultaneous draft and parent inputs share an input-window ID. The router checks receipts before freshness and rejects identity reuse with changed content. Room transactions persist actor-private outcome IDs and hashes. `requestId` links one exchange.

## InteractionState: Frontend Rendering Authority

```ts
type InteractionState =
  | { stateId: 'idle';  allowedCommands; anytimeActions }
  | { stateId: 'wait';  allowedCommands; anytimeActions;
      playerIndex; spaceId?; promptKey?; promptParams?; sourceCard?;
      request: InteractionRequest; ...accessor compatibility fields }
  | { stateId: 'gameover'; allowedCommands; anytimeActions; winners?; scores? }
```

`InteractionRequest` is a sum type discriminated by `kind`:

| kind | Payload shape |
|---|---|
| `choice` | `{ options: ActionChoiceOption[], multiSelect?: { valuePrefix, minSelections, maxSelections } }` |
| `farm-select` | `{ farmOwnerPlayerId?: string, farm: InteractionFarmSelection, options? }` Room `maxSelections` reflects board and action limits. The server checks payment on submit. |
| `selection` | `{ selection: { selectionType: 'farm-position'\|'occupation-hand', ... } }` |
| `animal-reorg` | `{ zones: InteractionAnimalReorgZone[] }` |
| `feed` | `{ remaining; foodUsed; feedQueue? }` |
| `confirm-next-player` | `{ nextPlayerIndex }` |
| `confirm-player-switch` | `{ fromPlayerIndex; toPlayerIndex }` |
| `card-draft` | `{ draft: DraftView }` |

Frontend buttons use these `InteractionCommand` values from `allowedCommands`:

```text
takeAction | resolveChoice | commitSelection | takeAnytimeAction | undoStep | undoAction
```

- WebSocket `ClientCommand.type` names do not match `InteractionCommand` one to one; the frontend decides what is possible only from `allowedCommands`, and online commands normalize to `choice`, `commitSelection`, `action` and related protocol names.
- `shared/session/interaction-state-adapter.ts` is the server projection seam. `GameCore.buildInteraction()` passes current state, `EngineStack`, anytime, undo and score snapshots, and one `projectPendingRequest(...)`; request payload construction lives behind it. `redactInteractionForViewer` consumes an already derived `InteractionState`.
- Every new interaction exposes its command and options explicitly and is validated by the backend. Improvement choice values are bare `cardId`s; payment options keep the `pay:*` namespace. There are no encoded choice shortcuts or frontend adjudication.
- Native card effects may implement `CardEffect.projectInteractionRequest(state, player, request, actionId)`, a pure query scoped to its own pending action. Session calls it with the effective pending owner to refresh choice availability and quantity limits before presentation, authoritative commands and single-choice advancement. It preserves prompt metadata, accepted decisions, cached random observations and progress, and never reruns execution, payment, drawing or logging.
- `emit-choice` `multiSelect` offers individual candidates with nonempty, comma-free values; the client submits `valuePrefix + values.join(',')`. Generic validation rejects unknown, disabled or duplicate candidates and counts outside the current bounds before any card hook, and structured-prefix admission cannot bypass it. `minSelections: 0` allows an empty subset; a multi-select always needs explicit confirmation.
- A private choice about a card visible in the recipient's hand may set `promptParams.cardId`; non-recipients receive `private-prompt` without it. Redacted prompts also omit hidden-hand source attribution and its prompt key; public played-source attribution remains visible. The frontend never reads `cardStates`.

Tests: `shared/engine/__tests__/pending-validation.test.ts`, `shared/session/__tests__/{interaction-state-adapter,interaction-command-policy}.test.ts`, `server/__tests__/rejected-pending-input.test.ts`.

## ActionChoiceOption and Previews

```ts
type ActionChoiceOption = {
  value: string
  labelKey: string
  labelParams?: Record<string, unknown>
  sourceCard?: string
  effectPreview?: ResourceExchangePreview | PaymentPreview | TextPreview
  descriptionPreview?: ActionDescription | ActionDescriptionGroup
}
```

Choice Preview derives from shared executable rule plans ([ADR 0024](../adr/0024-choice-previews-use-shared-rule-plans.md)); cards add no presentation callbacks.

- `effectPreview` kinds include `resourceExchange`, `payment`, `text`, `resourceMovement`, `futureSchedule`, `futureOffers`, `actionSpace`, `cardScore` and `fieldContents`; the complete set is the `ChoiceEffectPreview` union in `shared/contract/types.ts`. They are produced by the pure `ActionDefinition.previewEffect`. Future requests share `normalizeFutureSchedule` (target filtering, prefixes, conditions, costs, room type) with execution. `seq(pay, gain[, bonus-vp])` previews aggregate automatically, including handwritten pay and gain leaves.
- `descriptionPreview` recursively describes the flow (`ChoiceDescriptionPreview`): sequence, exclusive and inclusive choices, parallel order, optionality and actor. `Engine.describe()` reads the executable flow without advancing; `Engine.describeFlow()` describes a standalone plan; opaque native actions expose a pure `ActionDefinition.flowFactory` that execution also calls. Base descriptions omit player modifiers and keep every conditional case; deferred quantities keep their formula until due.
- Improvement and occupation previews expand at most two final candidate-card options. More candidates use a `cardSelection` summary, preserving card types and restrictions. Its `types` permits major/minor combinations or occupation alone. The actual card-selection and payment requests retain their complete options and previews; payment alternatives do not count toward this limit. The producers in `shared/actions/effects/{improvement,occupation}.ts` apply the shared limit from `helpers/card-choice.ts`, including nested previews. Occupation previews with at most two candidates still merge identical payment previews.
- Visible option text comes from `descriptionPreview` and `effectPreview`; `choiceLabelKey` is only for semantic overrides. `special-effect` supplies semantic descriptions from `params.kind`, and display-only synchronization is omitted.
- A one-part group reads as that part and keeps the group's optionality. A stage activation (`activate-card-effect`) is named by its card and describes the plan its hook returns, previewed on a detached copy as trigger selection does.
- Trigger-selection options carry `sourceCard` only for children that come from a card. A child without a card, such as an injected exchange, is omitted when it cannot start. The client prefixes the card name to a trigger option labelled by what it does (`Receive`). Test: `classic-round-start-trigger-session.test.ts`.
- A preview describes declared effects; it does not promise that future conditions will hold. Consecutive identical future entries combine; others stay visible in order.
- Current interaction choices use the Interaction Player and the authoritative payment solver, including quantity limits and alternative payment sources.
- Farm-cell choices carry `ActionChoiceOption.target` (actor, logical field, positions, Card Field slots) and `targetCard`; the client renders these and submits the opaque value.
- `collectScheduledEffectPreviews()` projects scheduled receipts, offers, timed rules and obligations as `ScheduledEffectPreview` (round, phase, source, description, multiplicity). Grouping changes display only; player filtering removes hidden sources and unrevealed action identity; rehydration strips these projections, and they cross the JSON boundary before joining a snapshot Frame.

Tests: `shared/actions/__tests__/future-schedule-preview.test.ts`, `server/__tests__/anytime-description-session.test.ts`, `server/__tests__/improvement-description-session.test.ts`, `server/__tests__/occupation-action-preview-session.test.ts`.

## LogEntry

`LogEntry { key, params, playerId? }` carries an i18n key plus parameters, rendered for the active locale. Bootstrap entries may carry stable `playerId` so seat display-name changes refresh by identity.

An action without a name that follows the `card_<CardId>_<action>` convention renders as its card's effect, including rows already recorded; a card triggered by its own action does not repeat it. Public event cues name cards and Action Spaces instead of ids. Tests: `ActionLog.test.tsx`, `card-action-id.test.ts`, `public-event-presentation.test.ts`.

A placement and the goods it collects are named by the Action Space the person lands on, not by a wrapper action such as `place-farmer`. When a card takes a person via `spend-worker`, its `worker.useCompleted` event supplies the destination card and the placement ordinal for the log. Moving an already placed person onto a card records the original space, destination card and worker ID in an action detail. The move keeps the existing placement ordinal. When a card returns a person home from an Action Space, its worker-return event identifies the person and the space they left. The ordinary end-of-round return stays a single group entry. These rows use the existing placement, action-detail and return log keys so frozen Viewer Builds can display each occurrence once. A synthetic sub-flow (`__subflow:*`, for example a Guest turn) adds no Session action-detail row; its leaves log from their own events. Tests: `log-mapper.test.ts`, `classic-guest-session.test.ts`.


## Beta qualification

`/api/auth/me` returns fresh `betaAccess` and `isAdmin` account facts. Migration 036 stores grants; administrators derive from `ADMIN_USERS`. Qualification is absent from GameState, Room snapshots, Replay and result archives. Main uses it for the prerelease entry and administrator grant controls. [ADR 0042](../adr/0042-experimental-feature-availability.md) records the earlier in-main rollout and its replacement.

## Prerelease identity

Pre-local sessions carry only opaque host-only cookies. Retrying a handoff requires a cookie/session receipt matching the complete callback hash and reuses the original return path and expiry; an unrelated cookie is insufficient. Malformed callbacks return 400 invalid handoff, known denial returns 403 expired access, and unavailable confirmation returns 503 paused access. A Beta-change notification pauses qualification pending fresh facts; it does not prove revocation or erase a confirmed source/session/account denial. `prerelease-runtime.ts` binds browser requests and WebSocket protocols to the compiled app SHA and mounted data generation. External principals have no local credentials. Environment admission precedes participant, spectator and archive permissions; public Viewer code grants no data access. Source or qualification loss stops access without advancing or removing a game. Account deletion follows the existing deletion/anonymization policy and is acknowledged only after local cleanup.

`prerelease-identity.ts` owns version-1 target/generation/identity facts and absolute 30-second/source/seven-day bounds. Consumers match the owner data generation; grants never authenticate formal APIs. Authenticated entry GET may omit `Origin` with a valid HTTPS formal configuration. Explicit origins and handoff POST must match that formal origin. `prerelease-identity-lifecycle.ts` owns closed/open/retired generations and immutable owner receipts. Only formal administrators attest verified erasure; old grants never resume. Restore audit rebinds known retained identities without login rights; activation checks current deletion facts and a native-view manifest proof younger than 30 seconds. Tests: `server/__tests__/{prerelease-authority,prerelease-retirement,auth-routes}.test.ts`.

## Client capabilities

`shared/contract/client-capabilities.ts` owns declaration parsing. `getCommandScope.clientCapabilities` declares support for one WebSocket; omission retains that socket's declaration, and reconnecting starts a new declaration. HTTP sends `X-Open-Agricola-Client-Capabilities` per request, including CORS preflight support. Omitted, empty and unknown declarations permit ordinary game requests; unknown tokens grant nothing. `Broadcaster` owns the private socket WeakMap. Declarations never enter GameState, Room snapshots, Replay or account records.

Command scopes and durable receipts remain independent of capability declarations. A refresh-required error settles any outstanding durable receipt before transport stops retries; it does not revoke authentication or re-execute an acknowledged command. Tests: `experimental-feature-transport.test.ts`, `gameTransport-reconnect.test.ts`, and the CORS case in `auth-routes.test.ts`. Deployment overlap follows [HOW_TO_DEPLOY](../HOW_TO_DEPLOY.md#supported-browser-and-backend-overlap).

The private Replay bridge (`protocol/replay-bridge.ts`) accepts only manifest, checkpoint Segment, exact Anchor, room-owned image and single-Evidence reads. Context binds an ephemeral nonce, environment/target, app SHA, data generation, room, Viewer hash, schema and mode; it carries no login or remote capability. Requests have bounded concurrency/bytes and monotonic IDs; cancellation and close retire pending work. `replay-viewer-build.ts` parses immutable manifests and their explicit bridge/schema declaration. Old public Builds remain valid but cannot serve pre. Tests: `replay-bridge.test.ts`, `publish-replay-viewer.test.ts`.

Prerelease `team.ts` owns Team/Multihand configuration, seat-to-team assignments and four scoring summaries. `team-room.ts` separates account waiting members from rule seats. `teamRoomWaiting` carries no account IDs; host start fixes seat ownership. Waiting `setTeam` moves into available capacity; only the host may explicitly exchange two Team members with `swapMemberId`. Both assignments and the command receipt persist atomically, with unchanged capacity and account ownership. Multihand keeps automatic whole-team admission. Shared visibility never changes controlled command seats. Tests: `team-network.test.ts`, `TeamWaitingRoom.test.tsx`.

`marketplace.ts` defines bounded goods transfers and the `marketplace-select` structured request. Each good identifies one giver/receiver and one same-good tax. It uses the existing `commitSelection` channel; receive events keep payer and recipient distinct.
