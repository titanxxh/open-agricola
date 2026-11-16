import type { CardInfoboxPart } from './card-state'
import type { FieldCrop } from './field-crops'
import type { AnytimeTurnAffiliation } from './anytime-activation'
import type { SeasonalGrant } from './seasonal-grant'
import type { PersonUseReceipt } from './person-use'
import type {
  CostModifierType,
  FutureMeepleRoomType,
  FutureMeepleResourceMap,
  FutureMeepleSourceSummary,
  GameState,
  PaymentResourceMap,
  PlayerState,
  Resource,
  FarmTerrainChange,
  FarmTerrainOperationMode,
} from './types'
import type { ActionDetailParts } from './protocol/game'
import type { AnimalKey } from './animals'
import type { SeasonalAdjustment } from './seasonal-adjustments'
import type { SeasonId } from '../seasons/types'

export type GameEventBase<T extends string> = {
  schemaVersion: 1
  id: string
  /** Stable occurrence identity; unlike id/seq it is not reused after undo. */
  occurrenceId?: string
  seq: number
  round: number
  phase: GameState['roundPhase']
  type: T
  visibility: 'public'
  actorPlayerId?: string
  targetPlayerId?: string
  sourceActionId?: string
  sourceCardId?: string
  trigger?: {
    phase?: string
    actionId?: string
    cardId?: string
    /** Only on `card.infoboxChanged`. v0.13 event guards reject new top-level fields, so it stays here. */
    infoboxParts?: CardInfoboxPart[]
  }
}

export type ResourceLocation =
  | { kind: 'supply' }
  | { kind: 'player'; playerId: string }
  | { kind: 'actionSpace'; spaceId: string }
  | { kind: 'field'; playerId: string; row: number; col: number }
  | { kind: 'card'; playerId?: string; cardId: string }
  | { kind: 'roundCard'; round: number }

export type PaymentPurpose =
  | CostModifierType
  | 'feeding'
  | 'bonus'
  | 'cardEffect'
  | 'harvest'
  | 'begging'
  | 'moor-retention'

export type ResourceMovedEvent = GameEventBase<'resource.moved'> & {
  marketplaceTax?: number
  seasonalGrant?: SeasonalGrant
  resources: Partial<Resource>
  from: ResourceLocation
  to: ResourceLocation
  reason: 'collect' | 'gain' | 'receive' | 'harvest' | 'reap' | 'breed' | 'cardEffect' | 'return' | 'discard'
}

export type ResourceExchangedEvent = GameEventBase<'resource.exchanged'> & {
  paid: Partial<Resource>
  gained: Partial<Resource>
  paidFrom: ResourceLocation
  paidTo: ResourceLocation
  gainedFrom: ResourceLocation
  gainedTo: ResourceLocation
  exchangeSource?: string
  times?: number
}

export type ResourceAccumulatedEvent = GameEventBase<'resource.accumulated'> & {
  resources: Partial<Resource>
  to:
    | { kind: 'actionSpace'; spaceId: string }
    | { kind: 'card'; playerId?: string; cardId: string }
    | { kind: 'roundCard'; round: number }
  silent?: boolean
}

export type CardPayment = {
  resources: PaymentResourceMap
  paymentId?: string
  bonusSources?: string[]
  returnedCardId?: string
  seasonalAdjustments?: SeasonalAdjustment[]
}

export type ResourcePaidEvent = GameEventBase<'resource.paid'> & {
  paymentId?: string
  resources: PaymentResourceMap
  to?: ResourceLocation
  paymentFor: PaymentPurpose
  paymentSources?: Array<{ from: ResourceLocation; resources: PaymentResourceMap }>
  bonusSources?: string[]
  bonusChoiceIndex?: Record<string, number>
  returnedCardId?: string
  seasonalAdjustments?: SeasonalAdjustment[]
}

export type FarmSownEvent = GameEventBase<'farm.sown'> & {
  sows: Array<{
    location: ResourceLocation
    crop: FieldCrop
    added: number
  }>
  placementOnly?: boolean
}

