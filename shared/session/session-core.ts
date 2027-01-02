import { failureStateKey, restoreFailureStateKey, ruleStateKey } from './rule-state-key'
import { OutcomeRehearsal, rehearsalBoundaryKey, type RehearsalBoundary, type RehearsalPath } from './outcome-rehearsal'
import type { OutcomeRehearsalCommand, RehearsalStep } from '../contract/protocol/outcome-rehearsal'
import { isFieldCrop } from '../contract/field-crops'
import { buildSyncPayload } from './sync-payload'
import { drawCardPick, readCachedCardPick, withRehearsedCardPick } from '../cards/helpers/card-random'
import { canAffordMultipleRooms, constructFarmSelection } from '../actions/effects/construct'
import type { FenceSelectionPayload, FenceSelectionQuote } from '../contract/protocol/game'
import type { RoundPreparationContext } from '../contract/card-effect-hooks'
import { quoteImprovementFence } from '../actions/effects/improvement'
import { quoteFenceSelection } from '../actions/effects/fencing'
import { voluntaryDiscardAvailability } from '../actions/effects/discard-goods'
import { hasLegalPlaceFarmerTargets } from '../actions/effects/place-farmer'
import { getCurrentAnimalZoneCapacity, reconcileOrdinaryHousePet } from '../domain/animal-zones'
import { parsePlayerPreferences } from '../domain/player-preferences'
import { createSyntheticActionSpace, resolveExecutionSpace } from '../domain/space'
import { createMoorSpecialActionSpace } from '../moor/special-action-space'
import type { AnytimeActivationFlow } from '../contract/anytime-activation'
import { commitRoomConstruction } from '../domain/room-construction'
import { buildAnimalReorgRequest } from '../domain/animal-reorg'
import { buildReserveCookingOffer, resolveReserveCookingBatch } from './reserve-cooking'
import { beginHistoryOperation, captureStateWithHistory, checkpointHistoryState, historyBranch, materializeHistoryBranch, recoveryRecordId, registerRecoveryRecordId } from './history-streams'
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
  ActionDefinition,
  ActionSpace,
  ActionExecutionResult,
  AnytimeAction,
  FarmTilePosition,
  FeedQueueEntry,
  GameState,
  InteractionFarmSelection,
  InteractionRequest,
  InteractionSelection,
  InteractionState,
  KnownCandidateRandom,
  ParentSelectionSubmission,
  PaymentResourceMap,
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
import { canalSelection } from '../actions/effects/build-canals.ts'
import { irrigationActionDefinitions } from '../irrigation/action-spaces.ts'
import { seasonActionDefinitions } from '../seasons/action-spaces.ts'
import { registerThroughTheSeasonsCardListeners } from '../seasons/card-listeners.ts'
import { registerThroughTheSeasonsHooks } from '../seasons/hooks.ts'
import { turnsWoodIntoFood } from '../irrigation/tree-cutting.ts'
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
import { continuationHostIdOf } from '../engine/continuation-host'
import { restoreFlagFirstReplacement } from '../engine/retained-replacement'
import { hasNoAnswer, projectUnrejectedTiles, responseOptionsExhausted } from './interaction-command-policy'
import { interactionRequestChoices, isBlockedHostPending } from '../engine/pending-validation.ts'
import { pendingEnvelopeFromHostNode, pendingViewFromEnvelope } from '../engine/engine-utils'
import type { EngineNode, PendingCursor, PendingEnvelope } from '../engine/types.ts'
import { refreshChoiceOptions } from '../actions/helpers/refresh-choice-options.ts'
import type { ReorganizeTrigger } from '../actions/effects/reorganize.ts'
import {
  cloneState,
  createInitialState,
  createRoundOpenById,
  emptyResources,
  harvestRounds,
  type InitialStateOptions,
  extendedResourceKeyList,
  resourceKeyList,
  applyRoundGrowth,
} from './state-bootstrap.ts'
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
  collectCardLockedFarmTileKeys,
  getCardEffect,
  getHarvestBreedOrderPriority,
  getHarvestFeedingOrderPriority,
  resourceCommitmentsSatisfied,
  withoutCommittedResources,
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
import { reap } from '../actions/effects/reap.ts'
import { breedLeaf, couldBreedMoreAfterMovingAnimals } from '../actions/effects/breed'
import { computeHarvestFeedingRequirement } from '../actions/helpers/harvest-feeding-requirement.ts'
import { LESSONS_SPACE_IDS } from '../cards/helpers/lessons-spaces.ts'
import { playerHasCardCapability } from '../cards/helpers/card-type.ts'
import { releaseWorkerFromCard } from '../cards/helpers/card-held-workers.ts'
import {
  activatePendingHarvestSkips,
  fieldAndBreedSkipSources,
  isPlayerSkippingCurrentHarvest,
} from '../cards/helpers/harvest-skip.ts'
import { recordReturnHomePlacements, resetRoundPlacements } from '../cards/helpers/round-placement.ts'
import { clearImprovementTypeOverride, familySize, findPlayerById, findPlayerIndexById, promoteNewborn, smallestAvailableWorker } from '../domain/player.ts'
import { animalKeysForState, type AnimalKey } from '../contract/animals.ts'
import { getPlacedAnimalsByType } from '../domain/animal-zones.ts'
import {
  canAffordTrade,
  getMaxTradeTimes,
  getExchangesInWindow,
  offersWindowOpeningExchange,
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
import { isBakeBreadExchange } from '../events/log-mapper.ts'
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
  canPayHeating,
  computeHeatingRequirement,
  computeHeatingRequirementBeforeSeason,
  recoverInfirmaryWorkers,
} from '../moor/heating'

export type { FeedSelection, FeedSelections } from './pending-command-resolution'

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

type FutureMeepleActionKey = 'field' | 'stable' | 'forest' | 'moor' | 'canal'

const futureMeepleActionCount = (
  entry: GameState['futureMeeples'][number],
  key: FutureMeepleActionKey,
): number => Math.max(0, Math.floor(entry.resources?.[key] ?? 0))

export type HistoryEntry = {
  state: GameState
  engineStackCursor: EngineStackCursor
  turnOwnerPlayerIndex: number | null
  actionStart: boolean
  seat: number
  turnOffer?: true
  continuationScopeIds?: string[]
}

const isObservationNewTo = (observation: ProtectedObservation, playerId: string | undefined): boolean =>
  observation.kind === 'random' || playerId === undefined || !observation.knownToPlayerIds?.includes(playerId)

type AnytimeEntryOptions = { ignoreUnfinishedStepGate?: boolean; reserveCooking?: boolean }
type AnytimeEntry = { descriptor: AnytimeAction; flow: AnytimeActivationFlow; replacesTurn?: boolean }

type UndoCommand = 'undoStep' | 'undoAction'
type UndoRefusal = { kind: 'none'; error: string }
type UndoEntryTarget = { kind: 'entry'; index: number }

const COMMAND_IN_FAILED_MEMORY = 'command unavailable until game state changes'
const GAINLESS_ANYTIME_IDS: ReadonlySet<string> = new Set(['discard-goods', 'rearrange-animals'])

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

type ContinuationCheckpoint = {
  checkpoint: SessionCommandCheckpoint
  rollbackCommand: NormalizedAuthoritativeCommand
  rollbackInteractionKey: string
  failedCommandsAtCheckpoint: FailedAuthoritativeCommand[]
}

type ContinuationHandoff = ContinuationCheckpoint & { frameId: string; ownerPlayerId: string }
type FrameContinuationProbe = MandatoryContinuationProbe & { frameId: string; answerable?: boolean }
type ContinuationProbeOptions = { handoff?: boolean; protectedObservations?: readonly ProtectedObservation[] }

export type ProvisionalContinuationScope = ContinuationCheckpoint & {
  id: string
  frameId: string
  hostNodeId: string
  parentScopeId?: string
  guarded: boolean
  answerable?: boolean
  canRestoreOnExhaustion?: boolean
}

type ActiveCommandSettlement = {
  command: NormalizedAuthoritativeCommand
  playerIndex: number | null
  checkpoint: SessionCommandCheckpoint
  interactionKey: string
  scopeSnapshot: ProvisionalContinuationScope[]
  undoScopesAtEntry: ProvisionalContinuationScope[]
  handoffsAtEntry: ContinuationHandoff[]
  failedCommandSnapshot: FailedAuthoritativeCommand[]
  protectedObservations: ProtectedObservation[]
  scopesAfterOwnerReveal?: Set<string>
  nextScopeIdAtEntry: number
  rehearsalSource?: { playerIndex: number; captureReplay: () => (core: GameCore) => SessionResponse }
  provisional: boolean
  handedOff?: true
  abortScopeId?: string
  rejectedInput?: string
  forbidsProtectedObservation?: true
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
  undoContinuationScopes?: ProvisionalContinuationScope[]
  continuationHandoffs?: ContinuationHandoff[]
  failedAuthoritativeCommands: FailedAuthoritativeCommand[]
  nextProvisionalScopeId: number
}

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

const checkpointUndoStates = new WeakMap<SessionCommandCheckpoint, GameState>()
const serializableCheckpoints = new WeakMap<SessionCommandCheckpoint, SessionCommandCheckpoint>()
const serializableCheckpoint = (checkpoint: SessionCommandCheckpoint): SessionCommandCheckpoint => {
  let saved = serializableCheckpoints.get(checkpoint)
  if (!saved) {
    const undoState = checkpointUndoStates.get(checkpoint)
    const state = captureStateWithHistory(checkpoint.state, undoState ? () => undoState : undefined)
    saved = { ...checkpoint, state }
    registerRecoveryRecordId(saved, recoveryRecordId(checkpoint))
    serializableCheckpoints.set(checkpoint, saved)
  }
  return saved
}

const rollbackPoint = (settlement: ActiveCommandSettlement): ContinuationCheckpoint => ({
  checkpoint: settlement.checkpoint,
  rollbackCommand: settlement.command,
  rollbackInteractionKey: settlement.interactionKey,
  failedCommandsAtCheckpoint: settlement.failedCommandSnapshot.map(entry => ({ ...entry })),
})

const checkContinuationReferences = (cursor: SessionPrivateCursor): void => {
  const scopes = [...cursor.provisionalContinuationScopes, ...(cursor.undoContinuationScopes ?? [])]
  const ids = new Set(scopes.map(scope => scope.id))
  if (ids.size !== scopes.length) throw new Error('Duplicate continuation scope')
  const check = (history: HistoryEntry[]) => {
    for (const entry of history) {
      for (const id of entry.continuationScopeIds ?? []) {
        if (!ids.has(id)) throw new Error('Missing continuation scope ' + id)
      }
    }
  }
  check(cursor.history)
  for (const item of [...scopes, ...(cursor.continuationHandoffs ?? [])]) check(item.checkpoint.history)
}

const serializeScope = <T extends ContinuationCheckpoint>(scope: T): T => ({
  ...scope,
  checkpoint: serializableCheckpoint(scope.checkpoint),
  failedCommandsAtCheckpoint: scope.failedCommandsAtCheckpoint.map(entry => ({ ...entry })),
})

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

const isRejectedAction = (rejected: readonly string[], playerIndex: number, spaceId: string): boolean =>
  rejected.length > 0 && rejected.includes(authoritativeCommandKey('action', playerIndex, { spaceId }))

