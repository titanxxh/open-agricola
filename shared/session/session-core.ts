import { OutcomeRehearsal, rehearsalBoundaryKey, type RehearsalBoundary, type RehearsalPath } from './outcome-rehearsal'
import type { OutcomeRehearsalCommand, RehearsalStep } from '../contract/protocol/outcome-rehearsal'
import { buildSyncPayload } from './sync-payload'
import { drawCardPick, readCachedCardPick, withRehearsedCardPick } from '../cards/helpers/card-random'
import { validateMarketplaceTransfers } from '../team/marketplace'
import { constructFarmSelection } from '../actions/effects/construct'
import type { FenceSelectionPayload, FenceSelectionQuote } from '../contract/protocol/game'
import type { RoundPreparationContext } from '../contract/card-effect-hooks'
import { quoteFenceSelection } from '../actions/effects/fencing'
import { voluntaryDiscardAvailability } from '../actions/effects/discard-goods'
import { hasLegalPlaceFarmerTargets } from '../actions/effects/place-farmer'
import { reconcileOrdinaryHousePet } from '../domain/animal-zones'
import { parsePlayerPreferences } from '../domain/player-preferences'
import { createMoorSpecialActionSpace } from '../moor/special-action-space'
import type { AnytimeActivationFlow } from '../contract/anytime-activation'
import { commitRoomConstruction } from '../domain/room-construction'
import { buildAnimalReorgRequest } from '../domain/animal-reorg'
import { buildReserveCookingOffer, resolveReserveCookingBatch } from './reserve-cooking'
import { beginHistoryOperation, captureStateWithHistory, historyBranch, materializeHistoryBranch, recoveryRecordId, registerRecoveryRecordId } from './history-streams'
import { restoreSessionState } from './state-recovery'
import { evaluateFlowDoable, isActionVetoedInFlowContext, isPlacementActionDoableInFlowContext } from '../actions/flow'
import type {
  DraftGameEvent,
  EventSink,
} from '../contract/events.ts'
import type {
  ActionChoiceOption,
  ActionExecutionContext,
  ActionFlow,
  ActionSpace,
  ActionExecutionResult,
  AnytimeAction,
  FarmTilePosition,
  FeedQueueEntry,
  GameState,
  InteractionCommand,
  InteractionFarmSelection,
  InteractionRequest,
  InteractionSelection,
  InteractionState,
  KnownCandidateRandom,
  ParentSelectionSubmission,
  PlayerState,
  ProtectedObservation,
  Resource,
  ResourceKey,
  ExactCost,
} from '../contract/types.ts'
import type { ActionDetailParts, PublicEventCancellation } from '../contract/protocol/game.ts'
import { authoritativeCommandKey, canonicalJson } from '../contract/authoritative-command.ts'
import type { PrivateGameEvent } from '../contract/private-events.ts'
import { actionDefinitions, getActionDefinition } from '../actions/index.ts'
import { internalActionDefinitions } from '../actions/index.ts'
import { seasonActionDefinitions } from '../seasons/action-spaces.ts'
import { registerThroughTheSeasonsCardListeners } from '../seasons/card-listeners.ts'
import { registerThroughTheSeasonsHooks } from '../seasons/hooks.ts'
import { isThroughTheSeasonsSeason } from '../seasons/rules.ts'
import {
  advanceThroughTheSeasons,
  applySeasonPreparationAdjustments,
} from '../seasons/state.ts'
import { getAllAdHocActions } from '../actions/helpers/ad-hoc-action-registry.ts'
import { validateSelectionEffect } from '../actions/helpers/selection-effect-registry.ts'
import {
  ActionHookRegistry,
} from '../actions/hooks.ts'
import { finalizeDraft } from '../draft/draft-manager.ts'
import type { DraftPickPayload } from '../draft/types.ts'
import { validateSoloHandSelection } from './solo-hand-selection'
import {
  ActionRegistry,
  EngineStack,
  INTERACTION_ONLY_ACTION_ID,
  Engine,
  HookDispatcher,
  LogStore,
  isSyntheticInteractionFrame,
  type MandatoryContinuationProbe,
} from '../engine/index.ts'
import { HOST_OWNED_LISTENER_PHASES_KEY, isInjectedAnytimeResult, tagInjectedAnytimeFlow } from '../engine/action-context-flags.ts'
import type { EngineFrame, EngineSource, EngineStackCursor, FeedOpportunityBaseline, SubFlowReason } from '../engine/index.ts'
import { isProtectedActionCancel } from '../engine/protected-action-cancel.ts'
import type { PendingCursor, PendingEnvelope } from '../engine/types.ts'
import type { ReorganizeTrigger } from '../actions/effects/reorganize.ts'
import {
  cloneState,
  createInitialState,
  createRoundOpenById,
  emptyResources,
  harvestRounds,
  type InitialStateOptions,
  resourceKeyList,
  applyRoundGrowth,
} from './state-bootstrap.ts'
import { clearWorkPhaseBuildingResources } from '../session/work-phase-resources.ts'
import {
  incFirstPlayer,
  incHarvestedGrain,
  incHarvestedVegetable,
} from '../session/stats.ts'
import { getMinorImprovement } from '../cards/registry-display.ts'
import { buildEndTurnReactionFlow } from '../cards/helpers/end-turn-reactions'
import { endTurnScope, readActionSnapshotExtraData } from '../cards/helpers/action-snapshot.ts'
import { returnSupplyWorkers } from '../domain/supply-workers.ts'
import { isGuestWorkerId, returnGuests } from '../domain/guests.ts'
import {
  registerCustomCard,
  getCustomMinorImprovementIds,
  getCustomOccupationIds,
} from '../cards/custom-registry.ts'
import { type CustomCardData, SessionCardContext, withSessionContext } from '../cards/session-card-context.ts'
import { validateFarmChoice, type FarmChoiceType, type FarmChoiceValidation } from './farm-choice-validation.ts'
import { CardRegistry, type CardImpl } from '../cards/registry.ts'
import { withActiveRegistry } from '../cards/active-registry.ts'
import { ensureCatalogLookupsInstalled } from '../cards/install-catalog-lookups.ts'
import { ALL_CARD_IMPLS } from '../cards/register-all.ts'
import { allOccupationCards, allMinorImprovementCards } from '../cards/catalog.ts'
import { getMajorCard, majorCardDefinitions } from '../cards/major/index.ts'
import { getClassicCardKind } from '../cards/classic-catalog.ts'
import { resolveDevCardIdInput } from '../cards/dev-card-id.ts'
import * as setupPhase from './phases/setup.ts'
import * as roundPhase from './phases/round.ts'
import * as harvestPhase from './phases/harvest.ts'
import * as draftPhase from './phases/draft.ts'
import { ensureCardModifiers } from '../cards/card-modifiers.ts'
import {
  getCardEffect,
  getHarvestBreedOrderPriority,
  getHarvestFeedingOrderPriority,
  resourceCommitmentsSatisfied,
} from '../cards/card-effects.ts'
import { runCardEffectHook } from '../cards/card-effects.ts'
import { StageDispatch, type StageResumeState } from './stage-dispatch.ts'
import {
  deriveInteractionState,
  type PendingInteractionProjectionInput,
} from './interaction-state-adapter.ts'
import { positionKey } from '../domain/farm.ts'
import { getMatchingListeners, executeCardListener, listenerOwnerOptions } from '../cards/card-listeners.ts'
import { Scoring, playerBoard, type PlayerScoreSummary } from '../domain'
import { computeTeamScores } from '../domain/team-scoring'
import type { TeamScoreSummary } from '../contract/team'
import { reap } from '../actions/effects/reap.ts'
import { breedLeaf } from '../actions/effects/breed'
import { computeHarvestFeedingRequirement } from '../actions/helpers/harvest-feeding-requirement.ts'
import { playerHasCardCapability } from '../cards/helpers/card-type.ts'
import { releaseWorkerFromCard } from '../cards/helpers/card-held-workers.ts'
import {
  activatePendingHarvestSkips,
  fieldAndBreedSkipSources,
  isPlayerSkippingCurrentHarvest,
} from '../cards/helpers/harvest-skip.ts'
import { recordReturnHomePlacements, resetRoundPlacements } from '../cards/helpers/round-placement.ts'
import { familySize, findPlayerById, findPlayerIndexById, smallestAvailableWorker } from '../domain/player.ts'
import { animalKeysForState, type AnimalKey } from '../contract/animals.ts'
import { getPlacedAnimalsByType } from '../domain/animal-zones.ts'
import {
  canAffordTrade,
  getMaxTradeTimes,
  getExchangesInWindow,
  getFeedExchangeCatalog,
  getExchangeCatalog,
  validateExchangeBatch,
  type ExchangeBatchEntry,
} from '../actions/effects/exchange.ts'
import { BASIC_CONVERSION_SOURCE_ID } from '../cards/basic-conversion'
import { getRemainingHarvestExchangeUses } from '../actions/helpers/exchange-recipes'
import {
  getAvailableMajorImprovementIds,
  returnMajorImprovementToSupply,
  takeMajorImprovementFromSupply,
} from '../cards/major/supply.ts'
import { appendImmediateEvents, type ImmediateEventDraft } from '../events/append.ts'
import { prependDerivedLogEntries } from '../events/log-cache.ts'
import {
  appendPublicEventCanceledPacket,
  assertPublicEventArchiveCanAppend,
  PublicEventArchivePayloadError,
} from '../events/archive.ts'
import { REAL_RESOURCE_KEYS } from '../contract/resource-keys'
import {
  createImprovementChoiceQuery,
  isMinorImprovementEligibleForAction,
} from '../actions/helpers/improvement-helpers'
import { getPlayerActionSpaceConfig } from '../cards/player-action-space.ts'
import {
  getOccupationActionCost,
  isOccupationPlayable,
} from '../actions/effects/occupation.ts'
import {
  getFenceCount,
  getPalisadeCount,
} from '../actions/effects/fencing.ts'
import { rebuildActiveModifiers } from '../session/serialization.ts'
import { clearAllLinkedSpaceBlocks, findActionSpaceById, removeWorkerRef } from '../domain/space.ts'
import { buildLivePlaceTerrainFlow } from '../moor/terrain-flow.ts'
import { hasDueScheduledOffers } from '../actions/effects/internal/scheduled-offers'
import {
  computeAnytimePolicy,
  type AnytimePolicy,
  type AnytimePolicyInput,
} from './anytime-policy'
import {
  ensureParentMotherScheduleLogs,
  startParentSelectionIfNeeded,
  submitParentSelection as commitParentSelection,
} from '../parents/selection'
import { hasPendingOrdinaryCardDrawChoice, resolveOrdinaryCardDrawChoice } from './ordinary-card-draw'
import { canProjectActionEntry, computeActionEntryAvailability } from './action-entry-query'
import {
  planCommitSelectionSubmission,
  planResolveChoiceSubmission,
  validateFarmPositionCommit,
  validateOccupationHandCommit,
  validateResourceBatchExchangeCommit,
  validateResourceQuantityCommit,
  type FeedSelections,
} from './pending-command-resolution'
import type { CommitSelectionPayload } from '../contract/protocol/commit-selection'
import {
  isMoorSpecialActionId,
  resetMoorSpecialActionCards,
  type MoorSpecialActionPayload,
} from '../moor/special-actions'
import type { MoorSpecialActionId } from '../moor/types'
import {
  applyHeatingPayment,
  computeHeatingRequirement,
  computeHeatingRequirementBeforeSeason,
  recoverInfirmaryWorkers,
} from '../moor/heating'

export type { FeedSelection, FeedSelections } from './pending-command-resolution'

/**
 * Synthetic action-space ID prefix for sub-flow frames pushed onto the
 * engine stack (e.g. reorganize, future feed/confirm sub-flows). Centralised
 * here so `getSpaceById` can recognise sub-flow IDs without matching every
 * leading underscore.
 */
const SUBFLOW_SPACE_PREFIX = '__subflow:' as const

const subflowSpaceId = (reason: SubFlowReason): string =>
  `${SUBFLOW_SPACE_PREFIX}${reason}`

type PendingContextSnapshot = {
  params?: Record<string, unknown>
  costs?: Partial<Resource>
  costAttribution?: ActionExecutionContext['costAttribution']
  sourceCard?: string
  actionContext?: Record<string, unknown>
}

const pendingContextSnapshot = (
  cursor: PendingCursor | null,
): PendingContextSnapshot | null => {
  const snapshot = cursor?.contextSnapshot
  return snapshot && typeof snapshot === 'object'
    ? snapshot as PendingContextSnapshot
    : null
}

const choicesSourceCard = (choices: ActionChoiceOption[]): string | undefined => {
  const sourceCards = choices
    .map((choice) => choice.sourceCard)
    .filter((sourceCard): sourceCard is string => typeof sourceCard === 'string' && sourceCard.length > 0)
  const unique = [...new Set(sourceCards)]
  return unique.length === 1 && sourceCards.length === choices.length ? unique[0] : undefined
}

type ActionDetailResourceDelta = {
  playerId?: string
  gains?: Partial<Resource>
  costs?: Partial<Resource>
}

const captureEventSink = (events: DraftGameEvent[]): EventSink => ({
  emit: (event) => {
    events.push(event)
  },
  emitMany: (nextEvents) => {
    events.push(...nextEvents)
  },
})

const actionDetailResourceDeltas = (
  result: ActionExecutionResult,
): ActionDetailResourceDelta[] => {
  const raw = 'extraData' in result ? result.extraData?.actionDetailDeltas : undefined
  if (!Array.isArray(raw)) return []
  return raw.filter((entry): entry is ActionDetailResourceDelta =>
    typeof entry === 'object' && entry !== null,
  )
}

const positiveResourceDetail = (resources: Partial<Resource>): Partial<Resource> => {
  const detail: Partial<Resource> = {}
  for (const key of resourceKeyList) {
    const amount = resources[key] ?? 0
    if (amount > 0) detail[key] = amount
  }
  return detail
}

const compactActionDetailParts = (
  detailParts: ActionDetailParts & {
    gains: Resource
    costs: Resource
    effects: NonNullable<ActionDetailParts['effects']>
  },
): ActionDetailParts => {
  const gains = positiveResourceDetail(detailParts.gains)
  const costs = positiveResourceDetail(detailParts.costs)
  const effects = Object.keys(detailParts.effects).length > 0 ? detailParts.effects : undefined
  return {
    ...(Object.keys(gains).length ? { gains } : {}),
    ...(Object.keys(costs).length ? { costs } : {}),
    ...(effects ? { effects } : {}),
    ...(detailParts.bonusSources?.length ? { bonusSources: detailParts.bonusSources } : {}),
  }
}

type FutureMeepleActionKey = 'field' | 'stable' | 'forest' | 'moor'

const futureMeepleActionCount = (
  entry: GameState['futureMeeples'][number],
  key: FutureMeepleActionKey,
): number => Math.max(0, Math.floor(entry.resources?.[key] ?? 0))

export type HistoryEntry = {
  state: GameState
  /**
   * Pending-shape discriminator at the moment of the snapshot. Only the
   * 'choice' bit is read (by `undoStep()`'s `canRestorePriorChoice`
   * branch); we don't need the full `PendingAction` value, so keep it
   * compact instead of cloning the deprecated union.
   */
  hadChoicePending: boolean
  engineStackCursor: EngineStackCursor
  turnOwnerPlayerIndex: number | null
  actionStart: boolean
  /** At action start, the boundary protects older history, not this post-observation snapshot. */
  undoBoundary?: boolean
  postObservation?: true
  /** Taken before an extra-turn offer was injected; restoring it brings the same offer back. */
  turnOffer?: true
}

const isRestorableUndoBoundary = (entry: HistoryEntry): boolean =>
  entry.undoBoundary === true && (entry.actionStart || entry.postObservation === true)

export type SessionCommandCheckpoint = {
  state: GameState
  engineStackCursor: EngineStackCursor
  history: HistoryEntry[]
  actionStartIndex: number | null
  actionStartPlayerSnapshot: PlayerState | null
  actionResultDetailsSinceFlush: { gains: Partial<Resource>; costs: Partial<Resource> }
  responsePrivateEvents: PrivateGameEvent[]
  deferPrivateEventDrainDepth: number
  nextActionToken: number
  turnOwnerPlayerIndex: number | null
  engineLog: ReturnType<LogStore['all']>
  cardWarningCount: number
}

export type NormalizedAuthoritativeCommand = {
  type: string
  key: string
}

export type FailedAuthoritativeCommand = {
  commandKey: string
  interactionKey: string
  ruleStateKey: string
  bindingFrameId?: string
}

export type ProvisionalContinuationScope = {
  id: string
  frameId: string
  hostNodeId: string
  parentScopeId?: string
  checkpoint: SessionCommandCheckpoint
  rollbackCommand: NormalizedAuthoritativeCommand
  rollbackInteractionKey: string
  failedCommandsAtCheckpoint: FailedAuthoritativeCommand[]
  guarded: boolean
  fallbackCommand?: 'undoAction'
}

type ActiveCommandSettlement = {
  command: NormalizedAuthoritativeCommand
  checkpoint: SessionCommandCheckpoint
  interactionKey: string
  scopeSnapshot: ProvisionalContinuationScope[]
  failedCommandSnapshot: FailedAuthoritativeCommand[]
  protectedObservations: ProtectedObservation[]
  nextScopeIdAtEntry: number
  rehearsalSource?: { playerIndex: number; captureReplay: () => (core: GameCore) => SessionResponse }
  provisional: boolean
  abortScopeId?: string
  rejectedInput?: string
}

type RejectedCardPick = {
  playerIndex: number
  observation: ProtectedObservation
  pick: KnownCandidateRandom
  commandKey: string
  replay: (core: GameCore) => SessionResponse
}

export type SessionPrivateCursor = Omit<SessionCommandCheckpoint, 'state'> & {
  provisionalContinuationScopes: ProvisionalContinuationScope[]
  failedAuthoritativeCommands: FailedAuthoritativeCommand[]
  nextProvisionalScopeId: number
}


/** Preserve in-memory command value shape while sharing the immutable histories. */
const cloneCommandValue = <T>(value: T): T => {
  if (Array.isArray(value)) return value.map(entry => cloneCommandValue(entry)) as T
  if (!value || typeof value !== 'object') return value
  const copied: Record<string, unknown> = {}
  for (const key of Object.keys(value)) {
    const entry = cloneCommandValue((value as Record<string, unknown>)[key])
    if (key === '__proto__') Object.defineProperty(copied, key, { value: entry, writable: true, enumerable: true, configurable: true })
    else copied[key] = entry
  }
  return copied as T
}

const serializableCheckpoints = new WeakMap<SessionCommandCheckpoint, SessionCommandCheckpoint>()
const serializableCheckpoint = (checkpoint: SessionCommandCheckpoint): SessionCommandCheckpoint => {
  let saved = serializableCheckpoints.get(checkpoint)
  if (!saved) {
    saved = { ...checkpoint, state: captureStateWithHistory(checkpoint.state) }
    registerRecoveryRecordId(saved, recoveryRecordId(checkpoint))
    serializableCheckpoints.set(checkpoint, saved)
  }
  return saved
}

/** Seat attributes outside the rules timeline: undo and rollback keep the current display name and settings. */
const preserveSeatAttributes = (current: GameState, restored: GameState): GameState => {
  const currentPlayers = new Map(current.players.map((player) => [player.id, player]))
  for (const player of restored.players) {
    const currentPlayer = currentPlayers.get(player.id)
    if (currentPlayer) {
      player.name = currentPlayer.name
      player.nameIsDefault = currentPlayer.nameIsDefault
      if (currentPlayer.preferences) player.preferences = { ...currentPlayer.preferences }
      else delete player.preferences
    }
  }

  return restored
}

const commandValuesEqual = (left: unknown, right: unknown): boolean => {
  if (Object.is(left, right)) return true
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left) && Array.isArray(right) &&
      left.length === right.length &&
      left.every((entry, index) => commandValuesEqual(entry, right[index]))
  }
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false
  const leftEntries = Object.entries(left)
  const rightRecord = right as Record<string, unknown>
  return leftEntries.length === Object.keys(rightRecord).length &&
    leftEntries.every(([key, entry]) =>
      Object.hasOwn(rightRecord, key) && commandValuesEqual(entry, rightRecord[key]))
}

const normalizedCommand = (
  type: string,
  playerIndex: number | null,
  payload?: unknown,
): NormalizedAuthoritativeCommand => ({
  type,
  key: authoritativeCommandKey(type, playerIndex, payload),
})

const ruleStateKey = (state: GameState): string => {
  const {
    log: _log,
    publicEventArchive: _publicEventArchive,
    nextEventSeq: _nextEventSeq,
    nextPublicEventArchivePacketSeq: _nextPublicEventArchivePacketSeq,
    ...rules
  } = state
  return canonicalJson({
    ...rules,
    // Lifecycle bookkeeping alone does not reopen a failed command. Completion
    // reactions still invalidate it through their own state changes or facts.
    events: rules.events.filter((event) => event.type !== 'continuation.restored' && event.type !== 'anytime.completed'),
    players: rules.players.map(({ name: _name, nameIsDefault: _nameIsDefault, ...player }) => player),
  })
}

export type SessionResponse = {
  ok: boolean
  durableTransition?: boolean
  state: GameState
  interaction: InteractionState
  historyLength: number
  hasActionStartSnapshot: boolean
  scores?: PlayerScoreSummary[]
  teamScores?: TeamScoreSummary[]
  pastureCapacities?: Record<string, Record<string, number>>
  actionAvailability?: Record<string, boolean>
  cardAvailability?: Record<string, boolean>
  privateEvents?: PrivateGameEvent[]
  publicEventCancellations?: PublicEventCancellation[]
  error?: string
}

type ResponseMetadata = {
  publicEventCancellations?: PublicEventCancellation[]
}

type PublicEventArchiveSnapshot = {
  publicEventArchive: GameState['publicEventArchive']
  nextPublicEventArchivePacketSeq: number
}

type PublicEventCancellationPlan = {
  publicEventCancellations?: PublicEventCancellation[]
  archiveAfterAppend?: PublicEventArchiveSnapshot
}

/**
 * Options for constructing a `GameCore`. Exported so that server-side
 * subclasses (`GameSession`) and other consumers can inject dependencies
 * without importing Node-only modules into the shared layer.
 */
/**
 * Pre-built state plus an `EngineStack` cursor produced by
 * `rehydrateState`. When supplied, `GameCore` will rebuild every
 * sub-flow frame in the stack via `Engine.restore` so that an in-flight
 * pending interaction (reorganize, choice, ...) survives a cold restart.
 */
export type StateWithCursor = {
  state: GameState
  sessionCursor?: SessionPrivateCursor
}