export type FarmCropAddedEvent = GameEventBase<'farm.cropAdded'> & {
  crops: Array<{
    location: ResourceLocation
    crop: FieldCrop
    amount: number
  }>
  reason: 'sow' | 'cardEffect' | 'placement'
}

export type FarmCropRemovedEvent = GameEventBase<'farm.cropRemoved'> & {
  crops: Array<{
    location: ResourceLocation
    crop: FieldCrop
    amount: number
  }>
  reason: 'harvest' | 'reap' | 'pay' | 'cardEffect' | 'discard'
}

export type FarmyardTileUsage = { playerId: string; row: number; col: number }

/** Existing farmyard spaces made used by a committed farm operation. */
export type FarmSpacesUsedEvent = GameEventBase<'farm.spacesUsed'> & {
  newlyUsedTiles: FarmyardTileUsage[]
}

/** Existing farmyard tiles whose room or field a committed farm operation returned to the supply. */
export type FarmTilesRemovedEvent = GameEventBase<'farm.tilesRemoved'> & {
  removedTiles: Array<FarmyardTileUsage & { kind: 'room' | 'field' }>
}

export type FarmTerrainChangedEvent = GameEventBase<'farm.terrainChanged'> & {
  playerId: string
  operation: FarmTerrainOperationMode
  changes: FarmTerrainChange[]
  newlyUsedTiles: FarmyardTileUsage[]
}

export type FarmFieldPlowedEvent = GameEventBase<'farm.fieldPlowed'> & {
  /** Tiles made used by this mutation, captured before its trailing reactions. */
  newlyUsedTiles: FarmyardTileUsage[]
  fields: Array<{ playerId: string; row: number; col: number }>
  payment?: Pick<CardPayment, 'resources' | 'seasonalAdjustments'>
}

export type FarmRoomBuiltEvent = GameEventBase<'farm.roomBuilt'> & {
  /** Tiles made used by this mutation, captured before its trailing reactions. */
  newlyUsedTiles: FarmyardTileUsage[]
  rooms: Array<{ playerId: string; row: number; col: number; type: PlayerState['houseType'] }>
}

export type FarmRenovatedEvent = GameEventBase<'farm.renovated'> & {
  playerId: string
  from: PlayerState['houseType']
  to: PlayerState['houseType']
  rooms: Array<{ row: number; col: number }>
}

export type FarmStableBuiltEvent = GameEventBase<'farm.stableBuilt'> & {
  seasonalGrant?: SeasonalGrant
  /** Tiles made used by this mutation, captured before its trailing reactions. */
  newlyUsedTiles: FarmyardTileUsage[]
  stables: Array<{
    playerId: string
    row: number
    col: number
    kind?: 'normal' | 'special'
    sourceCardId?: string
  }>
}

export type FarmFenceBuiltEvent = GameEventBase<'farm.fenceBuilt'> & {
  /** Reserved identity of this operation's trailing pay child, if it emits a payment fact. */
  paymentId?: string
  /** Tiles made used by this mutation, captured before its trailing reactions. */
  newlyUsedTiles: FarmyardTileUsage[]
  /** Tiles changed from unenclosed to pasture by this mutation. */
  newlyEnclosedPastureTiles: FarmyardTileUsage[]
  fences: unknown[]
  newFenceEdges?: string[]
  newPastures?: Array<{ tiles?: unknown[] }>
}

export type FarmFenceConsumedEvent = GameEventBase<'farm.fenceConsumed'> & {
  count: number
  reason: 'cardEffect' | 'pay'
}

export type FarmAnimalMovedEvent = GameEventBase<'farm.animalMoved'> & {
  newlyPlacedOnFarmyard?: Partial<Pick<Resource, AnimalKey>>
  animals: Partial<Pick<Resource, AnimalKey>>
  from?: ResourceLocation
  to?: ResourceLocation
}

export type FarmAnimalDiscardedEvent = GameEventBase<'farm.animalDiscarded'> & {
  animals: Partial<Pick<Resource, AnimalKey>>
  reason: 'noRoom' | 'pay' | 'cardEffect'
}