export type SessionResponse = {
  ok: boolean
  durableTransition?: boolean
  state: GameState
  interaction: InteractionState
  historyLength: number
  hasActionStartSnapshot: boolean
  scores?: PlayerScoreSummary[]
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
  stateOrSeed?: GameState | number | StateWithCursor
  customCards?: CustomCardData[]
  initialStateOptions?: InitialStateOptions
  registerCustomCardImpl?: (data: CustomCardData) => void
  cardRegistry?: CardRegistry
  forkRulesFrom?: GameCore
}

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
  state: GameState
  private engineStack = new EngineStack()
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
  private nextActionToken = 1
  private turnOwnerPlayerIndex: number | null = null
  private provisionalContinuationScopes: ProvisionalContinuationScope[] = []
  private undoContinuationScopes: ProvisionalContinuationScope[] = []
  private continuationHandoffs: ContinuationHandoff[] = []
  private failedAuthoritativeCommands: FailedAuthoritativeCommand[] = []
  private activeCommandSettlement: ActiveCommandSettlement | null = null
  private commandEntryForHistory?: SessionCommandCheckpoint
  private nextProvisionalScopeId = 1
  private readonly outcomeRehearsal = new OutcomeRehearsal()
  private rehearsalTrace?: {
    actorId: string
    failed: boolean
    observation: ProtectedObservation
    acceptDraw?: (first: ProtectedObservation) => boolean
  }

  pushEngineFrame(frame: EngineFrame): void { this.engineStack.push(frame) }
  popEngineFrame(): EngineFrame | undefined { return this.engineStack.pop() }
  peekEngineFrame(): EngineFrame | undefined { return this.engineStack.current() }
  confirmCurrentDeferredPlayerSwitch(fromPlayerIndex: number, toPlayerIndex: number): boolean {
    return this.engineStack.confirmDeferredPlayerSwitch(fromPlayerIndex, toPlayerIndex)
  }
  peekEnginePendingEnvelope(): PendingEnvelope | null { return this.engineStack.peekPendingEnvelope() }
  engineStackDepth(): number { return this.engineStack.depth() }
  clearEngineStack(): void { this.engineStack.clear() }

  appendHistory(actionStart = false): void { this.pushHistory(actionStart) }
  appendCommandEntryHistory(actionStart = false): void {
    this.pushHistory(actionStart, this.commandEntryForHistory)
  }
  appendTurnOfferHistory(): void {
    this.pushHistory(true)
    this.history[this.history.length - 1]!.turnOffer = true
  }
  sealHistory(consumeDisclosure = false): void {
    this.history = []
    this.actionStartIndex = null
    if (consumeDisclosure && this.state.pendingUndoBoundary) this.state.pendingUndoBoundary = false
  }

  setTurnOwner(idx: number | null): void { this.turnOwnerPlayerIndex = idx }
  getTurnOwner(): number | null { return this.turnOwnerPlayerIndex }

  setActionStartPlayerSnapshot(snapshot: PlayerState | null): void { this.actionStartPlayerSnapshot = snapshot }

  allocActionToken(): number { return this.nextActionToken++ }

  resetActionResultDetails(): void { this.actionResultDetailsSinceFlush = { gains: {}, costs: {} } }

  emitResponse(ok = true, error?: string, privateEvents?: PrivateGameEvent[]): SessionResponse {
    return this.respond(ok, error, privateEvents)
  }

  emitResponsePrivateEvent(event: PrivateGameEvent): void {
    this.responsePrivateEvents.push(event)
  }

  driveEngineSteps(): void { this.withCtx(() => this.runEngineSteps()) }

  flushEngineLogPublic(): void { this.flushEngineLog() }

  cloneSessionPlayer(p: PlayerState): PlayerState { return this.clonePlayer(p) }

  hasPendingAnimalsCheck(player: PlayerState): boolean { return this.hasPendingAnimals(player) }
  startReorgSubFlow(
    playerIndex: number,
    trigger: ReorganizeTrigger,
    options?: { originPlayerIndex?: number; triggerActionId?: string | null },
  ): void {
    this.startReorganizeSubFlow(playerIndex, trigger, options)
  }
  mintSyntheticNodeId(prefix: string): string { return this.nextSyntheticNodeId(prefix) }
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
  invokeHarvestFromBeforeHarvest(): SessionResponse { return this.withCtx(() => this.continueHarvestFromBeforeHarvest()) }
  invokeAfterFeedingPhase(): SessionResponse { return this.withCtx(() => this.continueAfterFeedingPhase()) }
  invokeAllWorkersPlacedHooks(): SessionResponse { return this.withCtx(() => this.continueAllWorkersPlacedHooks()) }
  setCurrentPlayerIndex(idx: number): void { this.state.currentPlayerIndex = idx }
  readActivePlayerIndex(): number | null { return this.activePlayerIndex }
  readAnytimePlayerIndex(): number | null {
    const frame = this.engineStack.current()
    if (!frame) return this.state.currentPlayerIndex
    return this.effectiveOwnerIndexForFrame(frame, this.engineStack.peekPendingCursor()?.hostNodeId, this.engineStack.peekPendingView())
  }
  recordAnytimeVisiblePlayer(playerIndex: number): void {
    const frame = this.engineStack.current()
    if (!frame) return
    const promptPlayerIndex = this.effectiveOwnerIndexForFrame(
      frame, this.engineStack.peekPendingCursor()?.hostNodeId, this.engineStack.peekPendingView())
    if (promptPlayerIndex === playerIndex) this.engineStack.recordVisiblePlayer(playerIndex)
  }
  readActiveSpaceId(): string | null { return this.activeSpaceId }
  peekEngine(): import('../engine').Engine | null { return this.engine }
  peekEngineSource(): EngineSource | null { return this.engineSource }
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
  listAnytimeEntries(options: AnytimeEntryOptions = {}): AnytimeEntry[] {
    return this.buildAnytimeEntries(options)
  }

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

  computeAnytimePolicySnapshot(): AnytimePolicy {
    return computeAnytimePolicy(this.getAnytimePolicyInput())
  }
  invokeFinalizeActionLog(player: PlayerState): void { this.finalizeActionLog(player) }
  invokeFinalizeRound(): void { this.finalizeRound() }
  invokeEndTurnHooks(playerIndex: number, triggerActionId?: string | null): SessionResponse {
    return this.withCtx(() => this.continueEndTurnHooks(playerIndex, triggerActionId))
  }
  isHarvestRound(round: number): boolean { return harvestRounds.includes(round) }
  findNextHarvestReorgPlayerIndex(playerIndex: number): number { return this.findNextHarvestReorgPlayer(playerIndex) }
  invokeEndHarvestEffects(): SessionResponse { return this.withCtx(() => this.continueEndHarvestEffects()) }
  setDraftState(draft: GameState['draft']): void { this.state.draft = draft }
  applyDraftFinalize(): void {
    this.state = finalizeDraft(this.state)
    startParentSelectionIfNeeded(this.state, this.parentSelectionSeed)
    ensureParentMotherScheduleLogs(this.state)
    this.startFirstRoundAfterSetup()
  }
  getActionStartPlayerSnapshot(): PlayerState | null { return this.actionStartPlayerSnapshot }
  invokeLogActionDetail(before: PlayerState, after: PlayerState): void { this.logActionDetail(before, after) }
  invokeBeforeReturnHomeHooks(): SessionResponse { return this.withCtx(() => this.continueBeforeReturnHomeHooks()) }
  invokeAfterRoundEnd(): SessionResponse { return this.withCtx(() => this.continueAfterRoundEnd()) }
  invokeRoundEndHooks(): SessionResponse { return this.withCtx(() => this.continueRoundEndHooks()) }
  createEngineForSpace(actionId: string, use: NonNullable<ActionExecutionContext['actionSpaceUse']>): Engine {
    return Engine.fromActionSpace(actionId, { ...this.engineDeps(), requireRootCompletion: true },
      this.state.players[this.state.currentPlayerIndex]?.id, use)
  }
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
    this.registerCustomCardImpl = registerCustomCardImpl ?? (() => {})
    this.registry = new ActionRegistry()
    actionDefinitions.forEach((a) => this.registry.register(a))
    seasonActionDefinitions.forEach((a) => this.registry.register(a))
    irrigationActionDefinitions.forEach((a) => this.registry.register(a))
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
    if (!source) this.cardRegistry.registerEffects(majorCardDefinitions, { protected: true })

    if (customCards && customCards.length > 0) {
      this.sessionCardContext = new SessionCardContext(this.cardWarnings)
      this.withCtx(() => {
        for (const cardData of customCards) {
          try {
            registerCustomCard(cardData)
            this.registerCustomCardImpl(cardData)
          } catch (err) {
            const msg = `Failed to register card ${cardData.cardJson.id}: ${err instanceof Error ? err.message : String(err)}`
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

  getEngineStack(): EngineStack {
    return this.engineStack
  }

  createSessionPrivateCursor(): SessionPrivateCursor {
    return {
      ...this.captureCommandRuntime(),
      provisionalContinuationScopes: this.provisionalContinuationScopes.map(serializeScope),
      ...(this.continuationHandoffs.length ? { continuationHandoffs: this.continuationHandoffs.map(serializeScope) } : {}),
      ...(this.undoContinuationScopes.length ? { undoContinuationScopes: this.undoContinuationScopes.map(serializeScope) } : {}),
      failedAuthoritativeCommands: this.failedAuthoritativeCommands.map(entry => ({ ...entry })),
      nextProvisionalScopeId: this.nextProvisionalScopeId,
    }
  }

  restoreSessionPrivateCursor(cursor: SessionPrivateCursor): void {
    checkContinuationReferences(cursor)
    const {
      provisionalContinuationScopes,
      undoContinuationScopes = [],
      continuationHandoffs = [],
      failedAuthoritativeCommands,
      nextProvisionalScopeId,
      ...runtime
    } = cursor
    this.restoreCommandCheckpoint({ state: this.state, ...runtime })
    const restoredKeys = new Map<string, string>()
    const restoreFailure = (entry: FailedAuthoritativeCommand) => {
      const saved = entry.ruleStateKey
      const key = restoredKeys.get(saved) ?? restoreFailureStateKey(saved)
      restoredKeys.set(saved, key)
      return { ...entry, ruleStateKey: key }
    }
    const restoreScope = <T extends ContinuationCheckpoint>(scope: T): T => ({
      ...scope,
      failedCommandsAtCheckpoint: scope.failedCommandsAtCheckpoint.map(restoreFailure),
    })
    this.provisionalContinuationScopes = provisionalContinuationScopes.map(restoreScope)
    this.continuationHandoffs = continuationHandoffs.map(restoreScope)
    this.undoContinuationScopes = undoContinuationScopes.map(restoreScope)
    this.failedAuthoritativeCommands = failedAuthoritativeCommands.map(restoreFailure)
    this.pruneFailedCommands()
    this.nextProvisionalScopeId = nextProvisionalScopeId
    this.withCtx(() => this.restoreBeforeResponseGuards())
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
      this.restoreEngineStackFromCursor(checkpoint.engineStackCursor)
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
    if (!cursor) return
    if (cursor.frames.length === 0) {
      this.engineStack.restoreFrameCounter(cursor.nextFrameId)
      return
    }
    this.engineStack = EngineStack.fromCursor(structuredClone(cursor), (source, snapshot, frame) => {
      const engine = this.createEngineFromSource(source, frame.ownerPlayerIndex)
      engine.restore(snapshot)
      return engine
    })
  }

  private syncDynamicActionSpaces() {
    for (const space of this.state.actionSpaces) {
      const registered: ActionDefinition & Pick<ActionSpace, 'coveredBy'> | undefined = this.registry.get(space.id)
      if (!registered || (registered !== space
        && (getPlayerActionSpaceConfig(space.id) || space.coveredBy !== undefined || registered.coveredBy !== undefined))) {
        this.registry.register(space)
      }
    }
  }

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

  private liveFailedCommands(entries: FailedAuthoritativeCommand[], key?: string): FailedAuthoritativeCommand[] {
    if (!entries.length) return entries
    const currentKey = key ?? failureStateKey(this.state)
    const frames = this.engineStack.allFrames()
    return entries.filter(entry => entry.ruleStateKey === currentKey &&
      (!entry.bindingFrameId || frames.some(frame => frame.frameId === entry.bindingFrameId)))
  }

  private pruneFailedCommands(key?: string): void {
    this.failedAuthoritativeCommands = this.liveFailedCommands(this.failedAuthoritativeCommands, key)
  }

  private currentFailedAuthoritativeCommandKeys(): string[] {
    if (!this.failedAuthoritativeCommands.length) return []
    const interactionKey = this.currentInteractionKey()
    const candidates = this.failedAuthoritativeCommands.filter(entry => entry.interactionKey === interactionKey)
    return this.liveFailedCommands(candidates).map(entry => entry.commandKey)
  }

  private rememberFailedAuthoritativeCommand(
    command: NormalizedAuthoritativeCommand,
    interactionKey = this.currentInteractionKey(),
  ): void {
    const bindingFrameId = this.engineStack.current()?.frameId
    const entry = {
      commandKey: command.key,
      interactionKey,
      ruleStateKey: failureStateKey(this.state),
      ...(bindingFrameId ? { bindingFrameId } : {}),
    }
    this.pruneFailedCommands(entry.ruleStateKey)
    if (!this.failedAuthoritativeCommands.some((candidate) =>
      candidate.commandKey === entry.commandKey &&
      candidate.interactionKey === entry.interactionKey,
    )) {
      this.failedAuthoritativeCommands.push(entry)
    }
  }

  private canInterleaveAnytimeAction(): boolean {
    return !!this.rehearsalTrace || this.provisionalContinuationScopes.every((scope) => !scope.guarded)
  }

  private reversibleBeforeResponse(scope: ProvisionalContinuationScope) {
    if (!scope.canRestoreOnExhaustion || this.state.pendingUndoBoundary || scope.answerable !== undefined) return
    const frame = this.engineStack.allFrames().find(candidate => candidate.frameId === scope.frameId)
    const seat = this.waitingSeat()
    if (!frame || this.effectiveOwnerIndexForFrame(frame, scope.hostNodeId) === seat) return
    const response = frame.engine.pendingBeforeResponse(scope.hostNodeId, this.state.players[seat]!.id)
    if (!response) return
    for (let index = this.history.length - 1; index >= 0; index--) {
      const entry = this.history[index]!
      if (entry.seat !== seat || !entry.continuationScopeIds?.includes(scope.id)) break
      const saved = entry.engineStackCursor.frames.find(candidate => candidate.frameId === scope.frameId)
      if (saved?.engineSnapshot.pendingData.some(({ nodeId, pending }) =>
        nodeId === response.offerId && pending.request.kind === 'choice' &&
        pending.request.options.some(option => option.value === '__skip__'))) return { entry, saved, stepId: response.stepId }
    }
  }

  private restoreBeforeResponseGuards(): void {
    for (const scope of this.provisionalContinuationScopes) {
      if (!scope.guarded || !scope.canRestoreOnExhaustion || this.state.pendingUndoBoundary || scope.answerable !== undefined) continue
      const frame = this.engineStack.allFrames().find(candidate => candidate.frameId === scope.frameId)
      const host = frame?.engine.peekPendingHost()
      if (frame && host?.type === 'xor') {
        const space = this.getSpaceById(frame.spaceId) ?? this.createSyntheticSpace(frame.spaceId)
        const context = this.buildEngineExecutionContext(this.promptOwner(frame, host), space)
        if (restoreFlagFirstReplacement(frame.engine, scope.hostNodeId, context)) {
          scope.guarded = false
          continue
        }
      }
      const response = this.reversibleBeforeResponse(scope)
      if (!response) continue
      const { entry, saved } = response
      const engine = this.createEngineFromSource(saved.source, saved.ownerPlayerIndex)
      engine.restore(structuredClone(saved.engineSnapshot))
      const state = restoreSessionState(entry.state, id => this.registry.get(id), cloneCommandValue)
      const space = findActionSpaceById(state, saved.spaceId) ?? this.createSyntheticSpace(saved.spaceId)
      const probes = withoutCommittedResources(state, () => engine.probeMandatoryContinuations(
        state, space, state.players[saved.ownerPlayerIndex]!.id, { activeHostIds: new Set([scope.hostNodeId]) },
      ))
      if (probes.find(probe => probe.hostId === scope.hostNodeId)?.strictDoable !== false) continue
      scope.guarded = false
      const undo = authoritativeCommandKey('undoStep', null, {})
      this.failedAuthoritativeCommands = this.failedAuthoritativeCommands.filter(failure => {
        if (failure.bindingFrameId !== scope.frameId || failure.commandKey !== undo) return true
        try {
          return JSON.parse(failure.interactionKey).hostNodeId !== response.stepId
        } catch {
          return true
        }
      })
    }
  }

  private hasUnguardedContinuation(playerIndex: number): boolean {
    return this.provisionalContinuationScopes.some((scope) => {
      if (scope.guarded || scope.answerable) return false
      const frame = this.engineStack.allFrames().find((entry) => entry.frameId === scope.frameId)
      return frame !== undefined && this.effectiveOwnerIndexForFrame(frame, scope.hostNodeId) === playerIndex
    })
  }

  private createActiveCommandSettlement(
    command: NormalizedAuthoritativeCommand,
    playerIndex: number | null,
  ): ActiveCommandSettlement {
    return {
      command,
      playerIndex,
      checkpoint: this.createCommandCheckpoint(),
      interactionKey: this.currentInteractionKey(),
      scopeSnapshot: this.provisionalContinuationScopes.map((scope) => ({
        ...scope,
        failedCommandsAtCheckpoint: scope.failedCommandsAtCheckpoint.map((entry) => ({ ...entry })),
      })),
      undoScopesAtEntry: this.undoContinuationScopes,
      handoffsAtEntry: this.continuationHandoffs,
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
      if (this.activeCommandSettlement) {
        this.commandEntryForHistory = undefined
        return run(this, payload)
      }
      const command = normalizedCommand(type, playerIndex, payload)
      if (type === 'anytime' && !this.canInterleaveAnytimeAction()) {
        return this.respond(false, 'anytime action unavailable during mandatory continuation')
      }
      this.pruneFailedCommands()
      if (this.failedAuthoritativeCommands.length) {
        const interactionKey = this.currentInteractionKey()
        if (this.failedAuthoritativeCommands.some(entry =>
          entry.commandKey === command.key && entry.interactionKey === interactionKey)) {
          return this.respond(false, COMMAND_IN_FAILED_MEMORY)
        }
      }
      beginHistoryOperation(this.state, (type === 'action' || type === 'anytime' || type === 'specialAction') && this.engineStack.depth() === 0)
      if (type === 'undoStep' || type === 'undoAction') assertPublicEventArchiveCanAppend(this.state)
      const settlement = this.createActiveCommandSettlement(command, playerIndex)
      if (playerIndex !== null && this.commandForbidsProtectedObservation(type, playerIndex)) {
        settlement.forbidsProtectedObservation = true
      }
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
      this.commandEntryForHistory = settlement.checkpoint
      try {
        const response = run(this, payload)
        const warnings = this.cardWarnings.slice(settlement.checkpoint.cardWarningCount)
        if (warnings.length > 0) {
          this.restoreSettlementEntry(settlement)
          this.cardWarnings.push(...warnings)
          return this.respond(false, warnings.join('; '))
        }
        const scopesBeforeSettlement = this.provisionalContinuationScopes
        const settled = this.settleAuthoritativeCommand(response, settlement)
        if (settled.ok || settled.durableTransition === true) {
          this.sealHistoryOnSeatChange()
          if (settled.ok) this.updateContinuationHandoffs(settlement, settled.interaction)
          this.retainUndoScopes(scopesBeforeSettlement)
        }
        if (settled.ok && !this.rehearsalTrace) this.outcomeRehearsal.invalidateIfChanged()
        return settled
      } catch (error) {
        const warnings = this.cardWarnings.slice(settlement.checkpoint.cardWarningCount)
        this.restoreSettlementEntry(settlement)
        this.cardWarnings.push(...warnings)
        throw error
      } finally {
        this.activeCommandSettlement = null
        this.commandEntryForHistory = undefined
      }
    })
  }

  private hasUnfinishedMandatoryStep(playerIndex: number, outsideAnytimeActivationId?: string): boolean {
    const playerId = this.state.players[playerIndex]?.id
    if (!playerId) return false
    return this.engineStack.allFrames().some((frame) => {
      const ownerPlayerId = this.state.players[frame.ownerPlayerIndex]?.id
      return !!ownerPlayerId && frame.engine.hasUnstartedMandatoryStep(ownerPlayerId, playerId, { outsideAnytimeActivationId })
    })
  }

  private commandForbidsProtectedObservation(type: string, playerIndex: number): boolean {
    if (type === 'anytime') return this.hasUnfinishedMandatoryStep(playerIndex)
    const activation = this.engineStack.getActiveAnytimeActivation()
    return !!activation && activation.ownerPlayerId === this.state.players[playerIndex]?.id &&
      this.hasUnfinishedMandatoryStep(playerIndex, activation.id)
  }

  private flowProducesProtectedObservation(flow: ActionFlow): boolean {
    if (flow.type === 'leaf') return this.registry.get(flow.actionId)?.producesProtectedObservation === true
    return flow.children.some((child) => this.flowProducesProtectedObservation(child))
  }

  private restoreSettlementEntry(settlement: ActiveCommandSettlement): void {
    this.restoreCommandCheckpoint(settlement.checkpoint)
    this.provisionalContinuationScopes = settlement.scopeSnapshot
    this.undoContinuationScopes = settlement.undoScopesAtEntry
    this.continuationHandoffs = settlement.handoffsAtEntry
    this.nextProvisionalScopeId = settlement.nextScopeIdAtEntry
    this.failedAuthoritativeCommands = [...settlement.failedCommandSnapshot]
  }

  private activeHostIds(frameId: string): Set<string> {
    return new Set(this.provisionalContinuationScopes.filter(scope => scope.frameId === frameId).map(scope => scope.hostNodeId))
  }

  private mandatoryContinuationProbes(options: ContinuationProbeOptions = {}): FrameContinuationProbe[] {
    return withoutCommittedResources(this.state, () => this.probeFrameContinuations(options))
  }

  private probeFrameContinuations(options: ContinuationProbeOptions): FrameContinuationProbe[] {
    const protectedObservations = options.protectedObservations ?? (this.rehearsalTrace
      ? [this.rehearsalTrace.observation]
      : this.activeCommandSettlement?.protectedObservations)
    const probes: FrameContinuationProbe[] = []
    for (const frame of this.engineStack.allFrames()) {
      if (!frame.frameId) continue
      const space = this.getSpaceById(frame.spaceId) ?? this.createSyntheticSpace(frame.spaceId)
      const ownerPlayerId = this.state.players[frame.ownerPlayerIndex]?.id
      if (!ownerPlayerId) continue
      const scopes = this.provisionalContinuationScopes.filter(scope => scope.frameId === frame.frameId)
      const unstarted = frame.engine.probeMandatoryContinuations(
        this.state,
        space,
        ownerPlayerId,
        {
          handoff: options.handoff,
          protectedObservations,
          activeHostIds: new Set(scopes.filter(scope => scope.answerable === undefined).map(scope => scope.hostNodeId)),
        },
      )
      probes.push(...unstarted.map((probe) => ({ ...probe, frameId: frame.frameId! })))
      for (const { host, hostId, actionId = frame.spaceId, returned } of frame.engine.interruptedPrompts()) {
        if (unstarted.some(probe => probe.hostId === hostId)) continue
        const { id } = this.promptOwner(frame, host)
        const scope = scopes.find(entry => entry.hostNodeId === hostId)
        const interrupts = options.handoff || protectedObservations?.some(observation => !observation.knownToPlayerIds?.includes(id))
        if (!scope && (returned || !interrupts)) continue
        const issued = host.getPending()!
        this.refreshPrompt(frame, host, true)
        const answerable = this.canAnswerPrompt(frame, host)
        host.setPending(issued)
        if (returned && answerable) continue
        probes.push({
          frameId: frame.frameId, hostId, nodeId: host.id, actionId, ownerPlayerId: id, answerable,
          strictDoable: answerable && (scope?.guarded === true || !!protectedObservations?.length),
        })
      }
    }
    return probes
  }

  private promptOwner(frame: EngineFrame, host: EngineNode): PlayerState {
    return this.state.players[this.effectiveOwnerIndexForFrame(frame, host.id, host.getPending())]!
  }

  private canAnswerPrompt(frame: EngineFrame, host: EngineNode): boolean {
    if (hasNoAnswer(host.getPending()!.request)) return false
    const space = this.getSpaceById(frame.spaceId) ?? this.createSyntheticSpace(frame.spaceId)
    return frame.engine.canStillStart(this.buildEngineExecutionContext(this.promptOwner(frame, host), space), host)
  }

  private blockUnanswerablePrompt(frame: EngineFrame): boolean {
    const host = frame.engine.peekPendingHost()
    if (!host) return false
    const hostId = continuationHostIdOf(host)
    const scope = this.provisionalContinuationScopes.find(entry => entry.frameId === frame.frameId && entry.hostNodeId === hostId)
    return scope?.answerable !== undefined && !this.canAnswerPrompt(frame, host) && this.markProvisionalHostBlocked(frame, hostId)
  }

  private updateContinuationHandoffs(settlement: ActiveCommandSettlement, interaction: InteractionState): void {
    if (settlement.protectedObservations.length || this.rehearsalTrace || interaction.stateId !== 'wait') {
      this.continuationHandoffs = []
      return
    }
    if (!settlement.handedOff && !this.continuationHandoffs.length) return
    const frames = this.engineStack.allFrames()
    const recipient = interaction.request.kind === 'confirm-player-switch'
      ? interaction.request.toPlayerIndex : interaction.playerIndex
    const recipientId = this.state.players[recipient]?.id
    this.continuationHandoffs = this.continuationHandoffs.filter(point =>
      point.ownerPlayerId !== recipientId && frames.some(frame => frame.frameId === point.frameId))
    if (!settlement.handedOff || settlement.abortScopeId || settlement.playerIndex === null ||
      settlement.checkpoint.engineStackCursor.frames.at(-1)?.reason === 'confirm-player-switch') return
    const actor = this.state.players[settlement.playerIndex]!
    if (actor.id === recipientId) return
    for (const frame of frames) {
      if (!frame.frameId || this.continuationHandoffs.some(point =>
        point.frameId === frame.frameId && point.ownerPlayerId === actor.id)) continue
      const frameOwner = this.state.players[frame.ownerPlayerIndex]
      if (frameOwner && frame.engine.hasUnstartedMandatoryStep(frameOwner.id, actor.id, {
        excludeHostIds: this.activeHostIds(frame.frameId),
      })) {
        this.continuationHandoffs.push({ frameId: frame.frameId, ownerPlayerId: actor.id, ...rollbackPoint(settlement) })
      }
    }
  }

  private openProvisionalScopesForRisk(risk: 'handoff' | 'observation'): void {
    const settlement = this.activeCommandSettlement
    if (!settlement) return
    if (risk === 'handoff') settlement.handedOff = true
    const probes = this.mandatoryContinuationProbes({ handoff: risk === 'handoff' })
    const byHost = new Map(probes.map((probe) => [`${probe.frameId}:${probe.hostId}`, probe]))
    const depth = (probe: FrameContinuationProbe): number => {
      let current = probe
      let result = 0
      const seen = new Set<string>()
      while (current.parentHostId) {
        const key = `${current.frameId}:${current.parentHostId}`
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
        scope.frameId === probe.frameId && scope.hostNodeId === probe.hostId,
      )) continue
      const parentScope = probe.parentHostId
        ? this.provisionalContinuationScopes.find((scope) =>
            scope.frameId === probe.frameId && scope.hostNodeId === probe.parentHostId,
          )
        : undefined
      const id = `provisional-scope-${this.nextProvisionalScopeId++}`
      if (
        risk === 'handoff' && settlement.playerIndex !== null &&
        this.state.players[settlement.playerIndex]?.id === probe.ownerPlayerId &&
        settlement.protectedObservations.length > 0 &&
        settlement.protectedObservations.every(observation =>
          observation.kind === 'hidden-information' &&
          observation.knownToPlayerIds?.length === 1 &&
          observation.knownToPlayerIds[0] === probe.ownerPlayerId,
        )
      ) {
        (settlement.scopesAfterOwnerReveal ??= new Set()).add(id)
      }
      const earlier = risk === 'handoff' && settlement.playerIndex !== null &&
        this.state.players[settlement.playerIndex]?.id !== probe.ownerPlayerId
        ? this.continuationHandoffs.find(point => point.frameId === probe.frameId && point.ownerPlayerId === probe.ownerPlayerId)
        : undefined
      const point = earlier ?? rollbackPoint(settlement)
      this.provisionalContinuationScopes.push({
        id,
        frameId: probe.frameId,
        hostNodeId: probe.hostId,
        ...(parentScope ? { parentScopeId: parentScope.id } : {}),
        checkpoint: point.checkpoint,
        rollbackCommand: point.rollbackCommand,
        rollbackInteractionKey: point.rollbackInteractionKey,
        failedCommandsAtCheckpoint: point.failedCommandsAtCheckpoint,
        guarded: probe.strictDoable,
        answerable: probe.answerable,
        canRestoreOnExhaustion: risk === 'handoff' && settlement.protectedObservations.length === 0,
      })
      settlement.provisional = true
    }
  }

  private sealUndoAfter(observation: ProtectedObservation): void {
    const playerIndex = this.activeCommandSettlement?.playerIndex ?? null
    const commandingPlayerId = playerIndex === null ? undefined : this.state.players[playerIndex]?.id
    if (isObservationNewTo(observation, commandingPlayerId)) this.state.pendingUndoBoundary = true
  }

  private reportProtectedObservation(observation: ProtectedObservation): void {
    this.sealUndoAfter(observation)
    if (!this.activeCommandSettlement) return
    const trace = this.rehearsalTrace
    if (trace?.acceptDraw) {
      if (!trace.acceptDraw(observation)) trace.failed = true
      trace.acceptDraw = undefined
    } else if (trace && isObservationNewTo(observation, trace.actorId)) {
      trace.failed = true
    }
    this.bufferProtectedObservation(observation)
  }

  private bufferProtectedObservation(observation: ProtectedObservation): void {
    if (!this.activeCommandSettlement) return
    this.activeCommandSettlement.scopesAfterOwnerReveal?.clear()
    this.activeCommandSettlement.protectedObservations.push(structuredClone(observation))
    this.openProvisionalScopesForRisk('observation')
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
    if (this.markProvisionalHostBlocked(frame, continuationHostIdOf(host))) return true
    const actionId = frame.engine.peekPendingEnvelope()?.pendingActionId ?? frame.spaceId
    frame.engine.setEngineBlockedPending(host.id, actionId)
    const player = this.state.players[this.effectiveOwnerIndexForFrame(frame, host.id)]!
    const space = this.getSpaceById(frame.spaceId) ?? this.createSyntheticSpace(frame.spaceId)
    frame.engine.flushEventTransaction({ actionHooks: this.actionHooks, state: this.state, player, space })
    this.flushEngineLog()
    return true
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

  private recoverExhaustedResponse(
    scope: ProvisionalContinuationScope,
  ): SessionResponse | null {
    if (scope.canRestoreOnExhaustion === false) return null
    const interaction = this.currentDecision().interaction
    if (
      interaction.stateId !== 'wait' ||
      interaction.allowedCommands.includes('undoStep') || interaction.allowedCommands.includes('undoAction')
    ) return null
    const { request, playerIndex, rejectedCommandKeys, sourceCard, spaceId } = interaction
    const rooms = request.kind === 'farm-select' && request.farm.farmType === 'room' ? {
      singleRoomTiles: playerBoard(this.state, playerIndex).farmInteraction.singleRoomTiles(request.farm.selectableTiles),
      canAffordMultipleRooms: (max: number) => {
        if (spaceId === undefined) return true
        return canAffordMultipleRooms({
          ...this.peekHostContextSnapshot(), state: this.state, player: this.state.players[playerIndex]!,
          actionHooks: this.actionHooks, sourceCard,
          space: this.getSpaceById(spaceId) ?? this.createSyntheticSpace(spaceId),
        }, max)
      },
    } : undefined
    if (!responseOptionsExhausted(request, playerIndex, rejectedCommandKeys ?? [], rooms)) return null

    if (!this.checkpointRestoresOptionalChoice(scope)) {
      return scope.canRestoreOnExhaustion ? this.abortProvisionalScope(scope) : null
    }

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
    ), rollback.interaction.playerIndex)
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
    this.restoreSettlementEntry(settlement)
    this.rememberFailedAuthoritativeCommand(settlement.command, settlement.interactionKey)
    const original = failedScope && settlement.scopeSnapshot.find(scope => scope.id === failedScope.id)
    const first = settlement.protectedObservations[0]
    if (original && !this.rehearsalTrace && !first?.knownCandidateRandom) {
      const recovered = this.recoverExhaustedResponse(original)
      if (recovered) return recovered
    }
    const reason = settlement.protectedObservations.length > 0 ? 'protectedObservationRejected' : 'commandRejected'
    appendImmediateEvents(this.state, [{ type: 'continuation.restored', reason }])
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
    const probes = this.mandatoryContinuationProbes({ protectedObservations: [first] })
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
    const first = settlement.protectedObservations[0]
    const actorId = source && this.state.players[source.playerIndex]?.id
    if (!source || !actorId || !first?.knownCandidateRandom || first.kind !== 'random' ||
        first.recipientPlayerIds[0] !== actorId) return
    const rejected = {
      playerIndex: source.playerIndex, observation: first, pick: first.knownCandidateRandom,
      commandKey: settlement.command.key, replay: source.captureReplay(),
    }
    const { state: _entryState, ...runtime } = settlement.checkpoint
    const entry = { state: this.state, sessionCursor: {
      ...runtime, provisionalContinuationScopes: settlement.scopeSnapshot,
      undoContinuationScopes: settlement.undoScopesAtEntry,
      continuationHandoffs: settlement.handoffsAtEntry,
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
        this.sealUndoAfter(rejected.observation)
        this.bufferProtectedObservation(rejected.observation)
      }, () => rejected.replay(this)))
    return consumed && boundary.response.ok ? boundary : { status: 'failed', response: boundary.response }
  }

  private sealRehearsedDraw(): void {
    this.continuationHandoffs = []
    this.undoContinuationScopes = []
    this.sealHistory()
    this.state.pendingUndoBoundary = true
    this.pruneFailedCommands()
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
    const pendingKey = this.currentInteractionKey()
    this.failedAuthoritativeCommands = this.failedAuthoritativeCommands.filter(entry =>
      entry.commandKey !== rejected.commandKey || entry.interactionKey !== pendingKey)
    const events: PrivateGameEvent[] = []
    const cancellations: PublicEventCancellation[] = []
    const warn = () => this.cardWarnings.push(`Outcome Rehearsal path diverged for ${pick.cardId} (${actual})`)
    const checked = (run: () => RehearsalBoundary, expected: () => string | undefined): boolean => {
      const point = this.createActiveCommandSettlement(normalizedCommand('outcomeRehearsal', playerIndex, {}), playerIndex)
      try {
        const boundary = run()
        if (boundary.response.ok && boundary.status !== 'failed' && rehearsalBoundaryKey(boundary) === expected()) {
          events.push(...boundary.response.privateEvents ?? [])
          cancellations.push(...boundary.response.publicEventCancellations ?? [])
          return true
        }
      } catch {}
      this.restoreSettlementEntry(point)
      return false
    }
    const runEntry = () => this.rehearsalBoundary(rejected, () => rejected.replay(this), first => {
      if (canonicalJson(first) !== canonicalJson(rejected.observation) ||
          this.state.rngTick !== (seed.rngTick ?? 0) + 1) return false
      actual = readCachedCardPick<string>(this.state.players[playerIndex]!, pick)
      path = actual === undefined ? undefined : pathFor(actual)
      return path !== undefined
    })
    const entryMatched = checked(runEntry, () => path?.initial)
    if (!entryMatched || !path) {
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
      `${probe.frameId}:${probe.hostId}`,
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
      if (settlement.protectedObservations.length > 0 && !settlement.forbidsProtectedObservation) {
        return this.rejectCurrentCommand(settlement)
      }
      this.restoreSettlementEntry(settlement)
      return this.respond(false, settlement.rejectedInput)
    }
    if (!resourceCommitmentsSatisfied(this.state)) {
      this.restoreSettlementEntry(settlement)
      return this.respond(false, 'command would break a resource commitment')
    }
    if (settlement.forbidsProtectedObservation && settlement.protectedObservations.length > 0) {
      this.restoreSettlementEntry(settlement)
      return this.respond(false, roundPhase.ANYTIME_OBSERVATION_UNDER_UNFINISHED_STEP)
    }
    if (settlement.protectedObservations.length > 0 || this.rehearsalTrace) this.openProvisionalScopesForRisk('observation')
    const hasUnprovenObservation = settlement.protectedObservations.length > 0 &&
      (!this.rehearsalTrace || this.rehearsalTrace.failed)
    if (settlement.abortScopeId) {
      const scope = this.provisionalContinuationScopes.find((entry) => entry.id === settlement.abortScopeId)
      if (scope) {
        if (scope.guarded) return this.rejectCurrentCommand(settlement, scope)
        if (hasUnprovenObservation && !settlement.scopeSnapshot.some(entry => entry.id === scope.id)) {
          return this.rejectCurrentCommand(settlement)
        }
        return this.abortProvisionalScope(scope)
      }
    }
    if (!response.ok && response.durableTransition !== true) {
      if (settlement.protectedObservations.length > 0) return this.rejectCurrentCommand(settlement)
      this.restoreSettlementEntry(settlement)
      return this.respond(false, response.error)
    }
    const probes = new Map((this.provisionalContinuationScopes.length > 0 ? this.mandatoryContinuationProbes() : []).map((probe) => [
      `${probe.frameId}:${probe.hostId}`,
      probe,
    ]))
    const completedScopeIds = new Set<string>()
    for (const scope of this.provisionalContinuationScopes) {
      const probe = probes.get(`${scope.frameId}:${scope.hostNodeId}`)
      if (!probe) {
        completedScopeIds.add(scope.id)
        continue
      }
      scope.answerable = probe.answerable
      if (probe.strictDoable) {
        if (!scope.guarded && !this.rehearsalTrace && settlement.protectedObservations.length === 0 &&
          this.reversibleBeforeResponse(scope)) continue
        scope.guarded = true
      } else if (scope.guarded) {
        return this.rejectCurrentCommand(settlement, scope)
      }
    }
    if (hasUnprovenObservation) {
      const unguarded = this.provisionalContinuationScopes.find(
        scope => !completedScopeIds.has(scope.id) && !scope.guarded && !settlement.scopesAfterOwnerReveal?.has(scope.id),
      )
      if (unguarded) return this.rejectCurrentCommand(settlement, unguarded)
    }
    if (settlement.protectedObservations.length > 0) {
      for (const scope of this.provisionalContinuationScopes) scope.canRestoreOnExhaustion = false
    }
    if (completedScopeIds.size > 0) {
      this.provisionalContinuationScopes = this.provisionalContinuationScopes
        .filter((scope) => !completedScopeIds.has(scope.id))
        .map((scope) => scope.parentScopeId && completedScopeIds.has(scope.parentScopeId)
          ? { ...scope, parentScopeId: undefined }
          : scope)
    }
    this.pruneFailedCommands()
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

  dispose(): void {
    this.resetOutcomeRehearsal()
    this.actionHooks.clear()
    this.sessionCardContext?.dispose()
    this.sessionCardContext = null
  }

  getCustomCardDefs(): import('../contract/protocol/game.ts').CustomCardDef[] {
    return setupPhase.getCustomCardDefs(this.sessionCardContext)
  }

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
      hostOwnedListenerPhases?: boolean
    } = {},
  ): void {
    const visibleFrame = this.engineStack.current()
    const visiblePlayerIndex = visibleFrame
      ? this.visiblePlayerIndexForFrame(visibleFrame)
      : this.state.currentPlayerIndex
    const foreignResponse = visibleFrame?.reason === 'stage-hook'
      ? this.stageHandoff(visibleFrame, playerIndex) !== null
      : visiblePlayerIndex !== playerIndex
    if (foreignResponse) this.openProvisionalScopesForRisk('handoff')
    const player = this.state.players[playerIndex]
    if (!player) return
    const flow: ActionFlow = {
      type: 'leaf',
      actionId: 'reorganize',
      actionContext: {
        trigger,
        harvestBreedPlacementMinimums: resumeExtra.harvestBreedPlacementMinimums,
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

  private startConfirmPlayerSwitch(fromPlayerIndex: number, toPlayerIndex: number): void {
    this.openProvisionalScopesForRisk('handoff')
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
    const placed = getPlacedAnimalsByType(p, this.state)
    return animalKeysForState(this.state).reduce((sum, key) => sum + (placed[key] ?? 0), 0)
  }

  private hasPendingAnimals(p: PlayerState) {
    return this.getAnimalCount(p) > this.getAssignedAnimalCountForPending(p)
  }

  private getHarvestPlayerIndices() {
    return harvestPhase.getHarvestPlayerIndices(this.state)
  }

  private hasPassFieldAndBreed(player: PlayerState): boolean {
    return fieldAndBreedSkipSources(this.state, player).length > 0
  }

  private hasPositiveResources(resources: Partial<Resource>) {
    return extendedResourceKeyList.some((key) => (resources[key] ?? 0) > 0)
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
    if (!isFieldCrop(resource)) return 0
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
    return createSyntheticActionSpace(id)
  }

  private getSpaceById(spaceId: string | null): ActionSpace | null {
    if (!spaceId) return null
    return findActionSpaceById(this.state, spaceId)
      ?? (isMoorSpecialActionId(spaceId) ? createMoorSpecialActionSpace(spaceId) : null)
      ?? (spaceId.startsWith(SUBFLOW_SPACE_PREFIX) || spaceId.startsWith('__stage:')
        ? this.createSyntheticSpace(spaceId)
        : null)
  }

  private getActiveInteractionContext(playerIndex = this.readAnytimePlayerIndex()) {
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
      case 'ui.interactionCanalSelect':
      case 'ui.interactionCanalRemoveSelect':
      case 'ui.interactionCanalReplaceSelect':
        return 'canal' as const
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
      actionContext,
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
        return constructFarmSelection({ state: this.state, player, actionHooks: this.actionHooks, actionContext: ctx })
      case 'stable':
        return this.buildStableInteraction(player, costOverride, ctx)
      case 'plow':
        return this.buildPlowInteraction(player, costOverride, ctx)
      case 'sow':
        return this.buildSowInteraction(player)
      case 'canal':
        return canalSelection({
          state: this.state, player, actionContext: ctx,
          actionHooks: this.actionHooks, space: this.getActiveInteractionContext()?.space, sourceCard: this.peekPendingSourceCard(),
        })
      default:
        return null
    }
  }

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

  private peekHostContextSnapshot(): PendingContextSnapshot | null {
    return pendingContextSnapshot(this.engineStack.peekPendingCursor())
  }

  private peekHostPendingActionId(): string | undefined {
    return this.engineStack.peekPendingCursor()?.pendingActionId
  }

  private peekPendingSourceCard(): string | undefined {
    const view = this.engineStack.peekPendingView()
    return view?.sourceCard ?? choicesSourceCard(view?.choices ?? [])
  }

  private buildAnytimeEntries(
    options: AnytimeEntryOptions & { preScoringOnly?: boolean; nestedWindow?: boolean; playerIndex?: number } = {},
  ): AnytimeEntry[] {
    if (!this.canInterleaveAnytimeAction()) {
      const frame = this.engineStack.current()
      if (!options.reserveCooking || frame?.reason !== 'reorganize' ||
        frame.ownerPlayerIndex !== this.readAnytimePlayerIndex() ||
        this.engineStack.peekPendingView()?.request.kind !== 'animal-reorg') return []
    }
    if (hasPendingOrdinaryCardDrawChoice(this.state)) return []
    const policy = this.computeAnytimePolicySnapshot()
    if (!policy.allowed) return []
    const context = this.getActiveInteractionContext(options.playerIndex)
    if (!context) return []
    const { player, space } = context
    let unfinishedStep: boolean | undefined
    const observationGated = (flow: ActionFlow): boolean => options.ignoreUnfinishedStepGate !== true &&
      this.flowProducesProtectedObservation(flow) &&
      (unfinishedStep ??= this.hasUnfinishedMandatoryStep(this.state.players.indexOf(player)))
    const preScoringWindow = options.preScoringOnly === true || this.stageResume?.hook === 'preScoringWindow'
    const blockedIds = new Set(policy.blockedIds)
    const activeIds = new Set(this.engineStack.getActiveAnytimeActionIds(player.id))
    const anytimeEntries: { descriptor: AnytimeAction; flow: ActionFlow; replacesTurn?: boolean }[] = []
    const pendingSnapshot = this.peekHostContextSnapshot()
    const pendingSourceCard = this.peekPendingSourceCard()
    const pendingActionContext = pendingSnapshot?.actionContext
    const interactionKind = options.nestedWindow ? 'choice' : this.engineStack.peekPendingView()?.request.kind
    const openHarvestPayment = this.engineStack.allFrames().find(({ reason, ownerPlayerIndex }) =>
      (reason === 'feed' || reason === 'heating') && this.state.players[ownerPlayerIndex]?.id === player.id)?.reason
    const isActiveInteraction = (kind: InteractionRequest['kind']) => kind === interactionKind || kind === openHarvestPayment
    const preparationWindow = this.stageResume?.extra?.roundPreparation !== undefined
    const actionContext = interactionKind ? {
      anytimeInteractionKind: interactionKind, ...(openHarvestPayment ? { openHarvestPayment } : {}),
    } : undefined
    for (const action of this.registry.values()) {
      if (preScoringWindow && !action.canBeOfferedBeforeScoring?.(this.state, player)) continue
      if (options.reserveCooking && action.id !== 'exchange') continue
      if (preparationWindow && action.id !== 'exchange' && action.id !== 'discard-goods') continue
      if (!action.anytime) continue
      if (blockedIds.has(action.id)) continue
      if (activeIds.has(action.id) && action.allowAnytimeReentry !== true) continue
      if (action.idleOnly && (this.engineStack.depth() > 0 || options.nestedWindow)) continue
      if (observationGated({ type: 'leaf', actionId: action.id })) continue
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
    const anytimeContext: import('../cards/card-listeners').CardListenerDispatchInput = {
      actionHooks: this.actionHooks, state: this.state,
      player,
      space,
      actionId: 'anytime',
      phase: 'anytime',
      pendingSourceCard,
      actionContext: pendingActionContext,
    }
    const matchedAnytime = preparationWindow || options.reserveCooking ? [] : getMatchingListeners(anytimeContext)
    for (const entry of matchedAnytime) {
      if (!entry.cardId) continue
      if (entry.ownerPlayerId !== player.id) continue
      if (preScoringWindow ? !entry.registration.preScoring : entry.registration.preScoring === 'only') continue
      if (blockedIds.has(entry.registration.id)) continue
      if (activeIds.has(entry.registration.id) && entry.registration.allowAnytimeReentry !== true) continue
      if (entry.registration.replacesTurn && (this.engineStack.depth() > 0 || options.nestedWindow)) continue
      if (entry.registration.blockedAnytimeInteractionKinds?.some(isActiveInteraction)) continue
      const result = executeCardListener(entry.registration, anytimeContext, listenerOwnerOptions(entry))
      if (!result?.flow) continue
      if (observationGated(result.flow)) continue
      if (!evaluateFlowDoable(
        { ...result.flow, optional: false },
        { actionHooks: this.actionHooks, state: this.state, player, space },
        (actionId) => this.registry.get(actionId),
      )) continue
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

  private pausingAnytimeEntryIds(): string[] {
    const player = this.getActiveInteractionContext()?.player
    return this.buildAnytimeEntries().filter(({ descriptor, flow }) => {
      if (GAINLESS_ANYTIME_IDS.has(descriptor.id)) return false
      if (descriptor.id === 'cut-fruit-trees' && player) return this.cuttingTreesOpensWindow(player)
      if (descriptor.id !== 'exchange' || !player) return true
      const leaf = flow.children[0]
      const actionContext = leaf?.type === 'leaf' ? leaf.actionContext : undefined
      return offersWindowOpeningExchange(this.state, player, actionContext, this.actionHooks)
    }).map(({ descriptor }) => descriptor.id)
  }

  private canUseAnytimeAction(player: PlayerState): boolean {
    return this.buildAnytimeEntries({ playerIndex: this.state.players.indexOf(player), nestedWindow: true })
      .some(({ descriptor }) => !GAINLESS_ANYTIME_IDS.has(descriptor.id))
  }

  private isContinueLocked(): boolean {
    const frame = this.engineStack.current()
    const host = this.engineStack.peekPendingHost()
    if (!frame || host?.getPending()?.syntheticKind !== 'before-action-anytime') return false
    const hostId = continuationHostIdOf(host)
    if (this.provisionalContinuationScopes.some(scope => scope.frameId === frame.frameId && scope.hostNodeId === hostId)) return false
    const space = this.getSpaceById(frame.spaceId) ?? this.createSyntheticSpace(frame.spaceId)
    const outcome = frame.engine.outcomeOfContinue(this.buildEngineExecutionContext(this.promptOwner(frame, host), space), host)
    if (outcome === 'starts') return false
    return this.undoTarget('undoAction').kind !== 'none' || (outcome === 'blocks' && this.undoTarget('undoStep').kind !== 'none')
  }

  private cuttingTreesOpensWindow(player: PlayerState): boolean {
    return this.engineStack.current()?.reason !== 'feed' || turnsWoodIntoFood(this.state, player, this.actionHooks)
  }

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
    if (request.kind === 'heating' && player) return { ...request, ...roundPhase.describeHeating(this, player) }
    if (request.kind === 'animal-reorg') {
      return {
        ...request,
        ...(player ? buildAnimalReorgRequest(this.state, player, request.prefill !== false) : {}),
      }
    }
    if (!hasPendingHost || !player) return request
    if (request.kind === 'farm-select' && request.farm.farmType === 'sow') {
      const locked = collectCardLockedFarmTileKeys(player)
      if (!request.farm.selectableFields.some(({ tile }) => locked.has(positionKey(tile)))) return request
      const current = this.buildSowInteraction(player)
      if (current.farmType !== 'sow') return request
      const cropsByTile = new Map(current.selectableFields.map(field => [positionKey(field.tile), field.allowedCrops]))
      const selectableFields = request.farm.selectableFields.flatMap(field => {
        const key = positionKey(field.tile)
        if (!locked.has(key)) return [field]
        const allowedCrops = cropsByTile.get(key)
        return allowedCrops ? [{ ...field, allowedCrops }] : []
      })
      return { ...request, farm: { ...request.farm, selectableFields } }
    }
    if (request.kind === 'selection' && request.selection.kind === 'farm-position') {
      const locked = collectCardLockedFarmTileKeys(player)
      if (!request.selection.selectablePositions.some(tile => locked.has(positionKey(tile)))) return request
      const selection = this.filterSelectionInteractionByEffectValidator(player, request.selection, this.getActionContextFromTopFrame())
      return { ...request, selection }
    }
    if (request.kind !== 'choice') return request
    if (this.isSelectionPromptKey(promptKey)) {
      return {
        kind: 'selection',
        selection: this.buildSelectionInteractionFromNode(player),
      }
    }
    const farm = this.buildFarmInteractionFromNode(promptKey, player)
    return farm ? { kind: 'farm-select', farm } : request
  }

  private refreshPendingInteractionRequest(resumedNodeId?: string): void {
    const frame = this.engineStack.current()
    const host = this.engineStack.peekPendingHost()
    if (!frame || !host) return
    const resumed = resumedNodeId === host.id && host.getPending()?.refreshAfterAnytime === true
    this.refreshPrompt(frame, host, resumed)
    if (!resumed) return
    this.commandEntryForHistory = undefined
    host.setPending({ ...host.getPending()!, refreshAfterAnytime: undefined })
  }

  private refreshPrompt(frame: EngineFrame, host: EngineNode, afterAnytime: boolean): void {
    const issued = pendingEnvelopeFromHostNode(host)
    const view = pendingViewFromEnvelope(issued)
    if (!issued || !view) return
    const action = issued.pendingActionId ? this.registry.get(issued.pendingActionId) : undefined
    const project = view.sourceCard ? getCardEffect(view.sourceCard)?.projectInteractionRequest : undefined
    if (!action?.projectInteractionRequest && !action?.getBaseChoiceOptions && !project && (!afterAnytime || issued.pendingActionId)) return
    const player = this.state.players[this.effectiveOwnerIndexForFrame(frame, issued.hostNodeId, view)]
    if (!player) return
    const space = this.getSpaceById(frame.spaceId) ?? this.createSyntheticSpace(frame.spaceId)
    const available = afterAnytime ? frame.engine.refreshPendingOptions(this.buildEngineExecutionContext(player, space), host) : undefined
    const envelope = pendingEnvelopeFromHostNode(host) ?? issued
    const snapshot = pendingContextSnapshot(envelope)
    const projection = available ? undefined : action?.projectInteractionRequest?.({
      state: this.state, player, actionHooks: this.actionHooks, sourceCard: view.sourceCard,
      space: resolveExecutionSpace(this.state, space, snapshot?.actionContext),
      params: snapshot?.params, actionContext: snapshot?.actionContext, afterAnytime,
    }, envelope.request)
    let request = projection?.request ?? (available && envelope.request.kind === 'choice'
      ? { ...envelope.request, options: refreshChoiceOptions(envelope.request.options, available) }
      : envelope.request)
    if (project) request = project(this.state, player, request, envelope.pendingActionId)
    if (request === envelope.request && !projection?.promptKey && !projection?.actionContextWrite) return
    this.commandEntryForHistory = undefined
    host.setPending({
      ...envelope,
      ...(projection?.actionContextWrite
        ? { contextSnapshot: { ...snapshot, actionContext: { ...snapshot?.actionContext, ...projection.actionContextWrite } } }
        : {}),
      request,
      ...(projection?.promptKey ? { promptKey: projection.promptKey } : {}),
      choices: interactionRequestChoices(request),
    })
  }

  private projectInteraction(rejectedCommandKeys: string[], canUndo: Record<UndoCommand, boolean>): InteractionState {
    const interaction = deriveInteractionState({
      state: this.state,
      engineStack: this.engineStack,
      getAnytimeEntries: () => this.buildAnytimeEntries(),
      getAnytimePolicy: () => this.computeAnytimePolicySnapshot(),
      filterUndoCommands: commands => commands.filter(command =>
        (command !== 'undoStep' && command !== 'undoAction') || canUndo[command]),
      winnerIds: () => this.computeWinnerIds(),
      scoreSummary: () => this.computeScoreSummary(),
      effectiveOwnerIndexForFrame: (frame, nodeId, pending) =>
        this.effectiveOwnerIndexForFrame(frame, nodeId, pending),
      projectPendingRequest: (input) => projectUnrejectedTiles(
        this.projectPendingInteractionRequest(input), input.playerIndex, rejectedCommandKeys,
      ),
    })
    if (interaction.stateId !== 'wait') return interaction
    if (
      interaction.request.kind === 'confirm-player-switch' &&
      this.hasUnguardedContinuation(interaction.request.fromPlayerIndex)
    ) {
      interaction.promptKey = 'ui.confirmPlayerSwitchUnpayable'
    }
    if (interaction.request.kind === 'choice' && this.isContinueLocked()) {
      interaction.request = { ...interaction.request, options: interaction.request.options.map(option => ({
        ...option, disabled: true, disabledReasonKey: 'ui.interactionTriggerUnavailable',
      })) }
    }
    if (interaction.request.kind === 'animal-reorg') {
      const canCook = this.canInterleaveAnytimeAction()
        ? interaction.anytimeActions.some(action => action.id === 'exchange')
        : this.buildAnytimeEntries({ reserveCooking: true }).length > 0
      const player = this.state.players[interaction.playerIndex]
      const offer = canCook && player && buildReserveCookingOffer(this.state, player, this.actionHooks)
      if (offer) interaction.request = { ...interaction.request, reserveCooking: offer }
    }
    return rejectedCommandKeys.length > 0
      ? { ...interaction, rejectedCommandKeys }
      : interaction
  }

  private computeWinnerIds(): string[] {
    const summary = Scoring.computeAll(this.state)
    if (summary.length === 0) return []
    const top = summary.reduce((a, b) => (a.total >= b.total ? a : b))
    return summary.filter((s) => s.total === top.total).map((s) => s.playerId)
  }

  private computeScoreSummary() {
    return Scoring.computeAll(this.state).map((s) => ({ playerId: s.playerId, total: s.total }))
  }

  getInteraction(): InteractionState {
    return this.withCtx(() => this.currentDecision().interaction)
  }

  private currentDecision() {
    const selecting = (this.state.phase === 'draft' && this.state.draft != null) ||
      (this.state.phase === 'parent-selection' && this.state.parentSelection != null)
    if (!selecting) this.refreshPendingInteractionRequest()
    const rejected = this.currentFailedAuthoritativeCommandKeys()
    const canUndo = {
      undoStep: this.undoTarget('undoStep', rejected).kind !== 'none',
      undoAction: this.undoTarget('undoAction', rejected).kind !== 'none',
    }
    const interaction: InteractionState = selecting
      ? { stateId: 'idle', allowedCommands: [], anytimeActions: [] }
      : this.projectInteraction(rejected, canUndo)
    return { interaction, rejected, canUndo, selecting }
  }

  private respond(
    ok = true,
    error?: string,
    privateEvents?: PrivateGameEvent[],
    metadata: ResponseMetadata = {},
  ): SessionResponse {
    const { interaction, rejected, canUndo, selecting } = this.currentDecision()
    const resp: SessionResponse = {
      ok,
      state: this.state,
      interaction,
      historyLength: canUndo.undoStep ? this.history.length : 0,
      hasActionStartSnapshot: canUndo.undoAction,
      scores: Scoring.computeAll(this.state),
      pastureCapacities: this.getPastureCapacities(),
    }
    if (!this.state.gameOver && interaction.stateId === 'idle' && !selecting) {
      const actionAvailability = this.withCtx(() => this.getActionAvailabilityInContext(this.state.currentPlayerIndex, rejected))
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

  private pushHistory(actionStart = false, entry?: SessionCommandCheckpoint) {
    this.commandEntryForHistory = undefined
    const seat = this.undoSeat()
    const disclosed = this.state.pendingUndoBoundary === true
    if (disclosed || (this.history.length > 0 && this.history.at(-1)!.seat !== seat)) this.sealHistory()
    const state = entry ? checkpointHistoryState(entry.state) : captureStateWithHistory(this.state)
    if (entry) checkpointUndoStates.set(entry, state)
    this.history.push({
      state,
      engineStackCursor: entry?.engineStackCursor ?? structuredClone(this.engineStack.toCursor()),
      turnOwnerPlayerIndex: this.turnOwnerPlayerIndex,
      actionStart,
      seat,
      continuationScopeIds: this.provisionalContinuationScopes.map(scope => scope.id),
    })
    if (actionStart) this.actionStartIndex = this.history.length - 1
    if (disclosed) this.state.pendingUndoBoundary = false
  }

  private waitingSeat(): number {
    const { state } = this
    if (state.phase === 'solo-hand-selection' && state.soloHandSelection) return 0
    if (state.gameOver) return state.currentPlayerIndex
    if ((state.phase === 'draft' && state.draft != null) || (state.phase === 'parent-selection' && state.parentSelection != null)) {
      return state.currentPlayerIndex
    }
    const frame = this.engineStack.current()
    const view = this.engineStack.peekPendingView()
    const cursor = this.engineStack.peekPendingCursor()
    if (!frame || !view || !cursor) return state.currentPlayerIndex
    return view.request.kind === 'confirm-player-switch'
      ? view.request.fromPlayerIndex
      : this.effectiveOwnerIndexForFrame(frame, cursor.hostNodeId, view)
  }

  private undoSeat(): number {
    const top = this.history.at(-1)
    return top && isBlockedHostPending(this.engineStack.peekPendingEnvelope()) ? top.seat : this.waitingSeat()
  }

  private sealHistoryOnSeatChange(): void {
    const top = this.history.at(-1)
    if (top && top.seat !== this.undoSeat()) this.sealHistory()
  }

  private retainUndoScopes(previous: ProvisionalContinuationScope[]): void {
    if (!previous.length && !this.undoContinuationScopes.length) return
    const candidates = new Map([...this.undoContinuationScopes, ...previous].map(scope => [scope.id, scope]))
    const retained: ProvisionalContinuationScope[] = []
    const visit = (history: HistoryEntry[]) => {
      for (const entry of history) {
        for (const id of entry.continuationScopeIds ?? []) {
          const scope = candidates.get(id)
          if (!scope) continue
          candidates.delete(id)
          retained.push(scope)
          visit(scope.checkpoint.history)
        }
      }
    }
    for (const scope of this.provisionalContinuationScopes) candidates.delete(scope.id)
    if (candidates.size > 0) visit(this.history)
    for (const scope of [...this.provisionalContinuationScopes, ...this.continuationHandoffs]) {
      if (!candidates.size) break
      visit(scope.checkpoint.history)
    }
    this.undoContinuationScopes = retained
  }

  private reconcileRoomAnimals(): void {
    for (const player of this.state.players) reconcileOrdinaryHousePet(player, this.state)
  }

  private restoreHistory(entry: HistoryEntry) {
    const restored = restoreSessionState(entry.state, id => this.registry.get(id), cloneCommandValue)
    this.state = preserveSeatAttributes(this.state, restored)
    this.reconcileRoomAnimals()
    this.turnOwnerPlayerIndex = entry.turnOwnerPlayerIndex
    this.engineStack = EngineStack.fromCursor(structuredClone(entry.engineStackCursor), (source, snapshot, frame) => {
      const engine = this.createEngineFromSource(source, frame.ownerPlayerIndex)
      engine.restore(snapshot)
      return engine
    })
    const settlement = this.activeCommandSettlement
    if (entry.continuationScopeIds) {
      const available = new Map([...this.undoContinuationScopes, ...this.provisionalContinuationScopes].map(scope => [scope.id, scope]))
      this.provisionalContinuationScopes = entry.continuationScopeIds.map(id => {
        const scope = available.get(id)
        if (!scope) throw new Error('Missing continuation scope ' + id)
        return { ...scope }
      })
      this.restoreBeforeResponseGuards()
      if (settlement && this.provisionalContinuationScopes.length) settlement.provisional = true
    } else if (settlement?.checkpoint.engineStackCursor.frames.at(-1)?.reason === 'confirm-player-switch') {
      this.provisionalContinuationScopes = this.provisionalContinuationScopes.filter(scope =>
        this.currentInteractionKey() !== scope.rollbackInteractionKey ||
        ruleStateKey(this.state) !== ruleStateKey(scope.checkpoint.state))
    }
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

  private undoStepIndex(): number {
    const top = this.history.length - 1
    return this.history[top]?.turnOffer && top > 0 ? top - 1 : top
  }

  private undoTarget(command: UndoCommand, rejected?: readonly string[]): UndoEntryTarget | UndoRefusal {
    if (this.state.gameOver) return { kind: 'none', error: 'game is over' }
    const failures = rejected ?? this.currentFailedAuthoritativeCommandKeys()
    if (failures.length && failures.includes(authoritativeCommandKey(command, null, {}))) {
      return { kind: 'none', error: COMMAND_IN_FAILED_MEMORY }
    }
    if (this.state.pendingUndoBoundary === true) return { kind: 'none', error: 'cannot undo past boundary' }
    const ownHistory = this.history.at(-1)?.seat === this.undoSeat()
    if (command === 'undoStep') {
      const index = this.undoStepIndex()
      return ownHistory && this.history[index] ? { kind: 'entry', index } : { kind: 'none', error: 'no history to undo' }
    }
    const index = this.actionStartIndex
    return ownHistory && index !== null && this.history[index]
      ? { kind: 'entry', index }
      : { kind: 'none', error: 'no action snapshot' }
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
        case 'farm.canalsRerouted':
          return event.actorPlayerId === playerId && actionId === 'reroute-canals'
        case 'farm.canalsBuilt':
          return event.actorPlayerId === playerId && (event.sourceActionId ?? 'build-canals') === actionId
        case 'farm.fruitTreesChanged':
          return event.actorPlayerId === playerId && event.sourceActionId === actionId
        case 'farm.fenceBuilt':
          return event.actorPlayerId === playerId && (event.sourceActionId ?? 'fence') === actionId
        case 'resource.exchanged':
          if (event.actorPlayerId !== playerId) return false
          if (isBakeBreadExchange(event)) return false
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

  private finalizeActionLog(player: PlayerState) { return roundPhase.finalizeActionLog(this, player) }

  private buildRoundStartScheduleFlows(playerIndex: number): ActionFlow[] {
    const player = this.state.players[playerIndex]
    if (!player) return []
    const entries = this.state.futureMeeples.filter(entry => entry.round === this.state.round && entry.playerId === player.id)
    const hasGoods = (entry: GameState['futureMeeples'][number]) =>
      extendedResourceKeyList.some(key => (entry.resources[key] ?? 0) > 0)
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
        { kind: 'field', actionId: 'plow' }, { kind: 'stable', actionId: 'stables' }, { kind: 'canal', actionId: 'build-canals' },
      ] as const) {
        for (let count = 0; count < futureMeepleActionCount(entry, action.kind); count += 1) {
          flows.push({
            type: 'leaf', actionId: action.actionId, sourceCard: entry.cardId,
            targetPlayerId: player.id, optional: true,
            actionContext: action.kind === 'field' ? actionContext : {
              max: 1, exactCost: { max: 1 }, ...actionContext, futureMeepleId: entry.id,
              ...(action.kind === 'canal' ? { minSelections: 1 } : {}),
            },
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
      if (result.reapSummary.fieldFood) entry.fieldFood = (entry.fieldFood ?? 0) + result.reapSummary.fieldFood
      incHarvestedGrain(player, result.reapSummary.resources.grain ?? 0)
      incHarvestedVegetable(player, result.reapSummary.resources.vegetable ?? 0)
      if (!this.hasPositiveResources(entry.resources) && !entry.fieldFood) {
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
      (remaining > 0 && (player.resources.grain > 0 || player.resources.vegetable > 0 || (player.resources.fruit ?? 0) > 0 ||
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
    roundPhase.startHeatingSubFlow(this, playerIndex, feedQueue)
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
    delete this.state.harvestBirths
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
    if (advanced) delete this.state.nonHarvestBirths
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
    if (revealed) this.sealHistory(true)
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
    this.sealHistory()
    if (workComplete) return this.continueAllWorkersPlacedHooks()
    roundPhase.startPendingExtraTurnIfAny(this)
    return this.respond()
  }

  private continueAfterReorganize_returningHome(_playerIndex: number): void {
    return roundPhase.continueAfterReorganizeReturningHome(this)
  }

  private continueAfterReorganize_harvestBreed(playerIndex: number): void {
    return harvestPhase.continueAfterReorganizeHarvestBreed(this, playerIndex)
  }

  private continueAfterReorganize_roundEnd(
    playerIndex: number,
    originPlayerIndex: number | null,
    triggerActionId?: string | null,
  ): void {
    return roundPhase.continueAfterReorganizeRoundEnd(this, playerIndex, originPlayerIndex, triggerActionId)
  }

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

  private handOffChoice(frame: EngineFrame, player: PlayerState, space: ActionSpace): boolean {
    if (frame.reason === 'stage-hook') return false
    const pending = frame.engine.peekPendingEnvelope()
    const owner = this.effectiveOwnerIndexForFrame(frame, pending?.hostNodeId, pending)
    const deferred = frame.deferredPlayerSwitch
    const visible = deferred?.confirmed ? deferred.toPlayerIndex : deferred?.fromPlayerIndex ?? frame.ownerPlayerIndex
    if (owner !== visible) {
      this.engineStack.setDeferredPlayerSwitch({
        fromPlayerIndex: visible,
        toPlayerIndex: owner,
        returnPlayerStack: deferred?.returnPlayerStack,
      })
    }
    const handoff = frame.deferredPlayerSwitch
    if (!handoff || handoff.confirmed) return false
    frame.engine.flushEventTransaction({ actionHooks: this.actionHooks, state: this.state, player, space })
    this.flushEngineLog()
    this.startConfirmPlayerSwitch(handoff.fromPlayerIndex, handoff.toPlayerIndex)
    return true
  }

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
    this.openProvisionalScopesForRisk('handoff')
    this.engineStack.confirmDeferredPlayerSwitch(handoff.fromPlayerIndex, toPlayerIndex)
    return false
  }

  private recordAcceptedResponse(playerIndex: number, result: { type: string } | undefined): void {
    if (result?.type !== 'fail') this.engineStack.recordHandoffSource(playerIndex)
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
      const step = frame.engine.proceed({
        ...this.buildEngineExecutionContext(player, space),
        canUseAnytimeAction: () => this.canUseAnytimeAction(player),
      })
      this.flushEngineLog()

      if (step.type === 'blocked' && step.mandatory === true) {
        if (!step.alreadySatisfied && !this.rehearsalTrace &&
          this.markProvisionalHostBlocked(frame, step.continuationHostId ?? step.nodeId)) return
        if ((step.alreadySatisfied || this.canUseAnytimeAction(player)) &&
          frame.engine.offerBeforeAnytimeWindow(step.nodeId, step.alreadySatisfied)) {
          if (step.alreadySatisfied && this.handOffChoice(frame, player, space)) return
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
        const visiblePlayerIndex = this.visiblePlayerIndexForFrame(frame)
        const returnTarget = step.type === 'done'
          ? { playerIndex: frame.ownerPlayerIndex }
          : this.returnTargetIndexForFrame(frame)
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
        if (this.engineStack.depth() === 0) roundPhase.startPendingExtraTurnIfAny(this)
        return
      }

      if (step.type === 'choice') {
        this.refreshPendingInteractionRequest(step.nodeId)
        step.choice.options = this.engineStack.peekPendingView()?.choices ?? step.choice.options
        const pendingView = this.engineStack.peekPendingView()
        const pendingCursor = this.engineStack.peekPendingCursor()
        const hostRequestKind = pendingView?.request.kind ?? null
        if (pendingView?.syntheticKind === 'before-action-anytime') return
        if (this.blockUnanswerablePrompt(frame)) return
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
          frame.engine.flushEventTransaction({ actionHooks: this.actionHooks, state: this.state, player, space })
          this.flushEngineLog()
          this.startReorganizeSubFlow(pIdx, trigger, {
            hostOwnedListenerPhases: hostActionId === 'reorganize',
          })
          return
        }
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
        if (hostRequestKind === 'animal-reorg') {
          return
        }
        if (this.handOffChoice(frame, player, space)) return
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
            const result = frame.engine.resolveChoice(
              auto.value,
              this.buildEngineExecutionContext(player, space),
            )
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

      if (this.getAnimalCount(player) > animalCountBefore &&
        !(step.type === 'ok' && step.result.type === 'ok' &&
          step.result.internalChildren?.afterHostListeners?.some((child) => child.actionId === 'reorganize'))) {
        const pIdx = effectivePlayerIndex
        frame.engine.flushEventTransaction({ actionHooks: this.actionHooks, state: this.state, player, space })
        this.flushEngineLog()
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
    const rejected = this.currentFailedAuthoritativeCommandKeys()
    return this.state.actionSpaces
      .filter((space) =>
        this.isActionSpaceAvailableToPlayer(player, space) &&
        !isRejectedAction(rejected, playerIndex, space.id),
      )
      .map((space) => ({ spaceId: space.id, nameKey: space.nameKey }))
  }

  getActionAvailability(playerIndex: number): Record<string, boolean> {
    return this.withCtx(() => this.getActionAvailabilityInContext(playerIndex))
  }

  private getActionAvailabilityInContext(
    playerIndex: number,
    rejected: readonly string[] = this.currentFailedAuthoritativeCommandKeys(),
  ): Record<string, boolean> {
    const player = this.state.players[playerIndex]
    if (!player) return {}
    const availability = computeActionEntryAvailability(this.state, player, {
      actionHooks: this.actionHooks,
      isActionDoable: (space, baseDoable) => this.applyIsDoableCheck(player, space, baseDoable),
    })
    if (!rejected.length) return availability
    for (const spaceId of Object.keys(availability)) {
      if (availability[spaceId] && isRejectedAction(rejected, playerIndex, spaceId)) availability[spaceId] = false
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
    for (const spaceId of LESSONS_SPACE_IDS) {
      if (actionAvailability[spaceId] === true) occupationCosts.push({ spaceId, cost: getOccupationActionCost(player, spaceId) })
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
          zones.filter((z) => z.zoneType === 'pasture').map((z) => [z.id, getCurrentAnimalZoneCapacity(z)]),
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
    const requestKind = view?.request.kind
    const isResolveChoiceTarget =
      requestKind === 'choice' ||
      requestKind === 'animal-reorg' ||
      requestKind === 'select-trigger'
    if (!isResolveChoiceTarget || pendingPlayerIndex !== playerIndex) {
      return this.rejectInput('no pending choice for this player')
    }
    const chosenOption = pendingOptions.find((o) => o.value === value)
    if (chosenOption?.disabled || this.isContinueLocked()) {
      return this.rejectInput('option disabled')
    }
    if (!this.engine) return this.respond(false, 'no active engine')
    const player = this.state.players[pendingPlayerIndex]
    const space = this.getSpaceById(this.activeSpaceId)
    if (!player || !space) return this.respond(false, 'invalid state')

    const resolvedActionId = this.peekHostPendingActionId()
    const protectedDirectCancel = isProtectedActionCancel(resolvedActionId, value)

    if (playerResponse && !protectedDirectCancel) {
      this.appendCommandEntryHistory()
    }
    const engine = this.engine
    const result = engine.resolveChoice(
      value,
      this.buildEngineExecutionContext(player, space),
      payload,
    )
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
      return this.respond()
    }
    if (result.type === 'fail') {
      if (result.disposition === 'rejected-input') {
        return this.rejectInput(result.errorKey ?? 'action failed')
      }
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
          return this.handleHeatingResolved(playerIndex, plan.selections, plan.fuelUsed, plan.providerPayments)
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
    const interaction = this.currentDecision().interaction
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
    if (this.activeCommandSettlement && (!this.canInterleaveAnytimeAction() || this.hasUnfinishedMandatoryStep(playerIndex))) {
      this.activeCommandSettlement.forbidsProtectedObservation = true
    }
    return roundPhase.takeAnytimeAction(this, playerIndex, 'exchange', entries)
  }

  private handleFeedResolved(
    playerIndex: number,
    selections: FeedSelections,
  ): SessionResponse {
    const interaction = this.currentDecision().interaction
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

    this.appendCommandEntryHistory()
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
    providerPayments: PaymentResourceMap,
  ): SessionResponse {
    const { interaction } = this.currentDecision()
    const request = interaction.stateId === 'wait' ? interaction.request : undefined
    const frame = this.engineStack.current()
    const player = this.state.players[playerIndex]
    if (request?.kind !== 'heating' || frame?.ownerPlayerIndex !== playerIndex || !player) {
      return this.rejectInput('no pending heating')
    }
    if (!canPayHeating(this.state, { fuelUsed, providerPayments }, request.paymentResourceProviders)) {
      return this.rejectInput('invalid heating payment')
    }
    const catalog = getExchangeCatalog({ player, state: this.state, actionHooks: this.actionHooks,
      windows: ['anytime'] })
    const entries = this.resolveHarvestExchangeBatch(player, selections, request.exchangeCatalog, catalog)
    if (!entries) return this.rejectInput('invalid heating exchange selections')
    const woodToFuel = entries.reduce((sum, { trade, count }) => sum + (
      trade.sourceId === BASIC_CONVERSION_SOURCE_ID && trade.from.wood === 1 && trade.to.fuel === 1 ? count : 0
    ), 0)
    const resume = { kind: 'heating' as const, fuelUsed, providerPayments: { ...providerPayments }, woodToFuel, feedQueue: request.feedQueue ?? [] }
    this.appendCommandEntryHistory()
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
    appendImmediateEvents(this.state, [{
      type: 'harvest.heated',
      actorPlayerId: player.id,
      playerId: player.id,
      ...applyHeatingPayment(this.state, player, resume, resume.woodToFuel, this.actionHooks),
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
    this.appendCommandEntryHistory()
    this.engineStack.pop()
    return this.continuePostReapAnytimeWindow(playerIndex)
  }

  private handleConfirmPlayerSwitchResolved(
    fromPlayerIndex: number,
    toPlayerIndex: number,
  ): SessionResponse {
    return roundPhase.handleConfirmPlayerSwitchResolved(this, fromPlayerIndex, toPlayerIndex)
  }

  private handleConfirmNextPlayerResolved(nextPlayerIndex: number): SessionResponse {
    return roundPhase.handleConfirmNextPlayerResolved(this, nextPlayerIndex)
  }

  private continueAllWorkersPlacedHooks(orderOffset = 0, extra?: StageResumeState['extra']): SessionResponse {
    this.state.workEndWindowRound = this.state.round
    const playerOrder = extra?.playerOrder ?? roundPhase.startPlayerOrder(this.state)
    if (this.stageDispatch.continueReactionWindow('onAllWorkersPlaced', playerOrder, orderOffset)) {
      return this.respond()
    }
    return roundPhase.performRoundEnd(this)
  }

  performRoundEnd(): SessionResponse {
    return this.runAuthoritativeCommand('performRoundEnd', null, {}, core => {
      if (!roundPhase.roundWorkComplete(core.state, core.actionHooks)) return core.respond(false, 'not all workers used')
      if (core.peekEnginePendingEnvelope()) return core.respond(false, 'pending action exists')
      return core.continueAllWorkersPlacedHooks()
    })
  }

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

  private returnWorkersHome(): void {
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
    recoverInfirmaryWorkers(this.state)
    resetMoorSpecialActionCards(this.state)
    this.state.actionSpaces.forEach((s) => { s.takenBy = [] })
    clearAllLinkedSpaceBlocks(this.state)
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
    this.state.harvestBirths = {}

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
      if ((gainedAnimalDuringFeeding && this.hasPendingAnimals(p))
        || (breedOrder.includes(index) && couldBreedMoreAfterMovingAnimals(this.state, p))) {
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
      for (const w of p.workers) promoteNewborn(this.state, p, w)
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
    this.undoContinuationScopes = []
    this.continuationHandoffs = []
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
      const interaction = this.currentDecision().interaction
      if (typeof requestKey !== 'string' || interaction.stateId !== 'wait' || interaction.requestKey !== requestKey
        || interaction.playerIndex !== playerIndex || interaction.request.kind !== 'farm-select'
        || interaction.request.farm.farmType !== 'fence') {
        throw new Error('Fence selection is no longer current')
      }
      const player = this.state.players[playerIndex]!
      if (interaction.request.farm.purchasePreview) {
        return quoteImprovementFence({ ...this.peekHostContextSnapshot(), state: this.state, player,
          actionHooks: this.actionHooks, space: this.getSpaceById(this.activeSpaceId) ?? undefined }, requestKey, payload)
      }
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
      return this.respond()
    }
    if (result.type === 'fail') {
      if (this.engine.peekPendingHost()?.mandatory) return this.respond(false, result.errorKey ?? 'action failed')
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
        farmPayload = { stables: payload.stables ?? [], specialStable: payload.specialStable }
        break
      case 'plow':
        farmPayload = { tile: payload.tile }
        break
      case 'sow':
        farmPayload = { crops: payload.crops ?? [] }
        break
      case 'canal':
        farmPayload = { edges: payload.edges ?? [] }
        break
    }

    if (pushHistoryEntry) {
      this.appendCommandEntryHistory()
    }
    const result = this.engine.resolveChoice(
      payload.cancel === true ? 'cancel' : 'confirm',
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
      allowFarmCancel: view?.request.kind === 'farm-select' && view.request.farm.farmType === 'fence'
        && !!view.request.farm.purchasePreview,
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

    if (plan.isResourceQuantity && envelope && envelope.request.kind === 'resource-quantity-select') {
      const validation = validateResourceQuantityCommit({
        request: envelope.request,
        resourceCounts: payload.resourceCounts,
      })
      if (!validation.ok) return this.rejectInput(validation.error)
      const counts = validation.counts
      this.appendCommandEntryHistory()
      const space = this.getSpaceById(this.activeSpaceId!) ?? this.createSyntheticSpace('resource-quantity')
      const result = this.engine?.resolveChoice('confirm', {
        ...this.buildEngineExecutionContext(player, space),
      }, { resourceCounts: counts })
      this.recordAcceptedResponse(playerIndex, result)
      if (result?.type === 'fail') {
        if (result.disposition === 'rejected-input') return this.rejectInput(result.errorKey)
        this.flushEngineLog()
        return this.respond(false, result.errorKey ?? 'invalid resource-quantity selection')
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
      this.appendCommandEntryHistory()
      const space = this.getSpaceById(this.activeSpaceId!) ?? this.createSyntheticSpace('resource-batch-exchange')
      const result = this.engine?.resolveChoice('confirm', {
        ...this.buildEngineExecutionContext(player, space),
      }, { resourceBatchExchange: batch })
      this.recordAcceptedResponse(playerIndex, result)
      if (result?.type === 'fail') {
        if (result.disposition === 'rejected-input') return this.rejectInput(result.errorKey)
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

    if (selectionKind === 'occupation-hand') {
      const cardIds = payload.cardIds ?? []
      const validation = validateOccupationHandCommit({
        player,
        cardIds,
        minSelections,
        maxSelections,
      })
      if (!validation.ok) return this.rejectInput(validation.error)
      this.appendCommandEntryHistory()
      const space = this.getSpaceById(this.activeSpaceId!) ?? this.createSyntheticSpace('selection')
      const result = this.engine?.resolveChoice('confirm', {
        ...this.buildEngineExecutionContext(this.state.players[playerIndex]!, space),
      }, { cards: cardIds })
      this.recordAcceptedResponse(playerIndex, result)
      if (result?.type === 'fail') {
        if (result.disposition === 'rejected-input') return this.rejectInput(result.errorKey)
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

    this.appendCommandEntryHistory()
    const space = this.getSpaceById(this.activeSpaceId!) ?? this.createSyntheticSpace('selection')
    const result = this.engine?.resolveChoice('confirm', {
      ...this.buildEngineExecutionContext(this.state.players[playerIndex]!, space),
    }, { positions: validation.positionStrings })
    this.recordAcceptedResponse(playerIndex, result)
    if (result?.type === 'fail') {
      if (result.disposition === 'rejected-input') return this.rejectInput(result.errorKey)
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
    if (cardId.match(/^[A-H]\d+_/)) return !getMinorImprovement(cardId)
    const classicKind = getClassicCardKind(cardId)
    if (classicKind) return classicKind === 'occupation'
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
    clearImprovementTypeOverride(player, cardId)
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
    const target = this.undoTarget('undoStep')
    if (target.kind === 'none') return this.respond(false, target.error)
    const index = target.index
    const entry = this.history[index]!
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
    const target = this.undoTarget('undoAction')
    if (target.kind === 'none') return this.respond(false, target.error)
    const targetIndex = target.index
    const entry = this.history[targetIndex]!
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