const isStateWithCursor = (value: unknown): value is StateWithCursor => {
  if (!value || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  return (
    'state' in v &&
    typeof v.state === 'object' &&
    v.state !== null &&
    (!('sessionCursor' in v) || (
      typeof v.sessionCursor === 'object' &&
      v.sessionCursor !== null &&
      Array.isArray((v.sessionCursor as { engineStackCursor?: { frames?: unknown } }).engineStackCursor?.frames)
    ))
  )
}

export interface GameCoreOptions {
  /**
   * Pre-built state (object), seeded fresh state (number), or a state +
   * engine-stack cursor pair returned from `rehydrateState`.
   */
  stateOrSeed?: GameState | number | StateWithCursor
  /** Workshop custom cards to register into a per-session context. */
  customCards?: CustomCardData[]
  customCardRegistration?: 'strict' | 'warn'
  /** Options forwarded to `createInitialState`. */
  initialStateOptions?: InitialStateOptions
  /**
   * Optional registrar for a custom card's implementation. The browser Worker
   * loads a native Card Source module here; the server leaves it unset and
   * never executes Workshop code (ADR 0052), so only definitions register.
   */
  registerCustomCardImpl?: (data: CustomCardData) => void
  /**
   * Optional pre-built per-session card registry. When omitted, `GameCore`
   * constructs a new `CardRegistry` and populates it from `ALL_CARD_IMPLS`.
   * Rule execution and registration bind this registry temporarily through
   * `withCtx`; constructing a Core never publishes a default environment.
   */
  cardRegistry?: CardRegistry
  /** Copy the running rules when constructing a private hypothetical Core. */
  forkRulesFrom?: GameCore
}

/**
 * Build the InteractionSelection payload for an "occupation-hand" selection.
 * Reads actionContext: selectableCards (string[]), minSelections, maxSelections.
 * Falls back to the player's current occupationHand if selectableCards is absent.
 *
 * Inlined in PR5 from a former occupation-hand-interaction helper —
 * only used here, so kept local rather than surfacing on the domain facade.
 */
const buildOccupationHandSelectionInteraction = (
  player: PlayerState,
  actionContext?: Record<string, unknown>,
): InteractionSelection => {
  const raw = actionContext?.selectableCards
  const selectableCards = Array.isArray(raw)
    ? (raw as unknown[]).filter((v): v is string => typeof v === 'string')
    : player.occupationHand
  const minSelections = (actionContext?.minSelections as number) ?? 1
  const maxSelections = (actionContext?.maxSelections as number) ?? minSelections
  return { kind: 'occupation-hand', selectableCards, minSelections, maxSelections }
}

export class GameCore {
  /**
   * @internal phase access — the canonical GameState. Phase mixins read/write
   * `state.players` / `state.actionSpaces` / `state.log` / `state.round` etc
   * on every method, so wrapping each field in a getter/setter is impractical.
   * Keep this field public for `shared/session/phases/*` consumption only;
   * outside that directory the field is treated as if it were private.
   */
  state: GameState
  private engineStack = new EngineStack()
  // Read-only views backed by engineStack.current(). All writes go through
  // engineStack.push/pop or by mutating engineStack.current() fields directly.
  private get engine(): Engine | null { return this.engineStack.current()?.engine ?? null }
  private get engineSource(): EngineSource | null { return this.engineStack.current()?.source ?? null }
  private get activeSpaceId(): string | null { return this.engineStack.current()?.spaceId ?? null }
  private get activePlayerIndex(): number | null { return this.engineStack.current()?.ownerPlayerIndex ?? null }
  private get stageResume(): StageResumeState | null {
    return (this.engineStack.current()?.stageResume ?? null) as StageResumeState | null
  }
  private history: HistoryEntry[] = []
  private actionStartIndex: number | null = null
  private actionStartPlayerSnapshot: PlayerState | null = null
  private actionResultDetailsSinceFlush: { gains: Partial<Resource>; costs: Partial<Resource> } = {
    gains: {},
    costs: {},
  }
  private responsePrivateEvents: PrivateGameEvent[] = []
  private deferPrivateEventDrainDepth = 0
  /**
   * Supplies synthetic node ids and preferred Turn Scope tokens. Snapshot
   * state persists its own last token and raises stale values after reload;
   * synthetic ids may restart because each one is local to its Engine.
   */
  private nextActionToken = 1
  private turnOwnerPlayerIndex: number | null = null
  private provisionalContinuationScopes: ProvisionalContinuationScope[] = []
  private failedAuthoritativeCommands: FailedAuthoritativeCommand[] = []
  private activeCommandSettlement: ActiveCommandSettlement | null = null
  private commandSettlementDepth = 0
  private nextProvisionalScopeId = 1
  private readonly outcomeRehearsal = new OutcomeRehearsal()
  private rehearsalTrace?: {
    actorId: string
    failed: boolean
    observation: ProtectedObservation
    acceptDraw?: (first: ProtectedObservation) => boolean
  }

  // ─────────────────────────────────────────────────────────────────────
  // S2 Tasks 9-12: internal accessor / mutator API for phase mixins.
  //
  // Phase classes in `shared/session/phases/` are organisationally split
  // out from this file but logically still part of the GameCore session
  // implementation. Rather than promoting each tightly-coupled private
  // field to public (which would expose the field to all of `shared/`),
  // each cross-module read/write goes through one of the named methods
  // below. This keeps a single insertion point for invariants, logs, and
  // metrics, and makes "who reaches into engineStack/history/turnOwner"
  // grep-discoverable.
  //
  // Accessor naming convention: `<verb><Subject>` (`pushEngineFrame`,
  // `setTurnOwner`, `allocActionToken`). Direct read of immutable derived
  // views (`peekEngineFrame`, `engineStackDepth`) skip the verb prefix.
  // ─────────────────────────────────────────────────────────────────────

  /** @internal phase access — push a new frame onto the engine stack. */
  pushEngineFrame(frame: EngineFrame): void { this.engineStack.push(frame) }
  /** @internal phase access — pop the top frame off the engine stack. */
  popEngineFrame(): EngineFrame | undefined { return this.engineStack.pop() }
  /** @internal phase access — current top frame (read-only view). */
  peekEngineFrame(): EngineFrame | undefined { return this.engineStack.current() }
  /** @internal phase access — mark the current frame's deferred player switch as confirmed. */
  confirmCurrentDeferredPlayerSwitch(fromPlayerIndex: number, toPlayerIndex: number): boolean {
    return this.engineStack.confirmDeferredPlayerSwitch(fromPlayerIndex, toPlayerIndex)
  }
  /** @internal phase access — current pending envelope if any. */
  peekEnginePendingEnvelope(): PendingEnvelope | null { return this.engineStack.peekPendingEnvelope() }
  /** @internal phase access — total stack depth. */
  engineStackDepth(): number { return this.engineStack.depth() }
  /** @internal phase access — drop all frames (used by confirm-next-player turn switch). */
  clearEngineStack(): void { this.engineStack.clear() }

  /** @internal phase access — append history entry (Round/Harvest/Draft mixins). */
  appendHistory(actionStart = false, undoBoundary = false): void { this.pushHistory(actionStart, undoBoundary) }
  /** @internal phase access — the action-start snapshot of an injected extra-turn offer. */
  appendTurnOfferHistory(): void {
    this.pushHistory(true)
    this.history[this.history.length - 1]!.turnOffer = true
  }
  appendAnytimeHistory(replacesTurn: boolean): void {
    this.pushHistory(replacesTurn, false, this.state.pendingUndoBoundary === true)
  }
  /** @internal phase access — drop all history entries. */
  clearHistory(): void { this.history = [] }

  /** @internal phase access — set the player index whose turn is currently owned by this session run. */
  setTurnOwner(idx: number | null): void { this.turnOwnerPlayerIndex = idx }
  /** @internal phase access — read turnOwnerPlayerIndex. */
  getTurnOwner(): number | null { return this.turnOwnerPlayerIndex }

  /** @internal phase access — set the action-start index marker (used by undoAction). */
  setActionStartIndex(idx: number | null): void { this.actionStartIndex = idx }
  /** @internal phase access — read actionStartIndex. */
  getActionStartIndex(): number | null { return this.actionStartIndex }

  /** @internal phase access — capture pre-action player snapshot for stats / undo. */
  setActionStartPlayerSnapshot(snapshot: PlayerState | null): void { this.actionStartPlayerSnapshot = snapshot }

  /** @internal phase access — allocate next monotonic action token. */
  allocActionToken(): number { return this.nextActionToken++ }

  /** @internal phase access — reset per-action resource details from leaf results. */
  resetActionResultDetails(): void { this.actionResultDetailsSinceFlush = { gains: {}, costs: {} } }

  /** @internal phase access — emit a SessionResponse with the current state. */
  emitResponse(ok = true, error?: string, privateEvents?: PrivateGameEvent[]): SessionResponse {
    return this.respond(ok, error, privateEvents)
  }

  emitResponsePrivateEvent(event: PrivateGameEvent): void {
    this.responsePrivateEvents.push(event)
  }

  /** @internal phase access — drive the engine's step loop until it blocks. */
  driveEngineSteps(): void { this.withCtx(() => this.runEngineSteps()) }

  /** @internal phase access — flush queued log entries into the canonical log. */
  flushEngineLogPublic(): void { this.flushEngineLog() }

  /** @internal phase access — deep-clone a player snapshot. */
  cloneSessionPlayer(p: PlayerState): PlayerState { return this.clonePlayer(p) }

  /** @internal phase access — animal-reorg pivot detection used by Harvest/Round. */
  hasPendingAnimalsCheck(player: PlayerState): boolean { return this.hasPendingAnimals(player) }
  /** @internal phase access — start a reorganize sub-flow frame. */
  startReorgSubFlow(
    playerIndex: number,
    trigger: ReorganizeTrigger,
    options?: { originPlayerIndex?: number; triggerActionId?: string | null },
  ): void {
    this.startReorganizeSubFlow(playerIndex, trigger, options)
  }
  /** @internal phase access — synthetic pending id generator. */
  mintSyntheticNodeId(prefix: string): string { return this.nextSyntheticNodeId(prefix) }
  /** @internal phase access — Round phase listenersVetoIsDoable check. */
  listenersVetoIsDoableCheck(player: PlayerState, space: ActionSpace): boolean {
    return this.listenersVetoIsDoable(player, space)
  }
  applyIsDoableCheck(player: PlayerState, space: ActionSpace, baseDoable: () => boolean): boolean {
    return isPlacementActionDoableInFlowContext({
      actionHooks: this.actionHooks, actionId: space.id, action: space, state: this.state, player, space, baseDoable,
      turnScopeProjection: { kind: 'next-turn', playerId: player.id },
      resolveAction: (actionId) => this.registry.get(actionId),
    })
  }
  /** @internal Harvest phase trampoline — kicks off the beforeHarvest stage hook chain. */
  invokeHarvestFromBeforeHarvest(): SessionResponse { return this.withCtx(() => this.continueHarvestFromBeforeHarvest()) }
  /** @internal Harvest phase trampoline — kicks off the breed-phase continuation chain. */
  invokeAfterFeedingPhase(): SessionResponse { return this.withCtx(() => this.continueAfterFeedingPhase()) }
  /** @internal Round phase trampoline — onAllWorkersPlaced + performRoundEnd cascade. */
  invokeAllWorkersPlacedHooks(): SessionResponse { return this.withCtx(() => this.continueAllWorkersPlacedHooks()) }
  /** @internal Round phase — set state.currentPlayerIndex (only by handleConfirmNextPlayerResolved). */
  setCurrentPlayerIndex(idx: number): void { this.state.currentPlayerIndex = idx }
  /** @internal Round phase — read activePlayerIndex view (engineStack-derived). */
  readActivePlayerIndex(): number | null { return this.activePlayerIndex }
  readAnytimePlayerIndex(): number | null {
    const frame = this.engineStack.current()
    if (!frame) return this.state.currentPlayerIndex
    if (this.provisionalContinuationScopes.some((scope) => scope.frameId === frame.frameId)) return frame.ownerPlayerIndex
    return this.effectiveOwnerIndexForFrame(frame, this.engineStack.peekPendingCursor()?.hostNodeId, this.engineStack.peekPendingView())
  }
  /** @internal Round phase — read activeSpaceId view (engineStack-derived). */
  readActiveSpaceId(): string | null { return this.activeSpaceId }
  /** @internal Round phase — pushHistory + undoBoundary helper exposed for handlers. */
  appendHistoryWithUndoBoundary(): void { this.pushHistory(false, true) }
  /** @internal Round phase — read engine on the current frame (used by takeAnytimeAction). */
  peekEngine(): import('../engine').Engine | null { return this.engine }
  /** @internal Round phase — read engineSource (used by takeAnytimeAction). */
  peekEngineSource(): EngineSource | null { return this.engineSource }
  /** @internal Round phase — engine context for ad-hoc anytime invocations. */
  buildAdhocEngineFrame(actionId: string, sourceCard: string | undefined, flowOverride?: ActionFlow, requireRootCompletion = false): {
    engine: import('../engine').Engine; source: EngineSource
  } {
    const flow: ActionFlow = flowOverride ?? { type: 'leaf', actionId, sourceCard }
    const ownerPlayerId = this.state.players[this.activePlayerIndex ?? this.state.currentPlayerIndex]?.id
    return {
      engine: Engine.fromFlow(flow, { ...this.engineDeps(), requireRootCompletion }, ownerPlayerId),
      source: { kind: 'flow', flow },
    }
  }
  /** @internal Round phase — enumerate currently-available anytime entries for the active interaction context. */
  listAnytimeEntries(): { descriptor: AnytimeAction; flow: AnytimeActivationFlow; replacesTurn?: boolean }[] {
    return this.buildAnytimeEntries()
  }

  /** @internal — derive policy input from the current pending envelope. */
  private getAnytimePolicyInput(): AnytimePolicyInput {
    const view = this.engineStack.peekPendingView()
    const request = view?.request
    return {
      hasActiveContext: !!this.getActiveInteractionContext(),
      stageResume: this.stageResume,
      interactionKind: request?.kind,
      anytimeWindow: request?.anytimeWindow,
      blockedAnytimeIds: this.engineStack.allFrames().flatMap((frame) => frame.engine.getPendingBlockedAnytimeIds()),
    }
  }

  /** @internal — used by phases/round.ts takeAnytimeAction + buildInteraction allowedCommands sync. */
  computeAnytimePolicySnapshot(): AnytimePolicy {
    return computeAnytimePolicy(this.getAnytimePolicyInput())
  }
  /** @internal Round phase — finalize per-action stats / detail log. */
  invokeFinalizeActionLog(player: PlayerState): void { this.finalizeActionLog(player) }
  /** @internal Round phase — `state.round` after-harvest finalization. */
  invokeFinalizeRound(): void { this.finalizeRound() }
  /** @internal Round phase — onEndTurn stage hook trampoline. */
  invokeEndTurnHooks(playerIndex: number, triggerActionId?: string | null): SessionResponse {
    return this.withCtx(() => this.continueEndTurnHooks(playerIndex, triggerActionId))
  }
  /** @internal Harvest phase — read the harvestRounds set (for returning-home decision). */
  isHarvestRound(round: number): boolean { return harvestRounds.includes(round) }
  /** @internal Harvest phase — find next player still owing a harvest-breed reorg. */
  findNextHarvestReorgPlayerIndex(playerIndex: number): number { return this.findNextHarvestReorgPlayer(playerIndex) }
  /** @internal Harvest phase — onEndHarvest stage hook chain trampoline. */
  invokeEndHarvestEffects(): SessionResponse { return this.withCtx(() => this.continueEndHarvestEffects()) }
  /** @internal Draft phase — assign processed draft state back. */
  setDraftState(draft: GameState['draft']): void { this.state.draft = draft }
  /** @internal Draft phase — finalize the draft (copies kept piles back to hands). */
  applyDraftFinalize(): void {
    this.state = finalizeDraft(this.state)
    startParentSelectionIfNeeded(this.state, this.parentSelectionSeed)
    ensureParentMotherScheduleLogs(this.state)
    this.startFirstRoundAfterSetup()
  }
  /** @internal Round phase — read the captured pre-action player snapshot. */
  getActionStartPlayerSnapshot(): PlayerState | null { return this.actionStartPlayerSnapshot }
  /** @internal Round phase — emit `log.actionDetail`. */
  invokeLogActionDetail(before: PlayerState, after: PlayerState): void { this.logActionDetail(before, after) }
  /** @internal Round phase — onBeforeReturnHome stage hook chain trampoline. */
  invokeBeforeReturnHomeHooks(): SessionResponse { return this.withCtx(() => this.continueBeforeReturnHomeHooks()) }
  /** @internal Round phase — onAfterRoundEnd stage hook chain trampoline. */
  invokeAfterRoundEnd(): SessionResponse { return this.withCtx(() => this.continueAfterRoundEnd()) }
  /** @internal Round phase — onRoundEnd stage hook chain trampoline. */
  invokeRoundEndHooks(): SessionResponse { return this.withCtx(() => this.continueRoundEndHooks()) }
  /** @internal phase access — build a fresh Engine for a top-level action space. */
  createEngineForSpace(actionId: string, use: NonNullable<ActionExecutionContext['actionSpaceUse']>): Engine {
    return Engine.fromActionSpace(actionId, { ...this.engineDeps(), requireRootCompletion: true },
      this.state.players[this.state.currentPlayerIndex]?.id, use)
  }
  /** @internal phase access — push a synthetic pending-only frame. */
  pushSyntheticPendingFrame(envelope: PendingEnvelope, ownerPlayerIndex: number, reason: SubFlowReason): void {
    this.pushPendingFrame(envelope, ownerPlayerIndex, reason)
  }

  private registry: ActionRegistry
  readonly actionHooks = new ActionHookRegistry()
  private hookDispatcher: HookDispatcher
  private engineLog: LogStore
  private stageDispatch: StageDispatch
  private sessionCardContext: SessionCardContext | null = null
  private readonly parentSelectionSeed: number | undefined
  private readonly registerCustomCardImpl: (data: CustomCardData) => void
  private readonly cardRegistry: CardRegistry
  readonly cardWarnings: string[] = []

  constructor(options: GameCoreOptions = {}) {
    ensureCatalogLookupsInstalled()
    const { stateOrSeed, customCards, initialStateOptions, registerCustomCardImpl } = options
    const isFreshState = stateOrSeed === undefined || typeof stateOrSeed === 'number'
    this.parentSelectionSeed = initialStateOptions?.parentSelectionSeed
    this.registerCustomCardImpl = registerCustomCardImpl ?? (() => {
      // No-op default: the server registers definitions only.
    })
    this.registry = new ActionRegistry()
    actionDefinitions.forEach((a) => this.registry.register(a))
    seasonActionDefinitions.forEach((a) => this.registry.register(a))
    internalActionDefinitions.forEach((a) => this.registry.register(a))
    getAllAdHocActions().forEach((a) => this.registry.register(a))
    const source = options.forkRulesFrom
    if (source) {
      this.cardWarnings.push(...source.cardWarnings)
      for (const action of source.registry.values()) this.registry.register(cloneCommandValue(action))
      for (const hook of source.actionHooks.getRegistered()) this.actionHooks.register(hook)
      this.sessionCardContext = source.sessionCardContext?.fork(this.cardWarnings) ?? null
    } else {
      registerThroughTheSeasonsHooks(this.actionHooks)
    }
    this.hookDispatcher = new HookDispatcher(this.actionHooks)
    this.engineLog = new LogStore()
    this.stageDispatch = new StageDispatch({
      actionHooks: this.actionHooks,
      getState: () => this.state,
      createFlowEngine: (flow, ownerPlayerIndex) => this.createFlowEngine(flow, ownerPlayerIndex),
      pushEngineFrame: (frame) => this.pushEngineFrame(frame),
      popEngineFrame: () => this.popEngineFrame(),
      driveEngineSteps: () => this.runEngineSteps(),
      withDeferredPrivateEventDrain: (fn) => {
        this.deferPrivateEventDrainDepth += 1
        try {
          fn()
        } finally {
          this.deferPrivateEventDrainDepth -= 1
        }
      },
      handBackFromStageDispatch: (handoffSourcePlayerIndex) => this.sealStageHandBack(handoffSourcePlayerIndex),
      reportProtectedObservation: (observation) => this.reportProtectedObservation(observation),
      getRoundStartScheduleFlows: (playerIndex) => this.buildRoundStartScheduleFlows(playerIndex),
      getPreparationCompletionFlow: (hook, playerIndex, sourceCardIds) => this.buildPreparationCompletionFlow(hook, playerIndex, sourceCardIds),
      canStartFlow: (flow, playerIndex) => evaluateFlowDoable(flow, {
        actionHooks: this.actionHooks, state: this.state, player: this.state.players[playerIndex]!,
        space: this.state.actionSpaces[0]!,
      }, id => this.registry.getRequired(id)),
    }, {
      onBeforeHarvest: (stageResume) => {
        this.continueHarvestFromBeforeHarvest(stageResume.playerIndex, stageResume.extra)
      },
      harvestPrepWindow: (stageResume) => { this.continueHarvestPrepWindow(stageResume.playerIndex) },
      onAfterReap: (stageResume) => { this.continueAfterReapEffects(stageResume.playerIndex, stageResume.extra) },
      // The reap reactions run before the after-reap window opens.
      afterHarvestReapReaction: () => { this.continueAfterReapEffects() },
      onHarvest: (stageResume) => { this.continueHarvestEffects(stageResume.playerIndex, stageResume.extra) },
      onEndHarvest: (stageResume) => { this.continueEndHarvestEffects(stageResume.playerIndex, stageResume.extra) },
      onAfterHarvest: (stageResume) => { this.continueAfterHarvestEffects(stageResume.playerIndex, stageResume.extra) },
      onBeforeStartOfTurn: (stageResume) => {
        this.continueBeforeStartOfTurn(stageResume.playerIndex, stageResume.extra)
      },
      onAfterRevealAction: (resume) => { this.continueAfterRevealAction(resume.playerIndex, resume.extra) },
      onPreparation: (resume) => { this.continuePreparation(resume.playerIndex, resume.extra) },
      onMoorSoloPreparation: (resume) => { this.continueRoundStart(0, resume.extra) },
      onRoundStart: (resume) => { this.continueRoundStart(resume.playerIndex, resume.extra) },
      onEndPreparation: (resume) => { this.continueEndPreparation(resume.playerIndex, resume.extra) },
      onBeforeWork: (resume) => { this.continueAfterFutureMeepleActions(resume.playerIndex, resume.extra) },
      onWorkStart: (resume) => { this.continueAfterBeforeWork(resume.playerIndex, resume.extra) },
      onStartHarvestFeedingPhase: (stageResume) => {
        this.continueStartHarvestFeedingPhase(stageResume.playerIndex, stageResume.extra)
      },
      onEndTurn: (stageResume) => {
        this.finishCompletedActionTurn(stageResume.playerIndex)
      },
      onBeforeReturnHome: (stageResume) => { this.continueBeforeReturnHomeHooks(stageResume.playerIndex, stageResume.extra) },
      onReturnHome: (stageResume) => { this.continueReturnHomeHooks(stageResume.playerIndex, stageResume.extra) },
      onStartReturnHome: (stageResume) => { this.continueStartReturnHomeHooks(stageResume.playerIndex, stageResume.extra) },
      onAfterReturnHome: (stageResume) => { this.continueAfterReturnHomeHooks(stageResume.playerIndex, stageResume.extra) },
      onAfterRoundEnd: (stageResume) => { this.continueAfterRoundEnd(stageResume.playerIndex, stageResume.extra) },
      onBeforeEndGame: (stageResume) => { this.continueBeforeEndGameHooks(stageResume.playerIndex, stageResume.extra) },
      preScoringWindow: (stageResume) => {
        this.continuePreScoringWindow(
          stageResume.playerIndex + (stageResume.extra?.anytimeActionTaken ? 0 : 1),
        )
      },
      onStartHarvest: (stageResume) => { this.continueFromStartHarvest(stageResume.playerIndex, stageResume.extra) },
      onStartHarvestFieldPhase: (stageResume) => { this.continueHarvestFieldStart(stageResume.playerIndex, stageResume.extra) },
      onHarvestFieldPhase: (stageResume) => { this.continueHarvestFieldPhase(stageResume.playerIndex, stageResume.extra) },
      onEndHarvestFieldPhase: (stageResume) => { this.continueEndFieldPhase(stageResume.playerIndex, stageResume.extra) },
      onHarvestFeedingPhase: (stageResume) => { this.continueHarvestFeeding(stageResume.playerIndex, stageResume.extra) },
      onEndHarvestFeedingPhase: (stageResume) => { this.continueAfterFeedingPhase(stageResume.playerIndex, stageResume.extra) },
      onRoundEnd: (stageResume) => { this.continueRoundEndHooks(stageResume.playerIndex, stageResume.extra) },
      onAllWorkersPlaced: (stageResume) => { this.continueAllWorkersPlacedHooks(stageResume.playerIndex, stageResume.extra) },
      onBreedPhase: () => { this.continueEndHarvestEffects() },
      onReorganizeComplete: (stageResume) => { this.continueAfterSubFlow(stageResume) },
    })

    // Build or accept a per-session card registry. Official entries are
    // protected from broad remove* cleanup; test/custom entries remain mutable.
    if (source) {
      this.cardRegistry = source.cardRegistry.clone()
    } else if (options.cardRegistry) {
      this.cardRegistry = options.cardRegistry
    } else {
      this.cardRegistry = new CardRegistry()
      for (const [cardId, impl] of Object.entries(ALL_CARD_IMPLS)) {
        this.cardRegistry.loadImpl(cardId, impl as CardImpl, { protected: true })
      }
    }
    this.cardRegistry.syncModifiersFromCatalog(
      allOccupationCards,
      allMinorImprovementCards,
    )
    if (!source) registerThroughTheSeasonsCardListeners(this.cardRegistry)
    // Register majors as effect bundles so getCardEffect resolves them after
    // the older getMajorCardEffect path is removed.
    if (!source) this.cardRegistry.registerEffects(majorCardDefinitions, { protected: true })

    // Register custom workshop cards into a per-session context (sandbox mode)
    if (customCards && customCards.length > 0) {
      this.sessionCardContext = new SessionCardContext(this.cardWarnings)
      this.withCtx(() => {
        for (const cardData of customCards) {
          try {
            registerCustomCard(cardData)
            this.registerCustomCardImpl(cardData)
          } catch (err) {
            const msg = `Failed to register card ${cardData.cardJson.id}: ${err instanceof Error ? err.message : String(err)}`
            if (options.customCardRegistration === 'strict') {
              this.dispose()
              throw new Error(msg, { cause: err })
            }
            console.warn(`[game-core] ${msg}`)
            this.cardWarnings.push(msg)
          }
        }
      })
    }

    if (stateOrSeed && typeof stateOrSeed === 'object') {
      if (isStateWithCursor(stateOrSeed)) {
        this.state = this.withCtx(() => rebuildActiveModifiers(restoreSessionState(stateOrSeed.state, id => this.registry.get(id))))
        this.withCtx(() => this.reconcileRoomAnimals())
        this.syncDynamicActionSpaces()
        const cursor = stateOrSeed.sessionCursor
        if (cursor) this.withCtx(() => this.restoreSessionPrivateCursor(cursor))
        return
      }
      this.state = this.withCtx(() => rebuildActiveModifiers(restoreSessionState(stateOrSeed, id => this.registry.get(id))))
    } else {
      const seed = typeof stateOrSeed === 'number' ? stateOrSeed : undefined
      const extraMinorIds = this.withCtx(() => getCustomMinorImprovementIds())
      const extraOccupationIds = this.withCtx(() => getCustomOccupationIds())
      this.state = this.withCtx(() => createInitialState(seed, {
        ...initialStateOptions,
        extraMinorIds,
        extraOccupationIds,
      }, [], 'defer'))
    }
    this.withCtx(() => this.reconcileRoomAnimals())
    this.syncDynamicActionSpaces()
    if (isFreshState) this.withCtx(() => this.startFirstRoundAfterSetup())
  }

  /**
   * Read-only access to the EngineStack so that the serialization layer can
   * call `engineStack.toCursor()` when persisting the session. All writes
   * still go through GameCore's existing engineStack.push/pop sites.
   */
  getEngineStack(): EngineStack {
    return this.engineStack
  }

  createSessionPrivateCursor(): SessionPrivateCursor {
    return {
      ...this.captureCommandRuntime(),
      provisionalContinuationScopes: this.provisionalContinuationScopes.map(scope => ({
        ...scope,
        checkpoint: serializableCheckpoint(scope.checkpoint),
        failedCommandsAtCheckpoint: scope.failedCommandsAtCheckpoint.map(entry => ({ ...entry })),
      })),
      failedAuthoritativeCommands: this.failedAuthoritativeCommands.map(entry => ({ ...entry })),
      nextProvisionalScopeId: this.nextProvisionalScopeId,
    }
  }

  restoreSessionPrivateCursor(cursor: SessionPrivateCursor): void {
    const {
      provisionalContinuationScopes,
      failedAuthoritativeCommands,
      nextProvisionalScopeId,
      ...runtime
    } = { ...cursor, provisionalContinuationScopes: cursor.provisionalContinuationScopes.map(scope => ({ ...scope })) }
    this.restoreCommandCheckpoint({ state: this.state, ...runtime })
    this.provisionalContinuationScopes = provisionalContinuationScopes.map(scope => ({ ...scope, failedCommandsAtCheckpoint: scope.failedCommandsAtCheckpoint.map(entry => ({ ...entry })) }))
    this.failedAuthoritativeCommands = failedAuthoritativeCommands.map(entry => ({ ...entry }))
    this.nextProvisionalScopeId = nextProvisionalScopeId
  }

  private captureCommandRuntime(): Omit<SessionCommandCheckpoint, 'state'> {
    return this.withCtx(() => ({
      engineStackCursor: structuredClone(this.engineStack.toCursor()),
      history: this.history.slice(),
      actionStartIndex: this.actionStartIndex,
      actionStartPlayerSnapshot: this.actionStartPlayerSnapshot
        ? this.clonePlayer(this.actionStartPlayerSnapshot) : null,
      actionResultDetailsSinceFlush: structuredClone(this.actionResultDetailsSinceFlush),
      responsePrivateEvents: structuredClone(this.responsePrivateEvents),
      deferPrivateEventDrainDepth: this.deferPrivateEventDrainDepth,
      nextActionToken: this.nextActionToken,
      turnOwnerPlayerIndex: this.turnOwnerPlayerIndex,
      engineLog: structuredClone(this.engineLog.all()),
      cardWarningCount: this.cardWarnings.length,
    }))
  }

  createCommandCheckpoint(): SessionCommandCheckpoint {
    return { state: captureStateWithHistory(this.state, cloneCommandValue), ...this.captureCommandRuntime() }
  }

  restoreCommandCheckpoint(checkpoint: SessionCommandCheckpoint): void {
    this.withCtx(() => {
      if (!commandValuesEqual(this.state, checkpoint.state)) {
        this.state = preserveSeatAttributes(
          this.state,
          captureStateWithHistory(checkpoint.state, cloneCommandValue),
        )
        for (const space of this.state.actionSpaces) {
          const definition = this.registry.get(space.id)
          if (!definition) continue
          space.canBeExecutedByPlayer ??= definition.canBeExecutedByPlayer
          space.originalActionCondition ??= definition.originalActionCondition
          space.execute ??= definition.execute
          space.resolveChoice ??= definition.resolveChoice
          space.flow ??= definition.flow
        }
        this.reconcileRoomAnimals()
        this.syncDynamicActionSpaces()
      }
      this.engineStack.clear()
      if (checkpoint.engineStackCursor.frames.length > 0) {
        this.restoreEngineStackFromCursor(checkpoint.engineStackCursor)
      }
      this.history = checkpoint.history.slice()
      this.actionStartIndex = checkpoint.actionStartIndex
      this.actionStartPlayerSnapshot = checkpoint.actionStartPlayerSnapshot ? this.clonePlayer(checkpoint.actionStartPlayerSnapshot) : null
      this.actionResultDetailsSinceFlush = structuredClone(checkpoint.actionResultDetailsSinceFlush)
      this.responsePrivateEvents = structuredClone(checkpoint.responsePrivateEvents)
      this.deferPrivateEventDrainDepth = checkpoint.deferPrivateEventDrainDepth
      this.nextActionToken = checkpoint.nextActionToken
      this.turnOwnerPlayerIndex = checkpoint.turnOwnerPlayerIndex
      this.engineLog.restore(checkpoint.engineLog)
      this.cardWarnings.length = checkpoint.cardWarningCount
    })
  }

  private restoreEngineStackFromCursor(cursor: EngineStackCursor): void {
    if (!cursor || cursor.frames.length === 0) return
    // Engine nodes mutate nested completion records. A restored engine must
    // never write into a rollback checkpoint or another Core's cursor.
    this.engineStack = EngineStack.fromCursor(structuredClone(cursor), (source, snapshot, frame) => {
      const engine = this.createEngineFromSource(source, frame.ownerPlayerIndex)
      engine.restore(snapshot)
      return engine
    })
    // Restore the captured cursor and buffers without advancing pending nodes
    // or flushing deferred facts. The next command owns further progression.
  }

  private syncDynamicActionSpaces() {
    for (const space of this.state.actionSpaces) {
      const registered = this.registry.get(space.id)
      if (!registered || (registered !== space && getPlayerActionSpaceConfig(space.id))) {
        this.registry.register(space)
      }
    }
  }

  /** Run a function with this session's card context active. */
  withCtx<T>(fn: () => T): T {
    return withActiveRegistry(this.cardRegistry, () => withSessionContext(this.sessionCardContext, fn))
  }

  private currentInteractionKey(): string {
    const frame = this.engineStack.current()
    const view = this.engineStack.peekPendingView()
    const cursor = this.engineStack.peekPendingCursor()
    return canonicalJson({
      phase: this.state.phase,
      currentPlayerIndex: this.state.currentPlayerIndex,
      frameId: frame?.frameId,
      frameReason: frame?.reason,
      hostNodeId: cursor?.hostNodeId,
      pendingActionId: cursor?.pendingActionId,
      requestKind: view?.request.kind,
      promptKey: view?.promptKey,
      effectiveOwnerPlayerId: view?.effectiveOwnerPlayerId,
    })
  }

  private refreshFailedAuthoritativeCommands(): string | null {
    if (this.failedAuthoritativeCommands.length === 0) return null
    const currentRuleStateKey = ruleStateKey(this.state)
    const activeFrameIds = new Set(
      this.engineStack.allFrames().flatMap((frame) => frame.frameId ? [frame.frameId] : []),
    )
    this.failedAuthoritativeCommands = this.failedAuthoritativeCommands.filter(
      (entry) => entry.ruleStateKey === currentRuleStateKey &&
        (!entry.bindingFrameId || activeFrameIds.has(entry.bindingFrameId)),
    )
    return currentRuleStateKey
  }

  private currentFailedAuthoritativeCommandKeys(): string[] {
    if (this.failedAuthoritativeCommands.length === 0) return []
    const currentRuleStateKey = this.refreshFailedAuthoritativeCommands()
    const interactionKey = this.currentInteractionKey()
    return this.failedAuthoritativeCommands.filter((entry) =>
      entry.interactionKey === interactionKey &&
      entry.ruleStateKey === currentRuleStateKey,
    ).map((entry) => entry.commandKey)
  }

  private isFailedAuthoritativeCommand(command: NormalizedAuthoritativeCommand): boolean {
    return this.currentFailedAuthoritativeCommandKeys().includes(command.key)
  }

  private rememberFailedAuthoritativeCommand(
    command: NormalizedAuthoritativeCommand,
    interactionKey = this.currentInteractionKey(),
  ): void {
    const bindingFrameId = this.engineStack.current()?.frameId
    const entry = {
      commandKey: command.key,
      interactionKey,
      ruleStateKey: ruleStateKey(this.state),
      ...(bindingFrameId ? { bindingFrameId } : {}),
    }
    if (!this.failedAuthoritativeCommands.some((candidate) =>
      candidate.commandKey === entry.commandKey &&
      candidate.interactionKey === entry.interactionKey &&
      candidate.ruleStateKey === entry.ruleStateKey,
    )) {
      this.failedAuthoritativeCommands.push(entry)
    }
  }

  private canInterleaveAnytimeAction(): boolean {
    return !!this.rehearsalTrace || this.provisionalContinuationScopes.every((scope) => !scope.guarded)
  }

  private hasUnguardedContinuation(playerIndex: number): boolean {
    return this.provisionalContinuationScopes.some((scope) => {
      if (scope.guarded || scope.fallbackCommand) return false
      const frame = this.engineStack.allFrames().find((entry) => entry.frameId === scope.frameId)
      return frame !== undefined && this.effectiveOwnerIndexForFrame(frame, scope.hostNodeId) === playerIndex
    })
  }

  private createActiveCommandSettlement(
    command: NormalizedAuthoritativeCommand,
  ): ActiveCommandSettlement {
    return {
      command,
      checkpoint: this.createCommandCheckpoint(),
      interactionKey: this.currentInteractionKey(),
      scopeSnapshot: this.provisionalContinuationScopes.map((scope) => ({
        ...scope,
        failedCommandsAtCheckpoint: scope.failedCommandsAtCheckpoint.map((entry) => ({ ...entry })),
      })),
      nextScopeIdAtEntry: this.nextProvisionalScopeId,
      failedCommandSnapshot: this.failedAuthoritativeCommands.map((entry) => ({ ...entry })),
      protectedObservations: [],
      provisional: this.provisionalContinuationScopes.length > 0,
    }
  }

  private runAuthoritativeCommand<T>(
    type: string,
    playerIndex: number | null,
    payload: T,
    run: (core: GameCore, input: T) => SessionResponse,
  ): SessionResponse {
    return this.withCtx(() => {
      this.refreshPendingInteractionRequest()
      if (this.commandSettlementDepth > 0) return run(this, payload)
      const command = normalizedCommand(type, playerIndex, payload)
      if (type === 'anytime' && !this.canInterleaveAnytimeAction()) {
        return this.respond(false, 'anytime action unavailable during mandatory continuation')
      }
      if (this.isFailedAuthoritativeCommand(command)) {
        return this.respond(false, 'command unavailable until game state changes')
      }
      beginHistoryOperation(this.state, (type === 'action' || type === 'anytime' || type === 'specialAction') && this.engineStack.depth() === 0)
      if (type === 'undoStep' || type === 'undoAction') assertPublicEventArchiveCanAppend(this.state)
      const settlement = this.createActiveCommandSettlement(command)
      if (playerIndex !== null) {
        settlement.rehearsalSource = {
          playerIndex,
          captureReplay: () => {
            const input = structuredClone(payload)
            return core => core.runAuthoritativeCommand(type, playerIndex, structuredClone(input), run)
          },
        }
      }
      this.activeCommandSettlement = settlement
      this.commandSettlementDepth = 1
      try {
        const response = run(this, payload)
        const warnings = this.cardWarnings.slice(settlement.checkpoint.cardWarningCount)
        if (warnings.length > 0) {
          this.restoreCommandCheckpoint(settlement.checkpoint)
          this.provisionalContinuationScopes = settlement.scopeSnapshot
          this.failedAuthoritativeCommands = settlement.failedCommandSnapshot
          this.cardWarnings.push(...warnings)
          return this.respond(false, warnings.join('; '))
        }
        const settled = this.settleAuthoritativeCommand(response, settlement)
        if (settled.ok && !this.rehearsalTrace) this.outcomeRehearsal.invalidateIfChanged()
        return settled
      } catch (error) {
        const warnings = this.cardWarnings.slice(settlement.checkpoint.cardWarningCount)
        this.restoreCommandCheckpoint(settlement.checkpoint)
        this.provisionalContinuationScopes = settlement.scopeSnapshot
        this.failedAuthoritativeCommands = settlement.failedCommandSnapshot
        this.cardWarnings.push(...warnings)
        throw error
      } finally {
        this.activeCommandSettlement = null
        this.commandSettlementDepth = 0
      }
    })
  }

  private mandatoryContinuationProbes(
    protectedObservations: readonly ProtectedObservation[] | undefined =
      this.rehearsalTrace ? [this.rehearsalTrace.observation] : this.activeCommandSettlement?.protectedObservations,
  ): Array<MandatoryContinuationProbe & { frameId: string }> {
    const probes: Array<MandatoryContinuationProbe & { frameId: string }> = []
    for (const frame of this.engineStack.allFrames()) {
      if (!frame.frameId) continue
      const space = this.getSpaceById(frame.spaceId) ?? this.createSyntheticSpace(frame.spaceId)
      const ownerPlayerId = this.state.players[frame.ownerPlayerIndex]?.id
      if (!ownerPlayerId) continue
      probes.push(...frame.engine.probeMandatoryContinuations(
        this.state,
        space,
        ownerPlayerId,
        {
          protectedObservations,
          activeHostNodeIds: new Set(this.provisionalContinuationScopes
            .filter((scope) => scope.frameId === frame.frameId)
            .map((scope) => scope.hostNodeId)),
        },
      ).map((probe) => ({ ...probe, frameId: frame.frameId! })))
    }
    return probes
  }

  private openProvisionalScopesForRisk(): void {
    const settlement = this.activeCommandSettlement
    if (!settlement) return
    const probes = this.mandatoryContinuationProbes()
    const byHost = new Map(probes.map((probe) => [`${probe.frameId}:${probe.nodeId}`, probe]))
    const depth = (probe: MandatoryContinuationProbe & { frameId: string }): number => {
      let current = probe
      let result = 0
      const seen = new Set<string>()
      while (current.parentHostNodeId) {
        const key = `${current.frameId}:${current.parentHostNodeId}`
        if (seen.has(key)) break
        seen.add(key)
        const parent = byHost.get(key)
        if (!parent) break
        result += 1
        current = parent
      }
      return result
    }
    probes.sort((left, right) => depth(left) - depth(right))
    for (const probe of probes) {
      if (this.provisionalContinuationScopes.some((scope) =>
        scope.frameId === probe.frameId && scope.hostNodeId === probe.nodeId,
      )) continue
      const directParent = probe.parentHostNodeId
        ? this.provisionalContinuationScopes.find((scope) =>
            scope.frameId === probe.frameId && scope.hostNodeId === probe.parentHostNodeId,
          )
        : undefined
      const parentScope = directParent
      this.provisionalContinuationScopes.push({
        id: `provisional-scope-${this.nextProvisionalScopeId++}`,
        frameId: probe.frameId,
        hostNodeId: probe.nodeId,
        ...(parentScope ? { parentScopeId: parentScope.id } : {}),
        checkpoint: settlement.checkpoint,
        rollbackCommand: settlement.command,
        rollbackInteractionKey: settlement.interactionKey,
        failedCommandsAtCheckpoint: settlement.failedCommandSnapshot.map((entry) => ({ ...entry })),
        guarded: probe.strictDoable,
      })
      settlement.provisional = true
    }
  }

  private reportProtectedObservation(observation: ProtectedObservation): void {
    if (!this.activeCommandSettlement) return
    const trace = this.rehearsalTrace
    if (trace?.acceptDraw) {
      if (!trace.acceptDraw(observation)) trace.failed = true
      trace.acceptDraw = undefined
    } else if (trace && (observation.kind === 'random' || !observation.knownToPlayerIds?.includes(trace.actorId))) {
      trace.failed = true
    }
    this.bufferProtectedObservation(observation)
  }

  private bufferProtectedObservation(observation: ProtectedObservation): void {
    if (!this.activeCommandSettlement) return
    this.activeCommandSettlement.protectedObservations.push(structuredClone(observation))
    this.openProvisionalScopesForRisk()
  }

  private checkpointRestoresProtectedChoice(
    settlement: ActiveCommandSettlement,
    frameId: string,
  ): boolean {
    if (
      settlement.command.type !== 'choice' ||
      settlement.checkpoint.state.pendingUndoBoundary !== true
    ) return false
    const frame = settlement.checkpoint.engineStackCursor.frames.find(
      (candidate) => candidate.frameId === frameId,
    )
    return frame?.engineSnapshot.pendingData.some(
      ({ pending }) => pending.request.kind === 'choice',
    ) === true
  }

  private markProvisionalHostBlocked(frame: EngineFrame, nodeId: string): boolean {
    const scope = this.provisionalContinuationScopes.find((entry) =>
      entry.frameId === frame.frameId && entry.hostNodeId === nodeId,
    )
    if (!scope || !this.activeCommandSettlement) return false
    this.activeCommandSettlement.abortScopeId = scope.id
    return true
  }

  private blockFailedMandatoryAction(): boolean {
    const frame = this.engineStack.current()
    const host = frame?.engine.peekPendingHost()
    if (!frame || !host?.mandatory) return false
    if (this.markProvisionalHostBlocked(frame, host.id)) return true
    const actionId = frame.engine.peekPendingEnvelope()?.pendingActionId ?? frame.spaceId
    frame.engine.setEngineBlockedPending(host.id, actionId)
    const player = this.state.players[this.effectiveOwnerIndexForFrame(frame, host.id)]!
    const space = this.getSpaceById(frame.spaceId) ?? this.createSyntheticSpace(frame.spaceId)
    frame.engine.flushEventTransaction({ actionHooks: this.actionHooks, state: this.state, player, space })
    this.flushEngineLog()
    return true
  }

  private openPostHostFallbackScope(settlement: ActiveCommandSettlement): void {
    const frame = this.engineStack.current()
    const cursor = this.engineStack.peekPendingCursor()
    const view = this.engineStack.peekPendingView()
    if (
      !frame?.frameId ||
      !cursor ||
      view?.request.kind !== 'engine-blocked' ||
      !this.checkpointRestoresProtectedChoice(settlement, frame.frameId) ||
      this.provisionalContinuationScopes.some((scope) =>
        scope.frameId === frame.frameId && scope.hostNodeId === cursor.hostNodeId)
    ) return
    this.provisionalContinuationScopes.push({
      id: `provisional-scope-${this.nextProvisionalScopeId++}`,
      frameId: frame.frameId,
      hostNodeId: cursor.hostNodeId,
      checkpoint: settlement.checkpoint,
      rollbackCommand: settlement.command,
      rollbackInteractionKey: settlement.interactionKey,
      failedCommandsAtCheckpoint: settlement.failedCommandSnapshot.map((entry) => ({ ...entry })),
      guarded: false,
      fallbackCommand: 'undoAction',
    })
    settlement.provisional = true
  }

  private activeUndoActionFallbackScope(): ProvisionalContinuationScope | undefined {
    const frame = this.engineStack.current()
    const cursor = this.engineStack.peekPendingCursor()
    const view = this.engineStack.peekPendingView()
    if (!frame?.frameId || !cursor || view?.request.kind !== 'engine-blocked') return undefined
    return this.provisionalContinuationScopes.find((scope) =>
      scope.frameId === frame.frameId &&
      scope.hostNodeId === cursor.hostNodeId &&
      scope.fallbackCommand === 'undoAction',
    )
  }

  private checkpointRestoresOptionalChoice(scope: ProvisionalContinuationScope): boolean {
    const frame = scope.checkpoint.engineStackCursor.frames.find(
      (candidate) => candidate.frameId === scope.frameId,
    )
    return frame?.engineSnapshot.pendingData.some(({ nodeId, pending }) => {
      const node = frame.engineSnapshot.treeCursor.find((candidate) => candidate.id === nodeId)
      return node?.data.optional === true &&
        node.data.optionalActive === false &&
        pending.request.kind === 'choice' &&
        pending.request.options.some((option) => option.value === '__skip__')
    }) === true
  }

  private declineExhaustedOptionalFlow(
    scope: ProvisionalContinuationScope,
  ): SessionResponse | null {
    const interaction = this.buildInteraction()
    if (
      interaction.stateId !== 'wait' ||
      interaction.request.kind !== 'farm-select' ||
      interaction.request.farm.farmType !== 'room' ||
      interaction.request.farm.selectableTiles.length > 0 ||
      !this.checkpointRestoresOptionalChoice(scope)
    ) return null

    const rollback = this.abortProvisionalScope(scope)
    if (
      rollback.interaction.stateId !== 'wait' ||
      rollback.interaction.request.kind !== 'choice' ||
      !rollback.interaction.request.options.some((option) => option.value === '__skip__')
    ) return rollback

    const settlement = this.createActiveCommandSettlement(normalizedCommand(
      'choice',
      rollback.interaction.playerIndex,
      { value: '__skip__', payload: undefined },
    ))
    const activeSettlement = this.activeCommandSettlement
    this.activeCommandSettlement = settlement
    try {
      const declined = this.resolveEngineChoice(
        rollback.interaction.playerIndex,
        '__skip__',
        false,
      )
      const publicEventCancellations = [
        ...(rollback.publicEventCancellations ?? []),
        ...(declined.publicEventCancellations ?? []),
      ]
      const settled = this.settleAuthoritativeCommand({
        ...declined,
        durableTransition: true,
        ...(publicEventCancellations.length > 0 ? { publicEventCancellations } : {}),
      }, settlement)
      const cancellations = [
        ...publicEventCancellations,
        ...(settled.publicEventCancellations ?? []),
      ].filter((entry, index, entries) =>
        entries.findIndex((candidate) => canonicalJson(candidate) === canonicalJson(entry)) === index)
      return {
        ...settled,
        durableTransition: true,
        ...(cancellations.length > 0 ? { publicEventCancellations: cancellations } : {}),
      }
    } finally {
      this.activeCommandSettlement = activeSettlement
    }
  }

  private rejectCurrentCommand(
    settlement: ActiveCommandSettlement,
    failedScope?: ProvisionalContinuationScope,
  ): SessionResponse {
    this.restoreCommandCheckpoint(settlement.checkpoint)
    this.provisionalContinuationScopes = settlement.scopeSnapshot
    this.failedAuthoritativeCommands = [...settlement.failedCommandSnapshot]
    if (failedScope) {
      this.rememberFailedAuthoritativeCommand(settlement.command, settlement.interactionKey)
      const declined = this.declineExhaustedOptionalFlow(failedScope)
      if (declined) return declined
    }
    const reason = settlement.protectedObservations.length > 0 ? 'protectedObservationRejected' : 'commandRejected'
    appendImmediateEvents(this.state, [{ type: 'continuation.restored', reason }])
    this.rememberFailedAuthoritativeCommand(settlement.command, settlement.interactionKey)
    if (this.rehearsalTrace) this.rehearsalTrace.failed = true
    else {
      this.resetOutcomeRehearsal()
      if (reason === 'protectedObservationRejected') this.offerOutcomeRehearsal(settlement)
    }
    return {
      ...this.respond(false, reason),
      durableTransition: true,
    }
  }

  getOutcomeRehearsalOffer(playerIndex: number) {
    return this.outcomeRehearsal.getOffer(playerIndex)
  }

  startOutcomeRehearsal(playerIndex: number, offerId: string) {
    return this.withCtx(() => this.outcomeRehearsal.start(playerIndex, offerId))
  }

  applyOutcomeRehearsalCommand(playerIndex: number, command: OutcomeRehearsalCommand) {
    return this.withCtx(() => this.outcomeRehearsal.apply(playerIndex, command))
  }

  resetOutcomeRehearsal(playerIndex?: number): void {
    this.outcomeRehearsal.clear(playerIndex)
  }

  private rehearsalRequiredActionNameKey(
    first: ProtectedObservation,
    actorId: string,
    checkpoint: ActiveCommandSettlement['checkpoint'],
  ): string | undefined {
    // Inspect the restored command entry using only the first observation. The rejected draw
    // may have changed both the remaining actions and the observations buffered after it.
    const probes = this.mandatoryContinuationProbes([first])
    const [probe] = probes
    if (probes.length !== 1 || !probe || probe.ownerPlayerId !== actorId) return
    const frame = checkpoint.engineStackCursor.frames.find(entry => entry.frameId === probe.frameId)
    const node = frame?.engineSnapshot.treeCursor.find(entry => entry.id === probe.nodeId)
    if (node?.type !== 'action' || node.data.resolvedReplacement) return
    const action = this.registry.get(probe.actionId)
    const flow = action?.flow
    if (!flow) return action?.nameKey
    const required = flow.type === 'seq' ? flow.children.filter(child => !child.optional) : [flow]
    const [leaf] = required
    if (required.length === 1 && leaf?.type === 'leaf' && !leaf.optional) {
      return this.registry.get(leaf.actionId)?.nameKey
    }
  }

  private offerOutcomeRehearsal(settlement: ActiveCommandSettlement): void {
    const source = settlement.rehearsalSource
    // Later observations may depend on the secret first roll.
    const first = settlement.protectedObservations[0]
    const actorId = source && this.state.players[source.playerIndex]?.id
    if (!source || !actorId || !first?.knownCandidateRandom || first.kind !== 'random' ||
        first.recipientPlayerIds[0] !== actorId) return
    const rejected = {
      playerIndex: source.playerIndex, observation: first, pick: first.knownCandidateRandom,
      commandKey: settlement.command.key, replay: source.captureReplay(),
    }
    const { state: _entryState, ...runtime } = settlement.checkpoint
    // Rejection restored the command-entry state and appended one public event.
    // Keep that published history as the prefix of every recoverable branch.
    const entry = { state: this.state, sessionCursor: {
      ...runtime, provisionalContinuationScopes: settlement.scopeSnapshot,
      failedAuthoritativeCommands: settlement.failedCommandSnapshot,
      nextProvisionalScopeId: settlement.nextScopeIdAtEntry,
    } }
    const ruleKey = ruleStateKey(this.state)
    const pendingKey = settlement.interactionKey
    const firstRehearsalEvent = this.state.events.length
    this.outcomeRehearsal.offer({
      playerIndex: source.playerIndex,
      candidates: rejected.pick.candidates,
      requiredActionNameKey: this.rehearsalRequiredActionNameKey(first, actorId, settlement.checkpoint),
      valid: () => this.currentInteractionKey() === pendingKey && ruleStateKey(this.state) === ruleKey,
      start: candidate => {
        const fork = new GameCore({ stateOrSeed: entry, forkRulesFrom: this })
        const actor = fork.state.players[rejected.playerIndex]!
        let initial: RehearsalBoundary
        try {
          initial = fork.replayRehearsalEntry(rejected, candidate)
        } catch (error) {
          fork.dispose()
          throw error
        }
        const restoreAfterDraw = this.rehearsalRecovery(fork, initial.response)
        return {
          initial, restoreAfterDraw,
          apply: step => fork.runRehearsalStep(rejected, step),
          view: response => {
            const payload = buildSyncPayload(fork, response, [actor.id])
            const occurrences = new Set(response.state.events.slice(firstRehearsalEvent).map(event => event.occurrenceId))
            const log = payload.state.log.filter(row => row.sourceEvent && occurrences.has(row.sourceEvent.occurrenceId))
            return { ...payload, state: { ...payload.state, log } }
          },
          dispose: () => fork.dispose(),
        }
      },
      finish: pathFor => this.completeOutcomeRehearsal(rejected, pathFor),
    })
  }

  private rehearsalRecovery(fork: GameCore, response: SessionResponse) {
    const point = fork.createCommandCheckpoint()
    const scopes = fork.provisionalContinuationScopes.map(scope => ({ ...scope }))
    const failures = [...fork.failedAuthoritativeCommands]
    const nextScopeId = fork.nextProvisionalScopeId
    const privateEvents = response.privateEvents
    return (rngTick: number) => {
      this.restoreCommandCheckpoint(point)
      this.provisionalContinuationScopes = scopes
      this.failedAuthoritativeCommands = failures
      this.nextProvisionalScopeId = nextScopeId
      this.state.rngTick = rngTick
      this.sealRehearsedDraw()
      return this.respond(true, undefined, privateEvents)
    }
  }

  private rehearsalBoundary(
    { playerIndex, observation }: RejectedCardPick, run: () => SessionResponse,
    acceptDraw?: (first: ProtectedObservation) => boolean,
  ): RehearsalBoundary {
    const trace = { actorId: this.state.players[playerIndex]!.id, failed: false, observation, acceptDraw }
    this.rehearsalTrace = trace
    try {
      const response = run()
      const interaction = response.interaction
      if (trace.failed || (interaction.stateId === 'wait' && interaction.request.kind === 'engine-blocked')) {
        return { status: 'failed', response }
      }
      if (this.provisionalContinuationScopes.every(scope => scope.guarded)) return { status: 'passed', response }
      const failed = interaction.stateId !== 'wait' || interaction.playerIndex !== playerIndex ||
        interaction.request.kind === 'confirm-player-switch' ||
        interaction.request.kind === 'confirm-next-player'
      return { status: failed ? 'failed' : 'active', response }
    } finally {
      this.rehearsalTrace = undefined
    }
  }

  private runRehearsalStep(rejected: RejectedCardPick, step: RehearsalStep): RehearsalBoundary {
    const actor = rejected.playerIndex
    return this.rehearsalBoundary(rejected, () => {
      switch (step.type) {
        case 'choice': return this.resolveChoice(actor, step.value, step.payload)
        case 'anytime': return this.takeAnytimeAction(actor, step.actionId)
        case 'commitSelection': return this.commitSelectionChoice(actor, step.payload)
      }
    })
  }

  private replayRehearsalEntry(rejected: RejectedCardPick, candidate: string): RehearsalBoundary {
    let consumed = false
    const boundary = this.rehearsalBoundary(rejected, () =>
      withRehearsedCardPick(this.state, this.state.players[rejected.playerIndex]!.id, rejected.pick, candidate, () => {
        consumed = true
        this.state.rngTick = (this.state.rngTick ?? 0) + 1
        this.bufferProtectedObservation(rejected.observation)
      }, () => rejected.replay(this)))
    return consumed && boundary.response.ok ? boundary : { status: 'failed', response: boundary.response }
  }

  /** Neither user undo nor a later mandatory-scope abort may restore an unseen roll. */
  private sealRehearsedDraw(): void {
    this.history = []
    this.actionStartIndex = null
    this.state.pendingUndoBoundary = true
    const checkpoint = this.createCommandCheckpoint()
    this.provisionalContinuationScopes = this.provisionalContinuationScopes.map(scope => ({
      ...scope, checkpoint, failedCommandsAtCheckpoint: [...this.failedAuthoritativeCommands],
    }))
  }

  private completeOutcomeRehearsal(
    rejected: RejectedCardPick, pathFor: (pick: string) => RehearsalPath | undefined,
  ): SessionResponse {
    const { playerIndex, pick } = rejected
    const seed = { gameSeed: this.state.gameSeed, rngTick: this.state.rngTick }
    let actual: string | undefined
    let path: RehearsalPath | undefined
    // Only the proven submission may retry this particular failed command.
    const pendingKey = this.currentInteractionKey()
    this.failedAuthoritativeCommands = this.failedAuthoritativeCommands.filter(entry =>
      entry.commandKey !== rejected.commandKey || entry.interactionKey !== pendingKey)
    const events: PrivateGameEvent[] = []
    const cancellations: PublicEventCancellation[] = []
    const warn = () => this.cardWarnings.push(`Outcome Rehearsal path diverged for ${pick.cardId} (${actual})`)
    const checked = (run: () => RehearsalBoundary, expected: () => string | undefined): boolean => {
      const point = this.createActiveCommandSettlement(normalizedCommand('outcomeRehearsal', playerIndex, {}))
      try {
        const boundary = run()
        if (boundary.response.ok && boundary.status !== 'failed' && rehearsalBoundaryKey(boundary) === expected()) {
          events.push(...boundary.response.privateEvents ?? [])
          cancellations.push(...boundary.response.publicEventCancellations ?? [])
          return true
        }
      } catch {
        // A changed card implementation can also throw while replaying an accepted choice.
      }
      this.restoreCommandCheckpoint(point.checkpoint)
      this.provisionalContinuationScopes = point.scopeSnapshot
      this.failedAuthoritativeCommands = point.failedCommandSnapshot
      this.nextProvisionalScopeId = point.nextScopeIdAtEntry
      return false
    }
    // Let the real command pay its costs and draw at the normal rule site.
    // If that command itself diverges, the witnessed post-draw interaction
    // preserves its accepted prefix, the original published history and pick.
    const runEntry = () => this.rehearsalBoundary(rejected, () => rejected.replay(this), first => {
      if (canonicalJson(first) !== canonicalJson(rejected.observation) ||
          this.state.rngTick !== (seed.rngTick ?? 0) + 1) return false
      actual = readCachedCardPick<string>(this.state.players[playerIndex]!, pick)
      path = actual === undefined ? undefined : pathFor(actual)
      return path !== undefined
    })
    const entryMatched = checked(runEntry, () => path?.initial)
    if (!entryMatched || !path) {
      // Even a failure before reaching the roll site must honor the certified draw.
      actual ??= drawCardPick(seed, pick.candidates).pick
      const fallback = pathFor(actual)
      if (!fallback) throw new Error('Missing witnessed candidate')
      const response = fallback.restoreAfterDraw((seed.rngTick ?? 0) + 1)
      warn()
      return { ...response, durableTransition: true }
    }
    this.sealRehearsedDraw()
    for (const step of path.steps) {
      if (!checked(() => this.runRehearsalStep(rejected, step.command), () => step.after)) {
        warn()
        break
      }
    }
    return {
      ...this.respond(true, undefined, events, cancellations.length ? { publicEventCancellations: cancellations } : {}),
      durableTransition: true,
    }
  }

  private abortProvisionalScope(scope: ProvisionalContinuationScope): SessionResponse {
    if (this.rehearsalTrace) this.rehearsalTrace.failed = true
    const beforeEvents = [...this.state.events]
    const beforeArchive = this.capturePublicEventArchive()
    const removed = new Set([scope.id])
    let changed = true
    while (changed) {
      changed = false
      for (const candidate of this.provisionalContinuationScopes) {
        if (candidate.parentScopeId && removed.has(candidate.parentScopeId) && !removed.has(candidate.id)) {
          removed.add(candidate.id)
          changed = true
        }
      }
    }
    const retained = this.provisionalContinuationScopes.filter((candidate) => !removed.has(candidate.id))
    this.restoreCommandCheckpoint(scope.checkpoint)
    const restoredProbes = new Map(this.mandatoryContinuationProbes().map((probe) => [
      `${probe.frameId}:${probe.nodeId}`,
      probe,
    ]))
    this.provisionalContinuationScopes = retained.flatMap((candidate) => {
      const probe = restoredProbes.get(`${candidate.frameId}:${candidate.hostNodeId}`)
      return probe ? [{ ...candidate, guarded: probe.strictDoable }] : []
    })
    this.failedAuthoritativeCommands = scope.failedCommandsAtCheckpoint.map((entry) => ({ ...entry }))
    const cancellationPlan = this.preparePublicEventCancellation(
      'provisionalContinuationRollback',
      beforeEvents,
      this.state.events,
      beforeArchive,
    )
    this.restorePublicEventArchive(cancellationPlan.archiveAfterAppend ?? beforeArchive)
    appendImmediateEvents(this.state, [{ type: 'continuation.restored', reason: 'scopeRollback' }])
    this.rememberFailedAuthoritativeCommand(scope.rollbackCommand, scope.rollbackInteractionKey)
    return this.respond(true, undefined, undefined, cancellationPlan.publicEventCancellations
      ? { publicEventCancellations: cancellationPlan.publicEventCancellations }
      : {})
  }

  private settleAuthoritativeCommand(
    response: SessionResponse,
    settlement: ActiveCommandSettlement,
  ): SessionResponse {
    if (settlement.rejectedInput !== undefined) {
      this.restoreCommandCheckpoint(settlement.checkpoint)
      this.provisionalContinuationScopes = settlement.scopeSnapshot
      this.failedAuthoritativeCommands = settlement.failedCommandSnapshot
      return this.respond(false, settlement.rejectedInput)
    }
    if (!resourceCommitmentsSatisfied(this.state)) {
      this.restoreCommandCheckpoint(settlement.checkpoint)
      this.provisionalContinuationScopes = settlement.scopeSnapshot
      this.failedAuthoritativeCommands = settlement.failedCommandSnapshot
      return this.respond(false, 'command would break a resource commitment')
    }
    if (settlement.protectedObservations.length > 0 || this.rehearsalTrace) this.openProvisionalScopesForRisk()
    if (settlement.abortScopeId) {
      const scope = this.provisionalContinuationScopes.find((entry) => entry.id === settlement.abortScopeId)
      if (scope) {
        return scope.guarded
          ? this.rejectCurrentCommand(settlement, scope)
          : this.abortProvisionalScope(scope)
      }
    }
    const probes = new Map((this.provisionalContinuationScopes.length > 0 ? this.mandatoryContinuationProbes() : []).map((probe) => [
      `${probe.frameId}:${probe.nodeId}`,
      probe,
    ]))
    const completedScopeIds = new Set<string>()
    for (const scope of this.provisionalContinuationScopes) {
      const probe = probes.get(`${scope.frameId}:${scope.hostNodeId}`)
      if (!probe) {
        completedScopeIds.add(scope.id)
        continue
      }
      if (probe.strictDoable) {
        scope.guarded = true
      } else if (scope.guarded) {
        return this.rejectCurrentCommand(settlement, scope)
      }
    }
    if (
      settlement.protectedObservations.length > 0 && (!this.rehearsalTrace || this.rehearsalTrace.failed) &&
      this.provisionalContinuationScopes.some(
        (scope) => !completedScopeIds.has(scope.id) && !scope.guarded,
      )
    ) {
      return this.rejectCurrentCommand(settlement)
    }
    if (completedScopeIds.size > 0) {
      this.provisionalContinuationScopes = this.provisionalContinuationScopes
        .filter((scope) => !completedScopeIds.has(scope.id))
        .map((scope) => scope.parentScopeId && completedScopeIds.has(scope.parentScopeId)
          ? { ...scope, parentScopeId: undefined }
          : scope)
    }
    this.openPostHostFallbackScope(settlement)
    this.refreshFailedAuthoritativeCommands()
    if (!settlement.provisional) return response
    return {
      ...this.respond(
        response.ok,
        response.error,
        response.privateEvents,
        response.publicEventCancellations
          ? { publicEventCancellations: response.publicEventCancellations }
          : {},
      ),
      durableTransition: response.ok || response.durableTransition === true,
    }
  }

  /** Dispose of session resources. Call when replacing or removing a session. */
  dispose(): void {
    this.resetOutcomeRehearsal()
    this.actionHooks.clear()
    this.sessionCardContext?.dispose()
    this.sessionCardContext = null
  }

  /**
   * Export custom card definitions for the frontend.
   * Returns an array of { cardType, cardJson } for each custom card in this session.
   * Frontend uses this to register custom cards into its card registry so they
   * render identically to built-in cards.
   */
  getCustomCardDefs(): import('../contract/protocol/game.ts').CustomCardDef[] {
    return setupPhase.getCustomCardDefs(this.sessionCardContext)
  }

  /** Update a player's display name in the game state (called after WS join). */
  updatePlayerName(playerIndex: number, name: string): void {
    setupPhase.updatePlayerName(this.state.players[playerIndex], name)
  }

  private engineDeps() {
    this.syncDynamicActionSpaces()
    return {
      registry: this.registry,
      hooks: this.hookDispatcher,
      log: this.engineLog,
    }
  }

  private createFlowEngine(
    flow: ActionFlow,
    ownerPlayerIndex = this.activePlayerIndex ?? this.state.currentPlayerIndex,
  ): Engine {
    const ownerPlayerId = this.state.players[ownerPlayerIndex]?.id
    return Engine.fromFlow(flow, this.engineDeps(), ownerPlayerId)
  }

  private startReorganizeSubFlow(
    playerIndex: number,
    trigger: import('../actions/effects/reorganize').ReorganizeTrigger,
    resumeExtra: {
      originPlayerIndex?: number | null
      triggerActionId?: string | null
      harvestBreedPlacementMinimums?: unknown
      animalAcquisition?: boolean
      /** The leaf only performs the interaction of a host `reorganize` node. */
      hostOwnedListenerPhases?: boolean
    } = {},
  ): void {
    const visibleFrame = this.engineStack.current()
    const visiblePlayerIndex = visibleFrame
      ? this.visiblePlayerIndexForFrame(visibleFrame)
      : this.state.currentPlayerIndex
    // A stage frame decides from its Handoff Source; housing animals is a
    // direct handoff behind an undo boundary, never a confirmation.
    const foreignResponse = visibleFrame?.reason === 'stage-hook'
      ? this.stageHandoff(visibleFrame, playerIndex) !== null
      : visiblePlayerIndex !== playerIndex
    if (foreignResponse) {
      this.openProvisionalScopesForRisk()
      this.appendHistoryWithUndoBoundary()
    }
    const player = this.state.players[playerIndex]
    if (!player) return
    const trackedAcquisition = visibleFrame && this.takeAnimalAcquisition(visibleFrame, player.id)
    const flow: ActionFlow = {
      type: 'leaf',
      actionId: 'reorganize',
      actionContext: {
        trigger,
        harvestBreedPlacementMinimums: resumeExtra.harvestBreedPlacementMinimums,
        ...(resumeExtra.animalAcquisition || trackedAcquisition ? { animalAcquisition: true } : {}),
        ...(resumeExtra.hostOwnedListenerPhases ? { [HOST_OWNED_LISTENER_PHASES_KEY]: true } : {}),
      },
    }
    this.engineStack.push({
      engine: this.createFlowEngine(flow, playerIndex),
      source: { kind: 'flow', flow },
      ownerPlayerIndex: playerIndex,
      spaceId: subflowSpaceId('reorganize'),
      stageResume: {
        hook: 'onReorganizeComplete',
        playerIndex,
        extra: {
          trigger,
          originPlayerIndex: resumeExtra.originPlayerIndex ?? null,
          triggerActionId: resumeExtra.triggerActionId ?? null,
        },
      },
      deferredPlayerSwitch: null,
      undoBoundaryOnResolve: foreignResponse,
      reason: 'reorganize',
    })
    this.runEngineSteps()
  }

  private startTopLevelFlow(playerIndex: number, flow: ActionFlow): void {
    this.engineStack.push({
      engine: this.createFlowEngine(flow, playerIndex),
      source: { kind: 'flow', flow },
      ownerPlayerIndex: playerIndex,
      spaceId: '__subflow:top-level',
      stageResume: null,
      deferredPlayerSwitch: null,
      reason: 'top-level',
    })
    this.runEngineSteps()
  }

  /**
   * Synthetic frame factory used by the start*-confirm/start*-feed triggers.
   * Pushes an `__interaction_only__` leaf flow frame whose root engine node
   * already owns the pending envelope.
   */
  private pushPendingFrame(
    envelope: PendingEnvelope,
    ownerPlayerIndex: number,
    reason: SubFlowReason,
  ): void {
    const flow: ActionFlow = { type: 'leaf', actionId: INTERACTION_ONLY_ACTION_ID }
    const owner = this.state.players[ownerPlayerIndex]
    const engine = Engine.fromPendingEnvelope(envelope, this.engineDeps(), owner?.id)
    this.engineStack.push({
      engine,
      source: { kind: 'flow', flow },
      ownerPlayerIndex,
      spaceId: subflowSpaceId(reason),
      stageResume: null,
      deferredPlayerSwitch: null,
      reason,
    })
  }

  private nextSyntheticNodeId(prefix: string): string {
    return `${prefix}-${this.nextActionToken++}`
  }

  /** S2 Task 10: thin delegator retained because internal handlers still call it. */
  private startConfirmPlayerSwitch(fromPlayerIndex: number, toPlayerIndex: number): void {
    this.openProvisionalScopesForRisk()
    roundPhase.startConfirmPlayerSwitch(this, fromPlayerIndex, toPlayerIndex)
  }
  private startFeedSubFlow(
    playerIndex: number,
    remaining: number,
    foodUsed: number,
    feedQueue?: FeedQueueEntry[],
  ): void {
    const player = this.state.players[playerIndex]
    roundPhase.startFeedSubFlow(
      this,
      playerIndex,
      remaining,
      foodUsed,
      feedQueue,
      player ? this.getHarvestExchangeLimits(player) : undefined,
      player ? getFeedExchangeCatalog(player, this.state, this.actionHooks).map(({ trade: _trade, window: _window, ...entry }) => entry) : undefined,
    )
  }
  private startPostReapAnytimeSubFlow(playerIndex: number): void {
    const options = [{ value: '__skip__', labelKey: 'ui.interactionOptionalSkip' }]
    this.pushPendingFrame({
      hostNodeId: this.nextSyntheticNodeId('interaction:post-reap-anytime'),
      request: { kind: 'choice', options },
      choices: options,
      promptKey: 'ui.interactionOptionalAction',
      ownerNodeId: null,
      syntheticKind: 'post-reap-anytime',
    }, playerIndex, 'post-reap-anytime')
  }
  private startHeatingSubFlow(
    playerIndex: number,
    required: number,
    feedQueue?: FeedQueueEntry[],
  ): void {
    roundPhase.startHeatingSubFlow(this, playerIndex, required, feedQueue)
  }

  private createEngine(
    actionId: string,
    ownerPlayerIndex = this.state.currentPlayerIndex,
  ): Engine {
    return Engine.fromAction(actionId, { ...this.engineDeps(), requireRootCompletion: true }, this.state.players[ownerPlayerIndex]?.id)
  }

  private createEngineFromSource(
    source: EngineSource,
    ownerPlayerIndex = this.state.currentPlayerIndex,
  ): Engine {
    return source.kind === 'action'
      ? this.createEngine(source.actionId, ownerPlayerIndex)
      : this.createFlowEngine(source.flow, ownerPlayerIndex)
  }

  private clonePlayer(p: PlayerState): PlayerState {
    try { return structuredClone(p) } catch { return JSON.parse(JSON.stringify(p)) as PlayerState }
  }

  private getAnimalCount(p: PlayerState) {
    return animalKeysForState(this.state).reduce((sum, key) => sum + (p.resources[key] ?? 0), 0)
  }

  private getAssignedAnimalCountForPending(p: PlayerState) {
    if (!this.state.players.includes(p)) return 0
    // Capacity or a zone's species permission may shrink while stored assignment
    // data still holds the displaced animals. Count only what each zone may
    // legally keep, keep inventory intact and request reorganization.
    const placed = getPlacedAnimalsByType(p, this.state)
    return animalKeysForState(this.state).reduce((sum, key) => sum + (placed[key] ?? 0), 0)
  }

  private hasPendingAnimals(p: PlayerState) {
    return this.getAnimalCount(p) > this.getAssignedAnimalCountForPending(p)
  }

  private trackAnimalAcquisitions<T>(frame: EngineFrame | undefined, run: () => T) {
    const animals = animalKeysForState(this.state)
    const before = this.state.players.map(player => animals.map(animal => player.resources[animal] ?? 0))
    const result = run()
    if (frame) {
      const pending = new Set(frame.animalAcquisitions)
      for (const [index, player] of this.state.players.entries()) {
        const previous = before[index]
        if (!previous) continue
        const acquired = animals.some((animal, offset) => (player.resources[animal] ?? 0) > (previous[offset] ?? 0))
        if (acquired || pending.has(player.id)) {
          if (this.hasPendingAnimals(player)) pending.add(player.id)
          else pending.delete(player.id)
        }
      }
      frame.animalAcquisitions = pending.size > 0 ? [...pending] : undefined
    }
    return result
  }

  private takeAnimalAcquisition(frame: EngineFrame, playerId: string): boolean {
    if (!frame.animalAcquisitions?.includes(playerId)) return false
    frame.animalAcquisitions = frame.animalAcquisitions.filter(id => id !== playerId)
    return true
  }

  private getHarvestPlayerIndices() {
    return harvestPhase.getHarvestPlayerIndices(this.state)
  }

  /**
   * True when the player has a card that flagged them to skip the field +
   * breeding phase of the current harvest. Cards register the skip by writing
   * `cardStates[CARD_ID].extraData.passFieldAndBreedRound = state.round` (e.g.
   * E58 LunchtimeBeer's onStartHarvest opt-in). The flag naturally expires
   * next round — we compare against the current round on every check.
   */
  private hasPassFieldAndBreed(player: PlayerState): boolean {
    return fieldAndBreedSkipSources(this.state, player).length > 0
  }

  private hasPositiveResources(resources: Partial<Resource>) {
    return resourceKeyList.some((key) => (resources[key] ?? 0) > 0)
  }

  private logHarvestResourceEntry(key: string, player: PlayerState, resources: Partial<Resource>) {
    if (!this.hasPositiveResources(resources)) return
    if (key === 'log.harvestFeedDetail') {
      appendImmediateEvents(this.state, [{
        type: 'resource.paid',
        resources,
        paymentFor: 'feeding',
        paymentSources: [{ from: { kind: 'player', playerId: player.id }, resources }],
      }], {
        actorPlayerId: player.id,
        sourceActionId: 'harvest-feeding',
      })
    }
  }

  private hasAnyHarvestExchange(player: PlayerState) {
    const harvestExchange = getExchangesInWindow(player, 'harvest', this.state, this.actionHooks).some((trade) => {
      const sourceId = trade.sourceId ?? trade.source
      return !!sourceId
        && getRemainingHarvestExchangeUses(player, sourceId, trade.max, this.state.round) > 0
        && (player.improvements.includes(sourceId)
          || player.minorPlayed.includes(sourceId)
          || player.occupationPlayed.includes(sourceId))
    })
    return harvestExchange || getExchangesInWindow(player, 'anytime', this.state, this.actionHooks).some((trade) =>
      (trade.sourceId ?? trade.source) !== BASIC_CONVERSION_SOURCE_ID && canAffordTrade(player, trade, 1, this.state),
    )
  }

  private getHarvestExchangeLimits(player: PlayerState): Record<string, number> {
    const limits: Record<string, number> = {}
    for (const trade of getExchangesInWindow(player, 'harvest', this.state, this.actionHooks)) {
      const sourceId = trade.sourceId ?? trade.source
      if (!sourceId || (trade.max === undefined && !trade.fromFarmyard)) continue
      const remaining = getRemainingHarvestExchangeUses(player, sourceId, trade.max, this.state.round)
      const available = trade.fromFarmyard ? Math.min(remaining, getMaxTradeTimes(player, trade, this.state)) : remaining
      limits[sourceId] = Math.max(limits[sourceId] ?? 0, available)
    }
    return limits
  }

  private countReapedHarvestGood(player: PlayerState, resource: ResourceKey): number {
    if (resource !== 'grain' && resource !== 'vegetable') return 0
    return player.fields.filter((field) =>
      field.stacks.some((stack) => stack.kind === resource && stack.remaining > 0),
    ).length
  }

  private buildHarvestPrepFlow(player: PlayerState): ActionFlow | undefined {
    const beforeReapDemand = new Map<ResourceKey, number>()
    const afterReapDemand = new Map<ResourceKey, number>()
    const cardIds = [
      ...player.improvements,
      ...player.minorPlayed,
      ...player.occupationPlayed,
    ]
    const effects = cardIds.map((cardId) => getCardEffect(cardId))
    const maySkipFieldPhase = effects.some((effect) => effect?.maySkipHarvestFieldPhase)
      && !playerHasCardCapability(player, 'forbidsHarvestFieldPhaseSkip')
    for (const effect of effects) {
      for (const resource of effect?.preHarvestGoodsWantedBeforeReap ?? []) {
        beforeReapDemand.set(resource, (beforeReapDemand.get(resource) ?? 0) + 1)
      }
      for (const resource of effect?.preHarvestGoodsWanted ?? []) {
        afterReapDemand.set(resource, (afterReapDemand.get(resource) ?? 0) + 1)
      }
    }
    const wanted = new Set([...beforeReapDemand.keys(), ...afterReapDemand.keys()].filter((resource) => {
      const current = player.resources[resource] ?? 0
      const beforeReap = beforeReapDemand.get(resource) ?? 0
      const afterReap = afterReapDemand.get(resource) ?? 0
      const reaped = maySkipFieldPhase ? 0 : this.countReapedHarvestGood(player, resource)
      return current < beforeReap || current + reaped < beforeReap + afterReap
    }))
    if (wanted.size === 0) return

    const sourceIds: string[] = []
    const maxTradeTimesBySourceId: Record<string, number> = {}
    for (const trade of getExchangesInWindow(player, 'harvest', this.state, this.actionHooks)) {
      const sourceId = trade.sourceId ?? trade.source
      if (!sourceId || !canAffordTrade(player, trade, 1, this.state)) continue
      if (!Object.entries(trade.to).some(([resource, amount]) =>
        (amount ?? 0) > 0 && wanted.has(resource as ResourceKey),
      )) continue
      const remaining = getRemainingHarvestExchangeUses(player, sourceId, trade.max, this.state.round)
      if (remaining <= 0) continue
      if (!sourceIds.includes(sourceId)) sourceIds.push(sourceId)
      if (Number.isFinite(remaining)) {
        maxTradeTimesBySourceId[sourceId] = Math.max(
          maxTradeTimesBySourceId[sourceId] ?? 0,
          remaining,
        )
      }
    }
    if (sourceIds.length === 0) return

    return {
      type: 'leaf',
      actionId: 'exchange',
      actionContext: {
        tradeIds: sourceIds,
        maxTradeTimesBySourceId,
        harvestExchangeRound: this.state.round,
      },
    }
  }

  private findNextHarvestReorgPlayer(afterPlayerIndex: number) {
    const order = this.getHarvestPlayerIndices()
    const currentOrderIndex = order.indexOf(afterPlayerIndex)
    if (currentOrderIndex === -1) return -1
    for (let offset = 1; offset < order.length; offset += 1) {
      const nextIndex = order[(currentOrderIndex + offset) % order.length]
      const player = nextIndex === undefined ? null : this.state.players[nextIndex]
      if (player && this.hasPendingAnimals(player)) {
        return nextIndex
      }
    }
    return -1
  }

  private createSyntheticSpace(id: string): ActionSpace {
    return {
      id,
      nameKey: 'ui.interactionOptionalAction',
      descriptionKey: 'ui.interactionOptionalAction',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'ok' }),
      resources: { ...emptyResources },
      takenBy: [],
    }
  }

  private getSpaceById(spaceId: string | null): ActionSpace | null {
    if (!spaceId) return null
    return findActionSpaceById(this.state, spaceId)
      ?? (isMoorSpecialActionId(spaceId) ? createMoorSpecialActionSpace(spaceId) : null)
      ?? (spaceId.startsWith(SUBFLOW_SPACE_PREFIX) || spaceId.startsWith('__stage:')
        ? this.createSyntheticSpace(spaceId)
        : null)
  }

  private getActiveInteractionContext() {
    const playerIndex = this.readAnytimePlayerIndex()
    const spaceId = this.activeSpaceId ?? (this.engineStack.depth() === 0 ? subflowSpaceId('top-level') : null)
    if (playerIndex === null || !spaceId) return null
    const player = this.state.players[playerIndex]
    const space = this.getSpaceById(spaceId)
    if (!player || !space) return null
    return { player, space }
  }

  private isFarmPromptKey(promptKey?: string) {
    switch (promptKey) {
      case 'ui.interactionFenceSelect':
        return 'fence' as const
      case 'ui.interactionRoomSelect':
        return 'room' as const
      case 'ui.interactionStableSelect':
        return 'stable' as const
      case 'ui.interactionPlowSelect':
        return 'plow' as const
      case 'ui.interactionSowSelect':
        return 'sow' as const
      default:
        return null
    }
  }

  private isSelectionPromptKey(promptKey?: string) {
    switch (promptKey) {
      case 'ui.interactionSelection':
        return 'farm-position' as const
      case 'ui.interactionOccupationHand':
        return 'occupation-hand' as const
      default:
        return null
    }
  }

  private buildRoomInteraction(
    player: PlayerState,
    costOverride?: Partial<Resource>,
    actionContext?: Record<string, unknown>,
  ): InteractionFarmSelection {
    return constructFarmSelection({
      ...this.peekHostContextSnapshot(), state: this.state, player,
      actionHooks: this.actionHooks, costs: costOverride, actionContext,
    }) ?? { farmType: 'room', selectableTiles: [], maxSelections: 0 }
  }

  private readExactCost(actionContext?: Record<string, unknown>): ExactCost | undefined {
    const exactCost = actionContext?.exactCost
    return exactCost && typeof exactCost === 'object' ? exactCost as ExactCost : undefined
  }

  private buildStableInteraction(
    player: PlayerState,
    costOverride?: Partial<Resource>,
    actionContext?: Record<string, unknown>,
  ): InteractionFarmSelection {
    const zoneFilter = actionContext?.zoneFilter
    const max = actionContext?.max
    const idx = this.state.players.indexOf(player)
    return playerBoard(this.state, idx).farmInteraction.selectableTiles('stable', {
      costOverride,
      exactCost: this.readExactCost(actionContext),
      zoneFilter: zoneFilter === 'pasture-1' ? 'pasture-1' : undefined,
      max: typeof max === 'number' ? max : undefined,
    })
  }

  private buildPlowInteraction(
    player: PlayerState,
    costOverride?: Partial<Resource>,
    actionContext?: Record<string, unknown>,
  ): InteractionFarmSelection {
    const idx = this.state.players.indexOf(player)
    return playerBoard(this.state, idx).farmInteraction.selectableTiles('plow', {
      costOverride,
      exactCost: this.readExactCost(actionContext),
    })
  }

  private buildSowInteraction(player: PlayerState): InteractionFarmSelection {
    const actionContext = this.getActionContextFromTopFrame()
    const idx = this.state.players.indexOf(player)
    return playerBoard(this.state, idx).farmInteraction.selectableTiles('sow', { actionContext })
  }

  private buildFenceInteractionFromNode(
    player: PlayerState,
    actionContext?: Record<string, unknown>,
  ): InteractionFarmSelection {
    const idx = this.state.players.indexOf(player)
    return playerBoard(this.state, idx).farmInteraction.selectableTiles('fence', { actionContext })
  }

  private buildSelectionInteractionFromNode(
    player: PlayerState,
  ): InteractionSelection {
    const actionContext = this.getActionContextFromTopFrame()
    const kind = (actionContext?.selectionKind as string | undefined) ?? 'farm-position'
    if (kind === 'occupation-hand') {
      return buildOccupationHandSelectionInteraction(player, actionContext)
    }
    const idx = this.state.players.indexOf(player)
    const interaction = playerBoard(this.state, idx).farmInteraction.selectableTiles('farm-position', { actionContext })
    return this.filterSelectionInteractionByEffectValidator(player, interaction, actionContext)
  }

  private filterSelectionInteractionByEffectValidator(
    player: PlayerState,
    interaction: InteractionSelection,
    actionContext: Record<string, unknown> | undefined,
  ): InteractionSelection {
    if (interaction.kind !== 'farm-position') return interaction
    const effect = actionContext?.selectionEffect
    if (typeof effect !== 'string') return interaction
    const validatePositions = (positions: FarmTilePosition[]) =>
      validateSelectionEffect(effect, {
        player,
        positions: positions.map(positionKey),
        cards: [],
        sourceCard: this.peekPendingSourceCard(),
        state: this.state,
        actionContext,
      })
    if (interaction.validPositionGroups && interaction.validPositionGroups.length > 0) {
      const validPositionGroups = interaction.validPositionGroups.filter((group) =>
        !validatePositions(group),
      )
      const validKeys = new Set(validPositionGroups.flat().map(positionKey))
      return {
        ...interaction,
        selectablePositions: interaction.selectablePositions.filter((pos) =>
          validKeys.has(positionKey(pos)),
        ),
        validPositionGroups,
      }
    }
    return {
      ...interaction,
      selectablePositions: interaction.selectablePositions.filter((pos) =>
        !validatePositions([pos]),
      ),
    }
  }

  private buildFarmInteractionFromNode(
    promptKey: string | undefined,
    player: PlayerState,
  ): InteractionFarmSelection | null {
    const farmType = this.isFarmPromptKey(promptKey)
    if (!farmType) return null
    const ctx = this.getActionContextFromTopFrame()
    const costOverride = this.peekHostContextSnapshot()?.costs
    switch (farmType) {
      case 'fence':
        return this.buildFenceInteractionFromNode(player, ctx)
      case 'room':
        return this.buildRoomInteraction(player, costOverride, ctx)
      case 'stable':
        return this.buildStableInteraction(player, costOverride, ctx)
      case 'plow':
        return this.buildPlowInteraction(player, costOverride, ctx)
      case 'sow':
        return this.buildSowInteraction(player)
      default:
        return null
    }
  }

  /**
   * Read-through helper for the pending envelope's context snapshot on the
   * current engine-stack frame. Replaces the previous GameCore pending field's
   * `actionContext` and host-node-specific context readers.
   */
  private getActionContextFromTopFrame(): Record<string, unknown> | undefined {
    return this.peekHostContextSnapshot()?.actionContext
  }

  private cleanupFailedWorkerPlacement(
    frameSpace: ActionSpace,
    player: PlayerState,
    activeActionContext?: Record<string, unknown>,
  ): void {
    const pendingActionContext = this.getActionContextFromTopFrame()
    const targetSpaceId =
      activeActionContext?.targetSpaceId ??
      pendingActionContext?.targetSpaceId
    const targetSpace = typeof targetSpaceId === 'string'
      ? this.getSpaceById(targetSpaceId)
      : null
    const placedWorkerId =
      typeof activeActionContext?.placedWorkerId === 'string'
        ? activeActionContext.placedWorkerId
        : typeof pendingActionContext?.placedWorkerId === 'string'
          ? pendingActionContext.placedWorkerId
          : undefined
    removeWorkerRef(this.state, targetSpace ?? frameSpace, player.id, placedWorkerId)
  }

  /**
   * Task 2 — read pending context through PendingEnvelope. The envelope
   * adapter owns pending host lookup.
   */
  private peekHostContextSnapshot(): PendingContextSnapshot | null {
    return pendingContextSnapshot(this.engineStack.peekPendingCursor())
  }

  /**
   * Task 2 — read the pending action id through PendingEnvelope. Returns
   * undefined when no pending envelope or the host did not record an action id.
   */
  private peekHostPendingActionId(): string | undefined {
    return this.engineStack.peekPendingCursor()?.pendingActionId
  }

  private peekPendingSourceCard(): string | undefined {
    const view = this.engineStack.peekPendingView()
    return view?.sourceCard ?? choicesSourceCard(view?.choices ?? [])
  }

  private buildAnytimeEntries(options: { preScoringOnly?: boolean; nestedWindow?: boolean } = {}): { descriptor: AnytimeAction; flow: AnytimeActivationFlow; replacesTurn?: boolean }[] {
    if (!this.canInterleaveAnytimeAction()) return []
    if (hasPendingOrdinaryCardDrawChoice(this.state)) return []
    const policy = this.computeAnytimePolicySnapshot()
    if (!policy.allowed) return []
    const context = this.getActiveInteractionContext()
    if (!context) return []
    const { player, space } = context
    const preScoringWindow = options.preScoringOnly === true || this.stageResume?.hook === 'preScoringWindow'
    const blockedIds = new Set(policy.blockedIds)
    const activeIds = new Set(this.engineStack.getActiveAnytimeActionIds(player.id))
    const anytimeEntries: { descriptor: AnytimeAction; flow: ActionFlow; replacesTurn?: boolean }[] = []
    const pendingSnapshot = this.peekHostContextSnapshot()
    const pendingSourceCard = this.peekPendingSourceCard()
    const pendingActionContext = pendingSnapshot?.actionContext
    const interactionKind = options.nestedWindow ? 'choice' : this.engineStack.peekPendingView()?.request.kind
    const preparationWindow = this.stageResume?.extra?.roundPreparation !== undefined
    const actionContext = interactionKind ? {
      anytimeInteractionKind: interactionKind, ...(preparationWindow ? { includeBasicConversions: true } : {}),
    } : undefined
    for (const action of preScoringWindow ? [] : this.registry.values()) {
      if (preparationWindow && action.id !== 'exchange' && action.id !== 'discard-goods') continue
      if (!action.anytime) continue
      if (blockedIds.has(action.id)) continue
      if (activeIds.has(action.id) && action.allowAnytimeReentry !== true) continue
      if (action.idleOnly && (this.engineStack.depth() > 0 || options.nestedWindow)) continue
      const doable = this.hookDispatcher.applyIsDoable(
        { actionHooks: this.actionHooks, state: this.state, player, space, actionId: action.id, actionContext },
        action,
        action.canBeExecutedByPlayer(this.state, player, { actionHooks: this.actionHooks, actionContext }),
      )
      if (!doable) continue
      anytimeEntries.push({
        descriptor: {
          id: action.id,
          labelKey: action.nameKey,
          actionId: action.id,
        },
        flow: { type: 'leaf', actionId: action.id, ...(actionContext ? { actionContext } : {}) },
      })
    }
    // Card-sourced anytime actions via CardListener phases:['anytime']
    const anytimeContext: import('../cards/card-listeners').CardListenerDispatchInput = {
      actionHooks: this.actionHooks, state: this.state,
      player,
      space,
      actionId: 'anytime',
      phase: 'anytime',
      pendingSourceCard,
      actionContext: pendingActionContext,
    }
    const matchedAnytime = preparationWindow ? [] : getMatchingListeners(anytimeContext)
    for (const entry of matchedAnytime) {
      if (!entry.cardId) continue
      if (entry.ownerPlayerId !== player.id) continue
      if (preScoringWindow ? !entry.registration.preScoring : entry.registration.preScoring === 'only') continue
      if (blockedIds.has(entry.registration.id)) continue
      if (activeIds.has(entry.registration.id) && entry.registration.allowAnytimeReentry !== true) continue
      if (entry.registration.replacesTurn && (this.engineStack.depth() > 0 || options.nestedWindow)) continue
      if (interactionKind && entry.registration.blockedAnytimeInteractionKinds?.includes(interactionKind)) continue
      const result = executeCardListener(entry.registration, anytimeContext, listenerOwnerOptions(entry))
      if (!result?.flow) continue
      if (!evaluateFlowDoable(
        { ...result.flow, optional: false },
        { actionHooks: this.actionHooks, state: this.state, player, space },
        (actionId) => this.registry.get(actionId),
      )) continue
      // anytime listeners are queried during build (idempotent peek), not
      // fire — do not increment used here. The increment is done when the
      // player actually picks the anytime entry and triggers the flow.
      anytimeEntries.push({
        descriptor: {
          id: entry.registration.id,
          labelKey: result.labelKey ?? `cards.${entry.cardId}.name`,
          labelParams: result.labelParams,
          sourceCard: entry.cardId,
        },
        flow: result.flow,
        replacesTurn: entry.registration.replacesTurn,
      })
    }

    return anytimeEntries.map(({ descriptor, flow, replacesTurn }) => ({
      descriptor: {
        ...descriptor,
        descriptionPreview: this.createFlowEngine(flow, this.state.players.indexOf(player)).describe({
          actionHooks: this.actionHooks, state: this.state, player, space,
          sourceCard: descriptor.sourceCard, actionContext: pendingActionContext,
        }),
      },
      replacesTurn,
      flow: {
        type: 'seq',
        anytimeActionId: descriptor.id,
        targetPlayerId: player.id,
        sourceCard: descriptor.sourceCard ?? flow.sourceCard,
        children: [flow],
      },
    }))
  }

  private hasPausingAnytimeEntry(): boolean {
    return this.pausingAnytimeEntryIds().length > 0
  }

  /** Windows that exist only to offer anytime actions ignore voluntary supply discard. */
  private pausingAnytimeEntryIds(): string[] {
    return this.buildAnytimeEntries().map((entry) => entry.descriptor.id).filter((id) => id !== 'discard-goods')
  }

  /**
   * After a feeding batch, reopen feeding only for what its owner could not choose on
   * submission: a new pausing anytime action or a reaction gain beyond the recipes.
   * A continuation saved without a baseline reopens for any pausing anytime action.
   */
  private hasNewFeedingOpportunity(player: PlayerState, baseline: FeedOpportunityBaseline | undefined): boolean {
    const anytimeIds = this.pausingAnytimeEntryIds()
    if (anytimeIds.length === 0) return false
    if (!baseline) return true
    return anytimeIds.some((id) => !baseline.anytimeIds.includes(id))
      || REAL_RESOURCE_KEYS.some((key) => (player.resources[key] ?? 0) > (baseline.resources[key] ?? 0))
  }

  private projectPendingInteractionRequest({
    request,
    player,
    promptKey,
    hasPendingHost,
  }: PendingInteractionProjectionInput): InteractionRequest {
    if (request.kind === 'feed' && player) {
      return {
        ...request,
        exchangeCatalog: getFeedExchangeCatalog(player, this.state, this.actionHooks).map(({ trade: _trade, window: _window, ...entry }) => entry),
        maxTradeTimesBySourceId: this.getHarvestExchangeLimits(player),
        placedAnimals: getPlacedAnimalsByType(player, this.state),
      }
    }
    if (request.kind === 'animal-reorg') {
      return {
        ...request,
        ...(player ? buildAnimalReorgRequest(this.state, player, request.prefill !== false) : {}),
      }
    }
    if (request.kind !== 'choice' || !hasPendingHost || !player) return request
    if (this.isSelectionPromptKey(promptKey)) {
      return {
        kind: 'selection',
        selection: this.buildSelectionInteractionFromNode(player),
      }
    }
    const farm = this.buildFarmInteractionFromNode(promptKey, player)
    return farm ? { kind: 'farm-select', farm } : request
  }

  private projectFailedAuthoritativeCommands(
    request: InteractionRequest,
    playerIndex: number,
  ): InteractionRequest {
    if (request.kind !== 'farm-select' || request.farm.farmType !== 'room') return request
    return {
      ...request,
      farm: {
        ...request.farm,
        selectableTiles: request.farm.selectableTiles.filter((tile) =>
          !this.isFailedAuthoritativeCommand(normalizedCommand(
            'commitSelection',
            playerIndex,
            { rooms: [tile] },
          )),
        ),
      },
    }
  }

  private refreshPendingInteractionRequest(): void {
    const frame = this.engineStack.current()
    const envelope = this.engineStack.peekPendingEnvelope()
    const view = this.engineStack.peekPendingView()
    if (!frame || !envelope || !view) return
    const nativeProject = envelope.pendingActionId ? this.registry.get(envelope.pendingActionId)?.projectInteractionRequest : undefined
    const project = view.sourceCard ? getCardEffect(view.sourceCard)?.projectInteractionRequest : undefined
    if (!nativeProject && !project) return
    const player = this.state.players[this.effectiveOwnerIndexForFrame(frame, envelope.hostNodeId, view)]
    if (!player) return
    const snapshot = envelope.contextSnapshot
    const actionContext = snapshot && typeof snapshot === 'object' && 'actionContext' in snapshot
      && snapshot.actionContext && typeof snapshot.actionContext === 'object'
      ? snapshot.actionContext as Record<string, unknown>
      : undefined
    const params = snapshot && typeof snapshot === 'object' && 'params' in snapshot
      && snapshot.params && typeof snapshot.params === 'object'
      ? snapshot.params as Record<string, unknown> : undefined
    const projection = nativeProject?.(
      this.state, player, envelope.request, actionContext, this.actionHooks, view.sourceCard,
      { params, space: this.getSpaceById(frame.spaceId) ?? this.createSyntheticSpace(frame.spaceId) },
    )
    let request = projection?.request ?? envelope.request
    if (project) request = project(this.state, player, request, envelope.pendingActionId)
    if (request === envelope.request && !projection?.promptKey) return
    frame.engine.peekPendingHost()?.setPending({
      ...envelope,
      request,
      ...(projection?.promptKey ? { promptKey: projection.promptKey } : {}),
      choices: request.kind === 'choice' ? request.options : envelope.choices,
    })
  }

  private buildInteraction(): InteractionState {
    this.refreshPendingInteractionRequest()
    const interaction = deriveInteractionState({
      state: this.state,
      engineStack: this.engineStack,
      getAnytimeEntries: () => this.buildAnytimeEntries(),
      getAnytimePolicy: () => this.computeAnytimePolicySnapshot(),
      filterUndoCommands: (commands) => this.filterUndoCommands(commands),
      winnerIds: () => this.computeWinnerIds(),
      scoreSummary: () => this.computeScoreSummary(),
      effectiveOwnerIndexForFrame: (frame, nodeId, pending) =>
        this.effectiveOwnerIndexForFrame(frame, nodeId, pending),
      projectPendingRequest: (input) => this.projectFailedAuthoritativeCommands(
        this.projectPendingInteractionRequest(input),
        input.playerIndex,
      ),
    })
    if (interaction.stateId !== 'wait') return interaction
    if (
      interaction.request.kind === 'confirm-player-switch' &&
      this.hasUnguardedContinuation(interaction.request.fromPlayerIndex)
    ) {
      interaction.promptKey = 'ui.confirmPlayerSwitchUnpayable'
    }
    if (interaction.request.kind === 'animal-reorg' && interaction.anytimeActions.some(action => action.id === 'exchange')) {
      const player = this.state.players[interaction.playerIndex]
      const acquired = player && (this.peekHostContextSnapshot()?.actionContext?.animalAcquisition === true
        || this.engineStack.current()?.animalAcquisitions?.includes(player.id))
      const offer = player && acquired && buildReserveCookingOffer(this.state, player, this.actionHooks)
      if (offer) interaction.request = { ...interaction.request, reserveCooking: offer }
    }
    const rejectedCommandKeys = this.currentFailedAuthoritativeCommandKeys()
    return rejectedCommandKeys.length > 0
      ? { ...interaction, rejectedCommandKeys }
      : interaction
  }

  private computeWinnerIds(): string[] {
    const summary = Scoring.computeAll(this.state)
    if (summary.length === 0) return []
    if (this.state.team) {
      return computeTeamScores(summary, this.state.team, this.state.players).filter(team => team.rank === 1).flatMap(team => team.playerIds)
    }
    const top = summary.reduce((a, b) => (a.total >= b.total ? a : b))
    return summary.filter((s) => s.total === top.total).map((s) => s.playerId)
  }

  private computeScoreSummary() {
    return Scoring.computeAll(this.state).map((s) => ({ playerId: s.playerId, total: s.total }))
  }

  /** The current InteractionState without building a full response. */
  getInteraction(): InteractionState {
    return this.withCtx(() => this.currentInteraction())
  }

  private currentInteraction(): InteractionState {
    // While the top-level game phase is 'draft', the client uses
    // DraftOverlay (which reads `state.draft` directly), so surface an
    // idle interaction. Otherwise let `buildInteraction()` derive the
    // wait/idle/gameover shape from the engine stack.
    const isDrafting = this.state.phase === 'draft' && this.state.draft != null
    const isParentSelecting = this.state.phase === 'parent-selection' && this.state.parentSelection != null
    return isDrafting || isParentSelecting
      ? { stateId: 'idle', allowedCommands: [], anytimeActions: [] }
      : this.buildInteraction()
  }

  private respond(
    ok = true,
    error?: string,
    privateEvents?: PrivateGameEvent[],
    metadata: ResponseMetadata = {},
  ): SessionResponse {
    const isDrafting = this.state.phase === 'draft' && this.state.draft != null
    const isParentSelecting = this.state.phase === 'parent-selection' && this.state.parentSelection != null
    const interaction = this.currentInteraction()
    const resp: SessionResponse = {
      ok,
      state: this.state,
      interaction,
      historyLength: this.canUndoStepNow() ? this.history.length : 0,
      hasActionStartSnapshot: this.canUndoActionNow(),
      scores: Scoring.computeAll(this.state),
      pastureCapacities: this.getPastureCapacities(),
    }
    if (this.state.team) resp.teamScores = computeTeamScores(resp.scores ?? [], this.state.team, this.state.players)
    // Include backend-computed availability for the current player when
    // they're free to act (idle interaction, not gameover, not drafting).
    if (!this.state.gameOver && interaction.stateId === 'idle' && !isDrafting && !isParentSelecting) {
      const actionAvailability = this.getActionAvailability(this.state.currentPlayerIndex)
      resp.actionAvailability = actionAvailability
      resp.cardAvailability = this.getCardAvailability(
        this.state.currentPlayerIndex,
        actionAvailability,
      )
    }
    if (error) resp.error = error
    const drainedPrivateEvents = this.drainResponsePrivateEvents(ok, privateEvents)
    if (drainedPrivateEvents) resp.privateEvents = drainedPrivateEvents
    if (metadata.publicEventCancellations?.length) {
      resp.publicEventCancellations = metadata.publicEventCancellations
    }
    return resp
  }

  private maxPublicEventSeq(events: GameState['events']): number {
    if (events.length === 0) return 0
    return events.reduce((max, event) => Math.max(max, event.seq), 0)
  }

  private capturePublicEventArchive(): PublicEventArchiveSnapshot {
    assertPublicEventArchiveCanAppend(this.state)
    return {
      publicEventArchive: materializeHistoryBranch(historyBranch(this.state.publicEventArchive, 'publicEventArchive', this.state)) as GameState['publicEventArchive'],
      nextPublicEventArchivePacketSeq: this.state.nextPublicEventArchivePacketSeq ?? 1,
    }
  }

  private restorePublicEventArchive(snapshot: PublicEventArchiveSnapshot): void {
    this.state.publicEventArchive = snapshot.publicEventArchive
    this.state.nextPublicEventArchivePacketSeq = snapshot.nextPublicEventArchivePacketSeq
  }

  private buildPublicEventCancellation(
    reason: PublicEventCancellation['reason'],
    beforeEvents: GameState['events'],
    afterEvents: GameState['events'] = this.state.events,
  ): { cancellation: PublicEventCancellation; canceledEvents: GameState['events'] } | null {
    const previousMaxSeq = this.maxPublicEventSeq(beforeEvents)
    const nextMaxSeq = this.maxPublicEventSeq(afterEvents)
    const afterIds = new Set(afterEvents.map((event) => event.id))
    const canceledEvents = beforeEvents.filter((event) =>
      event.seq > nextMaxSeq || !afterIds.has(event.id)
    ).sort((a, b) => a.seq - b.seq)
    if (canceledEvents.length === 0) return null
    const cancellation = {
      reason,
      previousMaxSeq,
      nextMaxSeq,
      canceledEventIds: canceledEvents.map((event) => event.id),
      canceledSeqs: canceledEvents.map((event) => event.seq),
    }
    return { cancellation, canceledEvents }
  }

  private preparePublicEventCancellation(
    reason: PublicEventCancellation['reason'],
    beforeEvents: GameState['events'],
    afterEvents: GameState['events'],
    archiveBeforeAppend: PublicEventArchiveSnapshot,
  ): PublicEventCancellationPlan {
    const result = this.buildPublicEventCancellation(reason, beforeEvents, afterEvents)
    if (!result) return {}
    const archiveState = {
      ...this.state,
      publicEventArchive: archiveBeforeAppend.publicEventArchive,
      nextPublicEventArchivePacketSeq: archiveBeforeAppend.nextPublicEventArchivePacketSeq,
    } as GameState
    try {
      appendPublicEventCanceledPacket(archiveState, {
        ...result.cancellation,
        canceledEvents: result.canceledEvents,
      })
    } catch (error) {
      if (error instanceof PublicEventArchivePayloadError) {
        return { publicEventCancellations: [result.cancellation] }
      }
      throw error
    }
    return {
      publicEventCancellations: [result.cancellation],
      archiveAfterAppend: {
        publicEventArchive: archiveState.publicEventArchive,
        nextPublicEventArchivePacketSeq: archiveState.nextPublicEventArchivePacketSeq,
      },
    }
  }

  private applyPreparedPublicEventCancellation(
    archiveBeforeAppend: PublicEventArchiveSnapshot,
    plan: PublicEventCancellationPlan,
  ): SessionResponse {
    this.restorePublicEventArchive(plan.archiveAfterAppend ?? archiveBeforeAppend)
    return this.respond(true, undefined, undefined, plan.publicEventCancellations
      ? { publicEventCancellations: plan.publicEventCancellations }
      : {})
  }

  private drainResponsePrivateEvents(
    ok: boolean,
    explicit?: PrivateGameEvent[],
  ): PrivateGameEvent[] | undefined {
    if (this.deferPrivateEventDrainDepth > 0 && !explicit) return undefined
    const buffered = this.responsePrivateEvents.splice(0)
    if (!ok) return undefined
    const events = [...(explicit ?? []), ...buffered]
    return events.length > 0 ? events : undefined
  }

  private buildEngineExecutionContext(player: PlayerState, space: ActionSpace) {
    return {
      actionHooks: this.actionHooks, state: this.state,
      player,
      space,
      continuationOwnerPlayerId: this.currentFrameOwnerPlayerId(player.id),
      emitPrivateEvent: (event: PrivateGameEvent) => this.emitResponsePrivateEvent(event),
      reportProtectedObservation: (observation: ProtectedObservation) =>
        this.reportProtectedObservation(observation),
    }
  }

  /**
   * Whether the current engine-stack state is an engine choice — i.e. the
   * top-of-stack pending envelope has a `choice` / `animal-reorg` /
   * `farm-select` / `selection` request, OR a composite pending
   * choice from a composite choice node or an optional metadata host. Used by `pushHistory()`
   * to populate `HistoryEntry.hadChoicePending`, which `undoStep()`
   * consults via the `canRestorePriorChoice` branch.
   */
  private currentIsChoicePending(): boolean {
    const frame = this.engineStack.current()
    if (!frame) return false
    const kind = this.engineStack.peekPendingView()?.request.kind
    return kind === 'choice'
      || kind === 'animal-reorg'
      || kind === 'farm-select'
      || kind === 'selection'
  }

  private pushHistory(actionStart = false, undoBoundary = false, postObservation = false) {
    // Cards can flag a one-shot undo boundary on state via `state.pendingUndoBoundary`
    // (e.g. immediately after rolling random). Merge it with the explicit parameter,
    // then clear the flag so it fires exactly once.
    const effectiveBoundary = undoBoundary || this.state.pendingUndoBoundary === true
    if (this.state.pendingUndoBoundary) {
      this.state.pendingUndoBoundary = false
    }
    const entry: HistoryEntry = {
      state: captureStateWithHistory(this.state),
      // Task 10/11: the previous GameCore pending field is gone; derive the
      // snapshot from the pending envelope. S2 Task 13.6 contracted the
      // HistoryEntry pending snapshot down to a single boolean — `undoStep()`
      // only consults the 'choice' discriminator (see `canRestorePriorChoice`).
      hadChoicePending: this.currentIsChoicePending(),
      engineStackCursor: structuredClone(this.engineStack.toCursor()),
      turnOwnerPlayerIndex: this.turnOwnerPlayerIndex,
      actionStart,
      undoBoundary: effectiveBoundary,
      ...(postObservation ? { postObservation: true as const } : {}),
    }
    this.history.push(entry)
    if (actionStart) {
      this.actionStartIndex = this.history.length - 1
    }
  }

  private reconcileRoomAnimals(): void {
    for (const player of this.state.players) reconcileOrdinaryHousePet(player, this.state)
  }

  private restoreHistory(entry: HistoryEntry) {
    this.state = preserveSeatAttributes(this.state, restoreSessionState(entry.state, id => this.registry.get(id)))
    if (isRestorableUndoBoundary(entry)) this.state.pendingUndoBoundary = true
    this.reconcileRoomAnimals()
    // Task 10/11: the previous GameCore pending field was deleted from
    // `GameState`. S2 Task 13.6 collapsed the HistoryEntry pending snapshot to a single boolean
    // (`hadChoicePending`) consumed by `undoStep()`'s `canRestorePriorChoice`
    // branch. Live pending/interaction shape is rederived from
    // the pending envelope after the stack is restored below.
    this.turnOwnerPlayerIndex = entry.turnOwnerPlayerIndex
    this.engineStack = EngineStack.fromCursor(structuredClone(entry.engineStackCursor), (source, snapshot, frame) => {
      const engine = this.createEngineFromSource(source, frame.ownerPlayerIndex)
      engine.restore(snapshot)
      return engine
    })
  }

  private restorePendingExtraTurnAfterUndo(): void {
    if (this.engineStack.depth() > 0) return
    roundPhase.startPendingExtraTurnIfAny(this)
  }

  private recomputeActionStartIndex() {
    for (let i = this.history.length - 1; i >= 0; i -= 1) {
      if (this.history[i]?.actionStart) {
        this.actionStartIndex = i
        return
      }
    }
    this.actionStartIndex = null
  }

  private latestUndoBoundaryIndex(): number {
    for (let i = this.history.length - 1; i >= 0; i -= 1) {
      if (this.history[i]?.undoBoundary) return i
    }
    return -1
  }

  /**
   * The snapshot a step undo restores. An untouched extra-turn offer comes
   * straight back when its own snapshot is restored, so stepping back from it
   * undoes the step before the offer instead (never across an undo boundary).
   */
  private undoStepIndex(): number {
    const top = this.history.length - 1
    const offer = this.history[top]
    return offer?.turnOffer && offer.undoBoundary !== true && top > 0 ? top - 1 : top
  }

  private canUndoStepNow(): boolean {
    if (this.state.pendingUndoBoundary === true) return false
    if (this.isFailedAuthoritativeCommand(normalizedCommand('undoStep', null, {}))) return false
    const entry = this.history[this.undoStepIndex()]
    return !!entry && (entry.undoBoundary !== true || isRestorableUndoBoundary(entry))
  }

  private canUndoActionNow(): boolean {
    if (this.activeUndoActionFallbackScope()) return true
    if (this.state.pendingUndoBoundary === true) return false
    if (this.isFailedAuthoritativeCommand(normalizedCommand('undoAction', null, {}))) return false
    if (this.actionStartIndex === null) return false
    return this.actionStartIndex >= this.latestUndoBoundaryIndex()
  }

  private filterUndoCommands(base: ReadonlyArray<InteractionCommand>): InteractionCommand[] {
    const canUndoStep = this.canUndoStepNow()
    const canUndoAction = this.canUndoActionNow()
    return base.filter((command) =>
      (command !== 'undoStep' || canUndoStep) &&
      (command !== 'undoAction' || canUndoAction),
    )
  }

  private buildActionDetailParts(before: PlayerState, player: PlayerState) {
    const gains: Resource = { ...emptyResources }
    const costs: Resource = { ...emptyResources }
    const effects: NonNullable<ActionDetailParts['effects']> = {}
    const bonusSources = player._activeActionBonusSources
      ? [...player._activeActionBonusSources]
      : undefined
    if (player.rooms > before.rooms) {
      effects.buildRoom = player.rooms - before.rooms
    }
    const beforeSize = familySize(before)
    const afterSize = familySize(player)
    if (afterSize > beforeSize) {
      effects.growFamily = afterSize - beforeSize
    }
    if (player.fields.length > before.fields.length) {
      effects.plow = player.fields.length - before.fields.length
    }
    let sowGrain = 0
    let sowVegetable = 0
    const beforeFieldMap = new Map(
      before.fields.map((field) => [positionKey({ row: field.row, col: field.col }), field]),
    )
    player.fields.forEach((field) => {
      const beforeField = beforeFieldMap.get(
        positionKey({ row: field.row, col: field.col }),
      )
      if (beforeField && beforeField.stacks.length > 0) return
      const top = field.stacks[field.stacks.length - 1]
      if (top?.kind === 'grain') sowGrain += 1
      if (top?.kind === 'vegetable') sowVegetable += 1
    })
    if (sowGrain > 0) effects.sowGrain = sowGrain
    if (sowVegetable > 0) effects.sowVegetable = sowVegetable
    if (player.houseType !== before.houseType) {
      effects.renovate = { from: before.houseType, to: player.houseType }
    }
    const fenceDelta = getFenceCount(player) - getFenceCount(before)
    const palisadeDelta = getPalisadeCount(player) - getPalisadeCount(before)
    if (fenceDelta > 0) effects.fencing = fenceDelta
    if (palisadeDelta > 0) effects.palisading = palisadeDelta
    const stablesBefore = before.stableTiles?.length ?? 0
    const stablesAfter = player.stableTiles?.length ?? 0
    if (stablesAfter > stablesBefore) {
      effects.buildStables = stablesAfter - stablesBefore
    }
    const newImprovements = player.improvements.filter(
      (id) => !before.improvements.includes(id),
    )
    if (newImprovements.length > 0) {
      effects.improvements = newImprovements
    }
    const newMinorImprovements = player.minorPlayed.filter(
      (id) => !before.minorPlayed.includes(id),
    )
    if (newMinorImprovements.length > 0) {
      effects.minorImprovements = newMinorImprovements
    }
    if (!before.startPlayer && player.startPlayer) {
      effects.startPlayer = true
    }
    const bakedGrain = costs.grain ?? 0
    const bakedFood = gains.food ?? 0
    if (bakedGrain > 0 && bakedFood > 0) {
      effects.bakeBread = { count: bakedGrain, food: bakedFood }
    }
    const result = { gains, costs, effects } as ActionDetailParts & {
      gains: Resource
      costs: Resource
      effects: NonNullable<ActionDetailParts['effects']>
    }
    if (bonusSources && bonusSources.length > 0) {
      result.bonusSources = bonusSources
    }
    return result
  }

  private addPositiveResourceDetails(
    bucket: 'gains' | 'costs',
    resources: Partial<Resource> | undefined,
  ) {
    if (!resources) return
    const target = this.actionResultDetailsSinceFlush[bucket]
    for (const key of resourceKeyList) {
      const amount = resources[key] ?? 0
      if (amount > 0) target[key] = (target[key] ?? 0) + amount
    }
  }

  private recordActionResultDetails(
    result: ActionExecutionResult,
    detailPlayerId?: string,
    defaultPlayerId?: string,
    sourceCard?: string,
  ) {
    if (result.type !== 'ok') return
    if (isInjectedAnytimeResult(result)) return
    const deltas = actionDetailResourceDeltas(result)
    if (deltas.length > 0) {
      for (const delta of deltas) {
        if (!detailPlayerId || delta.playerId !== detailPlayerId) continue
        this.addPositiveResourceDetails('gains', delta.gains)
        this.addPositiveResourceDetails('costs', delta.costs)
      }
      return
    }
    if (sourceCard) return
    if (detailPlayerId && defaultPlayerId && detailPlayerId !== defaultPlayerId) return
    this.addPositiveResourceDetails('gains', result.resourcesGained)
    this.addPositiveResourceDetails('costs', result.resourcesPaid)
  }

  private consumeActionResultDetails(detailParts: ActionDetailParts & {
    gains: Resource
    costs: Resource
  }) {
    for (const key of resourceKeyList) {
      detailParts.gains[key] = this.actionResultDetailsSinceFlush.gains[key] ?? 0
      detailParts.costs[key] = this.actionResultDetailsSinceFlush.costs[key] ?? 0
    }
    this.resetActionResultDetails()
  }

  private hasEventDerivedActionDetail(playerId: string, actionId: string): boolean {
    const latestPlacement = [...this.state.events]
      .filter((event) =>
        event.type === 'worker.placed' &&
        event.actorPlayerId === playerId &&
        (event.sourceActionId === actionId || event.spaceId === actionId),
      )
      .sort((left, right) => right.seq - left.seq)[0]
    const latestPlacementSeq = latestPlacement?.seq ?? -1
    return this.state.events.some((event) => {
      if (event.seq <= latestPlacementSeq) return false
      switch (event.type) {
        case 'resource.moved':
          if (event.actorPlayerId !== playerId || event.to.kind !== 'player') return false
          if (event.reason === 'harvest' || event.reason === 'cardEffect') return false
          if (!resourceKeyList.some((key) => (event.resources[key] ?? 0) > 0)) return false
          return event.sourceActionId === actionId ||
            (event.from.kind === 'actionSpace' && event.from.spaceId === actionId)
        case 'farm.fieldPlowed':
          return event.actorPlayerId === playerId && (event.sourceActionId ?? 'plow') === actionId
        case 'farm.roomBuilt':
          return event.actorPlayerId === playerId && (event.sourceActionId ?? 'construct') === actionId
        case 'farm.renovated':
          return (event.actorPlayerId ?? event.playerId) === playerId &&
            (event.sourceActionId ?? 'renovate-house') === actionId
        case 'farm.stableBuilt':
          return event.actorPlayerId === playerId &&
            ((event.sourceActionId ?? latestPlacement?.sourceActionId ?? 'stables') === actionId)
        case 'farm.fenceBuilt':
          return event.actorPlayerId === playerId && (event.sourceActionId ?? 'fence') === actionId
        case 'resource.exchanged':
          if (event.actorPlayerId !== playerId) return false
          if ((event.paid.grain ?? 0) > 0 && (event.gained.food ?? 0) > 0 && event.exchangeSource) return false
          return (event.sourceActionId ?? event.exchangeSource ?? 'exchange') === actionId
        case 'resource.paid':
          if (event.actorPlayerId !== playerId) return false
          if (event.paymentFor === 'feeding' || event.paymentFor === 'begging' || event.sourceCardId) return false
          return (event.sourceActionId ?? event.paymentFor) === actionId
        default:
          return false
      }
    })
  }

  private emitActionDetailLoggedEvent(
    player: PlayerState,
    actionId: string,
    detailParts: ActionDetailParts & {
      gains: Resource
      costs: Resource
      effects: NonNullable<ActionDetailParts['effects']>
    },
  ): void {
    if (this.hasEventDerivedActionDetail(player.id, actionId)) return
    const compact = compactActionDetailParts(detailParts)
    if (Object.keys(compact).length === 0) return
    appendImmediateEvents(this.state, [{
      type: 'action.detailLogged',
      playerId: player.id,
      actionId,
      detailParts: compact,
      actorPlayerId: player.id,
      sourceActionId: actionId,
    }])
  }

  private logActionDetail(before: PlayerState, player: PlayerState) {
    // A synthetic sub-flow, such as a Guest turn, is no space a player chose; its leaves log from their own events.
    if (!this.activeSpaceId || this.activeSpaceId.startsWith(SUBFLOW_SPACE_PREFIX)) return
    const space = this.getSpaceById(this.activeSpaceId)
    if (!space) return
    const detailParts = this.buildActionDetailParts(before, player)
    this.consumeActionResultDetails(detailParts)
    const hasGains = resourceKeyList.some((key) => (detailParts.gains[key] ?? 0) > 0)
    const hasCosts = resourceKeyList.some((key) => (detailParts.costs[key] ?? 0) > 0)
    const hasEffects = Object.keys(detailParts.effects ?? {}).length > 0
    if (
      detailParts.effects?.improvements
      || detailParts.effects?.minorImprovements
      || detailParts.effects?.bakeBread
    ) return
    if (!hasGains && !hasCosts && !hasEffects) return
    void space
    this.emitActionDetailLoggedEvent(player, this.activeSpaceId, detailParts)
    player._activeActionBonusSources = []
    this.actionStartPlayerSnapshot = this.clonePlayer(player)
  }

  /**
   * Mid-flow flush: when a leaf action node inside a SEQ/optional flow finishes,
   * emit a partial `log.actionDetail` for that sub-action and advance the
   * baseline snapshot. Subsequent leaves and the final aggregate then only see
   * the remaining state changes, avoiding duplicate logs.
   *
   * Skipped when:
   *   - no active snapshot (no in-flight action),
   *   - leaf actionId equals the top-level activeSpaceId (the wrapper itself),
   *   - the resulting change is already covered by a dedicated event-derived
   *     log (for example improvement / bake-bread).
   */
  private flushLeafActionDetail(
    actionId: string | undefined,
    hasOwnLogKey: boolean,
  ) {
    if (!actionId) return
    if (!this.actionStartPlayerSnapshot) return
    if (this.activePlayerIndex === null) return
    if (actionId === this.activeSpaceId) return
    if (hasOwnLogKey) return
    const def = getActionDefinition(actionId)
    if (!def?.emitLeafActionDetail) return
    const player = this.state.players[this.activePlayerIndex]
    if (!player) return
    const before = this.actionStartPlayerSnapshot
    const detailParts = this.buildActionDetailParts(before, player)
    this.consumeActionResultDetails(detailParts)
    const hasGains = resourceKeyList.some((key) => (detailParts.gains[key] ?? 0) > 0)
    const hasCosts = resourceKeyList.some((key) => (detailParts.costs[key] ?? 0) > 0)
    const hasEffects = Object.keys(detailParts.effects ?? {}).length > 0
    if (
      detailParts.effects?.improvements
      || detailParts.effects?.minorImprovements
      || detailParts.effects?.bakeBread
    ) {
      this.actionStartPlayerSnapshot = this.clonePlayer(player)
      return
    }
    if (!hasGains && !hasCosts && !hasEffects) {
      player._activeActionBonusSources = []
      this.actionStartPlayerSnapshot = this.clonePlayer(player)
      return
    }
    const frame = this.engineStack.current()
    const space = frame?.spaceId ? this.getSpaceById(frame.spaceId) : undefined
    if (frame && space) {
      frame.engine.flushEventTransaction({ actionHooks: this.actionHooks, state: this.state, player, space })
      this.flushEngineLog()
    }
    player._activeActionBonusSources = []
    this.actionStartPlayerSnapshot = this.clonePlayer(player)
  }

  private flushEngineLog() {
    const entries = this.engineLog.all()
    if (entries.length > 0) {
      const toAdd = entries.filter((e) => e.key !== 'log.action')
      prependDerivedLogEntries(this.state, toAdd)
      this.engineLog.clear()
    }
  }

  /** S2 Task 10 part 6: thin delegator — body lives in `phases/round.ts`. */
  private finalizeActionLog(player: PlayerState) { return roundPhase.finalizeActionLog(this, player) }

  private buildRoundStartScheduleFlows(playerIndex: number): ActionFlow[] {
    const player = this.state.players[playerIndex]
    if (!player) return []
    const entries = this.state.futureMeeples.filter(entry => entry.round === this.state.round && entry.playerId === player.id)
    const hasGoods = (entry: GameState['futureMeeples'][number]) =>
      resourceKeyList.some(key => (entry.resources[key] ?? 0) > 0)
      || (entry.resources.horse ?? 0) > 0 || (entry.resources.fuel ?? 0) > 0
    const ordinary = entries.filter(entry => hasGoods(entry) && !entry.roomType && !entry.actionContext?.resourceCondition)
    const receive = (due: typeof entries): ActionFlow => ({
      type: 'leaf', actionId: 'receive', targetPlayerId: player.id,
      sourceCard: due[0]?.cardId, choiceLabelKey: 'actions.receive.name',
      params: { futureMeepleIds: due.map(entry => entry.id) },
    })
    const flows: ActionFlow[] = ordinary.length ? [receive(ordinary)] : []
    for (const entry of entries) {
      if (!ordinary.includes(entry) && (hasGoods(entry) || entry.roomType)) {
        flows.push(receive([entry]))
      }
      const actionContext = { ...entry.actionContext, trueAction: false }
      for (const action of [
        { kind: 'field', actionId: 'plow' }, { kind: 'stable', actionId: 'stables' },
      ] as const) {
        for (let count = 0; count < futureMeepleActionCount(entry, action.kind); count += 1) {
          flows.push({
            type: 'leaf', actionId: action.actionId, sourceCard: entry.cardId,
            targetPlayerId: player.id, optional: true,
            actionContext: action.kind === 'stable'
              ? { max: 1, exactCost: { max: 1 }, ...actionContext, futureMeepleId: entry.id } : actionContext,
          })
        }
      }
      for (const kind of ['forest', 'moor'] as const) {
        for (let count = 0; count < futureMeepleActionCount(entry, kind); count += 1) {
          flows.push({ ...buildLivePlaceTerrainFlow(entry.cardId, kind), optional: true, targetPlayerId: player.id })
        }
      }
    }
    return flows
  }

  private buildPreparationCompletionFlow(hook: import('../contract/card-effect-hooks').RoundPreparationHook, playerIndex: number, sourceCardIds: string[]): ActionFlow | null {
    const player = this.state.players[playerIndex]
    if (!player) return null
    const due = hook === 'onRoundStart' ? this.state.futureMeeples.filter(entry => entry.round === this.state.round && entry.playerId === player.id) : []
    const timedSources = sourceCardIds.filter(cardId => getCardEffect(cardId)?.timedRules?.some(rule => rule.at.phase === hook && rule.body.kind === 'optional'))
    return due.length || timedSources.length || (hook === 'onRoundStart' && hasDueScheduledOffers(this.state, player)) ? {
      type: 'leaf', actionId: 'complete-preparation', targetPlayerId: player.id,
      params: { futureMeepleIds: due.map(entry => entry.id), hook, timedSources },
    } : null
  }

  /** S2 Task 10 part 6: thin delegator — body lives in `phases/round.ts`. */
  private finishCompletedActionTurn(playerIndex: number): SessionResponse {
    return roundPhase.finishCompletedActionTurn(this, playerIndex)
  }

  private endTurnTriggerActionId(frame: EngineFrame): string | null {
    const player = this.state.players[frame.ownerPlayerIndex]
    return frame.source.kind === 'action' || (player && readActionSnapshotExtraData<string>(player, 'placedWorkerId'))
      ? 'place-farmer' : null
  }

  private continueEndTurnHooks(
    playerIndex: number,
    triggerActionId?: string | null,
  ): SessionResponse {
    const player = this.state.players[playerIndex]
    const flow = player && buildEndTurnReactionFlow(this.state, player, triggerActionId)
    if (flow) {
      this.stageDispatch.startFlow(flow, 'onEndTurn', playerIndex)
      return this.respond()
    }
    return this.finishCompletedActionTurn(playerIndex)
  }

  private continueHarvestFromBeforeHarvest(
    orderOffset = 0,
    extra?: StageResumeState['extra'],
  ): SessionResponse {
    const playerOrder = extra?.playerOrder ?? harvestPhase.getBeforeHarvestPlayerIndices(this.state)
    if (this.stageDispatch.continueReactionWindow('onBeforeHarvest', playerOrder, orderOffset)) {
      return this.respond()
    }
    activatePendingHarvestSkips(this.state, 'before-start-of-harvest')
    return this.continueHarvestPrepWindow()
  }

  private continueHarvestPrepWindow(playerIndex = 0): SessionResponse {
    for (let currentPlayerIndex = playerIndex; currentPlayerIndex < this.state.players.length; currentPlayerIndex += 1) {
      const player = this.state.players[currentPlayerIndex]
      if (!player) continue
      if (isPlayerSkippingCurrentHarvest(this.state, player)) continue
      const flow = this.buildHarvestPrepFlow(player)
      if (!flow) continue
      this.stageDispatch.startFlow(flow, 'harvestPrepWindow', currentPlayerIndex, currentPlayerIndex + 1)
      return this.respond()
    }
    return this.continueFromStartHarvest()
  }

  private continueFromStartHarvest(orderOffset = 0, extra?: StageResumeState['extra']): SessionResponse {
    const playerOrder = extra?.playerOrder ?? this.getHarvestPlayerIndices()
    if (this.stageDispatch.continueReactionWindow('onStartHarvest', playerOrder, orderOffset)) {
      return this.respond()
    }
    activatePendingHarvestSkips(this.state, 'after-start-of-harvest')
    return this.continueHarvestFieldStart()
  }

  private continueHarvestFieldStart(orderOffset = 0, extra?: StageResumeState['extra']): SessionResponse {
    // Only the window's entry starts the field phase; a resumed window carries its frozen order.
    if (!extra?.playerOrder) {
      this.state.roundPhase = 'field'
      appendImmediateEvents(this.state, [{
        type: 'harvest.phaseStarted',
        harvestPhase: 'field',
      }])
      this.state.harvestReapSummary = {}
      const harvestOrder = this.getHarvestPlayerIndices()
      harvestOrder.forEach((index) => {
        const player = this.state.players[index]
        if (!player) return
        if (this.hasPassFieldAndBreed(player)) return
        this.state.harvestReapSummary![player.id] = {
          resources: {},
          grainFields: 0,
          vegetableFields: 0,
          harvestedCrops: [],
          harvestCountApplications: [],
          harvestedPositions: [],
        }
      })
    }
    const playerOrder = extra?.playerOrder ?? harvestPhase.getHarvestFieldPlayerIndices(this.state)
    if (this.stageDispatch.continueReactionWindow('onStartHarvestFieldPhase', playerOrder, orderOffset)) {
      return this.respond()
    }
    return this.continueHarvestFieldPhase()
  }

  private continueHarvestFieldPhase(orderOffset = 0, extra?: StageResumeState['extra']): SessionResponse {
    const playerOrder = extra?.playerOrder ?? harvestPhase.getHarvestFieldPlayerIndices(this.state)
    if (this.stageDispatch.continueReactionWindow('onHarvestFieldPhase', playerOrder, orderOffset)) {
      return this.respond()
    }
    return this.continueHarvestReap()
  }

  private continueHarvestReap(): SessionResponse {
    const harvestOrder = this.getHarvestPlayerIndices()
    const reactionChildren: ActionFlow[] = []
    const appendReactionFlow = (flow: ActionFlow | undefined) => {
      if (!flow) return
      if (flow.type === 'parallel') {
        reactionChildren.push(...flow.children)
        return
      }
      reactionChildren.push(flow)
    }
    harvestOrder.forEach((index) => {
      const player = this.state.players[index]
      if (!player) return
      // E58 LunchtimeBeer (and any future card) may flag a player to skip
      // the field phase of the current harvest. Flagged players are not reaped.
      if (this.hasPassFieldAndBreed(player)) {
        appendImmediateEvents(this.state, [{ type: 'harvest.reapSkipped', playerId: player.id }], {
          actorPlayerId: player.id,
        })
        return
      }
      const reapEvents: DraftGameEvent[] = []
      const result = reap(this.state, player, captureEventSink(reapEvents), undefined, this.actionHooks)
      appendImmediateEvents(this.state, reapEvents, {
        actorPlayerId: player.id,
        sourceActionId: 'reap',
      })
      appendReactionFlow(result.reactionFlow)
      const entry = this.state.harvestReapSummary![player.id]!
      entry.grainFields += result.reapSummary.grainFields
      entry.vegetableFields += result.reapSummary.vegetableFields
      for (const [crop, amount] of Object.entries(result.reapSummary.resources)) {
        const cropKey = crop as keyof typeof entry.resources
        entry.resources[cropKey] = (entry.resources[cropKey] ?? 0) + (amount ?? 0)
      }
      if (result.reapSummary.harvestedPositions?.length) {
        entry.harvestedPositions = [
          ...(entry.harvestedPositions ?? []),
          ...result.reapSummary.harvestedPositions,
        ]
      }
      if (result.reapSummary.harvestedCrops?.length) {
        entry.harvestedCrops = [
          ...(entry.harvestedCrops ?? []),
          ...result.reapSummary.harvestedCrops,
        ]
      }
      if (result.reapSummary.harvestCountApplications?.length) {
        entry.harvestCountApplications = [
          ...(entry.harvestCountApplications ?? []),
          ...result.reapSummary.harvestCountApplications,
        ]
      }
      incHarvestedGrain(player, result.reapSummary.resources.grain ?? 0)
      incHarvestedVegetable(player, result.reapSummary.resources.vegetable ?? 0)
      if (!this.hasPositiveResources(entry.resources)) {
        appendImmediateEvents(this.state, [{ type: 'harvest.reapNothing', playerId: player.id }], {
          actorPlayerId: player.id,
        })
      }
    })
    if (reactionChildren.length > 0) {
      this.stageDispatch.startFlow({ type: 'parallel', children: reactionChildren }, 'afterHarvestReapReaction', 0)
      return this.respond()
    }
    return this.continueAfterReapEffects()
  }

  private continueAfterReapEffects(orderOffset = 0, extra?: StageResumeState['extra']): SessionResponse {
    const playerOrder = extra?.playerOrder ?? harvestPhase.getHarvestFieldPlayerIndices(this.state)
    if (this.stageDispatch.continueReactionWindow('onAfterReap', playerOrder, orderOffset)) {
      return this.respond()
    }
    return this.continueEndFieldPhase()
  }

  private continueEndFieldPhase(orderOffset = 0, extra?: StageResumeState['extra']): SessionResponse {
    const playerOrder = extra?.playerOrder ?? harvestPhase.getHarvestFieldPlayerIndices(this.state)
    if (this.stageDispatch.continueReactionWindow('onEndHarvestFieldPhase', playerOrder, orderOffset)) {
      return this.respond()
    }
    this.state.roundPhase = 'harvest'
    return this.continueHarvestEffects()
  }

  private continueHarvestEffects(orderOffset = 0, extra?: StageResumeState['extra']): SessionResponse {
    const playerOrder = extra?.playerOrder ?? this.getHarvestPlayerIndices()
    if (this.stageDispatch.continueReactionWindow('onHarvest', playerOrder, orderOffset)) {
      return this.respond()
    }

    return this.continuePostReapAnytimeWindow()
  }

  private continuePostReapAnytimeWindow(afterPlayerIndex?: number): SessionResponse {
    const harvestOrder = this.getHarvestPlayerIndices()
    const start = afterPlayerIndex === undefined
      ? 0
      : harvestOrder.indexOf(afterPlayerIndex) + 1
    for (let offset = Math.max(0, start); offset < harvestOrder.length; offset += 1) {
      const playerIndex = harvestOrder[offset]!
      this.startPostReapAnytimeSubFlow(playerIndex)
      if (this.hasPausingAnytimeEntry()) return this.respond()
      this.engineStack.pop()
    }
    return this.startHarvestFeedingPhase()
  }

  private startHarvestFeedingPhase(): SessionResponse {
    this.state.roundPhase = 'feeding'
    appendImmediateEvents(this.state, [{
      type: 'harvest.phaseStarted',
      harvestPhase: 'feeding',
    }])
    return this.continueStartHarvestFeedingPhase()
  }

  private continueStartHarvestFeedingPhase(orderOffset = 0, extra?: StageResumeState['extra']): SessionResponse {
    const playerOrder = extra?.playerOrder ?? this.getHarvestPlayerIndices()
    if (this.stageDispatch.continueReactionWindow('onStartHarvestFeedingPhase', playerOrder, orderOffset)) {
      return this.respond()
    }
    return this.continueHarvestFeeding()
  }

  private continueHarvestFeeding(orderOffset = 0, extra?: StageResumeState['extra']): SessionResponse {
    const playerOrder = extra?.playerOrder ?? this.getHarvestPlayerIndices()
    if (this.stageDispatch.continueReactionWindow('onHarvestFeedingPhase', playerOrder, orderOffset)) {
      return this.respond()
    }
    return this.executeFeedingLogic()
  }

  private continueHarvestFeedingQueue(feedQueue: FeedQueueEntry[]): SessionResponse {
    const next = feedQueue[0]
    if (!next) return this.startBreedPhase()
    const rest = feedQueue.slice(1)
    const player = this.state.players[next.index]!
    const required = computeHarvestFeedingRequirement(this.state, player)
    const foodUsed = Math.min(player.resources.food, required)
    player.resources.food -= foodUsed
    const remaining = required - foodUsed
    this.startFeedSubFlow(next.index, remaining, foodUsed, rest)
    if (this.hasAnyHarvestExchange(player) ||
      (remaining > 0 && (player.resources.grain > 0 || player.resources.vegetable > 0 ||
        this.hasPausingAnytimeEntry()))) return this.respond()
    this.engineStack.pop()
    if (remaining > 0) player.resources.begging += remaining
    if (foodUsed > 0 || remaining > 0) {
      this.logHarvestResourceEntry('log.harvestFeedDetail', player, { food: foodUsed, ...(remaining > 0 ? { begging: remaining } : {}) })
    }
    return this.startHeatingOrContinue(next.index, rest)
  }

  private startHeatingOrContinue(playerIndex: number, feedQueue: FeedQueueEntry[]): SessionResponse {
    const player = this.state.players[playerIndex]
    if (!player) return this.continueHarvestFeedingQueue(feedQueue)
    const required = computeHeatingRequirement(this.state, player)
    if (required <= 0) {
      const normalRequired = computeHeatingRequirementBeforeSeason(this.state, player)
      if (normalRequired > 0 && isThroughTheSeasonsSeason(this.state, 'summer')) {
        appendImmediateEvents(this.state, [{
          type: 'harvest.heated', actorPlayerId: player.id, playerId: player.id,
          required: 0, fuelUsed: 0, woodToFuel: 0, sickWorkerIds: [],
          seasonalWaiver: { season: 'summer', normalRequired, waived: normalRequired },
        }])
      }
      return this.continueHarvestFeedingQueue(feedQueue)
    }
    this.startHeatingSubFlow(playerIndex, required, feedQueue)
    return this.respond()
  }

  private executeFeedingLogic(): SessionResponse {
    const feedQueue = this.getHarvestPlayerIndices()
      .map((index, order) => ({
        index,
        order,
        priority: getHarvestFeedingOrderPriority(this.state, this.state.players[index]!),
      }))
      .sort((left, right) => left.priority - right.priority || left.order - right.order)
      .map(({ index }) => ({ index }))
    return this.continueHarvestFeedingQueue(feedQueue)
  }

  private continueEndHarvestEffects(orderOffset = 0, extra?: StageResumeState['extra']): SessionResponse {
    this.state.roundPhase = 'harvest'
    const playerOrder = extra?.playerOrder ?? this.getHarvestPlayerIndices()
    if (this.stageDispatch.continueReactionWindow('onEndHarvest', playerOrder, orderOffset)) {
      return this.respond()
    }
    return this.continueAfterHarvestEffects()
  }

  private continueAfterHarvestEffects(orderOffset = 0, extra?: StageResumeState['extra']): SessionResponse {
    const playerOrder = extra?.playerOrder ?? this.getHarvestPlayerIndices()
    if (this.stageDispatch.continueReactionWindow('onAfterHarvest', playerOrder, orderOffset)) {
      return this.respond()
    }
    delete this.state.harvestReapSummary
    delete this.state.harvestBreedSummary
    delete this.state.harvestBreedPlacement
    return this.finalizeRound()
  }

  private startFirstRoundAfterSetup(): SessionResponse {
    if (this.state.phase !== 'playing') return this.respond()
    this.state.roundPhase = 'preparation'
    return this.continueBeforeStartOfTurn(0, {
      roundPreparation: { kind: 'before-reveal', nextRound: 1 },
    })
  }

  private continueBeforeStartOfTurn(
    offset = 0,
    extra?: StageResumeState['extra'],
  ): SessionResponse {
    const context = extra?.roundPreparation?.kind === 'before-reveal'
      ? extra.roundPreparation : { kind: 'before-reveal' as const, nextRound: this.state.round + 1 }
    if (this.stageDispatch.continuePreparationWindow('onBeforeStartOfTurn', offset, { ...extra, roundPreparation: context })) {
      return this.respond()
    }
    const advanced = context.nextRound > this.state.round
    this.state.round = context.nextRound
    if (advanced) advanceThroughTheSeasons(this.state)
    // Each breeding is settled by the reorganization that follows it; never let
    // an unsettled record outlive its round and keep blocking animal cooking.
    if (advanced) delete this.state.nonHarvestBreedPlacement
    this.state.players.forEach((player) => {
      resetRoundPlacements(player)
      delete player._extraTurnSkipCountsByCard
      delete player._extraTurnConsumedCountsByCard
    })
    const roundOpen = createRoundOpenById(this.state.roundActionOrder)
    const actionEvents = this.state.actionSpaces.flatMap((space): ImmediateEventDraft[] => {
      const openRound = roundOpen.get(space.id) ?? space.roundAvailable
      const events: ImmediateEventDraft[] = []
      const alreadyRevealed = this.state.events.some((event) =>
        event.type === 'action.revealed' &&
        event.actionId === space.id &&
        event.roundSlot === this.state.round)
      if (space.id === this.state.roundActionOrder[this.state.round - 1]
        && this.state.round === openRound && !alreadyRevealed) {
        events.push({
          type: 'action.revealed',
          actionId: space.id,
          roundSlot: this.state.round,
        })
      }
      const exclusiveUse = space.exclusiveUse
      if (exclusiveUse && this.state.round >= exclusiveUse.untilRound) {
        events.push({
          type: 'action.exclusiveUseCleared',
          actionId: space.id,
          playerId: exclusiveUse.playerId,
          sourceCardId: exclusiveUse.sourceCardId,
        })
        delete space.exclusiveUse
      }
      return events
    })
    const committed = appendImmediateEvents(this.state, [{ type: 'round.started' }, ...actionEvents])
    const revealed = committed.find(event => event.type === 'action.revealed')
    return this.continueAfterRevealAction(0, {
      roundPreparation: { kind: 'after-reveal', revealedAction: revealed?.type === 'action.revealed'
        ? { actionId: revealed.actionId, roundSlot: revealed.roundSlot } : null },
    })
  }

  private continueAfterRevealAction(offset = 0, extra?: StageResumeState['extra']): SessionResponse {
    if (this.stageDispatch.continuePreparationWindow('onAfterRevealAction', offset, extra)) return this.respond()
    return this.continuePreparation(0, { roundPreparation: extra?.roundPreparation })
  }

  private continuePreparation(offset = 0, extra?: StageResumeState['extra']): SessionResponse {
    if (this.stageDispatch.continuePreparationWindow('onPreparation', offset, extra)) return this.respond()
    const roundOpen = createRoundOpenById(this.state.roundActionOrder)
    const openActionSpaceIds = new Set<string>()
    const actionSpaceResourcesBefore = new Map<string, Resource>()
    for (const space of this.state.actionSpaces) {
      if (this.state.round >= (roundOpen.get(space.id) ?? space.roundAvailable)) {
        openActionSpaceIds.add(space.id)
        actionSpaceResourcesBefore.set(space.id, { ...space.resources })
      }
    }
    applyRoundGrowth(this.state)
    const actionSpaceResourcesAfterGrowth = new Map(
      this.state.actionSpaces.map(space => [space.id, { ...space.resources }]),
    )
    applySeasonPreparationAdjustments(this.state)
    const accumulatedActionEvents = this.state.actionSpaces.flatMap((space): ImmediateEventDraft[] => {
      if (!openActionSpaceIds.has(space.id)) return []
      const before = actionSpaceResourcesBefore.get(space.id) ?? emptyResources
      const afterGrowth = actionSpaceResourcesAfterGrowth.get(space.id) ?? before
      const resources: Partial<Resource> = {}
      const normalResources: Partial<Resource> = {}
      const seasonalResources: Partial<Resource> = {}
      resourceKeyList.forEach((key) => {
        const delta = (space.resources[key] ?? 0) - (before[key] ?? 0)
        if (delta > 0) resources[key] = delta
        const normalDelta = (afterGrowth[key] ?? 0) - (before[key] ?? 0)
        if (normalDelta !== 0) normalResources[key] = normalDelta
        const seasonalDelta = (space.resources[key] ?? 0) - (afterGrowth[key] ?? 0)
        if (seasonalDelta !== 0) seasonalResources[key] = seasonalDelta
      })
      const season = this.state.enableThroughTheSeasons ? this.state.throughTheSeasons?.currentSeason : undefined
      const seasonalAdjustments = season && Object.keys(seasonalResources).length > 0
        ? [{ season, resources: seasonalResources }] : undefined
      if (Object.keys(resources).length === 0 && !seasonalAdjustments) return []
      return [{
        type: 'action.accumulated',
        spaceId: space.id,
        resources,
        ...(seasonalAdjustments ? { normalResources, seasonalAdjustments } : {}),
      }]
    })
    appendImmediateEvents(this.state, accumulatedActionEvents)
    this.state.roundFirstPlayerId = this.state.players.find(player => player.startPlayer)?.id
    if (this.state.players.length === 1 && this.state.enableFarmersOfTheMoor) {
      this.stageDispatch.startFlow({ type: 'leaf', actionId: 'moor-solo-preparation' }, 'onMoorSoloPreparation', 0, 0, { roundPreparation: extra?.roundPreparation })
      return this.respond()
    }
    return this.continueRoundStart(0, { roundPreparation: extra?.roundPreparation })
  }

  private continueRoundStart(offset = 0, extra: StageResumeState['extra'] = { roundPreparation: { kind: 'after-reveal', revealedAction: null } }): SessionResponse {
    if (this.stageDispatch.continuePreparationWindow('onRoundStart', offset, extra)) return this.respond()
    return this.continueEndPreparation(0, { roundPreparation: extra?.roundPreparation })
  }

  private continueEndPreparation(offset = 0, extra?: StageResumeState['extra']): SessionResponse {
    if (this.stageDispatch.continuePreparationWindow('onEndPreparation', offset, extra)) return this.respond()
    return this.continueAfterFutureMeepleActions(0, { roundPreparation: extra?.roundPreparation })
  }

  private beforeWorkPlayerOrder(extra?: StageResumeState['extra']): number[] {
    if (extra?.roundPreparationPlayerOrder) return [...extra.roundPreparationPlayerOrder]
    const count = this.state.players.length
    const start = Math.max(0, this.state.players.findIndex((player) => player.startPlayer))
    return Array.from({ length: count }, (_, index) => (start + index) % count)
  }

  private supplyDiscardCouldEnableBeforeWork(player: PlayerState, roundPreparation?: RoundPreparationContext): boolean {
    const buildingResources = ['wood', 'clay', 'reed', 'stone'] as const
    const available = voluntaryDiscardAvailability(this.state, player)
    if (!buildingResources.some((resource) => (available[resource] ?? 0) > 0)) return false
    const cardIds = [...player.improvements, ...player.minorPlayed, ...player.occupationPlayed]
      .filter((cardId) => getCardEffect(cardId)?.onBeforeWork)
    if (cardIds.length === 0) return false
    const usable = (discardResource?: typeof buildingResources[number]) => cardIds.some((cardId) => {
      const state = cloneState(this.state)
      const subject = state.players.find((candidate) => candidate.id === player.id)
      if (!subject) return false
      if (discardResource) subject.resources[discardResource] -= available[discardResource] ?? 0
      const before = JSON.stringify({ state, player: subject })
      const flow = runCardEffectHook(state, subject, cardId, 'onBeforeWork', undefined, { actionHooks: this.actionHooks, roundPreparation })
      return flow ? this.beforeWorkFlowIsUsable(state, subject, flow)
        : JSON.stringify({ state, player: subject }) !== before
    })
    if (usable()) return false
    for (const resource of buildingResources) {
      if ((available[resource] ?? 0) <= 0) continue
      if (usable(resource)) return true
    }
    return false
  }

  private beforeWorkFlowIsUsable(state: GameState, player: PlayerState, flow: ActionFlow): boolean {
    if (flow.type === 'leaf') {
      if (flow.actionId !== 'place-farmer') return true
      return hasLegalPlaceFarmerTargets(state, player, this.actionHooks, flow.sourceCard, flow.actionContext)
    }
    return flow.children.some((child) => this.beforeWorkFlowIsUsable(state, player, child))
  }

  private continueAfterFutureMeepleActions(offset = 0, extra?: StageResumeState['extra']): SessionResponse {
    let resumeExtra = extra
    if (!resumeExtra?.beforeWorkDiscardComplete && offset === 0) {
      const offered = new Set(resumeExtra?.supplyDiscardOffered ?? [])
      const order = this.beforeWorkPlayerOrder(resumeExtra)
      const next = order.find((index) => {
        const player = this.state.players[index]
        return player !== undefined && !offered.has(index) && this.supplyDiscardCouldEnableBeforeWork(player, resumeExtra?.roundPreparation)
      })
      if (next !== undefined) {
        const player = this.state.players[next]!
        this.stageDispatch.startFlow({
          type: 'leaf',
          actionId: 'discard-goods',
          optional: true,
          targetPlayerId: player.id,
          choiceLabelKey: 'actions.discard-goods.name',
          anytimeWindow: { allowed: true, blockedIds: ['discard-goods'] },
        }, 'onBeforeWork', next, 0, {
          ...resumeExtra,
          roundPreparationPlayerOrder: order,
          supplyDiscardOffered: [...offered, next],
        })
        return this.respond()
      }
      resumeExtra = {
        ...resumeExtra,
        beforeWorkDiscardComplete: true,
        roundPreparation: resumeExtra?.roundPreparation,
      }
    }
    if (this.stageDispatch.continuePreparationWindow('onBeforeWork', offset, resumeExtra)) {
      return this.respond()
    }
    return this.continueAfterBeforeWork(0, { roundPreparation: resumeExtra?.roundPreparation })
  }

  private continueAfterBeforeWork(offset = 0, extra?: StageResumeState['extra']): SessionResponse {
    if (this.stageDispatch.continuePreparationWindow('onWorkStart', offset, extra)) {
      return this.respond()
    }
    const frozenStartIdx = this.state.players.findIndex((player) => player.id === this.state.roundFirstPlayerId)
    const startIdx = frozenStartIdx === -1
      ? this.state.players.findIndex((player) => player.startPlayer)
      : frozenStartIdx
    const frozenOrderStartIdx = startIdx === -1 ? 0 : startIdx
    this.state.currentPlayerIndex = frozenOrderStartIdx
    if (this.state.round >= 2 && startIdx >= 0) {
      incFirstPlayer(this.state.players[startIdx]!)
    }
    if (this.state.snakeOpening) this.state.snakeOpening.reversed = false
    this.state.roundPhase = 'work'
    appendImmediateEvents(this.state, [{ type: 'work.started' }])
    const workComplete = roundPhase.roundWorkComplete(this.state, this.actionHooks)
    if (!workComplete) {
      const previousIdx = (frozenOrderStartIdx + this.state.players.length - 1) % this.state.players.length
      this.state.currentPlayerIndex = roundPhase.nextSeatedPlayerIdx(
        this.state,
        this.state.players,
        previousIdx, undefined, this.actionHooks
      )
    }
    this.engineStack.clear()
    this.history = []
    this.actionStartIndex = null
    if (workComplete) return this.continueAllWorkersPlacedHooks()
    roundPhase.startPendingExtraTurnIfAny(this)
    return this.respond()
  }

  /** S2 Task 10 part 5: thin delegator — body lives in `phases/round.ts`. */
  private continueAfterReorganize_returningHome(_playerIndex: number): void {
    return roundPhase.continueAfterReorganizeReturningHome(this)
  }

  /** S2 Task 11 part 3: thin delegator — body lives in `phases/harvest.ts`. */
  private continueAfterReorganize_harvestBreed(playerIndex: number): void {
    return harvestPhase.continueAfterReorganizeHarvestBreed(this, playerIndex)
  }

  /** S2 Task 10 part 5: thin delegator — body lives in `phases/round.ts`. */
  private continueAfterReorganize_roundEnd(
    playerIndex: number,
    originPlayerIndex: number | null,
    triggerActionId?: string | null,
  ): void {
    return roundPhase.continueAfterReorganizeRoundEnd(this, playerIndex, originPlayerIndex, triggerActionId)
  }

  /**
   * Umbrella resume entry-point for sub-flow frames that complete via stage
   * resume. Today only `onReorganizeComplete` flows through here — it
   * dispatches to one of the trigger-specific continueAfterReorganize_*
   * helpers based on `extra.trigger`. Future sub-flows (feed, confirm) will
   * register their own switch arms here as Task 9 introduces them.
   *
   * Non-reorganize hooks are resumed by StageDispatch.
   */
  private continueAfterSubFlow(stageResume: StageResumeState) {
    if (stageResume.hook === 'onReorganizeComplete') {
      const trigger = stageResume.extra?.trigger ?? 'anytime'
      if (trigger === 'returning-home') {
        return this.continueAfterReorganize_returningHome(stageResume.playerIndex)
      }
      if (trigger === 'harvest-breed') {
        if (this.engineStack.depth() > 0) {
          this.runEngineSteps()
          return
        }
        return this.continueAfterReorganize_harvestBreed(stageResume.playerIndex)
      }
      if (trigger === 'round-end') {
        return this.continueAfterReorganize_roundEnd(
          stageResume.playerIndex,
          stageResume.extra?.originPlayerIndex ?? null,
          stageResume.extra?.triggerActionId ?? null,
        )
      }
      // 'anytime': the reorganize frame has already been popped in
      // runEngineSteps' done/blocked branch. If a parent frame remains on
      // the stack, we are returning from an "anytime" sub-flow detour
      // (formerly the `pausedEngine` save/restore path) — just resume the
      // parent engine.
      if (this.engineStack.depth() > 0) {
        this.runEngineSteps()
        return
      }
      return this.continueAfterReorganize_roundEnd(
        stageResume.playerIndex,
        stageResume.extra?.originPlayerIndex ?? null,
        stageResume.extra?.triggerActionId ?? null,
      )
    }
    this.stageDispatch.resume(stageResume)
  }

  private effectiveOwnerIndexForFrame(
    frame: EngineFrame,
    nodeId?: string | null,
    pending?: { effectiveOwnerPlayerId?: string } | null,
  ): number {
    const frameOwnerId = this.state.players[frame.ownerPlayerIndex]?.id
    const ownerId =
      pending?.effectiveOwnerPlayerId ??
      (nodeId ? frame.engine.getEffectiveOwnerPlayerId(nodeId, frameOwnerId) : frameOwnerId)
    if (!ownerId) return frame.ownerPlayerIndex
    const ownerIndex = findPlayerIndexById(this.state, ownerId)
    return ownerIndex === -1 ? frame.ownerPlayerIndex : ownerIndex
  }

  private visiblePlayerIndexForFrame(frame: EngineFrame): number {
    return frame.deferredPlayerSwitch?.confirmed
      ? frame.deferredPlayerSwitch.toPlayerIndex
      : frame.ownerPlayerIndex
  }

  /**
   * Stage Dispatch handoff before `toPlayerIndex` gets a prompt in a stage
   * frame, decided from the Handoff Source: another source confirms, the
   * source itself keeps control. Without a source, a player other than the one
   * the frame shows gets control directly behind an undo boundary. `null`
   * means no handoff, including when control was already handed to this player.
   */
  private stageHandoff(
    frame: EngineFrame,
    toPlayerIndex: number,
  ): { kind: 'confirm' | 'direct'; fromPlayerIndex: number } | null {
    const deferred = frame.deferredPlayerSwitch
    if (deferred?.confirmed && deferred.toPlayerIndex === toPlayerIndex) return null
    const source = frame.handoffSourcePlayerIndex ?? null
    if (source !== null) return source === toPlayerIndex ? null : { kind: 'confirm', fromPlayerIndex: source }
    const visiblePlayerIndex = this.visiblePlayerIndexForFrame(frame)
    return visiblePlayerIndex === toPlayerIndex ? null : { kind: 'direct', fromPlayerIndex: visiblePlayerIndex }
  }

  /**
   * Hand a stage frame's pending prompt to its player. Returns true when a
   * `confirm-player-switch` now waits for the Handoff Source.
   */
  private handOffStagePrompt(frame: EngineFrame, player: PlayerState, space: ActionSpace): boolean {
    if (frame.reason !== 'stage-hook') return false
    const toPlayerIndex = this.effectiveOwnerIndexForFrame(
      frame,
      this.engineStack.peekPendingCursor()?.hostNodeId,
      this.engineStack.peekPendingView(),
    )
    const handoff = this.stageHandoff(frame, toPlayerIndex)
    if (!handoff) return false
    frame.engine.flushEventTransaction({ actionHooks: this.actionHooks, state: this.state, player, space })
    this.flushEngineLog()
    if (handoff.kind === 'confirm') {
      this.engineStack.setDeferredPlayerSwitch({ fromPlayerIndex: handoff.fromPlayerIndex, toPlayerIndex })
      this.startConfirmPlayerSwitch(handoff.fromPlayerIndex, toPlayerIndex)
      return true
    }
    this.openProvisionalScopesForRisk()
    this.appendHistoryWithUndoBoundary()
    this.engineStack.confirmDeferredPlayerSwitch(handoff.fromPlayerIndex, toPlayerIndex)
    return false
  }

  /** An accepted player response makes that player the Handoff Source of the current Stage Dispatch. */
  private recordAcceptedResponse(playerIndex: number, result: { type: string } | undefined): void {
    if (result?.type !== 'fail') this.engineStack.recordHandoffSource(playerIndex)
  }

  /**
   * A Stage Dispatch handed back to ordinary flow without a confirmation. When
   * the player that flow waits on is not the Handoff Source, an undo boundary
   * keeps them from undoing the Handoff Source's responses.
   */
  private sealStageHandBack(handoffSourcePlayerIndex: number): void {
    if (this.state.gameOver) return
    const frame = this.engineStack.current()
    const view = this.engineStack.peekPendingView()
    const cursor = this.engineStack.peekPendingCursor()
    const waitingPlayerIndex = !frame || !view || !cursor
      ? this.state.currentPlayerIndex
      : view.request.kind === 'confirm-player-switch'
        ? view.request.fromPlayerIndex
        : this.effectiveOwnerIndexForFrame(frame, cursor.hostNodeId, view)
    if (waitingPlayerIndex !== handoffSourcePlayerIndex) this.appendHistoryWithUndoBoundary()
  }

  private returnTargetIndexForFrame(frame: EngineFrame): {
    playerIndex: number
    returnPlayerStack?: number[]
  } {
    const stack = frame.deferredPlayerSwitch?.returnPlayerStack ?? []
    if (stack.length === 0) return { playerIndex: frame.ownerPlayerIndex }
    return {
      playerIndex: stack[stack.length - 1]!,
      returnPlayerStack: stack.slice(0, -1),
    }
  }

  private pushNestedReturnPointForFrame(frame: EngineFrame, playerIndex: number): void {
    if (
      !frame.deferredPlayerSwitch?.confirmed ||
      frame.deferredPlayerSwitch.toPlayerIndex !== playerIndex ||
      playerIndex === frame.ownerPlayerIndex
    ) {
      return
    }
    const stack = frame.deferredPlayerSwitch.returnPlayerStack ?? []
    if (stack[stack.length - 1] === playerIndex) return
    this.engineStack.setDeferredPlayerSwitch({
      ...frame.deferredPlayerSwitch,
      returnPlayerStack: [...stack, playerIndex],
    })
  }

  private currentFrameOwnerPlayerId(defaultPlayerId?: string): string | undefined {
    const frame = this.engineStack.current()
    if (!frame) return defaultPlayerId
    return this.state.players[frame.ownerPlayerIndex]?.id ?? defaultPlayerId
  }

  private deferCurrentActionCompletion(): string | null {
    return this.engineStack.current()?.engine.deferPendingActionCompletion() ?? null
  }

  private runEngineSteps(): void {
    return this.withCtx(() => this.runEngineStepsInContext())
  }

  private runEngineStepsInContext(): void {
    const frame = this.engineStack.current()
    if (!frame || frame.ownerPlayerIndex === null || !frame.spaceId) return
    const space = this.getSpaceById(frame.spaceId)
    if (!this.state.players[frame.ownerPlayerIndex] || !space) return

    while (true) {
      const { nextNodeId, activeActionContext } = frame.engine.peekNextDriverStep()
      const effectivePlayerIndex = this.effectiveOwnerIndexForFrame(frame, nextNodeId)
      const frameOwnerPlayer = this.state.players[frame.ownerPlayerIndex]
      const player = this.state.players[effectivePlayerIndex]
      if (!frameOwnerPlayer || !player) return
      const animalCountBefore = this.getAnimalCount(player)
      this.syncDynamicActionSpaces()
      const step = this.trackAnimalAcquisitions(frame,
        () => frame.engine.proceed(this.buildEngineExecutionContext(player, space)))
      this.flushEngineLog()

      if (step.type === 'blocked' && step.mandatory === true) {
        if (!this.rehearsalTrace && this.markProvisionalHostBlocked(frame, step.nodeId)) return
        if (this.hasPausingAnytimeEntry() && frame.engine.offerBeforeAnytimeWindow(step.nodeId)) {
          frame.engine.flushEventTransaction({ actionHooks: this.actionHooks, state: this.state, player, space })
          this.flushEngineLog()
          return
        }
        this.engineStack.clearDeferredPlayerSwitch()
        const pendingSet = frame.engine.setEngineBlockedPending(step.nodeId, step.actionId ?? space.id)
        if (!pendingSet) throw new Error(`missing mandatory blocked engine node: ${step.nodeId}`)
        frame.engine.flushEventTransaction({ actionHooks: this.actionHooks, state: this.state, player, space })
        this.flushEngineLog()
        return
      }

      if (step.type === 'blocked' || step.type === 'done') {
        // Snapshot the relevant fields from the current frame BEFORE deciding
        // whether to pop. Completion may mutate the same frame's
        // engine, so we keep the frame on the stack for that branch.
        const visiblePlayerIndex = this.visiblePlayerIndexForFrame(frame)
        const returnTarget = step.type === 'done'
          ? { playerIndex: frame.ownerPlayerIndex }
          : this.returnTargetIndexForFrame(frame)
        // Stage frames hand off at the next interaction from their Handoff
        // Source; completing one never returns control to its owner.
        if (frame.reason !== 'stage-hook' && visiblePlayerIndex !== returnTarget.playerIndex) {
          this.engineStack.setDeferredPlayerSwitch({
            fromPlayerIndex: visiblePlayerIndex,
            toPlayerIndex: returnTarget.playerIndex,
            returnPlayerStack: returnTarget.returnPlayerStack,
          })
          frame.engine.flushEventTransaction({ actionHooks: this.actionHooks, state: this.state, player, space })
          this.flushEngineLog()
          this.startConfirmPlayerSwitch(visiblePlayerIndex, returnTarget.playerIndex)
          return
        }
        if (step.type === 'done') this.engineStack.clearDeferredPlayerSwitch()
        const ownerIdx = frame.ownerPlayerIndex
        if (frame.stageResume && frame.stageResume.hook !== 'onReorganizeComplete') {
          const animalOwnerIndex = this.state.players.findIndex(candidate => this.hasPendingAnimals(candidate))
          if (animalOwnerIndex !== -1) {
            // Keep the completed stage frame until animal handling resumes it.
            // A choice callback may have gained animals before this driver ran.
            this.startReorganizeSubFlow(animalOwnerIndex,
              frame.stageResume.hook === 'onBreedPhase' ? 'harvest-breed' : 'anytime')
            return
          }
        }
        if (frame.harvestSettlementResume) {
          const animalOwnerIndex = this.state.players.findIndex(candidate => this.hasPendingAnimals(candidate))
          if (animalOwnerIndex !== -1) {
            this.startReorganizeSubFlow(animalOwnerIndex, 'anytime')
            return
          }
          this.finalizeActionLog(frameOwnerPlayer)
          this.engineStack.pop()
          if (frame.harvestSettlementResume.kind === 'heating') {
            this.finishHeatingSettlement(ownerIdx, frame.harvestSettlementResume)
          } else {
            this.startFeedSubFlow(ownerIdx, frame.harvestSettlementResume.remaining,
              frame.harvestSettlementResume.foodUsed, frame.harvestSettlementResume.feedQueue)
            const feedingFrame = this.engineStack.current()!
            feedingFrame.harvestSettlementResume = frame.harvestSettlementResume
            if (this.hasNewFeedingOpportunity(frameOwnerPlayer, frame.harvestSettlementResume.opportunityBaseline)) return
            this.engineStack.pop()
            this.finishFeedingSettlement(ownerIdx, frame.harvestSettlementResume)
          }
          return
        }
        if (this.stageDispatch.completeFrameIfStage(frame)) return
        if (this.hasPendingAnimals(frameOwnerPlayer)) {
          const originIdx = this.turnOwnerPlayerIndex ?? ownerIdx
          this.engineStack.pop()
          this.startReorganizeSubFlow(ownerIdx, 'anytime', {
            originPlayerIndex: originIdx,
            triggerActionId: this.endTurnTriggerActionId(frame),
            animalAcquisition: this.takeAnimalAcquisition(frame, frameOwnerPlayer.id),
          })
          return
        }
        if (this.turnOwnerPlayerIndex !== null) {
          const ownerIndexLocal = this.turnOwnerPlayerIndex
          const triggerActionId = this.endTurnTriggerActionId(frame)
          this.finalizeActionLog(frameOwnerPlayer)
          this.engineStack.pop()
          this.continueEndTurnHooks(ownerIndexLocal, triggerActionId)
          return
        }
        this.finalizeActionLog(frameOwnerPlayer)
        this.engineStack.pop()
        // A flow outside any turn (an anytime action from an idle work turn) can
        // leave the player to move with a new extra-turn opportunity.
        if (this.engineStack.depth() === 0) roundPhase.startPendingExtraTurnIfAny(this)
        return
      }

      if (step.type === 'choice') {
        this.refreshPendingInteractionRequest()
        step.choice.options = this.engineStack.peekPendingView()?.choices ?? step.choice.options
        // An action that needs the player to arrange animals (a `reorganize`
        // leaf, or `breed` under last-harvest enforcement) returns an
        // `animal-reorg` request, which surfaces here as a choice step.
        // Detect it via the host's pending request and hand the
        // reorganization to the reorganize sub-flow pushed on top of this
        // frame. The host settles now; its completion reactions run once
        // when this frame resumes, after the reorganization. A host
        // `reorganize` keeps all of its listener phases, so the sub-flow
        // leaf only performs the interaction.
        // Read public wait data through PendingView and resume metadata through PendingCursor.
        const pendingView = this.engineStack.peekPendingView()
        const pendingCursor = this.engineStack.peekPendingCursor()
        const hostRequestKind = pendingView?.request.kind ?? null
        if (pendingView?.syntheticKind === 'before-action-anytime') return
        const isReorgSubFlow =
          frame.source.kind === 'flow'
          && (frame.source.flow as { actionId?: string }).actionId === 'reorganize'
        if (hostRequestKind === 'animal-reorg' && !isReorgSubFlow) {
          const pIdx = this.effectiveOwnerIndexForFrame(
            frame,
            pendingCursor?.hostNodeId,
            pendingView,
          )
          const hostActionId = this.deferCurrentActionCompletion()
          const trigger = frame.stageResume?.hook === 'onBreedPhase'
            ? 'harvest-breed'
            : 'anytime'
          this.startReorganizeSubFlow(pIdx, trigger, {
            hostOwnedListenerPhases: hostActionId === 'reorganize',
            animalAcquisition: pendingContextSnapshot(pendingCursor)?.actionContext?.animalAcquisition === true,
          })
          return
        }
        // Synthetic interaction-only frames (the `__interaction_only__`
        // leaf-flow frames pushed by start* triggers — confirm-next-player /
        // confirm-player-switch / feed / dev-fence-select) must NOT enter
        // the auto-resolve path below. Their engine has no registered
        // handler for `__interaction_only__`, so `resolveChoice` would
        // silently no-op without resolving the pending host and the
        // next `proceed()` would surface the same step again — an infinite
        // loop. The pending envelope itself is the source of truth;
        // yield to the client and wait for the matching resolveChoice
        // command. Predicate `isSyntheticInteractionFrame` (S-2) replaces
        // the previous hard-coded kind list so future synthetic frames
        // (Task 11+) inherit the right behaviour automatically.
        if (isSyntheticInteractionFrame(frame) && pendingView?.syntheticKind) {
          if (
            frame.reason === 'post-reap-anytime' &&
            this.engineStack.peekPendingView()?.syntheticKind === 'post-reap-anytime'
          ) {
            frame.engine.flushEventTransaction({ actionHooks: this.actionHooks, state: this.state, player, space })
            this.flushEngineLog()
            if (!this.hasPausingAnytimeEntry()) {
              const ownerPlayerIndex = frame.ownerPlayerIndex
              this.engineStack.pop()
              this.continuePostReapAnytimeWindow(ownerPlayerIndex)
            }
          }
          return
        }
        // Reorganize confirmations carry the zone assignment in the resolve
        // payload. Even when only "confirm" is offered (harvest/return-home),
        // this cannot use the generic single-option auto-resolve path.
        if (hostRequestKind === 'animal-reorg') {
          return
        }
        // Lazy confirmation: if we silently switched players and now hit a choice,
        // show confirmPlayerSwitch first. The parent pending host stays unresolved in the engine.
        if (frame.reason !== 'stage-hook') {
          const choiceOwnerIndex = this.effectiveOwnerIndexForFrame(
            frame,
            pendingCursor?.hostNodeId,
            pendingView,
          )
          const visiblePlayerIndex = frame.deferredPlayerSwitch?.confirmed
            ? frame.deferredPlayerSwitch.toPlayerIndex
            : frame.deferredPlayerSwitch?.fromPlayerIndex ?? frame.ownerPlayerIndex
          if (choiceOwnerIndex !== visiblePlayerIndex) {
            const returnPlayerStack = frame.deferredPlayerSwitch?.returnPlayerStack
            this.engineStack.setDeferredPlayerSwitch({
              fromPlayerIndex: visiblePlayerIndex,
              toPlayerIndex: choiceOwnerIndex,
              returnPlayerStack,
            })
          }
          if (frame.deferredPlayerSwitch && !frame.deferredPlayerSwitch.confirmed) {
            const { fromPlayerIndex, toPlayerIndex } = frame.deferredPlayerSwitch
            frame.engine.flushEventTransaction({ actionHooks: this.actionHooks, state: this.state, player, space })
            this.flushEngineLog()
            this.startConfirmPlayerSwitch(fromPlayerIndex, toPlayerIndex)
            return
          }
        }
        const selectionPrompt = hostRequestKind === 'farm-select' ||
          hostRequestKind === 'selection' ||
          !!this.isSelectionPromptKey(pendingView?.promptKey)
        const pendingActionId = pendingCursor?.pendingActionId
        const pendingActionCanResolve = pendingActionId
          ? this.registry.get(pendingActionId)?.resolveChoice !== undefined
          : false
        const externalResolution = !selectionPrompt &&
          frame.engine.hasPendingHostRequiringExternalResolution(pendingActionCanResolve)
        const explicitChoice = pendingView?.request.kind === 'choice' && pendingView.request.requiresExplicitChoice
        const autoResolves = !selectionPrompt && !externalResolution && !explicitChoice &&
          step.choice.options.length === 1 && step.choice.options[0]?.disabled !== true
        // Stage frames hand off only before a choice that will actually prompt.
        if (!autoResolves && this.handOffStagePrompt(frame, player, space)) return
        if (selectionPrompt) {
          frame.engine.flushEventTransaction({ actionHooks: this.actionHooks, state: this.state, player, space })
          this.flushEngineLog()
          return
        }
        if (externalResolution || explicitChoice) return
        if (step.choice.options.length === 1) {
          let autoOptions = step.choice.options
          while (autoOptions.length === 1) {
            const auto = autoOptions[0]
            if (auto?.disabled === true) return
            const resolvedActionId = this.peekHostPendingActionId()
            const resolvedSourceCard = this.peekPendingSourceCard()
            const result = this.trackAnimalAcquisitions(frame, () => frame.engine.resolveChoice(
              auto.value,
              this.buildEngineExecutionContext(player, space),
            ))
            this.flushEngineLog()
            if (result.type === 'flow') {
              this.pushNestedReturnPointForFrame(frame, effectivePlayerIndex)
            }
            if (result.type === 'ok' && resolvedActionId && !isInjectedAnytimeResult(result)) {
              this.recordActionResultDetails(result, frameOwnerPlayer.id, player.id, resolvedSourceCard)
              this.flushLeafActionDetail(resolvedActionId, false)
            }
            if (result.type === 'request' && result.request.kind === 'choice') {
              const requestOptions = result.request.options
              if (!result.request.requiresExplicitChoice && requestOptions.length === 1) {
                if (requestOptions[0]?.disabled === true) {
                  this.handOffStagePrompt(frame, player, space)
                  return
                }
                autoOptions = requestOptions
                continue
              }
              // The follow-up pending host now lives on the engine's tree
              // (applyInteractionRequest -> pending envelope). The previous
              // GameCore pending-field mirror is gone (Task 10): every
              // consumer reads the live pending envelope.
              this.handOffStagePrompt(frame, player, space)
              return
            }
            if (result.type === 'fail') {
              if (this.blockFailedMandatoryAction()) return
              if (!frame.stageResume) {
                this.cleanupFailedWorkerPlacement(space, player, activeActionContext)
              }
              endTurnScope(frameOwnerPlayer)
              this.engineStack.pop()
              this.actionStartIndex = null
              this.actionStartPlayerSnapshot = null
              delete player._activeActionBonusSources
              this.turnOwnerPlayerIndex = null
              return
            }
            if (this.getAnimalCount(player) > animalCountBefore &&
              !(result.type === 'ok' && result.internalChildren?.afterHostListeners?.some((child) => child.actionId === 'reorganize'))) {
              const pIdx = effectivePlayerIndex
              frame.engine.flushEventTransaction({ actionHooks: this.actionHooks, state: this.state, player, space })
              this.flushEngineLog()
              this.startReorganizeSubFlow(pIdx,
                frame.stageResume?.hook === 'onBreedPhase' ? 'harvest-breed' : 'anytime')
              return
            }
            break
          }
          continue
        }
        // The pending host that produced this `step.type === 'choice'`
        // is the canonical source of the pending interaction (Task 10).
        // Yield to the client; `buildInteraction()` derives the response
        // shape from the pending envelope.
        frame.engine.flushEventTransaction({ actionHooks: this.actionHooks, state: this.state, player, space })
        this.flushEngineLog()
        return
      }

      if (step.type === 'ok' && step.result.type === 'fail') {
        if (!frame.stageResume) {
          this.cleanupFailedWorkerPlacement(space, player, activeActionContext)
        }
        endTurnScope(frameOwnerPlayer)
        this.engineStack.pop()
        this.actionStartIndex = null
        this.actionStartPlayerSnapshot = null
        delete player._activeActionBonusSources
        this.turnOwnerPlayerIndex = null
        return
      }

      if (step.type === 'ok' && step.result.type === 'flow') {
        this.pushNestedReturnPointForFrame(frame, effectivePlayerIndex)
      }

      if (
        step.type === 'ok' &&
        step.result.type === 'ok' &&
        !isInjectedAnytimeResult(step.result)
      ) {
        this.recordActionResultDetails(step.result, frameOwnerPlayer.id, player.id, step.sourceCard)
        this.flushLeafActionDetail(step.actionId, false)
      }

      // `breed` with newborns returns `'ok'`, so its completion reactions run
      // on the post-breeding state before the generic
      // `getAnimalCount > before` check below starts the reorganize
      // sub-flow. An `animal-reorg` request (last-harvest enforcement without
      // newborns) is handled in the `step.type === 'choice'` block above.

      if (this.getAnimalCount(player) > animalCountBefore &&
        !(step.type === 'ok' && step.result.type === 'ok' &&
          step.result.internalChildren?.afterHostListeners?.some((child) => child.actionId === 'reorganize'))) {
        const pIdx = effectivePlayerIndex
        frame.engine.flushEventTransaction({ actionHooks: this.actionHooks, state: this.state, player, space })
        this.flushEngineLog()
        // Parent frame stays on the stack; reorganize sub-flow is pushed on
        // top. When it completes, StageDispatch resumes onReorganizeComplete
        // and calls back into the reorganize continuation.
        this.startReorganizeSubFlow(pIdx, 'anytime', {
          harvestBreedPlacementMinimums: step.type === 'ok' && step.result.type === 'ok'
            ? step.result.extraData?.harvestBreedPlacementMinimums
            : undefined,
        })
        return
      }
    }
  }

  getState(): SessionResponse {
    return this.withCtx(() => this.respond())
  }

  /**
   * Returns true when at least one global action hook or card listener for the
   * `isDoable` phase explicitly vetoes the action. It starts from `true` so
   * base unavailability does not masquerade as a listener veto.
   */
  private listenersVetoIsDoable(player: PlayerState, space: ActionSpace): boolean {
    return isActionVetoedInFlowContext({ actionHooks: this.actionHooks, state: this.state, player, space, actionId: space.id })
  }

  private isActionSpaceAvailableToPlayer(player: PlayerState, space: ActionSpace): boolean {
    return canProjectActionEntry(this.state, player, space, {
      actionHooks: this.actionHooks,
      isActionDoable: (entry, baseDoable) => this.applyIsDoableCheck(player, entry, baseDoable),
    })
  }

  getAvailableActions(playerIndex: number): { spaceId: string; nameKey: string }[] {
    return this.withCtx(() => this.getAvailableActionsInContext(playerIndex))
  }

  private getAvailableActionsInContext(playerIndex: number): { spaceId: string; nameKey: string }[] {
    const player = this.state.players[playerIndex]
    if (!player) return []
    return this.state.actionSpaces
      .filter((space) =>
        this.isActionSpaceAvailableToPlayer(player, space) &&
        !this.isFailedAuthoritativeCommand(normalizedCommand(
          'action',
          playerIndex,
          { spaceId: space.id },
        )),
      )
      .map((space) => ({ spaceId: space.id, nameKey: space.nameKey }))
  }

  /**
   * Compute which action spaces can be executed by the current player.
   * Returns a map of spaceId -> isExecutable for all action spaces.
   */
  getActionAvailability(playerIndex: number): Record<string, boolean> {
    return this.withCtx(() => this.getActionAvailabilityInContext(playerIndex))
  }

  private getActionAvailabilityInContext(playerIndex: number): Record<string, boolean> {
    const player = this.state.players[playerIndex]
    if (!player) return {}
    const availability = computeActionEntryAvailability(this.state, player, {
      actionHooks: this.actionHooks,
      isActionDoable: (space, baseDoable) => this.applyIsDoableCheck(player, space, baseDoable),
    })
    for (const spaceId of Object.keys(availability)) {
      if (this.isFailedAuthoritativeCommand(normalizedCommand(
        'action',
        playerIndex,
        { spaceId },
      ))) availability[spaceId] = false
    }
    return availability
  }

  getCardAvailability(
    playerIndex: number,
    actionAvailability = this.getActionAvailability(playerIndex),
  ): Record<string, boolean> {
    return this.withCtx(() => this.getCardAvailabilityInContext(playerIndex, actionAvailability))
  }

  private getCardAvailabilityInContext(
    playerIndex: number,
    actionAvailability = this.getActionAvailabilityInContext(playerIndex),
  ): Record<string, boolean> {
    const player = this.state.players[playerIndex]
    if (!player) return {}

    const canUseMinorImprovement =
      actionAvailability['meeting-place'] === true ||
      actionAvailability['wish-children'] === true
    const canUseImprovementAny =
      actionAvailability['major-improvement'] === true ||
      actionAvailability['house-redevelopment'] === true

    const occupationCosts: { spaceId: string; cost: Partial<Resource> }[] = []
    if (actionAvailability.lessons === true) {
      occupationCosts.push({
        spaceId: 'lessons',
        cost: getOccupationActionCost(player, 'lessons'),
      })
    }
    if (actionAvailability['lessons-4'] === true) {
      occupationCosts.push({
        spaceId: 'lessons-4',
        cost: getOccupationActionCost(player, 'lessons-4'),
      })
    }

    const result: Record<string, boolean> = {}

    player.occupationHand.forEach((occupationId) => {
      result[`occupation:${occupationId}`] = occupationCosts.some(({ spaceId, cost }) =>
        isOccupationPlayable(this.state, player, occupationId, cost, spaceId, this.actionHooks),
      )
    })

    const query = { state: this.state, player, actionHooks: this.actionHooks }
    const { canBuyFromMinorHand } = createImprovementChoiceQuery({ ...query, sourceCard: 'improvement', actionContext: {} })
    player.minorHand.forEach((improvementId) => {
      const basePlayable = canBuyFromMinorHand(improvementId)
      const improvement = getMinorImprovement(improvementId) ?? undefined
      result[`minor:${improvementId}`] =
        (canUseMinorImprovement &&
          basePlayable &&
          isMinorImprovementEligibleForAction(improvement, ['minor'])) ||
        (canUseImprovementAny &&
          basePlayable &&
          isMinorImprovementEligibleForAction(improvement, ['major', 'minor']))
    })

    const { canBuyFromMajorSupply } = createImprovementChoiceQuery({ ...query, sourceCard: 'improvement-any' })
    getAvailableMajorImprovementIds(this.state).forEach((improvementId) => {
      result[`major:${improvementId}`] = canUseImprovementAny && canBuyFromMajorSupply(improvementId)
    })

    return result
  }

  getPastureCapacities(): Record<string, Record<string, number>> {
    return this.withCtx(() => {
      const result: Record<string, Record<string, number>> = {}
      this.state.players.forEach((player, idx) => {
        const zones = playerBoard(this.state, idx).animals.zones()
        result[player.id] = Object.fromEntries(
          zones.filter((z) => z.zoneType === 'pasture').map((z) => [z.id, z.capacity]),
        )
      })
      return result
    })
  }

  takeAction(playerIndex: number, spaceId: string): SessionResponse {
    return this.runAuthoritativeCommand(
      'action',
      playerIndex,
      { spaceId },
      core => roundPhase.takeAction(core, playerIndex, spaceId),
    )
  }

  takeSpecialAction(
    playerIndex: number,
    cardId: string,
    actionId: MoorSpecialActionId,
    payload?: MoorSpecialActionPayload,
  ): SessionResponse {
    return this.runAuthoritativeCommand(
      'specialAction',
      playerIndex,
      { cardId, actionId, payload },
      (core, { payload }) => roundPhase.takeSpecialAction(core, playerIndex, cardId, actionId, payload),
    )
  }

  /** S2 Task 10 part 4: thin delegator — body lives in `phases/round.ts`. */
  takeAnytimeAction(playerIndex: number, actionId: string): SessionResponse {
    return this.runAuthoritativeCommand(
      'anytime',
      playerIndex,
      { actionId },
      core => roundPhase.takeAnytimeAction(core, playerIndex, actionId),
    )
  }

  resolveOrdinaryCardDrawChoice(
    playerIndex: number,
    choiceId: string,
    keepCardId: string,
  ): SessionResponse {
    return this.runAuthoritativeCommand(
      'ordinaryDrawKeep',
      playerIndex,
      { choiceId, keepCardId },
      core => {
        const player = core.state.players[playerIndex]
        if (!player) return core.respond(false, 'invalid player')
        const result = resolveOrdinaryCardDrawChoice(core.state, {
          playerId: player.id,
          choiceId,
          keepCardId,
        })
        if (!result.ok) return core.respond(false, result.error)
        roundPhase.startPendingExtraTurnIfAny(core)
        return core.respond(true, undefined, result.privateEvents)
      },
    )
  }

  private rejectInput(error: string): SessionResponse {
    if (this.activeCommandSettlement) this.activeCommandSettlement.rejectedInput = error
    return this.respond(false, error)
  }

  /**
   * `playerResponse` is false only for a system decline after a provisional
   * rollback: it neither records undo history nor makes a Handoff Source.
   */
  private resolveEngineChoice(
    playerIndex: number,
    value: string,
    playerResponse: boolean,
    payload?: Record<string, unknown>,
  ): SessionResponse {
    const view = this.engineStack.peekPendingView()
    const cursor = this.engineStack.peekPendingCursor()
    const frame = this.engineStack.current()
    const pendingPlayerIndex = frame
      ? this.effectiveOwnerIndexForFrame(frame, cursor?.hostNodeId, view)
      : -1
    const pendingOptions = view?.choices ?? []
    const pendingSourceCard = view?.sourceCard ?? choicesSourceCard(pendingOptions)
    // 'choice' (typed), 'animal-reorg' (pending-envelope commit pathway), and any
    // ChoiceNode-emitted untyped request all flow through the engine's
    // resolveChoice path. Composite-node and optional-host emissions are
    // also accepted: those don't carry a special node but the engine
    // has a pending choice on the host node itself.
    // 'feed' / 'confirm-next-player' / 'confirm-player-switch' are
    // dispatched by the public `resolveChoice` to dedicated handlers and
    // never reach this method.
    const requestKind = view?.request.kind
    const isResolveChoiceTarget =
      requestKind === 'choice' ||
      requestKind === 'animal-reorg' ||
      requestKind === 'select-trigger'
    if (!isResolveChoiceTarget || pendingPlayerIndex !== playerIndex) {
      return this.rejectInput('no pending choice for this player')
    }
    // Reject attempts to resolve a choice with an option that's been marked disabled
    // (e.g. B3 Moonshine's "play" option when the player can't afford 2 food).
    const chosenOption = pendingOptions.find((o) => o.value === value)
    if (chosenOption?.disabled) {
      return this.rejectInput('option disabled')
    }
    if (!this.engine) return this.respond(false, 'no active engine')
    const player = this.state.players[pendingPlayerIndex]
    const space = this.getSpaceById(this.activeSpaceId)
    if (!player || !space) return this.respond(false, 'invalid state')

    const resolvedActionId = this.peekHostPendingActionId()
    const protectedDirectCancel = isProtectedActionCancel(resolvedActionId, value)

    if (playerResponse && !protectedDirectCancel) {
      this.pushHistory(false, frame?.undoBoundaryOnResolve === true)
    }
    const engine = this.engine
    const result = this.trackAnimalAcquisitions(frame, () => engine.resolveChoice(
      value,
      this.buildEngineExecutionContext(player, space),
      payload,
    ))
    if (playerResponse) this.recordAcceptedResponse(pendingPlayerIndex, result)
    this.flushEngineLog()
    if (frame && (result.type === 'flow' || (result.type === 'ok' && result.extraData?.cardChoiceFollowUp === true))) {
      this.pushNestedReturnPointForFrame(frame, pendingPlayerIndex)
    }
    if (result.type === 'ok' && resolvedActionId && !isInjectedAnytimeResult(result)) {
      this.recordActionResultDetails(
        result,
        this.currentFrameOwnerPlayerId(player.id),
        player.id,
        pendingSourceCard,
      )
      this.flushLeafActionDetail(resolvedActionId, false)
    }
    if (result.type === 'request' && result.request.kind === 'choice') {
      // The engine's `applyInteractionRequest` already wired the follow-up
      // pending envelope (with promptKey + promptParams + options) onto the
      // tree; no previous GameCore pending-field mirror is needed (Task 10).
      return this.respond()
    }
    if (result.type === 'fail') {
      if (result.disposition === 'rejected-input') {
        return this.rejectInput(result.errorKey ?? 'action failed')
      }
      if (this.blockFailedMandatoryAction()) return this.respond(false, result.errorKey ?? 'action failed')
      endTurnScope(this.state.players[frame?.ownerPlayerIndex ?? playerIndex] ?? player)
      this.engineStack.pop()
      this.actionStartIndex = null
      this.actionStartPlayerSnapshot = null
      delete player._activeActionBonusSources
      this.turnOwnerPlayerIndex = null
      return this.respond(false, result.errorKey ?? 'action failed')
    }
    this.deferPrivateEventDrainDepth += 1
    try {
      this.runEngineSteps()
    } finally {
      this.deferPrivateEventDrainDepth -= 1
    }
    return this.respond()
  }

  /**
   * Unified entry-point for resolving any pending envelope hosted on the
   * engineStack. Dispatches on the top-of-stack InteractionRequest's `kind`
   * discriminator so the previous `confirmNextPlayer` / `confirmPlayerSwitch` /
   * `confirmHarvestFeed` / `commitAnimalReorg` paths collapse into one
   * client-facing call. Plain `choice` interactions still route through
   * `resolveEngineChoice` after finite option validation.
   */
  resolveChoice(
    playerIndex: number,
    value: string,
    payload?: Record<string, unknown>,
  ): SessionResponse {
    return this.runAuthoritativeCommand(
      'choice',
      playerIndex,
      { value, payload },
      (core, { payload }) => core.resolveChoiceInContext(playerIndex, value, payload),
    )
  }

  private resolveChoiceInContext(
    playerIndex: number,
    value: string,
    payload?: Record<string, unknown>,
  ): SessionResponse {
    const envelope = this.engineStack.peekPendingEnvelope()
    const view = this.engineStack.peekPendingView()
    const cursor = this.engineStack.peekPendingCursor()
    const request = view?.request
    if (request && envelope && view) {
      const plan = planResolveChoiceSubmission({
        envelope,
        view,
        pendingActionId: cursor?.pendingActionId,
        value,
        payload,
        isFarmPrompt: !!this.isFarmPromptKey(view.promptKey),
        isSelectionPrompt: !!this.isSelectionPromptKey(view.promptKey),
      })
      if (!plan.ok) return this.rejectInput(plan.error)
      switch (plan.kind) {
        case 'confirm-next-player':
          return this.handleConfirmNextPlayerResolved(plan.nextPlayerIndex)
        case 'confirm-player-switch':
          if (playerIndex !== plan.fromPlayerIndex) {
            return this.rejectInput('no pending choice for this player')
          }
          return this.handleConfirmPlayerSwitchResolved(plan.fromPlayerIndex, plan.toPlayerIndex)
        case 'feed':
          return this.handleFeedResolved(playerIndex, plan.selections)
        case 'heating':
          return this.handleHeatingResolved(playerIndex, plan.selections, plan.fuelUsed)
        case 'post-reap-anytime':
          return this.handlePostReapAnytimeResolved(playerIndex)
        case 'cook-reserve':
          return this.handleReserveCookingResolved(playerIndex, payload)
        case 'engine-choice':
          return this.resolveEngineChoice(playerIndex, value, true, payload)
      }
    }
    return this.resolveEngineChoice(playerIndex, value, true, payload)
  }

  startDevFenceSelect(playerIndex: number): SessionResponse {
    return this.runAuthoritativeCommand(
      'devFenceSelect',
      playerIndex,
      {},
      core => core.startDevFenceSelectInContext(playerIndex),
    )
  }

  private startDevFenceSelectInContext(playerIndex: number): SessionResponse {
    if (this.state.gameOver) return this.respond(false, 'game is over')
    if (playerIndex !== this.state.currentPlayerIndex) return this.respond(false, 'not your turn')
    const player = this.state.players[playerIndex]
    if (!player) return this.respond(false, 'invalid player')
    if (this.engineStack.peekPendingEnvelope()) return this.respond(false, 'pending action exists')
    // Push a synthetic pending-only frame so `buildInteraction()` surfaces
    // the dev fence-select prompt via the same engineStack-driven path as
    // every other choice (Task 10).
    const options: ActionChoiceOption[] = [
        { value: 'confirm', labelKey: 'ui.interactionFenceConfirm' },
        { value: 'cancel', labelKey: 'ui.interactionFenceCancel' },
    ]
    this.pushPendingFrame({
      hostNodeId: this.nextSyntheticNodeId('interaction:dev-fence-select'),
      request: { kind: 'choice', options },
      choices: options,
      promptKey: 'ui.interactionFenceSelect',
      pendingActionId: INTERACTION_ONLY_ACTION_ID,
      ownerNodeId: null,
      contextSnapshot: {
        params: undefined,
        costs: undefined,
        costAttribution: undefined,
        sourceCard: undefined,
        actionContext: undefined,
      },
      effectiveOwnerPlayerId: player.id,
      syntheticKind: 'interaction-only',
    }, playerIndex, 'top-level')
    return this.respond()
  }

  private resolveHarvestExchangeBatch(
    player: PlayerState,
    selections: FeedSelections,
    offeredCatalog: readonly { sourceId: string; exchangeIndex: number }[],
    currentCatalog: ReturnType<typeof getExchangeCatalog>,
  ): ExchangeBatchEntry[] | undefined {
    const entries: ExchangeBatchEntry[] = []
    for (const selection of selections) {
      if (!selection.sourceId || !Number.isSafeInteger(selection.exchangeIndex) ||
        !Number.isSafeInteger(selection.count) || selection.count <= 0) {
        return undefined
      }
      const offered = offeredCatalog.some((entry) => entry.sourceId === selection.sourceId &&
        entry.exchangeIndex === selection.exchangeIndex)
      const resolved = offered ? currentCatalog.find((entry) => entry.sourceId === selection.sourceId &&
        entry.exchangeIndex === selection.exchangeIndex) : undefined
      if (!resolved) return undefined
      entries.push({
        trade: resolved.trade, count: selection.count,
        ...(resolved.window === 'harvest' ? { harvestRound: this.state.round } : {}),
      })
    }
    if (!validateExchangeBatch({ state: this.state, player, entries })) {
      return undefined
    }

    return entries
  }

  private handleReserveCookingResolved(playerIndex: number, payload?: Record<string, unknown>): SessionResponse {
    const interaction = this.buildInteraction()
    if (interaction.stateId !== 'wait' || interaction.request.kind !== 'animal-reorg'
      || interaction.playerIndex !== playerIndex || !interaction.request.reserveCooking
      || typeof payload?.requestKey !== 'string' || interaction.requestKey !== payload.requestKey) {
      return this.rejectInput('no matching reserve cooking offer')
    }
    const player = this.state.players[playerIndex]
    if (!player) return this.rejectInput('invalid player')
    const entries = resolveReserveCookingBatch({
      state: this.state, player, payload, offer: interaction.request.reserveCooking, actionHooks: this.actionHooks,
    })
    if (!entries) return this.rejectInput('invalid reserve cooking selections')
    return roundPhase.takeAnytimeAction(this, playerIndex, 'exchange', entries)
  }

  private handleFeedResolved(
    playerIndex: number,
    selections: FeedSelections,
  ): SessionResponse {
    const interaction = this.buildInteraction()
    const request = interaction.stateId === 'wait' ? interaction.request : undefined
    const frame = this.engineStack.current()
    if (request?.kind !== 'feed' || frame?.ownerPlayerIndex !== playerIndex) {
      return this.rejectInput('no pending feed')
    }
    const player = this.state.players[playerIndex]
    if (!player) return this.rejectInput('invalid player')
    const currentCatalog = getFeedExchangeCatalog(player, this.state, this.actionHooks)
    const offeredCatalog = request.exchangeCatalog ?? []
    const entries = this.resolveHarvestExchangeBatch(player, selections, offeredCatalog, currentCatalog)
    if (!entries) return this.rejectInput('invalid harvest feed selections')

    this.pushHistory()
    const resourcesConverted: Partial<Resource> = { ...(frame.harvestSettlementResume?.kind === 'feed' ? frame.harvestSettlementResume.resourcesConverted : {}) }
    for (const { trade, count } of entries) {
      for (const resource of REAL_RESOURCE_KEYS) {
        const amount = (trade.from[resource] ?? 0) * count
        if (amount > 0) resourcesConverted[resource] = (resourcesConverted[resource] ?? 0) + amount
      }
    }
    const harvestSettlementResume = {
      kind: 'feed' as const,
      remaining: request.remaining, foodUsed: request.foodUsed,
      feedQueue: request.feedQueue ?? [], resourcesConverted,
    }
    if (entries.length === 0) {
      this.engineStack.pop()
      this.finishFeedingSettlement(playerIndex, harvestSettlementResume)
      return this.respond()
    }
    const flow: ActionFlow = {
      type: 'leaf', actionId: 'exchange',
      actionContext: { submittedExchangeBatch: entries, harvestFeed: true },
    }
    const resources: Partial<Resource> = {}
    for (const resource of REAL_RESOURCE_KEYS) {
      resources[resource] = entries.reduce((amount, { trade, count }) =>
        amount + ((trade.to[resource] ?? 0) - (trade.from[resource] ?? 0)) * count, player.resources[resource] ?? 0)
    }
    frame.harvestSettlementResume = {
      ...harvestSettlementResume,
      opportunityBaseline: { anytimeIds: this.pausingAnytimeEntryIds(), resources },
    }
    this.engineStack.replaceCurrentFrameEngine(this.createFlowEngine(flow, playerIndex), { kind: 'flow', flow })
    this.runEngineSteps()
    return this.respond()
  }

  private finishFeedingSettlement(playerIndex: number, resume: Extract<NonNullable<EngineFrame['harvestSettlementResume']>, { kind: 'feed' }>): void {
    const player = this.state.players[playerIndex]
    if (!player) return
    const usedResources: Partial<Resource> = {
      ...resume.resourcesConverted,
      food: (resume.resourcesConverted.food ?? 0) + resume.foodUsed,
    }
    const foodUsed = Math.min(player.resources.food, resume.remaining)
    player.resources.food -= foodUsed
    usedResources.food = (usedResources.food ?? 0) + foodUsed
    const deficit = resume.remaining - foodUsed
    if (deficit > 0) {
      player.resources.begging += deficit
      usedResources.begging = (usedResources.begging ?? 0) + deficit
    }
    this.logHarvestResourceEntry('log.harvestFeedDetail', player, usedResources)
    this.startHeatingOrContinue(playerIndex, resume.feedQueue)
  }

  private handleHeatingResolved(
    playerIndex: number,
    selections: FeedSelections,
    fuelUsed: number,
  ): SessionResponse {
    const request = this.engineStack.peekPendingView()?.request
    const frame = this.engineStack.current()
    const player = this.state.players[playerIndex]
    if (request?.kind !== 'heating' || frame?.ownerPlayerIndex !== playerIndex || !player) {
      return this.rejectInput('no pending heating')
    }
    if (!Number.isSafeInteger(fuelUsed) || fuelUsed < 0) return this.rejectInput('invalid heating payment')
    const catalog = getExchangeCatalog({ player, state: this.state, actionHooks: this.actionHooks,
      windows: ['anytime'], includeBasicConversions: true })
    const entries = this.resolveHarvestExchangeBatch(player, selections, request.exchangeCatalog, catalog)
    if (!entries) return this.rejectInput('invalid heating exchange selections')
    const woodToFuel = entries.reduce((sum, { trade, count }) => sum + (
      trade.sourceId === BASIC_CONVERSION_SOURCE_ID && trade.from.wood === 1 && trade.to.fuel === 1 ? count : 0
    ), 0)
    const resume = { kind: 'heating' as const, fuelUsed, woodToFuel, feedQueue: request.feedQueue ?? [] }
    this.pushHistory()
    if (entries.length === 0) {
      this.engineStack.pop()
      this.finishHeatingSettlement(playerIndex, resume)
    } else {
      const flow: ActionFlow = { type: 'leaf', actionId: 'exchange', actionContext: { submittedExchangeBatch: entries } }
      frame.harvestSettlementResume = resume
      this.engineStack.replaceCurrentFrameEngine(this.createFlowEngine(flow, playerIndex), { kind: 'flow', flow })
      this.runEngineSteps()
    }
    return this.respond()
  }

  private finishHeatingSettlement(
    playerIndex: number,
    resume: Extract<NonNullable<EngineFrame['harvestSettlementResume']>, { kind: 'heating' }>,
  ): void {
    const player = this.state.players[playerIndex]
    if (!player) return
    const result = applyHeatingPayment(this.state, player, { fuelUsed: resume.fuelUsed }, resume.woodToFuel)
    appendImmediateEvents(this.state, [{
      type: 'harvest.heated',
      actorPlayerId: player.id,
      playerId: player.id,
      required: result.required,
      fuelUsed: result.fuelUsed,
      woodToFuel: result.woodToFuel,
      sickWorkerIds: result.sickWorkerIds,
    }])

    this.continueHarvestFeedingQueue(resume.feedQueue)
  }

  private handlePostReapAnytimeResolved(playerIndex: number): SessionResponse {
    const frame = this.engineStack.current()
    if (
      frame?.reason !== 'post-reap-anytime' ||
      frame.ownerPlayerIndex !== playerIndex
    ) {
      return this.respond(false, 'no pending post-reap anytime window')
    }
    this.pushHistory()
    this.engineStack.pop()
    return this.continuePostReapAnytimeWindow(playerIndex)
  }

  /** S2 Task 10 part 3: thin delegator — body lives in `phases/round.ts`. */
  private handleConfirmPlayerSwitchResolved(
    fromPlayerIndex: number,
    toPlayerIndex: number,
  ): SessionResponse {
    return roundPhase.handleConfirmPlayerSwitchResolved(this, fromPlayerIndex, toPlayerIndex)
  }

  /** S2 Task 10 part 3: thin delegator — body lives in `phases/round.ts`. */
  private handleConfirmNextPlayerResolved(nextPlayerIndex: number): SessionResponse {
    return roundPhase.handleConfirmNextPlayerResolved(this, nextPlayerIndex)
  }

  private continueAllWorkersPlacedHooks(orderOffset = 0, extra?: StageResumeState['extra']): SessionResponse {
    // No work turn follows this window, so a Guest granted from here on is placed at once.
    this.state.workEndWindowRound = this.state.round
    const playerOrder = extra?.playerOrder ?? roundPhase.startPlayerOrder(this.state)
    if (this.stageDispatch.continueReactionWindow('onAllWorkersPlaced', playerOrder, orderOffset)) {
      return this.respond()
    }
    return roundPhase.performRoundEnd(this)
  }

  /** S2 Task 10 part 7: thin delegator — body lives in `phases/round.ts`. */
  performRoundEnd(): SessionResponse {
    return this.runAuthoritativeCommand('performRoundEnd', null, {}, core => {
      if (!roundPhase.roundWorkComplete(core.state, core.actionHooks)) return core.respond(false, 'not all workers used')
      if (core.peekEnginePendingEnvelope()) return core.respond(false, 'pending action exists')
      return core.continueAllWorkersPlacedHooks()
    })
  }

  /**
   * A return-home or round-end window (#2039): a frozen-order reaction window,
   * clockwise from the Start Player. The step that follows a window runs once,
   * after the window completes.
   */
  private continueStartPlayerWindow(
    hook: 'onBeforeReturnHome' | 'onStartReturnHome' | 'onReturnHome' | 'onAfterReturnHome' | 'onRoundEnd' | 'onAfterRoundEnd',
    orderOffset: number,
    extra: StageResumeState['extra'] | undefined,
  ): boolean {
    const playerOrder = extra?.playerOrder ?? roundPhase.startPlayerOrder(this.state)
    return this.stageDispatch.continueReactionWindow(hook, playerOrder, orderOffset)
  }

  private continueBeforeReturnHomeHooks(orderOffset = 0, extra?: StageResumeState['extra']): SessionResponse {
    if (this.continueStartPlayerWindow('onBeforeReturnHome', orderOffset, extra)) return this.respond()
    appendImmediateEvents(this.state, [{ type: 'work.ended' }])
    recordReturnHomePlacements(this.state)
    for (const returned of returnSupplyWorkers(this.state)) {
      appendImmediateEvents(this.state, [{
        type: 'worker.returned',
        workers: returned.workers,
        to: returned.disposition === 'remove-from-game' ? 'removed' : 'supply',
      }])
    }
    return this.continueStartReturnHomeHooks()
  }

  private continueStartReturnHomeHooks(orderOffset = 0, extra?: StageResumeState['extra']): SessionResponse {
    if (this.continueStartPlayerWindow('onStartReturnHome', orderOffset, extra)) return this.respond()
    return this.continueReturnHomeHooks()
  }

  private continueReturnHomeHooks(orderOffset = 0, extra?: StageResumeState['extra']): SessionResponse {
    if (this.continueStartPlayerWindow('onReturnHome', orderOffset, extra)) return this.respond()
    this.returnWorkersHome()
    return this.continueAfterReturnHomeHooks()
  }

  /** Ordinary people come home, Guests and held workers leave, and the work-phase records clear. */
  private returnWorkersHome(): void {
    // Guests leave with the cleared spaces but go back to the general supply, not home.
    const returnedWorkers = this.state.actionSpaces.flatMap((space) =>
      (space.takenBy ?? []).filter((worker) => !worker.synthetic && !isGuestWorkerId(worker.workerId)).map((worker) => ({
        playerId: worker.playerId,
        workerId: worker.workerId,
      })),
    )
    if (returnedWorkers.length > 0) {
      appendImmediateEvents(this.state, [{
        type: 'worker.returned',
        workers: returnedWorkers,
        to: 'home',
      }])
    }
    this.state.players.forEach((p) => clearWorkPhaseBuildingResources(this.state, p.id))
    recoverInfirmaryWorkers(this.state)
    resetMoorSpecialActionCards(this.state)
    // workersAvailable is derived from workers[]; clearing takenBy returns workers home.
    this.state.actionSpaces.forEach((s) => { s.takenBy = [] })
    clearAllLinkedSpaceBlocks(this.state)
    // Release any workers that cards were holding (e.g. C022_BasketChair).
    for (const p of this.state.players) {
      const cardStates = p.cardStates ?? {}
      for (const cardId of Object.keys(cardStates)) {
        releaseWorkerFromCard(p, cardId)
      }
    }
    appendImmediateEvents(this.state, returnGuests(this.state).map(({ playerId, guest }) => ({
      type: 'guest.voided' as const,
      playerId,
      guestId: guest.id,
      cardId: guest.sourceCardId,
    })))
  }

  private continueAfterReturnHomeHooks(orderOffset = 0, extra?: StageResumeState['extra']): SessionResponse {
    if (this.continueStartPlayerWindow('onAfterReturnHome', orderOffset, extra)) return this.respond()
    const pendingAnimal = this.state.players.findIndex((p) => this.hasPendingAnimals(p))
    if (pendingAnimal !== -1) {
      this.startReorganizeSubFlow(pendingAnimal, 'returning-home')
      return this.respond()
    }

    if (harvestRounds.includes(this.state.round)) {
      return this.startHarvest()
    }
    return this.finalizeRound()
  }

  /** S2 Task 11: thin delegators — bodies live in `phases/harvest.ts`. */
  private startHarvest(): SessionResponse { return harvestPhase.startHarvest(this) }
  private startBreedPhase(): SessionResponse { return harvestPhase.startBreedPhase(this) }

  private continueAfterFeedingPhase(orderOffset = 0, extra?: StageResumeState['extra']): SessionResponse {
    const playerOrder = extra?.playerOrder ?? this.getHarvestPlayerIndices()
    if (this.stageDispatch.continueReactionWindow('onEndHarvestFeedingPhase', playerOrder, orderOffset)) {
      return this.respond()
    }
    this.state.roundPhase = 'breeding'
    appendImmediateEvents(this.state, [{
      type: 'harvest.phaseStarted',
      harvestPhase: 'breeding',
    }])
    const harvestOrder = this.getHarvestPlayerIndices()
    this.state.harvestBreedSummary = {}
    this.state.harvestBreedPlacement = {}

    // E58 LunchtimeBeer-style cards opt out of breeding for the current round.
    const breedOrder = harvestOrder.filter((index) => {
      const p = this.state.players[index]
      return p ? !this.hasPassFieldAndBreed(p) : false
    }).map((index, order) => ({ index, order }))
      .sort((left, right) => {
        const leftPlayer = this.state.players[left.index]
        const rightPlayer = this.state.players[right.index]
        const leftPriority = leftPlayer ? getHarvestBreedOrderPriority(this.state, leftPlayer) : 0
        const rightPriority = rightPlayer ? getHarvestBreedOrderPriority(this.state, rightPlayer) : 0
        return leftPriority - rightPriority || left.order - right.order
      })
      .map((entry) => entry.index)
    const flow = this.buildHarvestBreedFlow(harvestOrder, breedOrder)
    if (flow) {
      this.stageDispatch.startFlow(flow, 'onBreedPhase', 0)
      return this.respond()
    }
    return this.continueEndHarvestEffects()
  }

  private buildHarvestBreedFlow(harvestOrder: number[], breedOrder: number[]): ActionFlow | null {
    const children: ActionFlow[] = []
    for (const index of harvestOrder) {
      const p = this.state.players[index]
      if (!p) continue
      const gainedAnimalDuringFeeding = this.state.events.some((event) =>
        event.type === 'harvest.feedConverted'
        && event.round === this.state.round
        && event.playerId === p.id
        && animalKeysForState(this.state).some((animal) => (event.food[animal] ?? 0) > 0),
      )
      if (gainedAnimalDuringFeeding && this.hasPendingAnimals(p)) {
        children.push({
          type: 'leaf',
          actionId: 'reorganize',
          actionContext: { trigger: 'harvest-breed' },
          targetPlayerId: p.id,
        })
      }
    }
    for (const index of breedOrder) {
      const p = this.state.players[index]
      if (!p) continue
      children.push({ ...breedLeaf('harvest'), targetPlayerId: p.id })
    }
    if (children.length === 0) return null
    if (children.length === 1) {
      return children[0]
    }
    return { type: 'seq', children }
  }

  /** S2 Task 10 part 7: thin delegator — body lives in `phases/round.ts`. */
  private finalizeRound(): SessionResponse { return roundPhase.finalizeRound(this) }

  private continueRoundEndHooks(orderOffset = 0, extra?: StageResumeState['extra']): SessionResponse {
    if (this.continueStartPlayerWindow('onRoundEnd', orderOffset, extra)) return this.respond()
    return this.continueAfterRoundEnd()
  }

  private continueAfterRoundEnd(orderOffset = 0, extra?: StageResumeState['extra']): SessionResponse {
    if (this.continueStartPlayerWindow('onAfterRoundEnd', orderOffset, extra)) return this.respond()
    if (this.state.players.length === 1 && this.state.farmersOfTheMoor) {
      this.state.farmersOfTheMoor.soloRetentionPaid = false
    }
    this.state.players.forEach((p) => {
      for (const w of p.workers) {
        if (w.isActive) w.isNewborn = false
      }
    })
    if (this.state.round >= 14) {
      return this.continueBeforeEndGameHooks()
    }
    return this.continueBeforeStartOfTurn()
  }

  private continueBeforeEndGameHooks(orderOffset = 0, extra?: StageResumeState['extra']): SessionResponse {
    const playerOrder = extra?.playerOrder ?? roundPhase.startPlayerOrder(this.state)
    if (this.stageDispatch.continueReactionWindow('onBeforeEndGame', playerOrder, orderOffset)) {
      return this.respond()
    }
    return this.continuePreScoringWindow()
  }

  private continuePreScoringWindow(playerIndex = 0): SessionResponse {
    for (let currentPlayerIndex = playerIndex; currentPlayerIndex < this.state.players.length; currentPlayerIndex += 1) {
      this.state.currentPlayerIndex = currentPlayerIndex
      const entries = this.buildAnytimeEntries({ preScoringOnly: true })
      if (entries.length === 0) continue
      const flow: ActionFlow = {
        type: 'xor',
        optional: true,
        promptKey: 'ui.interactionOptionalAction',
        children: entries.map(({ descriptor, flow: entryFlow }) => ({
          ...tagInjectedAnytimeFlow(entryFlow),
          optionId: descriptor.id,
          choiceLabelKey: descriptor.labelKey,
          choiceLabelParams: descriptor.labelParams,
          sourceCard: descriptor.sourceCard ?? entryFlow.sourceCard,
        })),
      }
      this.stageDispatch.startFlow(flow, 'preScoringWindow', currentPlayerIndex, currentPlayerIndex)
      return this.respond()
    }
    if (!this.state.gameOver) {
      this.state.gameOver = true
      appendImmediateEvents(this.state, [{ type: 'game.ended' }])
    }
    return this.respond()
  }

  /**
   * Changes one seat's settings (#2039). A setting is not a rule step: it adds
   * no undo history, undo keeps it, and an open trigger selector keeps the
   * value it froze when first evaluated.
   */
  setPlayerPreferences(playerIndex: number, preferences: unknown): SessionResponse {
    return this.runAuthoritativeCommand('setPlayerPreferences', playerIndex, preferences, (core, preferences) => {
      const player = core.state.players[playerIndex]
      if (!player) return core.respond(false, 'invalid player index')
      const parsed = parsePlayerPreferences(preferences)
      if (!parsed) return core.respond(false, 'invalid preferences')
      if (core.state.gameOver) return core.respond(false, 'game is over')
      player.preferences = parsed
      return core.respond()
    })
  }

  submitDraftPick(playerId: string, pick: DraftPickPayload): SessionResponse {
    return this.runAuthoritativeCommand(
      'draftPick',
      this.state.players.findIndex((player) => player.id === playerId),
      { playerId, pick },
      (core, { pick }) => draftPhase.submitDraftPick(core, playerId, pick),
    )
  }

  submitSoloHandSelection(playerIndex: number, submission: unknown): SessionResponse {
    return this.runAuthoritativeCommand('soloHandSelection', playerIndex, submission, (core, submission) => {
      const selection = core.state.soloHandSelection
      const player = core.state.players[playerIndex]
      if (core.state.phase !== 'solo-hand-selection' || !selection || selection.kept ||
          core.state.players.length !== 1 || !player || player.id !== selection.playerId) {
        return core.respond(false, 'not in solo hand selection')
      }
      const kept = validateSoloHandSelection(selection, submission)
      if (!kept) return core.respond(false, 'invalid complete solo hand selection')
      player.occupationHand = kept.groups.filter(group => group.kind === 'occupation').flatMap(group => group.cardIds)
      player.minorHand = kept.groups.filter(group => group.kind !== 'occupation').flatMap(group => group.cardIds)
      selection.kept = kept
      core.state.phase = core.state.parentSelection ? 'parent-selection' : 'playing'
      const candidates = core.state.parentSelection?.candidates[player.id]
      if (candidates?.mother.length === 1 && candidates.father.length === 1) {
        const mother = candidates.mother[0]!
        const father = candidates.father[0]!
        const result = commitParentSelection(core.state, player.id, { mother, father })
        if (!result.ok) throw new Error(result.error)
      }
      const response = core.startFirstRoundAfterSetup()
      return { ...response, privateEvents: [...(response.privateEvents ?? []), {
        schemaVersion: 1, type: 'private.handChanged', recipientPlayerId: player.id,
        cardIds: [...player.occupationHand, ...player.minorHand], cardType: 'mixed', reason: 'solo-hand-selected',
      }] }
    })
  }

  submitParentSelection(
    playerIndex: number,
    submission: ParentSelectionSubmission,
  ): SessionResponse {
    return this.runAuthoritativeCommand(
      'parentSelection',
      playerIndex,
      submission,
      (core, submission) => core.submitParentSelectionInContext(playerIndex, submission),
    )
  }

  private submitParentSelectionInContext(
    playerIndex: number,
    submission: ParentSelectionSubmission,
  ): SessionResponse {
    const player = this.state.players[playerIndex]
    if (!player) return this.respond(false, 'invalid player')
    const result = commitParentSelection(this.state, player.id, submission)
    if (!result.ok) return this.respond(false, result.error)
    return this.startFirstRoundAfterSetup()
  }

  loadState(raw: unknown): SessionResponse {
    return this.runAuthoritativeCommand('loadState', null, {}, core => core.loadStateInContext(raw))
  }

  private loadStateInContext(raw: unknown): SessionResponse {
    this.restoreStateSnapshotInContext(raw)
    roundPhase.startPendingExtraTurnIfAny(this)
    return this.respond()
  }

  restoreStateSnapshot(raw: unknown): void {
    this.resetOutcomeRehearsal()
    this.withCtx(() => this.restoreStateSnapshotInContext(raw))
  }

  private restoreStateSnapshotInContext(raw: unknown): void {
    let nextState: GameState
    let cursor: SessionPrivateCursor | null = null
    if (isStateWithCursor(raw)) {
      nextState = raw.state
      cursor = raw.sessionCursor ?? null
    } else {
      nextState = raw as GameState
    }
    this.state = rebuildActiveModifiers(restoreSessionState(nextState, id => this.registry.get(id)))
    this.reconcileRoomAnimals()
    this.syncDynamicActionSpaces()
    this.engineStack.clear()
    this.history = []
    this.actionStartIndex = null
    this.actionStartPlayerSnapshot = null
    this.turnOwnerPlayerIndex = null
    this.provisionalContinuationScopes = []
    this.failedAuthoritativeCommands = []
    this.nextProvisionalScopeId = 1
    if (cursor) this.restoreSessionPrivateCursor(cursor)
  }

  getStateForRead(): Readonly<GameState> {
    return this.state
  }

  quoteFenceSelection(
    playerIndex: number,
    requestKey: string,
    payload: FenceSelectionPayload,
  ): FenceSelectionQuote {
    return this.withCtx(() => {
      const interaction = this.buildInteraction()
      if (typeof requestKey !== 'string' || interaction.stateId !== 'wait' || interaction.requestKey !== requestKey
        || interaction.playerIndex !== playerIndex || interaction.request.kind !== 'farm-select'
        || interaction.request.farm.farmType !== 'fence') {
        throw new Error('Fence selection is no longer current')
      }
      const player = this.state.players[playerIndex]!
      return quoteFenceSelection({ state: this.state, player, actionHooks: this.actionHooks,
        space: this.getSpaceById(this.activeSpaceId) ?? undefined, sourceCard: interaction.sourceCard, actionContext: this.getActionContextFromTopFrame() },
      requestKey, payload)
    })
  }

  validateFarmChoice(
    type: FarmChoiceType,
    playerId: string,
    payload: Record<string, unknown>,
  ): FarmChoiceValidation {
    return this.withCtx(() => validateFarmChoice(this.state, type, playerId, payload))
  }

  private continueAfterResolvedFarmChoice(playerIndex: number): SessionResponse {
    if (!this.engine) {
      return this.respond()
    }

    const space = this.getSpaceById(this.activeSpaceId)
    const updatedPlayer = this.state.players[playerIndex]!
    if (!space) return this.respond(false, 'invalid state')
    const pendingSourceCard = this.peekPendingSourceCard()

    const result = this.engine.resolveChoice(
      'confirm',
      this.buildEngineExecutionContext(updatedPlayer, space),
    )
    this.flushEngineLog()
    if (result.type === 'ok') {
      this.recordActionResultDetails(
        result,
        this.currentFrameOwnerPlayerId(updatedPlayer.id),
        updatedPlayer.id,
        pendingSourceCard,
      )
    }

    if (result.type === 'request' && result.request.kind === 'choice') {
      // Engine wired the new pending envelope (with promptKey + promptParams);
      // no previous GameCore pending-field mirror needed (Task 10).
      return this.respond()
    }
    if (result.type === 'fail') {
      if (this.blockFailedMandatoryAction()) return this.respond(false, result.errorKey ?? 'action failed')
      endTurnScope(updatedPlayer)
      this.engineStack.pop()
      this.actionStartIndex = null
      return this.respond()
    }

    this.runEngineSteps()
    return this.respond()
  }

  private resolveFarmSelectionChoice(
    playerIndex: number,
    payload: CommitSelectionPayload,
    pushHistoryEntry: boolean,
  ): SessionResponse {
    const view = this.engineStack.peekPendingView()
    const cursor = this.engineStack.peekPendingCursor()
    const frame = this.engineStack.current()
    const farmType = this.isFarmPromptKey(view?.promptKey)
    const pendingPlayerIndex = frame && view && cursor
      ? this.effectiveOwnerIndexForFrame(frame, cursor.hostNodeId, view)
      : -1
    if (!farmType || pendingPlayerIndex !== playerIndex) {
      return this.rejectInput('no pending selection/resource choice for this player')
    }
    if (!this.engine) return this.respond(false, 'no active engine')
    const player = this.state.players[playerIndex]
    const space = this.getSpaceById(this.activeSpaceId)
    if (!player || !space) return this.respond(false, 'invalid state')
    const pendingSourceCard = this.peekPendingSourceCard()
    if (payload.cancel === true) {
      return this.rejectInput('action cancel is not allowed')
    }

    let farmPayload: Record<string, unknown> | undefined
    switch (farmType) {
      case 'fence':
        farmPayload = {
          edges: payload.edges ?? [],
          palisadeEdges: payload.palisadeEdges ?? [],
          fenceSources: payload.fenceSources ?? undefined,
        }
        break
      case 'room':
        farmPayload = { rooms: payload.rooms ?? [] }
        break
      case 'stable':
        farmPayload = { stables: payload.stables ?? [], farmHand: payload.farmHand }
        break
      case 'plow':
        farmPayload = { tile: payload.tile }
        break
      case 'sow':
        farmPayload = { crops: payload.crops ?? [] }
        break
    }

    if (pushHistoryEntry) {
      this.pushHistory()
    }
    const result = this.engine.resolveChoice(
      'confirm',
      this.buildEngineExecutionContext(player, space),
      farmPayload,
    )
    this.recordAcceptedResponse(playerIndex, result)
    this.flushEngineLog()

    if (result.type === 'request') {
      return this.respond()
    }
    if (result.type === 'fail') {
      if (result.disposition === 'rejected-input') {
        return this.rejectInput(result.errorKey ?? 'action failed')
      }
      if (this.blockFailedMandatoryAction()) return this.respond(false, result.errorKey ?? 'action failed')
      endTurnScope(this.state.players[frame?.ownerPlayerIndex ?? playerIndex] ?? player)
      this.engineStack.pop()
      this.actionStartIndex = null
      this.actionStartPlayerSnapshot = null
      delete player._activeActionBonusSources
      this.turnOwnerPlayerIndex = null
      return this.respond(false, result.errorKey ?? 'action failed')
    }
    if (result.type === 'ok') {
      this.recordActionResultDetails(
        result,
        this.currentFrameOwnerPlayerId(player.id),
        player.id,
        pendingSourceCard,
      )
    }

    this.deferPrivateEventDrainDepth += 1
    try {
      this.runEngineSteps()
    } finally {
      this.deferPrivateEventDrainDepth -= 1
    }
    if (this.engineStack.peekPendingEnvelope()) return this.respond()
    return this.continueAfterResolvedFarmChoice(playerIndex)
  }

  commitSelectionChoice(
    playerIndex: number,
    payload: CommitSelectionPayload,
  ): SessionResponse {
    return this.runAuthoritativeCommand(
      'commitSelection',
      playerIndex,
      payload,
      (core, payload) => core.commitSelectionChoiceInContext(playerIndex, payload),
    )
  }

  private commitSelectionChoiceInContext(
    playerIndex: number,
    payload: CommitSelectionPayload,
  ): SessionResponse {
    const envelope = this.engineStack.peekPendingEnvelope()
    const view = this.engineStack.peekPendingView()
    const cursor = this.engineStack.peekPendingCursor()
    const frame = this.engineStack.current()
    const pendingPlayerIndex = frame && view && cursor
      ? this.effectiveOwnerIndexForFrame(frame, cursor.hostNodeId, view)
      : -1
    const plan = planCommitSelectionSubmission({
      requestKind: view?.request.kind,
      isFarmPrompt: !!this.isFarmPromptKey(view?.promptKey),
      isSelectionPrompt: !!this.isSelectionPromptKey(view?.promptKey),
      pendingPlayerIndex,
      playerIndex,
      payload,
    })
    if (!plan.ok) return this.rejectInput(plan.error)
    const player = this.state.players[playerIndex]
    if (!player) return this.respond(false, 'invalid player')
    const pendingSourceCard = this.peekPendingSourceCard()

    if (plan.isFarmSelection) {
      return this.resolveFarmSelectionChoice(playerIndex, payload, true)
    }

    // resource-quantity-select 分支：包装 resourceCounts 到 payload，透传到 action.resolveChoice。
    // 与 occupation-hand path `{cards: cardIds}` / farm-position path `{positions: positionStrings}` 风格一致。
    // Generic pre-validation: read availableByResource from envelope, check shape (int, >=0, <= avail)
    // and >=1 total when requireAtLeastOne. Effect-layer bounds remain inside resolveChoice as defense-in-depth.
    if (plan.isResourceQuantity && envelope && envelope.request.kind === 'resource-quantity-select') {
      const validation = validateResourceQuantityCommit({
        request: envelope.request,
        resourceCounts: payload.resourceCounts,
      })
      if (!validation.ok) return this.rejectInput(validation.error)
      const counts = validation.counts
      this.pushHistory()
      const space = this.getSpaceById(this.activeSpaceId!) ?? this.createSyntheticSpace('resource-quantity')
      const result = this.engine?.resolveChoice('confirm', {
        ...this.buildEngineExecutionContext(player, space),
      }, { resourceCounts: counts })
      this.recordAcceptedResponse(playerIndex, result)
      // Explicit input rejection restores this command; accepted failure keeps its blocking contract.
      if (result?.type === 'fail') {
        if (result.disposition === 'rejected-input') return this.rejectInput(result.errorKey)
        if (!result.recoverable) this.blockFailedMandatoryAction()
        this.flushEngineLog()
        return this.respond(false, result.errorKey ?? 'invalid resource-quantity selection')
      }
      // 与 occupation-hand 分支保持一致（line 3384）：只 record ok 结果。
      if (result?.type === 'ok') {
        this.recordActionResultDetails(
          result,
          this.currentFrameOwnerPlayerId(player.id),
          player.id,
          pendingSourceCard,
        )
      }
      this.flushEngineLog()
      this.runEngineSteps()
      if (this.engineStack.peekPendingEnvelope()) return this.respond()
      return this.continueAfterResolvedFarmChoice(playerIndex)
    }

    if (plan.isMarketplace && envelope && envelope.request.kind === 'marketplace-select') {
      const validation = validateMarketplaceTransfers(this.state, player, payload.marketplaceTransfers)
      if (!validation.ok) return this.rejectInput(validation.error)
      const transfers = validation.transfers
      this.pushHistory()
      const space = this.getSpaceById(this.activeSpaceId!) ?? this.createSyntheticSpace('marketplace')
      const result = this.engine?.resolveChoice('confirm', {
        ...this.buildEngineExecutionContext(player, space),
      }, { marketplaceTransfers: transfers })
      this.recordAcceptedResponse(playerIndex, result)
      if (result?.type === 'fail') {
        if (result.disposition === 'rejected-input') return this.rejectInput(result.errorKey)
        if (!result.recoverable) this.blockFailedMandatoryAction()
        this.flushEngineLog()
        return this.respond(false, result.errorKey ?? 'invalid marketplace transfer')
      }
      if (result?.type === 'ok') {
        this.recordActionResultDetails(
          result,
          this.currentFrameOwnerPlayerId(player.id),
          player.id,
          pendingSourceCard,
        )
      }
      this.flushEngineLog()
      this.runEngineSteps()
      if (this.engineStack.peekPendingEnvelope()) return this.respond()
      return this.continueAfterResolvedFarmChoice(playerIndex)
    }


    if (plan.isResourceBatchExchange && envelope && envelope.request.kind === 'resource-batch-exchange-select') {
      const validation = validateResourceBatchExchangeCommit({
        request: envelope.request,
        resourceBatchExchange: payload.resourceBatchExchange,
      })
      if (!validation.ok) return this.rejectInput(validation.error)
      const batch = validation.batch
      this.pushHistory()
      const space = this.getSpaceById(this.activeSpaceId!) ?? this.createSyntheticSpace('resource-batch-exchange')
      const result = this.engine?.resolveChoice('confirm', {
        ...this.buildEngineExecutionContext(player, space),
      }, { resourceBatchExchange: batch })
      this.recordAcceptedResponse(playerIndex, result)
      if (result?.type === 'fail') {
        if (result.disposition === 'rejected-input') return this.rejectInput(result.errorKey)
        if (!result.recoverable) this.blockFailedMandatoryAction()
        this.flushEngineLog()
        return this.respond(false, result.errorKey ?? 'invalid resource batch exchange')
      }
      if (result?.type === 'ok') {
        this.recordActionResultDetails(
          result,
          this.currentFrameOwnerPlayerId(player.id),
          player.id,
          pendingSourceCard,
        )
      }
      this.flushEngineLog()
      this.runEngineSteps()
      if (this.engineStack.peekPendingEnvelope()) return this.respond()
      return this.continueAfterResolvedFarmChoice(playerIndex)
    }

    const interactionContext = this.peekHostContextSnapshot()?.actionContext
    const selectionKind = (interactionContext?.selectionKind as string | undefined) ?? 'farm-position'
    const maxSelections = (interactionContext?.maxSelections as number) ?? 1
    const minSelections = (interactionContext?.minSelections as number) ?? 1

    // occupation-hand: validate card IDs
    if (selectionKind === 'occupation-hand') {
      const cardIds = payload.cardIds ?? []
      const validation = validateOccupationHandCommit({
        player,
        cardIds,
        minSelections,
        maxSelections,
      })
      if (!validation.ok) return this.rejectInput(validation.error)
      this.pushHistory()
      // S2 Task 7: forward structured payload via engine.resolveChoice's
      // `payload` arg; selection.resolveChoice now reads `payload.cards` first
      // and only splits the previous comma-joined `cardIds` choice string
      // when payload is absent.
      const space = this.getSpaceById(this.activeSpaceId!) ?? this.createSyntheticSpace('selection')
      const result = this.engine?.resolveChoice('confirm', {
        ...this.buildEngineExecutionContext(this.state.players[playerIndex]!, space),
      }, { cards: cardIds })
      this.recordAcceptedResponse(playerIndex, result)
      if (result?.type === 'fail') {
        if (result.disposition === 'rejected-input') return this.rejectInput(result.errorKey)
        if (!result.recoverable) this.blockFailedMandatoryAction()
        return this.respond(false, result.errorKey ?? 'invalid selection')
      }
      if (result?.type === 'ok') {
        this.recordActionResultDetails(
          result,
          this.currentFrameOwnerPlayerId(player.id),
          player.id,
          pendingSourceCard,
        )
      }
      this.flushEngineLog()
      this.runEngineSteps()
      if (this.engineStack.peekPendingEnvelope()) return this.respond()
      return this.continueAfterResolvedFarmChoice(playerIndex)
    }

    // farm-position (default)
    const positions = payload.positions ?? []
    const validation = validateFarmPositionCommit({ state: this.state,
      player,
      positions,
      actionContext: interactionContext,
      pendingSourceCard,
      minSelections,
      maxSelections,
    })
    if (!validation.ok) return this.rejectInput(validation.error)

    this.pushHistory()
    const space = this.getSpaceById(this.activeSpaceId!) ?? this.createSyntheticSpace('selection')
    const result = this.engine?.resolveChoice('confirm', {
      ...this.buildEngineExecutionContext(this.state.players[playerIndex]!, space),
    }, { positions: validation.positionStrings })
    this.recordAcceptedResponse(playerIndex, result)
    if (result?.type === 'fail') {
      if (result.disposition === 'rejected-input') return this.rejectInput(result.errorKey)
      if (!result.recoverable) this.blockFailedMandatoryAction()
      return this.respond(false, result.errorKey ?? 'invalid selection')
    }
    if (result?.type === 'ok') {
      this.recordActionResultDetails(
        result,
        this.currentFrameOwnerPlayerId(player.id),
        player.id,
        pendingSourceCard,
      )
    }
    this.flushEngineLog()
    this.runEngineSteps()
    if (this.engineStack.peekPendingEnvelope()) return this.respond()
    return this.continueAfterResolvedFarmChoice(playerIndex)
  }

  devSetResources(playerIndex: number, resources: Record<string, number>): SessionResponse {
    return this.runAuthoritativeCommand(
      'devSetResources',
      playerIndex,
      resources,
      (core, resources) => core.devSetResourcesInContext(playerIndex, resources),
    )
  }

  private devSetResourcesInContext(playerIndex: number, resources: Record<string, number>): SessionResponse {
    const player = this.state.players[playerIndex]
    if (!player) return this.respond(false, 'player not found')
    const animalKeys = new Set(animalKeysForState(this.state))
    let increasedAnimals = false
    Object.entries(resources).forEach(([key, value]) => {
      if (typeof value === 'number') {
        const resourceBag = player.resources as Record<string, number>
        const priorValue = resourceBag[key] ?? 0
        resourceBag[key] = value
        if (animalKeys.has(key as AnimalKey) && value > priorValue) increasedAnimals = true
      }
    })
    if (increasedAnimals) {
      this.startTopLevelFlow(playerIndex, { type: 'leaf', actionId: 'reorganize', actionContext: { trigger: 'anytime' } })
    }
    return this.respond()
  }

  devSetRound(round: number): SessionResponse {
    return this.runAuthoritativeCommand('devSetRound', null, { round }, core => {
      core.state.round = round
      return core.respond()
    })
  }

  devSetCurrentPlayer(playerIndex: number): SessionResponse {
    return this.runAuthoritativeCommand('devSetCurrentPlayer', playerIndex, {}, core => {
      if (playerIndex < 0 || playerIndex >= core.state.players.length) {
        return core.respond(false, 'invalid player index')
      }
      core.state.currentPlayerIndex = playerIndex
      return core.respond()
    })
  }

  private isOccupationCard(cardId: string): boolean {
    // Built-in cards: [A-E]NNN_ pattern, check if it's NOT a minor improvement
    if (cardId.match(/^[A-E]\d+_/)) return !getMinorImprovement(cardId)
    // Classic cards (C-prefixed decks) are outside the catalog; their generated definitions carry the kind.
    const classicKind = getClassicCardKind(cardId)
    if (classicKind) return classicKind === 'occupation'
    // Custom cards: check session card context
    if (this.sessionCardContext) {
      if (this.sessionCardContext.getCustomOccupation(cardId)) return true
      if (this.sessionCardContext.getCustomMinor(cardId)) return false
    }
    return false
  }

  private clearDevCardState(player: PlayerState, cardId: string): void {
    player.minorHand = player.minorHand.filter(id => id !== cardId)
    player.occupationHand = player.occupationHand.filter(id => id !== cardId)
    player.minorPlayed = player.minorPlayed.filter(id => id !== cardId)
    player.occupationPlayed = player.occupationPlayed.filter(id => id !== cardId)
    player.improvements = player.improvements.filter(id => id !== cardId)
    player.extraOccupationsFromCards = (player.extraOccupationsFromCards ?? []).filter(id => id !== cardId)
    player.activeModifiers = (player.activeModifiers ?? []).filter(modifier => modifier.cardId !== cardId)
    player.playedCards = (player.playedCards ?? []).filter(
      id => id !== cardId && id !== `minor:${cardId}` && id !== `occupation:${cardId}` && id !== `major:${cardId}`,
    )
    if (player.cardStates?.[cardId]) {
      delete player.cardStates[cardId]
    }
  }

  private clearDevDynamicActionSpace(cardId: string): void {
    this.state.actionSpaces = this.state.actionSpaces.filter(space =>
      space.hostCardId !== cardId && getPlayerActionSpaceConfig(space.id)?.cardId !== cardId,
    )
  }

  devDrawCard(playerIndex: number, cardIdInput: string): SessionResponse {
    return this.runAuthoritativeCommand(
      'devDrawCard',
      playerIndex,
      { cardId: cardIdInput },
      core => core.devDrawCardInContext(playerIndex, cardIdInput),
    )
  }

  private devDrawCardInContext(playerIndex: number, cardIdInput: string): SessionResponse {
    const player = this.state.players[playerIndex]
    if (!player) return this.respond(false, 'player not found')
    const cardId = resolveDevCardIdInput(cardIdInput)
    const isMajor = !!getMajorCard(cardId)
    const isOccupation = !isMajor && this.isOccupationCard(cardId)
    for (const p of this.state.players) {
      this.clearDevCardState(p, cardId)
    }
    this.clearDevDynamicActionSpace(cardId)
    if (isMajor) {
      returnMajorImprovementToSupply(this.state, cardId)
    } else if (isOccupation) {
      player.occupationHand.push(cardId)
    } else {
      player.minorHand.push(cardId)
    }
    if (!isMajor) {
      this.reportProtectedObservation({
        kind: 'hidden-information',
        recipientPlayerIds: [player.id],
      })
    }
    const events = isMajor ? [] : [
      {
        schemaVersion: 1 as const,
        type: 'private.handChanged' as const,
        recipientPlayerId: player.id,
        cardIds: [cardId],
        cardType: isOccupation ? 'occupation' as const : 'minor' as const,
        reason: 'dev-draw-card' as const,
      },
    ]
    return this.respond(true, undefined, events)
  }

  devPlayCard(playerIndex: number, cardIdInput: string): SessionResponse {
    return this.runAuthoritativeCommand(
      'devPlayCard',
      playerIndex,
      { cardId: cardIdInput },
      core => core.devPlayCardInContext(playerIndex, cardIdInput),
    )
  }

  private devPlayCardInContext(playerIndex: number, cardIdInput: string): SessionResponse {
    const player = this.state.players[playerIndex]
    if (!player) return this.respond(false, 'player not found')
    const cardId = resolveDevCardIdInput(cardIdInput)
    const isMajor = !!getMajorCard(cardId)
    const isOccupation = this.isOccupationCard(cardId)
    const revealsHiddenCard = this.state.players.some((entry) =>
      entry.minorHand.includes(cardId) || entry.occupationHand.includes(cardId),
    )
    if (revealsHiddenCard) {
      this.reportProtectedObservation({
        kind: 'hidden-information',
        recipientPlayerIds: this.state.players.map((entry) => entry.id),
      })
    }
    for (const p of this.state.players) {
      this.clearDevCardState(p, cardId)
    }
    this.clearDevDynamicActionSpace(cardId)
    if (isMajor) {
      player.improvements.push(cardId)
      takeMajorImprovementFromSupply(this.state, cardId)
    } else if (isOccupation) {
      player.occupationPlayed.push(cardId)
    } else {
      player.minorPlayed.push(cardId)
      if (getMinorImprovement(cardId)?.providesOccupation) {
        player.extraOccupationsFromCards = player.extraOccupationsFromCards ?? []
        player.extraOccupationsFromCards.push(cardId)
      }
    }
    ensureCardModifiers(player, cardId)
    // Trigger onBuy hook (creates PlayerActionCard action spaces, etc.)
    const flow = runCardEffectHook(this.state, player, cardId, 'onBuy', undefined, { actionHooks: this.actionHooks,
      reportProtectedObservation: (observation) => this.reportProtectedObservation(observation),
    })
    if (flow && this.engineStack.depth() > 0) return this.rejectInput('pending action exists')
    if (flow) this.startTopLevelFlow(playerIndex, flow)
    this.syncDynamicActionSpaces()
    return this.respond()
  }

  devSetSpaceTaken(spaceId: string, playerId: string | null): SessionResponse {
    return this.runAuthoritativeCommand(
      'devSetSpaceTaken',
      playerId ? this.state.players.findIndex((player) => player.id === playerId) : null,
      { spaceId, playerId },
      core => core.devSetSpaceTakenInContext(spaceId, playerId),
    )
  }

  private devSetSpaceTakenInContext(spaceId: string, playerId: string | null): SessionResponse {
    const space = findActionSpaceById(this.state, spaceId)
    if (!space) return this.respond(false, 'space not found')
    if (!playerId) {
      space.takenBy = []
      space.blockedBy = []
    } else {
      const player = findPlayerById(this.state, playerId)
      const worker = player ? smallestAvailableWorker(this.state, player) : null
      space.takenBy = [{ playerId, workerId: worker?.id ?? '1' }]
    }
    return this.respond()
  }

  devAddRooms(playerIndex: number, rooms: FarmTilePosition[]): SessionResponse {
    return this.runAuthoritativeCommand(
      'devAddRooms',
      playerIndex,
      { rooms },
      (core, { rooms }) => core.devAddRoomsInContext(playerIndex, rooms),
    )
  }

  private devAddRoomsInContext(playerIndex: number, rooms: FarmTilePosition[]): SessionResponse {
    const player = this.state.players[playerIndex]
    if (!player) return this.respond(false, 'player not found')
    commitRoomConstruction(this.state, player, rooms)
    return this.respond()
  }

  undoStep(): SessionResponse {
    return this.runAuthoritativeCommand('undoStep', null, {}, core => core.undoStepInContext())
  }

  private undoStepInContext(): SessionResponse {
    if (this.state.gameOver) return this.respond(false, 'game is over')
    const view = this.engineStack.peekPendingView()
    const interactionFrame = this.engineStack.current()
    // Farm-select kind carries the same promptKey shape as the previous
    // choice farm prompts, so the history-restore undo path applies to both.
    const isPlainChoiceOrFarmSelect =
      view &&
      (view.request.kind === 'choice' ||
        view.request.kind === 'farm-select')
    const farmPrompt = isPlainChoiceOrFarmSelect ? this.isFarmPromptKey(view.promptKey) : null
    if (isPlainChoiceOrFarmSelect && farmPrompt && interactionFrame) {
      const entry = this.history[this.history.length - 1]
      const priorFrame = entry?.engineStackCursor.frames.at(-1)
      const canRestorePriorChoice =
        !!entry &&
        entry.undoBoundary !== true &&
        priorFrame?.spaceId === this.activeSpaceId &&
        priorFrame.ownerPlayerIndex === this.activePlayerIndex &&
        entry.hadChoicePending
      if (canRestorePriorChoice) {
        const beforeEvents = [...this.state.events]
        const beforeArchive = this.capturePublicEventArchive()
        const cancellationPlan = this.preparePublicEventCancellation(
          'undoStep',
          beforeEvents,
          entry.state.events,
          beforeArchive,
        )
        this.history.pop()
        this.restoreHistory(entry)
        this.recomputeActionStartIndex()
        this.restorePendingExtraTurnAfterUndo()
        return this.applyPreparedPublicEventCancellation(beforeArchive, cancellationPlan)
      }
      if (entry && this.engineStack.hasPendingChoiceCompositeAncestor()) {
        const beforeEvents = [...this.state.events]
        const beforeArchive = this.capturePublicEventArchive()
        const cancellationPlan = this.preparePublicEventCancellation(
          'undoStep',
          beforeEvents,
          entry.state.events,
          beforeArchive,
        )
        this.history.pop()
        this.restoreHistory(entry)
        this.recomputeActionStartIndex()
        this.restorePendingExtraTurnAfterUndo()
        return this.applyPreparedPublicEventCancellation(beforeArchive, cancellationPlan)
      }
    }
    // Task 0.6 introduced `state.pendingUndoBoundary` to signal an undo-blocker from a
    // card's handler (e.g. after rolling random). pushHistory consumes the flag and marks
    // the next history entry. But between the roll and the next pushHistory, the flag
    // lives only on state. Honor it directly here so undo cannot cross the roll even in
    // that window.
    if (this.state.pendingUndoBoundary === true) {
      return this.respond(false, 'cannot undo past boundary')
    }
    const index = this.undoStepIndex()
    const entry = this.history[index]
    if (entry?.undoBoundary && !isRestorableUndoBoundary(entry)) {
      return this.respond(false, 'cannot undo past boundary')
    }
    if (!entry) return this.respond(false, 'no history to undo')
    const beforeEvents = [...this.state.events]
    const beforeArchive = this.capturePublicEventArchive()
    const cancellationPlan = this.preparePublicEventCancellation(
      'undoStep',
      beforeEvents,
      entry.state.events,
      beforeArchive,
    )
    this.history.length = index
    this.restoreHistory(entry)
    this.recomputeActionStartIndex()
    this.restorePendingExtraTurnAfterUndo()
    return this.applyPreparedPublicEventCancellation(beforeArchive, cancellationPlan)
  }

  undoAction(): SessionResponse {
    return this.runAuthoritativeCommand('undoAction', null, {}, core => core.undoActionInContext())
  }

  private undoActionInContext(): SessionResponse {
    if (this.state.gameOver) return this.respond(false, 'game is over')
    const fallbackScope = this.activeUndoActionFallbackScope()
    if (fallbackScope) return this.abortProvisionalScope(fallbackScope)
    if (!this.canUndoActionNow()) {
      if (
        this.state.pendingUndoBoundary === true ||
        (this.actionStartIndex !== null && this.latestUndoBoundaryIndex() > this.actionStartIndex)
      ) {
        return this.respond(false, 'cannot undo past boundary')
      }
      return this.respond(false, 'no action snapshot')
    }
    const targetIndex = this.actionStartIndex
    if (targetIndex === null) return this.respond(false, 'no action snapshot')
    const entry = this.history[targetIndex]
    if (!entry) return this.respond(false, 'no action snapshot')
    const beforeEvents = [...this.state.events]
    const beforeArchive = this.capturePublicEventArchive()
    const cancellationPlan = this.preparePublicEventCancellation(
      'undoAction',
      beforeEvents,
      entry.state.events,
      beforeArchive,
    )
    this.restoreHistory(entry)
    this.history = this.history.slice(0, targetIndex)
    this.actionStartIndex = null
    this.restorePendingExtraTurnAfterUndo()
    return this.applyPreparedPublicEventCancellation(beforeArchive, cancellationPlan)
  }
}