export type FarmAnimalBredEvent = GameEventBase<'farm.animalBred'> & {
  animals: Partial<Pick<Resource, AnimalKey>>
  source?: 'harvest' | 'cardEffect'
}

export type WorkerPlacedEvent = GameEventBase<'worker.placed'> & {
  workerId: string
  spaceId: string
  viaCardId?: string
}

export type WorkerUseCompletedEvent = GameEventBase<'worker.useCompleted'> & PersonUseReceipt

export type ActionSpaceUseStartedEvent = GameEventBase<'actionSpace.useStarted'> & {
  useId: string
  spaceId: string
  newPlacement: boolean
  personUse?: PersonUseReceipt
  accumulation: Partial<Resource>
  workPhase: boolean
}

export type AnytimeCompletedEvent = GameEventBase<'anytime.completed'> & {
  anytimeActionId: string
  activationId: string
  parentActivationId?: string
  turn: AnytimeTurnAffiliation
}

export type WorkerReturnedEvent = GameEventBase<'worker.returned'> & {
  workers: Array<{ playerId: string; workerId: string }>
  to: 'home' | 'reserve' | 'supply' | 'removed'
  trigger?: GameEventBase<'worker.returned'>['trigger'] & {
    /** A single person recalled from an action space, before the ordinary return home. */
    recallFromSpaceId?: string
  }
}

/** A card handed `playerId` a Guest to dispatch in `targetRound`. */
export type GuestGrantedEvent = GameEventBase<'guest.granted'> & {
  playerId: string
  guestId: string
  cardId: string
  targetRound: number
}

/** A Guest left without being dispatched: its owner declined it, or its round ended first. */
export type GuestVoidedEvent = GameEventBase<'guest.voided'> & {
  playerId: string
  guestId: string
  cardId: string
}

export type WorkerPromotedEvent = GameEventBase<'worker.promoted'> & {
  playerId: string
  workerId: string
  from: 'newborn'
  to: 'adult'
}

export type ActionRevealedEvent = GameEventBase<'action.revealed'> & {
  actionId: string
  roundSlot: number
}

export type ActionAccumulatedEvent = GameEventBase<'action.accumulated'> & {
  spaceId: string
  resources: Partial<Resource>
  normalResources?: Partial<Resource>
  seasonalAdjustments?: SeasonalAdjustment[]
}

export type ActionExclusiveUseSetEvent = GameEventBase<'action.exclusiveUseSet'> & {
  actionId: string
  playerId: string
  sourceCardId: string
  untilRound: number
}

export type ActionExclusiveUseClearedEvent = GameEventBase<'action.exclusiveUseCleared'> & {
  actionId: string
  playerId: string
  sourceCardId: string
}

export type ActionDetailLoggedEvent = GameEventBase<'action.detailLogged'> & {
  playerId: string
  actionId: string
  detailParts: ActionDetailParts
  /** Older event guards accept trigger extensions, but reject additional detailParts fields. */
  trigger?: GameEventBase<'action.detailLogged'>['trigger'] & {
    workerMoveToCard?: { workerId: string; fromSpaceId: string; cardId: string }
  }
}

export type ActionGrantedEvent = GameEventBase<'action.granted'> & {
  playerId: string
  actionId: string
  cardId: string
}

export type TurnSkippedEvent = GameEventBase<'turn.skipped'> & {
  playerId: string
  reason: 'cardEffect' | 'phaseRule'
}

export type StartPlayerChangedEvent = GameEventBase<'startPlayer.changed'> & {
  playerId: string
}

export type CardPlayedEvent = GameEventBase<'card.played'> & {
  cardId: string
  cardType: 'minor' | 'major' | 'occupation'
  /** Exact host payment, including free plays; reference is independent of display seq. */
  payment?: CardPayment
}

export type CardTriggeredEvent = GameEventBase<'card.triggered'> & {
  cardId: string
  triggerActionId?: string
  optional?: boolean
  accepted?: boolean
  replacement?: boolean
}

export type CardStateChangedEvent = GameEventBase<'card.stateChanged'> & {
  cardId: string
  key: string
  /** Retained only when reading historical full Frames. New audit events carry metadata. */
  value?: unknown
  targetPlayerId: string
}

export type CardInfoboxChangedEvent = GameEventBase<'card.infoboxChanged'> & {
  cardId: string
  text: string
  targetPlayerId: string
}

export type CardStackChangedEvent = GameEventBase<'card.stackChanged'> & {
  cardId: string
  targetPlayerId?: string
  resources?: Partial<Resource>
  delta?: number
  reason: 'store' | 'take' | 'discard' | 'accumulate' | 'cardEffect'
}

export type CardResourcePairsStoredEvent = GameEventBase<'card.resourcePairsStored'> & {
  cardId: string
  targetPlayerId: string
  pairs: Partial<Resource>[]
}

export type CardSwappedWithBoardEvent = GameEventBase<'card.swappedWithBoard'> & {
  playerId: string
  fromPlayerCardId: string
  toPlayerCardId: string
}

export type CardReturnedToBoardEvent = GameEventBase<'card.returnedToBoard'> & {
  playerId: string
  cardId: string
}

export type CardPledgedEvent = GameEventBase<'card.pledged'> & {
  playerId: string
  cardId: string
}

export type CardDestroyedEvent = GameEventBase<'card.destroyed'> & {
  playerId?: string
  cardId: string
  reason: 'played' | 'passed' | 'cardEffect'
}

export type CardPassedEvent = GameEventBase<'card.passed'> & {
  fromPlayerId: string
  toPlayerId: string
  cardId: string
}

export type FutureMeepleQueuedEvent = GameEventBase<'futureMeeple.queued'> & {
  playerId: string
  cardId: string
  entries: Array<{ round: number; resources?: FutureMeepleResourceMap; roomType?: FutureMeepleRoomType }>
  sourceSummary?: FutureMeepleSourceSummary
}

export type FutureMeepleRemovedEvent = GameEventBase<'futureMeeple.removed'> & {
  playerId: string
  cardId: string
  rounds?: number[]
}

export type FutureMeepleResolvedEvent = GameEventBase<'futureMeeple.resolved'> & {
  playerId: string
  cardId: string
  round: number
  resources?: FutureMeepleResourceMap
  roomType?: FutureMeepleRoomType
}

export type ParentMotherScheduledEvent = GameEventBase<'parent.motherScheduled'> & {
  playerId: string
  cardId: string
  targetRound: number
  reward: string
}

export type RoundStartedEvent = GameEventBase<'round.started'> & {
  round: number
}

export type WorkStartedEvent = GameEventBase<'work.started'>

/** Snake Opening: the round-1 Round Work Order has flipped for the rest of the work phase. */
export type SnakeOpeningReversedEvent = GameEventBase<'snakeOpening.reversed'>

export type ReturnHomeStartedEvent = GameEventBase<'returnHome.started'>
export type WorkEndedEvent = GameEventBase<'work.ended'>

export type HarvestStartedEvent = GameEventBase<'harvest.started'>

export type HarvestPhaseStartedEvent = GameEventBase<'harvest.phaseStarted'> & {
  harvestPhase: 'field' | 'feeding' | 'breeding'
}

export type HarvestReapSkippedEvent = GameEventBase<'harvest.reapSkipped'> & {
  playerId: string
}

export type HarvestReapNothingEvent = GameEventBase<'harvest.reapNothing'> & {
  playerId: string
}

export type HarvestFeedConvertedEvent = GameEventBase<'harvest.feedConverted'> & {
  playerId: string
  source: string
  cost: Partial<Resource>
  food: Partial<Resource>
}

export type HarvestHeatedEvent = GameEventBase<'harvest.heated'> & {
  seasonalWaiver?: { season: SeasonId; normalRequired: number; waived: number }
  playerId: string
  required: number
  fuelUsed: number
  woodToFuel: number
  sickWorkerIds: string[]
}

export type GameStartedEvent = GameEventBase<'game.started'>

export type GameEndedEvent = GameEventBase<'game.ended'>

export type ContinuationRestoredEvent = GameEventBase<'continuation.restored'> & {
  reason: 'commandRejected' | 'protectedObservationRejected' | 'scopeRollback'
}

export type PublicEventArchiveCommittedPacket = {
  schemaVersion: 1
  id: string
  packetSeq: number
  type: 'publicEvents.committed'
  eventIds: string[]
  eventSeqs: number[]
  firstEventSeq: number
  lastEventSeq: number
}

export type PublicEventArchiveCanceledPacket = {
  schemaVersion: 1
  id: string
  packetSeq: number
  type: 'publicEvents.canceled'
  reason: 'undoStep' | 'undoAction' | 'provisionalContinuationRollback'
  previousMaxSeq: number
  nextMaxSeq: number
  canceledEventIds: string[]
  canceledSeqs: number[]
  canceledEvents: GameEvent[]
}

export type PublicEventArchivePacket =
  | PublicEventArchiveCommittedPacket
  | PublicEventArchiveCanceledPacket

export type GameEvent =
  | ResourceMovedEvent
  | ResourceExchangedEvent
  | ResourceAccumulatedEvent
  | ResourcePaidEvent
  | FutureMeepleQueuedEvent
  | FutureMeepleRemovedEvent
  | FutureMeepleResolvedEvent
  | ParentMotherScheduledEvent
  | FarmSownEvent
  | FarmCropAddedEvent
  | FarmCropRemovedEvent
  | FarmFieldPlowedEvent
  | FarmSpacesUsedEvent
  | FarmTilesRemovedEvent
  | FarmTerrainChangedEvent
  | FarmRoomBuiltEvent
  | FarmRenovatedEvent
  | FarmStableBuiltEvent
  | FarmFenceBuiltEvent
  | FarmFenceConsumedEvent
  | FarmAnimalMovedEvent
  | FarmAnimalDiscardedEvent
  | FarmAnimalBredEvent
  | WorkerPlacedEvent
  | WorkerUseCompletedEvent
  | ActionSpaceUseStartedEvent
  | WorkEndedEvent
  | AnytimeCompletedEvent
  | WorkerReturnedEvent
  | WorkerPromotedEvent
  | GuestGrantedEvent
  | GuestVoidedEvent
  | ActionRevealedEvent
  | ActionAccumulatedEvent
  | ActionExclusiveUseSetEvent
  | ActionExclusiveUseClearedEvent
  | ActionDetailLoggedEvent
  | ActionGrantedEvent
  | TurnSkippedEvent
  | StartPlayerChangedEvent
  | CardPlayedEvent
  | CardTriggeredEvent
  | CardStateChangedEvent
  | CardInfoboxChangedEvent
  | CardStackChangedEvent
  | CardResourcePairsStoredEvent
  | CardSwappedWithBoardEvent
  | CardReturnedToBoardEvent
  | CardPledgedEvent
  | CardDestroyedEvent
  | CardPassedEvent
  | RoundStartedEvent
  | WorkStartedEvent
  | SnakeOpeningReversedEvent
  | ReturnHomeStartedEvent
  | HarvestStartedEvent
  | HarvestPhaseStartedEvent
  | HarvestReapSkippedEvent
  | HarvestReapNothingEvent
  | HarvestFeedConvertedEvent
  | HarvestHeatedEvent
  | GameStartedEvent
  | GameEndedEvent
  | ContinuationRestoredEvent

export type DraftGameEvent<T extends GameEvent['type'] = GameEvent['type']> =
  Omit<Extract<GameEvent, { type: T }>, 'id' | 'occurrenceId' | 'seq' | 'round' | 'phase' | 'visibility' | 'schemaVersion'> & {
    visibility?: 'public'
  }

export type EventSink = {
  emit<T extends GameEvent['type']>(event: DraftGameEvent<T>): void
  emitMany(events: DraftGameEvent[]): void
}
