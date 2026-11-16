import { registerHistoryParticipantRoles } from '../projections/history-record-identity'
import type {
  ActionDetailLoggedEvent,
  ActionAccumulatedEvent,
  CardDestroyedEvent,
  CardInfoboxChangedEvent,
  CardPassedEvent,
  CardPlayedEvent,
  CardResourcePairsStoredEvent,
  CardReturnedToBoardEvent,
  CardStackChangedEvent,
  CardSwappedWithBoardEvent,
  CardPledgedEvent,
  CardTriggeredEvent,
  ContinuationRestoredEvent,
  FarmAnimalMovedEvent,
  FarmCropAddedEvent,
  FarmCropRemovedEvent,
  FarmCanalsBuiltEvent,
  FarmFruitTreesChangedEvent,
  FarmFenceBuiltEvent,
  FarmFenceConsumedEvent,
  FutureMeepleRemovedEvent,
  FutureMeepleResolvedEvent,
  FutureMeepleQueuedEvent,
  FarmRenovatedEvent,
  FarmStableBuiltEvent,
  GameEvent,
  HarvestHeatedEvent,
  HarvestPhaseStartedEvent,
  ParentMotherScheduledEvent,
  ResourceAccumulatedEvent,
  ResourceExchangedEvent,
  ResourcePaidEvent,
  ResourceMovedEvent,
  WorkerPromotedEvent,
  WorkerReturnedEvent,
  WorkerPlacedEvent,
} from '../contract/events'
import type { ActionDetailParts } from '../contract/protocol/game'
import type { FutureMeepleResourceMap, LogEntry, Resource } from '../contract/types'
import { isGuestWorkerId } from '../domain/guest-id'
import { eventInfoboxParts } from '../projections/card-infobox'

export type EventLogMapperContext = {
  playerNames: Record<string, string>
  actionNames?: Record<string, string>
}

export const continuationRestoredMessageKeys = {
  scopeRollback: 'log.provisionalContinuationRollback',
  protectedObservationRejected: 'log.provisionalProtectedObservationRejected',
  commandRejected: 'log.provisionalContinuationCommandRejected',
} satisfies Record<ContinuationRestoredEvent['reason'], string>

export type LogPresentationEventRef = Pick<GameEvent, 'id' | 'seq' | 'type'>

export type LogPresentationConsumedEventReason =
  | 'cardPayment'
  | 'renovationPayment'
  | 'stablePayment'
  | 'fencePayment'
  | 'canalPayment'
  | 'fruitTreePayment'
  | 'harvestExchange'

export type LogPresentationSuppressedEventReason = 'futureResourceReceive'

export type LogPresentationConsumedEvent = {
  consumedEventRef: LogPresentationEventRef
  consumerEventRef: LogPresentationEventRef
  reason: LogPresentationConsumedEventReason
}

export type LogPresentationSuppressedEvent = {
  suppressedEventRef: LogPresentationEventRef
  reason: LogPresentationSuppressedEventReason
}

export type LogPresentationRowIdentity =
  | { logKey: LogEntry['key']; sourceEvent: NonNullable<LogEntry['sourceEvent']> }
  | { logKey: LogEntry['key']; params: unknown }

export type LogPresentationRow = {
  logEntry: LogEntry
  sourceEventRef: LogPresentationEventRef
  consumedEventRefs: LogPresentationEventRef[]
  identity: LogPresentationRowIdentity
}

export type LogPresentationPlan = {
  rows: LogPresentationRow[]
  consumedEvents: LogPresentationConsumedEvent[]
  suppressedEvents: LogPresentationSuppressedEvent[]
}

const eventRef = (event: GameEvent): LogPresentationEventRef => ({
  id: event.id,
  seq: event.seq,
  type: event.type,
})

type LogIdentityValue = string | number | boolean | null | LogIdentityValue[] | { [key: string]: LogIdentityValue }

const stablePresentationValue = (value: unknown): LogIdentityValue => {
  if (value === null || value === undefined) return null
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value
  if (Array.isArray(value)) return value.map(stablePresentationValue)
  if (typeof value !== 'object') throw new TypeError('Log identity parameters must be JSON values')
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, entryValue]) => entryValue !== undefined)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entryValue]) => [key, stablePresentationValue(entryValue)]),
  )
}

const logPresentationIdentityParams = (entry: LogEntry): NonNullable<LogEntry['params']> => {
  const params = entry.params ?? {}
  if (
    entry.key !== 'log.playImprovement' &&
    entry.key !== 'log.playMinorImprovement' &&
    entry.key !== 'log.playOccupation'
  ) {
    return params
  }
  const { player: _player, ...rest } = params
  return rest
}

export const logPresentationRowIdentity = (entry: LogEntry): LogPresentationRowIdentity =>
  entry.sourceEvent
    ? {
        logKey: entry.key,
        sourceEvent: {
          occurrenceId: entry.sourceEvent.occurrenceId,
          rowIndex: entry.sourceEvent.rowIndex,
        },
      }
    : {
        logKey: entry.key,
        params: stablePresentationValue(logPresentationIdentityParams(entry)),
      }

export const logPresentationRowIdentityKey = (identity: LogPresentationRowIdentity): string =>
  JSON.stringify(identity)

const positiveResources = (resources: Partial<Resource>): Partial<Resource> =>
  Object.fromEntries(Object.entries(resources).filter(([, value]) => typeof value === 'number' && value > 0))

export const isBakeBreadExchange = (event: Pick<ResourceExchangedEvent, 'paid' | 'gained' | 'exchangeSource'>): boolean =>
  !!event.exchangeSource && (event.paid.grain ?? 0) > 0 && (event.gained.food ?? 0) > 0 &&
  Object.entries(event.paid).every(([resource, amount]) => resource === 'grain' || !amount)

const resourceSuffix = (resources: Partial<Resource> | undefined): Partial<Resource> =>
  positiveResources(resources ?? {})

const cropsToResources = (
  crops: FarmCropAddedEvent['crops'] | FarmCropRemovedEvent['crops'],
): Partial<Resource> => {
  const resources: Partial<Resource> = {}
  crops.forEach((crop) => {
    if (crop.amount <= 0) return
    resources[crop.crop] = (resources[crop.crop] ?? 0) + crop.amount
  })
  return resources
}

const playerName = (ctx: EventLogMapperContext, playerId?: string): string | undefined =>
  playerId ? ctx.playerNames[playerId] ?? playerId : undefined

const MOOR_SPECIAL_ACTION_IDS = new Set([
  'cut-peat',
  'fell-trees',
  'slash-and-burn',
  'horse-market',
  'hiring-fair',
  'black-market',
  'illicit-work',
])

const BUILT_IN_LEAF_ACTION_NAMES: Record<string, string> = {
  gain: 'actions.gain.name',
  'bonus-grain': 'actions.bonus-grain.name',
  pay: 'actions.pay.name',
  breed: 'actions.breed.name',
  improvement: 'actions.improvement.name',
  sow: 'actions.sow.name',
  reap: 'actions.reap.name',
  exchange: 'actions.exchange.name',
  'bake-bread': 'actions.bake-bread.name',
  'family-growth': 'actions.family-growth.name',
  occupation: 'actions.occupation.name',
  construct: 'actions.construct.name',
  fence: 'actions.fencing.name',
  plow: 'actions.plow.name',
  receive: 'actions.receive.name',
  'renovate-house': 'actions.renovate-house.name',
  stables: 'actions.stables.name',
}

const actionName = (ctx: EventLogMapperContext, actionId?: string): string | undefined =>
  actionId
    ? ctx.actionNames?.[actionId] ??
      BUILT_IN_LEAF_ACTION_NAMES[actionId] ??
      (MOOR_SPECIAL_ACTION_IDS.has(actionId) ? `moor.specialActions.${actionId}` : actionId)
    : undefined

const mapActionAccumulated = (
  event: ActionAccumulatedEvent,
  ctx: EventLogMapperContext,
): LogEntry | null => {
  const resources = positiveResources(event.resources)
  const seasonalAdjustments = event.seasonalAdjustments?.filter(adjustment =>
    Object.values(adjustment.resources).some(amount => amount !== 0),
  )
  if (Object.keys(resources).length === 0 && !seasonalAdjustments?.length) return null
  return {
    key: 'log.actionAccumulated',
    params: {
      action: actionName(ctx, event.spaceId),
      resources,
      ...(seasonalAdjustments?.length ? { normalResources: event.normalResources, seasonalAdjustments } : {}),
    },
  }
}

const mapResourceAccumulated = (
  event: ResourceAccumulatedEvent,
  ctx: EventLogMapperContext,
): LogEntry | null => {
  const resources = positiveResources(event.resources)
  if (Object.keys(resources).length === 0) return null

  if (event.to.kind === 'actionSpace') {
    return {
      key: 'log.resourceAccumulated',
      params: {
        target: 'actionSpace',
        action: actionName(ctx, event.to.spaceId),
        resources,
      },
    }
  }

  if (event.to.kind === 'card') {
    return {
      key: 'log.resourceAccumulated',
      playerId: event.to.playerId,
      params: {
        target: 'card',
        cardId: event.to.cardId,
        ...(event.to.playerId ? { player: playerName(ctx, event.to.playerId) } : {}),
        resources,
      },
    }
  }

  return {
    key: 'log.resourceAccumulated',
    params: {
      target: 'roundCard',
      round: event.to.round,
      resources,
    },
  }
}

const actionDetailLog = (
  ctx: EventLogMapperContext,
  playerId: string | undefined,
  actionId: string | undefined,
  detailParts: ActionDetailParts,
  extraParams: Record<string, unknown> = {},
): LogEntry => ({
  key: 'log.actionDetail',
  ...(playerId ? { playerId } : {}),
  params: {
    player: playerName(ctx, playerId),
    action: actionName(ctx, actionId),
    detailParts,
    ...extraParams,
  },
})

const placementActionId = (ctx: EventLogMapperContext, event: WorkerPlacedEvent): string | undefined =>
  ctx.actionNames?.[event.spaceId] ? event.spaceId : event.sourceActionId

const containingActionId = (
  ctx: EventLogMapperContext,
  events: readonly GameEvent[],
  event: GameEvent,
  fallback: string | undefined,
): string | undefined => {
  const placed = [...events]
    .filter((candidate): candidate is WorkerPlacedEvent =>
      candidate.type === 'worker.placed' &&
      candidate.seq < event.seq &&
      candidate.actorPlayerId === event.actorPlayerId,
    )
    .sort((left, right) => right.seq - left.seq)[0]
  return (placed && placementActionId(ctx, placed)) ?? fallback
}

const relatedCardEffectCosts = (
  events: readonly GameEvent[],
  event: ResourceMovedEvent,
): Partial<Resource> => {
  if (event.reason !== 'collect' || event.to.kind !== 'player') return {}
  const targetPlayerId = event.to.playerId
  const placed = [...events]
    .filter((candidate): candidate is WorkerPlacedEvent =>
      candidate.type === 'worker.placed' &&
      candidate.seq < event.seq &&
      candidate.actorPlayerId === event.actorPlayerId,
    )
    .sort((left, right) => right.seq - left.seq)[0]
  const startSeq = placed?.seq ?? -1
  const endSeq = [...events]
    .filter((candidate): candidate is WorkerPlacedEvent =>
      candidate.type === 'worker.placed' &&
      candidate.seq > event.seq,
    )
    .sort((left, right) => left.seq - right.seq)[0]?.seq ?? Number.POSITIVE_INFINITY
  const costs: Partial<Resource> = {}
  events.forEach((candidate) => {
    if (
      candidate.type !== 'resource.moved' ||
      candidate.reason !== 'cardEffect' ||
      candidate.seq <= startSeq ||
      candidate.seq >= endSeq ||
      candidate.from.kind !== 'player' ||
      candidate.from.playerId !== targetPlayerId
    ) return
    Object.entries(positiveResources(candidate.resources)).forEach(([key, amount]) => {
      const resource = key as keyof Resource
      costs[resource] = (costs[resource] ?? 0) + (amount ?? 0)
    })
  })
  return costs
}

const mapResourceMoved = (
  events: readonly GameEvent[],
  event: ResourceMovedEvent,
  ctx: EventLogMapperContext,
): LogEntry | null => {
  if (event.marketplaceTax !== undefined && event.from.kind === 'player' && event.to.kind === 'player') {
    const resources = positiveResources(event.resources)
    const good = Object.keys(resources)[0]
    if (!good) return null
    return {
      key: 'log.marketplaceTransfer', playerId: event.from.playerId,
      playerRefs: { giver: event.from.playerId, receiver: event.to.playerId },
      params: {
        giver: playerName(ctx, event.from.playerId), receiver: playerName(ctx, event.to.playerId),
        goods: resources, tax: { [good]: event.marketplaceTax },
      },
    }
  }
  if (event.reason === 'discard' && (event.from.kind === 'player' || event.from.kind === 'field') && event.to.kind === 'supply') {
    const resources = positiveResources(event.resources)
    if (Object.keys(resources).length === 0) return null
    return {
      key: 'log.discardGoods',
      playerId: event.from.playerId,
      params: {
        player: playerName(ctx, event.from.playerId),
        resources,
      },
    }
  }
  if (event.to.kind !== 'player') return null

  const gain = positiveResources(event.resources)
  if (Object.keys(gain).length === 0) return null

  if (event.reason === 'harvest' || event.reason === 'reap') {
    return {
      key: event.reason === 'reap' ? 'log.reapDetail' : 'log.harvestReapDetail',
      playerId: event.to.playerId,
      params: {
        player: playerName(ctx, event.to.playerId),
        resources: gain,
      },
    }
  }

  if (event.reason === 'cardEffect') {
    return {
      key: 'log.cardEffectGain',
      playerId: event.to.playerId,
      params: {
        player: playerName(ctx, event.to.playerId),
        gain,
        ...(event.sourceCardId ? { cardId: event.sourceCardId } : {}),
      },
    }
  }

  const costs = relatedCardEffectCosts(events, event)
  return actionDetailLog(
    ctx,
    event.to.playerId,
    event.from.kind === 'actionSpace'
      ? containingActionId(ctx, events, event, event.from.spaceId)
      : event.sourceActionId ?? event.reason,
    {
      gains: gain,
      ...(event.seasonalGrant ? { seasonalGrant: event.seasonalGrant } : {}),
      ...(Object.keys(costs).length ? { costs } : {}),
    },
  )
}

const mapWorkerPlaced = (event: WorkerPlacedEvent, ctx: EventLogMapperContext): LogEntry | null => {
  if (isGuestWorkerId(event.workerId)) return null
  if (event.sourceActionId === 'family-growth') {
    return {
      key: 'log.familyGrowth',
      playerId: event.actorPlayerId,
      params: { player: playerName(ctx, event.actorPlayerId) },
    }
  }
  return {
    key: 'log.placeFarmer',
    playerId: event.actorPlayerId,
    params: {
      player: playerName(ctx, event.actorPlayerId),
      action: actionName(ctx, placementActionId(ctx, event) ?? event.spaceId),
    },
  }
}

const mapFenceBuilt = (
  event: FarmFenceBuiltEvent,
  ctx: EventLogMapperContext,
  payment: ResourcePaidEvent | undefined,
): LogEntry | null => {
  const fences = event.fences.filter((fence): fence is { type: string } =>
    typeof fence === 'object' && fence !== null && 'type' in fence,
  )
  const fencing = fences.filter((fence) => fence.type === 'fence').length
  const palisading = fences.filter((fence) => fence.type === 'palisade').length
  if (fencing === 0 && palisading === 0) return null
  if (event.targetPlayerId && event.targetPlayerId !== event.actorPlayerId) return {
    key: 'log.partnerFencesBuilt', playerId: event.actorPlayerId, playerRefs: { owner: event.targetPlayerId },
    params: { player: playerName(ctx, event.actorPlayerId), owner: playerName(ctx, event.targetPlayerId), count: fencing + palisading },
  }
  const bonusSources = [...new Set([
    ...(payment?.bonusSources ?? []),
    ...(payment?.sourceCardId ? [payment.sourceCardId] : []),
  ])]
  return actionDetailLog(ctx, event.actorPlayerId, event.sourceActionId ?? 'fence', {
    ...(payment ? { costs: positiveResources(payment.resources) } : {}),
    ...(payment?.seasonalAdjustments?.length ? { seasonalAdjustments: payment.seasonalAdjustments } : {}),
    ...(bonusSources.length ? { bonusSources } : {}),
    effects: {
      ...(fencing > 0 ? { fencing } : {}),
      ...(palisading > 0 ? { palisading } : {}),
    },
  }, { ...(payment?.bonusChoiceIndex ? { bonusChoiceIndex: payment.bonusChoiceIndex } : {}) })
}

const mapHarvestPhaseStarted = (event: HarvestPhaseStartedEvent): LogEntry => {
  if (event.harvestPhase === 'field') return { key: 'log.harvestPhaseReap' }
  if (event.harvestPhase === 'feeding') return { key: 'log.harvestPhaseFeed' }
  return { key: 'log.harvestPhaseBreed' }
}

const mapHarvestHeated = (event: HarvestHeatedEvent, ctx: EventLogMapperContext): LogEntry => {
  const supplySource = event.paymentSources?.find(({ from }) => from.kind === 'player')
  return {
    key: event.seasonalWaiver ? 'log.harvestHeatingWaived'
      : event.paymentSources ? 'log.harvestHeatingWithCardFuel' : 'log.harvestHeatingDetail',
    playerId: event.playerId,
    params: {
      player: playerName(ctx, event.playerId),
      required: event.required,
      fuelUsed: event.fuelUsed,
      ...(event.paymentSources ? { cardFuelUsed: event.fuelUsed - (supplySource?.resources.fuel ?? 0) } : {}),
      woodToFuel: event.woodToFuel,
      sickWorkers: event.sickWorkerIds.length,
      sickWorkerIds: event.sickWorkerIds,
      ...(event.seasonalWaiver ?? {}),
    },
  }
}

const mapFutureMeepleQueued = (
  event: FutureMeepleQueuedEvent,
  ctx: EventLogMapperContext,
): LogEntry | null => {
  const sourceSummary = event.sourceSummary
  if (!sourceSummary) return null
  return {
    key: sourceSummary.key,
    playerId: event.playerId,
    params: {
      player: playerName(ctx, event.playerId),
      ...sourceSummary.params,
    },
  }
}

const mapCardTriggered = (
  event: CardTriggeredEvent,
  ctx: EventLogMapperContext,
): LogEntry => {
  return {
    key: 'log.cardTriggered',
    params: {
      cardId: event.cardId,
      ...(event.triggerActionId ? { triggerAction: actionName(ctx, event.triggerActionId) } : {}),
      ...(event.replacement ? { replacement: true } : {}),
      ...(event.optional ? { optional: true } : {}),
      ...(event.accepted === false ? { declined: true } : {}),
    },
  }
}

const mapCardStackChanged = (event: CardStackChangedEvent): LogEntry => ({
  key: 'log.cardStackChanged',
  params: {
    cardId: event.cardId,
    resources: resourceSuffix(event.resources),
    delta: event.delta,
    reason: event.reason,
  },
})

const mapFutureMeepleResolved = (
  event: FutureMeepleResolvedEvent,
  ctx: EventLogMapperContext,
): LogEntry => ({
  key: 'log.futureMeepleResolved',
  playerId: event.playerId,
  params: {
    player: playerName(ctx, event.playerId),
    cardId: event.cardId,
    round: event.round,
    roomType: event.roomType ?? '',
    resources: resourceSuffix(event.resources),
  },
})

const futureMeepleActionResourceKeys = [
  'field',
  'stable',
  'fence',
  'forest',
  'moor',
] as const satisfies readonly Exclude<keyof FutureMeepleResourceMap, keyof Resource>[]

const isPureResourceFutureMeepleResolution = (
  event: FutureMeepleResolvedEvent,
): boolean => {
  if (event.roomType) return false
  const resources = Object.entries(event.resources ?? {})
    .filter(([, amount]) => typeof amount === 'number' && amount > 0)
  return resources.length > 0 &&
    resources.every(([resource]) =>
      !futureMeepleActionResourceKeys.some((actionResource) => actionResource === resource))
}

const mapCardResourcePairsStored = (
  event: CardResourcePairsStoredEvent,
  ctx: EventLogMapperContext,
): LogEntry => ({
  key: 'log.cardResourcePairsStored',
  playerId: event.targetPlayerId,
  params: {
    player: playerName(ctx, event.targetPlayerId),
    cardId: event.cardId,
    pairs: event.pairs.map(resourceSuffix),
  },
})

const mapCardInfoboxChanged = (event: CardInfoboxChangedEvent): LogEntry => {
  const textParts = eventInfoboxParts(event)
  return {
    key: 'log.cardInfoboxChanged',
    params: {
      cardId: event.cardId,
      text: event.text,
      ...(textParts ? { textParts } : {}),
    },
  }
}

const mapCardSwappedWithBoard = (
  event: CardSwappedWithBoardEvent,
  ctx: EventLogMapperContext,
): LogEntry => ({
  key: 'log.cardSwappedWithBoard',
  playerId: event.playerId,
  params: {
    player: playerName(ctx, event.playerId),
    fromCardId: event.fromPlayerCardId,
    toCardId: event.toPlayerCardId,
  },
})

const mapCardReturnedToBoard = (
  event: CardReturnedToBoardEvent,
  ctx: EventLogMapperContext,
): LogEntry => ({
  key: 'log.cardReturnedToBoard',
  playerId: event.playerId,
  params: {
    player: playerName(ctx, event.playerId),
    cardId: event.cardId,
  },
})

const mapCardPledged = (
  event: CardPledgedEvent,
  ctx: EventLogMapperContext,
): LogEntry => ({
  key: 'log.cardPledged',
  playerId: event.playerId,
  params: {
    player: playerName(ctx, event.playerId),
    cardId: event.cardId,
    ...(event.sourceCardId ? { sourceCardId: event.sourceCardId } : {}),
  },
})

const mapCardDestroyed = (event: CardDestroyedEvent, ctx: EventLogMapperContext): LogEntry => ({
  key: 'log.cardDestroyed',
  playerId: event.playerId ?? event.actorPlayerId,
  params: {
    player: playerName(ctx, event.playerId ?? event.actorPlayerId),
    cardId: event.cardId,
  },
})

const mapCardPassed = (event: CardPassedEvent, ctx: EventLogMapperContext): LogEntry => ({
  key: 'log.cardPassed',
  playerRefs: { fromPlayer: event.fromPlayerId, toPlayer: event.toPlayerId },
  params: {
    fromPlayer: playerName(ctx, event.fromPlayerId),
    toPlayer: playerName(ctx, event.toPlayerId),
    cardId: event.cardId,
  },
})

const mapFarmCropAdded = (event: FarmCropAddedEvent, ctx: EventLogMapperContext): LogEntry => ({
  key: 'log.farmCropAdded',
  playerId: event.actorPlayerId ?? event.targetPlayerId,
  params: {
    player: playerName(ctx, event.actorPlayerId ?? event.targetPlayerId),
    crops: cropsToResources(event.crops),
  },
})

const mapFarmCropRemoved = (event: FarmCropRemovedEvent, ctx: EventLogMapperContext): LogEntry => ({
  key: 'log.farmCropRemoved',
  playerId: event.actorPlayerId ?? event.targetPlayerId,
  params: {
    player: playerName(ctx, event.actorPlayerId ?? event.targetPlayerId),
    crops: cropsToResources(event.crops),
  },
})

const mapFarmFenceConsumed = (
  event: FarmFenceConsumedEvent,
  ctx: EventLogMapperContext,
): LogEntry => ({
  key: 'log.farmFenceConsumed',
  playerId: event.actorPlayerId ?? event.targetPlayerId,
  params: {
    player: playerName(ctx, event.actorPlayerId ?? event.targetPlayerId),
    count: event.count,
  },
})

const mapFarmAnimalMoved = (event: FarmAnimalMovedEvent, ctx: EventLogMapperContext): LogEntry => ({
  key: 'log.farmAnimalMoved',
  playerId: event.actorPlayerId ?? event.targetPlayerId,
  params: {
    player: playerName(ctx, event.actorPlayerId ?? event.targetPlayerId),
    animals: resourceSuffix(event.animals),
  },
})

const mapFutureMeepleRemoved = (
  event: FutureMeepleRemovedEvent,
  ctx: EventLogMapperContext,
): LogEntry => ({
  key: 'log.futureMeepleRemoved',
  playerId: event.playerId,
  params: {
    player: playerName(ctx, event.playerId),
    cardId: event.cardId,
    rounds: event.rounds?.join(', ') ?? '',
  },
})

const mapWorkerReturned = (event: WorkerReturnedEvent, ctx: EventLogMapperContext): LogEntry => {
  const fromSpace = event.trigger?.recallFromSpaceId
  const playerId = event.workers[0]?.playerId
  if (fromSpace && playerId) {
    return {
      key: 'log.workerReturned', playerId,
      params: { player: playerName(ctx, playerId), fromSpace: actionName(ctx, fromSpace), destination: event.to },
    }
  }
  return {
    key: event.to === 'removed' ? 'log.workerRemoved' : 'log.workerReturned',
    params: { destination: event.to },
  }
}

const mapWorkerPromoted = (event: WorkerPromotedEvent, ctx: EventLogMapperContext): LogEntry => ({
  key: 'log.workerPromoted',
  playerId: event.playerId,
  params: {
    player: playerName(ctx, event.playerId),
  },
})

const cardPaymentFor = (
  events: readonly GameEvent[],
  played: CardPlayedEvent,
): ResourcePaidEvent | undefined => {
  const purposes = played.cardType === 'occupation'
    ? new Set(['occupation'])
    : new Set(['major-improvement', 'minor-improvement'])
  const paymentId = played.payment.paymentId
  if (!paymentId) return undefined
  return events.find((event): event is ResourcePaidEvent => event.type === 'resource.paid' &&
    event.paymentId === paymentId && event.actorPlayerId === played.actorPlayerId && purposes.has(event.paymentFor))
}

const paymentForEvent = (
  events: readonly GameEvent[],
  event: GameEvent,
  paymentFor: ResourcePaidEvent['paymentFor'],
  direction: 'before' | 'after' = 'before',
): ResourcePaidEvent | undefined =>
  [...events]
    .filter((candidate): candidate is ResourcePaidEvent =>
      candidate.type === 'resource.paid' &&
      (direction === 'before' ? candidate.seq < event.seq : candidate.seq > event.seq) &&
      candidate.actorPlayerId === event.actorPlayerId &&
      candidate.paymentFor === paymentFor,
    )
    .sort((left, right) =>
      direction === 'before' ? right.seq - left.seq : left.seq - right.seq,
    )[0]

const stablePaymentForEvent = (
  events: readonly GameEvent[],
  event: FarmStableBuiltEvent,
): ResourcePaidEvent | undefined => {
  const nextStableBuiltSeq = [...events]
    .filter((candidate): candidate is FarmStableBuiltEvent =>
      candidate.type === 'farm.stableBuilt' &&
      candidate.seq > event.seq &&
      candidate.actorPlayerId === event.actorPlayerId,
    )
    .sort((left, right) => left.seq - right.seq)[0]?.seq ?? Number.POSITIVE_INFINITY
  return [...events]
    .filter((candidate): candidate is ResourcePaidEvent =>
      candidate.type === 'resource.paid' &&
      candidate.seq > event.seq &&
      candidate.seq < nextStableBuiltSeq &&
      candidate.actorPlayerId === event.actorPlayerId &&
      candidate.paymentFor === 'stables',
    )
    .sort((left, right) => left.seq - right.seq)[0]
}

const isNearestFollowingStablePayment = (
  events: readonly GameEvent[],
  event: ResourcePaidEvent,
): boolean =>
  event.paymentFor === 'stables' &&
  events.some((candidate): candidate is FarmStableBuiltEvent =>
    candidate.type === 'farm.stableBuilt' &&
    candidate.actorPlayerId === event.actorPlayerId &&
    stablePaymentForEvent(events, candidate)?.seq === event.seq
  )

const fencePaymentForEvent = (
  events: readonly GameEvent[],
  fence: FarmFenceBuiltEvent,
): ResourcePaidEvent | undefined =>
  fence.paymentId ? events.find((event): event is ResourcePaidEvent =>
    event.type === 'resource.paid' && event.paymentId === fence.paymentId &&
    event.actorPlayerId === fence.actorPlayerId && event.paymentFor === 'fencing',
  ) : undefined

const irrigationPaymentForEvent = (
  events: readonly GameEvent[],
  built: FarmCanalsBuiltEvent | FarmFruitTreesChangedEvent,
): ResourcePaidEvent | undefined =>
  built.paymentId ? events.find((event): event is ResourcePaidEvent =>
    event.type === 'resource.paid' && event.paymentId === built.paymentId &&
    event.actorPlayerId === built.actorPlayerId,
  ) : undefined

const isOwnedIrrigationPayment = (events: readonly GameEvent[], payment: ResourcePaidEvent): boolean =>
  events.some(event => (event.type === 'farm.canalsBuilt' || event.type === 'farm.fruitTreesChanged')
    && irrigationPaymentForEvent(events, event)?.seq === payment.seq)

const isOwnedFencePayment = (events: readonly GameEvent[], payment: ResourcePaidEvent): boolean =>
  events.some(event => event.type === 'farm.fenceBuilt' && fencePaymentForEvent(events, event)?.seq === payment.seq)

const mapCardPlayed = (
  event: CardPlayedEvent,
  ctx: EventLogMapperContext,
): LogEntry => {
  const { payment } = event
  if (event.cardType === 'occupation') {
    return {
      key: 'log.playOccupation',
      playerId: event.actorPlayerId,
      params: {
        player: playerName(ctx, event.actorPlayerId),
        occupations: event.cardId,
        costResources: positiveResources(payment.resources ?? {}),
        ...(payment.bonusSources?.length ? { bonusSources: payment.bonusSources } : {}),
      },
    }
  }
  return {
    key: event.cardType === 'major' ? 'log.playImprovement' : 'log.playMinorImprovement',
    playerId: event.actorPlayerId,
    params: {
      player: playerName(ctx, event.actorPlayerId),
      improvements: event.cardId,
      costResources: positiveResources(payment.resources ?? {}),
      ...(payment.returnedCardId ? { returnedCards: [payment.returnedCardId] } : {}),
      ...(payment.bonusSources?.length ? { bonusSources: payment.bonusSources } : {}),
      ...(payment.seasonalAdjustments?.length ? { seasonalAdjustments: payment.seasonalAdjustments } : {}),
    },
  }
}

const mapFarmRenovated = (
  event: FarmRenovatedEvent,
  ctx: EventLogMapperContext,
  payment: ResourcePaidEvent | undefined,
): LogEntry =>
  actionDetailLog(ctx, event.actorPlayerId ?? event.playerId, event.sourceActionId ?? 'renovate-house', {
    costs: positiveResources(payment?.resources ?? {}),
    effects: { renovate: { from: event.from, to: event.to } },
    ...(payment?.bonusSources?.length ? { bonusSources: payment.bonusSources } : {}),
  })

const mapStableBuilt = (
  events: readonly GameEvent[],
  event: FarmStableBuiltEvent,
  ctx: EventLogMapperContext,
  payment: ResourcePaidEvent | undefined,
): LogEntry =>
  event.targetPlayerId && event.targetPlayerId !== event.actorPlayerId ? {
    key: 'log.partnerStablesBuilt', playerId: event.actorPlayerId, playerRefs: { owner: event.targetPlayerId },
    params: { player: playerName(ctx, event.actorPlayerId), owner: playerName(ctx, event.targetPlayerId), count: event.stables.length },
  } : actionDetailLog(
    ctx,
    event.actorPlayerId,
    containingActionId(ctx, events, event, event.sourceActionId ?? 'stables'),
    {
      costs: positiveResources(payment?.resources ?? {}),
      effects: { buildStables: event.stables.length },
      ...(event.seasonalGrant ? { seasonalGrant: event.seasonalGrant } : {}),
    },
  )

const mapActionDetailLogged = (
  event: ActionDetailLoggedEvent,
  ctx: EventLogMapperContext,
): LogEntry => {
  const move = event.trigger?.workerMoveToCard
  return actionDetailLog(ctx, event.playerId, event.actionId, event.detailParts, move && {
    fromSpace: actionName(ctx, move.fromSpaceId),
    cardId: move.cardId,
  })
}

const mapParentMotherScheduled = (
  event: ParentMotherScheduledEvent,
  ctx: EventLogMapperContext,
): LogEntry => ({
  key: 'log.parentMotherScheduled',
  playerId: event.playerId,
  params: {
    player: playerName(ctx, event.playerId),
    cardId: event.cardId,
    round: event.targetRound,
    reward: event.reward,
  },
})

const drinkLogKey = (own: boolean, draws?: number): string => {
  if (own) return draws === 0 ? 'log.drinkAloneNoCard' : 'log.drinkAlone'
  if (draws === 0) return 'log.drinkWithFriendNoCard'
  return draws === 1 ? 'log.drinkWithFriendOneCard' : 'log.drinkWithFriend'
}

const presentationRows = (
  event: GameEvent,
  entries: readonly LogEntry[],
  consumedEvents: readonly LogPresentationConsumedEvent[] = [],
): LogPresentationRow[] =>
  entries.map((entry, rowIndex) => {
    const logEntry = event.occurrenceId
      ? { ...entry, sourceEvent: { occurrenceId: event.occurrenceId, rowIndex } }
      : entry
    return {
      logEntry,
      sourceEventRef: eventRef(event),
      consumedEventRefs: consumedEvents.map((consumed) => consumed.consumedEventRef),
      identity: logPresentationRowIdentity(logEntry),
    }
  })

export const buildLogPresentationPlan = (
  events: readonly GameEvent[],
  ctx: EventLogMapperContext,
): LogPresentationPlan => {
  const consumedEventSeqs = new Set<number>()
  const consumedEvents: LogPresentationConsumedEvent[] = []
  const suppressedEvents: LogPresentationSuppressedEvent[] = []
  const consumeEvent = (
    consumerEvent: GameEvent,
    consumedEvent: GameEvent,
    reason: LogPresentationConsumedEventReason,
  ): LogPresentationConsumedEvent[] => {
    if (consumedEventSeqs.has(consumedEvent.seq)) return []
    consumedEventSeqs.add(consumedEvent.seq)
    const relation = {
      consumedEventRef: eventRef(consumedEvent),
      consumerEventRef: eventRef(consumerEvent),
      reason,
    }
    consumedEvents.push(relation)
    return [relation]
  }

  const rows = [...events]
    .sort((left, right) => right.seq - left.seq)
    .flatMap((event): LogPresentationRow[] => {
      if (event.type === 'card.played') {
        const payment = cardPaymentFor(events, event)
        return presentationRows(
          event,
          [mapCardPlayed(event, ctx)],
          payment ? consumeEvent(event, payment, 'cardPayment') : [],
        )
      }

      if (event.type === 'card.triggered') {
        return presentationRows(event, [mapCardTriggered(event, ctx)])
      }

      if (event.type === 'card.infoboxChanged') {
        return presentationRows(event, [mapCardInfoboxChanged(event)])
      }

      if (event.type === 'card.stackChanged') {
        return presentationRows(event, [mapCardStackChanged(event)])
      }

      if (event.type === 'card.resourcePairsStored') {
        return presentationRows(event, [mapCardResourcePairsStored(event, ctx)])
      }

      if (event.type === 'card.swappedWithBoard') {
        return presentationRows(event, [mapCardSwappedWithBoard(event, ctx)])
      }

      if (event.type === 'card.returnedToBoard') {
        return presentationRows(event, [mapCardReturnedToBoard(event, ctx)])
      }

      if (event.type === 'card.pledged') {
        return presentationRows(event, [mapCardPledged(event, ctx)])
      }

      if (event.type === 'card.destroyed') {
        return presentationRows(event, [mapCardDestroyed(event, ctx)])
      }

      if (event.type === 'card.passed') {
        return presentationRows(event, [mapCardPassed(event, ctx)])
      }

      if (event.type === 'resource.moved') {
        const entry = mapResourceMoved(events, event, ctx)
        return entry ? presentationRows(event, [entry]) : []
      }

      if (event.type === 'action.accumulated') {
        const entry = mapActionAccumulated(event, ctx)
        return entry ? presentationRows(event, [entry]) : []
      }

      if (event.type === 'resource.accumulated') {
        const entry = mapResourceAccumulated(event, ctx)
        return entry ? presentationRows(event, [entry]) : []
      }

      if (event.type === 'worker.placed') {
        const entry = mapWorkerPlaced(event, ctx)
        return entry ? presentationRows(event, [entry]) : []
      }

      if (event.type === 'worker.useCompleted' && event.sourceActionId === 'spend-worker' && event.sourceCardId) {
        return presentationRows(event, [{
          key: 'log.placeFarmer',
          playerId: event.actorPlayerId,
          params: {
            player: playerName(ctx, event.actorPlayerId),
            action: `cards.${event.sourceCardId}.name`,
            cardId: event.sourceCardId,
            placementOrdinal: event.placementOrdinal,
          },
        }])
      }

      if (event.type === 'actionSpace.useStarted' && event.ciderWith) {
        const own = event.ciderWith === event.actorPlayerId
        return presentationRows(event, [{
          key: drinkLogKey(own, event.ciderDraws),
          playerId: event.actorPlayerId,
          ...(own ? {} : { playerRefs: { friend: event.ciderWith } }),
          params: {
            player: playerName(ctx, event.actorPlayerId),
            ...(own ? {} : { friend: playerName(ctx, event.ciderWith) }),
            space: actionName(ctx, event.spaceId),
          },
        }])
      }

      if (event.type === 'actionSpace.useStarted' && event.newPlacement && isGuestWorkerId(event.personUse?.workerId)) {
        return presentationRows(event, [{
          key: 'log.guestDispatched',
          playerId: event.actorPlayerId,
          params: {
            player: playerName(ctx, event.actorPlayerId),
            space: actionName(ctx, event.spaceId),
          },
        }])
      }

      if (event.type === 'guest.granted' || event.type === 'guest.voided') {
        return presentationRows(event, [{
          key: event.type === 'guest.granted' ? 'log.guestGranted' : 'log.guestVoided',
          playerId: event.playerId,
          params: {
            player: playerName(ctx, event.playerId),
            cardId: event.cardId,
            ...(event.type === 'guest.granted' ? { round: event.targetRound } : {}),
          },
        }])
      }

      if (event.type === 'worker.returned') {
        return presentationRows(event, [mapWorkerReturned(event, ctx)])
      }

      if (event.type === 'worker.promoted') {
        return presentationRows(event, [mapWorkerPromoted(event, ctx)])
      }

      if (event.type === 'turn.skipped') {
        return presentationRows(event, [{
          key: 'log.playerSkipped',
          playerId: event.playerId,
          params: { playerName: playerName(ctx, event.playerId) },
        }])
      }

      if (event.type === 'action.granted') {
        return presentationRows(event, [{
          key: 'log.cardGrantedAction',
          playerId: event.playerId ?? event.actorPlayerId ?? event.targetPlayerId,
          params: {
            player: playerName(ctx, event.playerId ?? event.actorPlayerId ?? event.targetPlayerId),
            action: actionName(ctx, event.actionId),
            cardId: event.cardId,
          },
        }])
      }

      if (event.type === 'startPlayer.changed') {
        return presentationRows(event, [{
          key: 'log.startPlayer',
          playerId: event.playerId,
          params: { player: playerName(ctx, event.playerId) },
        }])
      }

      if (event.type === 'round.started') {
        return presentationRows(event, [{ key: 'log.enterRound', params: { round: event.round } }])
      }

      if (event.type === 'work.started') {
        return presentationRows(event, [{ key: 'log.workStarted' }])
      }

      if (event.type === 'snakeOpening.reversed') {
        return presentationRows(event, [{ key: 'log.snakeOpeningReversed' }])
      }

      if (event.type === 'returnHome.started') {
        return presentationRows(event, [{ key: 'log.returnHomeStarted' }])
      }

      if (event.type === 'harvest.started') {
        return presentationRows(event, [{ key: 'log.harvest', params: { round: event.round } }])
      }

      if (event.type === 'harvest.phaseStarted') {
        return presentationRows(event, [mapHarvestPhaseStarted(event)])
      }

      if (event.type === 'harvest.reapSkipped') {
        return presentationRows(event, [{ key: 'log.harvestReapSkipped', playerId: event.playerId, params: { player: playerName(ctx, event.playerId) } }])
      }

      if (event.type === 'harvest.reapNothing') {
        return presentationRows(event, [{ key: 'log.harvestReapNothing', playerId: event.playerId, params: { player: playerName(ctx, event.playerId) } }])
      }

      if (event.type === 'harvest.feedConverted') {
        const exchange = events.find((candidate) => candidate.type === 'resource.exchanged' &&
          candidate.seq + 1 === event.seq && candidate.sourceActionId === event.sourceActionId &&
          candidate.actorPlayerId === event.actorPlayerId && candidate.exchangeSource === event.source)
        return presentationRows(event, [{
          key: 'log.harvestFeedConvert',
          playerId: event.playerId,
          params: {
            player: playerName(ctx, event.playerId),
            source: event.source,
            cost: event.cost,
            food: event.food,
          },
        }], exchange ? consumeEvent(event, exchange, 'harvestExchange') : [])
      }

      if (event.type === 'harvest.heated') {
        return presentationRows(event, [mapHarvestHeated(event, ctx)])
      }

      if (event.type === 'futureMeeple.queued') {
        const entry = mapFutureMeepleQueued(event, ctx)
        return entry ? presentationRows(event, [entry]) : []
      }

      if (event.type === 'futureMeeple.removed') {
        return presentationRows(event, [mapFutureMeepleRemoved(event, ctx)])
      }

      if (event.type === 'futureMeeple.resolved') {
        if (isPureResourceFutureMeepleResolution(event)) {
          suppressedEvents.push({
            suppressedEventRef: eventRef(event),
            reason: 'futureResourceReceive',
          })
          return []
        }
        return presentationRows(event, [mapFutureMeepleResolved(event, ctx)])
      }

      if (event.type === 'parent.motherScheduled') {
        return presentationRows(event, [mapParentMotherScheduled(event, ctx)])
      }

      if (event.type === 'game.started') {
        return presentationRows(event, [{ key: 'log.startGame' }])
      }

      if (event.type === 'game.ended') {
        return presentationRows(event, [{ key: 'log.gameOver' }])
      }

      if (event.type === 'continuation.restored') {
        return presentationRows(event, [{ key: continuationRestoredMessageKeys[event.reason] }])
      }

      if (event.type === 'farm.sown') {
        return presentationRows(event, [{
          key: 'log.sow',
          playerId: event.actorPlayerId,
          params: { player: playerName(ctx, event.actorPlayerId) },
        }])
      }

      if (event.type === 'farm.cropAdded') {
        return presentationRows(event, [mapFarmCropAdded(event, ctx)])
      }

      if (event.type === 'farm.cropRemoved') {
        return presentationRows(event, [mapFarmCropRemoved(event, ctx)])
      }

      if (event.type === 'farm.fieldPlowed') {
        return presentationRows(event, [actionDetailLog(ctx, event.actorPlayerId, event.sourceActionId ?? 'plow', {
          effects: { plow: event.fields.length },
          ...(event.payment ? { costs: positiveResources(event.payment.resources) } : {}),
          ...(event.payment?.seasonalAdjustments?.length ? { seasonalAdjustments: event.payment.seasonalAdjustments } : {}),
        })])
      }

      if (event.type === 'farm.roomBuilt') {
        if (event.targetPlayerId && event.targetPlayerId !== event.actorPlayerId) {
          const material = event.rooms[0]?.type
          const key = material === 'clay' ? 'log.partnerRoomsBuiltClay' : material === 'stone' ? 'log.partnerRoomsBuiltStone' : 'log.partnerRoomsBuiltWood'
          return presentationRows(event, [{ key, playerId: event.actorPlayerId, playerRefs: { owner: event.targetPlayerId },
            params: { player: playerName(ctx, event.actorPlayerId), owner: playerName(ctx, event.targetPlayerId), count: event.rooms.length },
          }])
        }
        return presentationRows(event, [actionDetailLog(ctx, event.actorPlayerId, event.sourceActionId ?? 'construct', {
          effects: { buildRoom: event.rooms.length },
        })])
      }

      if (event.type === 'farm.renovated') {
        const payment = paymentForEvent(events, event, 'renovation')
        return presentationRows(
          event,
          [mapFarmRenovated(event, ctx, payment)],
          payment ? consumeEvent(event, payment, 'renovationPayment') : [],
        )
      }

      if (event.type === 'farm.stableBuilt') {
        const payment = stablePaymentForEvent(events, event)
        return presentationRows(
          event,
          [mapStableBuilt(events, event, ctx, payment)],
          payment ? consumeEvent(event, payment, 'stablePayment') : [],
        )
      }

      if (event.type === 'farm.fenceBuilt') {
        const payment = fencePaymentForEvent(events, event)
        const entry = mapFenceBuilt(event, ctx, payment)
        return entry ? presentationRows(event, [entry], payment ? consumeEvent(event, payment, 'fencePayment') : []) : []
      }

      if (event.type === 'farm.canalsBuilt') {
        const payment = irrigationPaymentForEvent(events, event)
        return presentationRows(
          event,
          [actionDetailLog(ctx, event.actorPlayerId, event.sourceActionId ?? 'build-canals', {
            ...(payment ? { costs: positiveResources(payment.resources) } : {}),
            effects: { buildCanals: event.edges.length },
          })],
          payment ? consumeEvent(event, payment, 'canalPayment') : [],
        )
      }

      if (event.type === 'farm.fruitTreesChanged') {
        if (event.change === 'cut') return []
        const payment = irrigationPaymentForEvent(events, event)
        return presentationRows(
          event,
          [actionDetailLog(ctx, event.actorPlayerId, event.sourceActionId ?? 'plant-fruit-trees', {
            ...(payment ? { costs: positiveResources(payment.resources) } : {}),
            effects: event.change === 'plant'
              ? { plantFruitTrees: event.trees.length }
              : { growFruitTrees: event.levels ?? event.trees.length },
          })],
          payment ? consumeEvent(event, payment, 'fruitTreePayment') : [],
        )
      }

      if (event.type === 'farm.fenceConsumed') {
        return presentationRows(event, [mapFarmFenceConsumed(event, ctx)])
      }

      if (event.type === 'farm.animalMoved') {
        return presentationRows(event, [mapFarmAnimalMoved(event, ctx)])
      }

      if (event.type === 'farm.animalBred') {
        const resources = positiveResources(event.animals)
        const isHarvest = event.source === 'harvest'
        if (Object.keys(resources).length === 0) return []
        return presentationRows(event, [{
          key: isHarvest ? 'log.harvestBreedDetail'
            : event.sourceCardId ? 'log.animalBredFromSource' : 'log.animalBred',
          playerId: event.actorPlayerId,
          params: {
            player: playerName(ctx, event.actorPlayerId),
            resources,
            ...(!isHarvest && event.sourceCardId ? { cardId: event.sourceCardId } : {}),
          },
        }])
      }

      if (event.type === 'farm.animalDiscarded') {
        return presentationRows(event, [{
          key: 'log.reorganizeDiscard',
          playerId: event.actorPlayerId,
          params: {
            player: playerName(ctx, event.actorPlayerId),
            resources: positiveResources(event.animals),
          },
        }])
      }

      if (event.type === 'resource.exchanged') {
        if (consumedEventSeqs.has(event.seq)) return []
        if (isBakeBreadExchange(event)) {
          return presentationRows(event, [{
            key: 'log.bakeBread',
            params: {
              count: event.paid.grain,
              food: event.gained.food,
              ...(event.sourceActionId ? { sourceActionId: event.sourceActionId } : {}),
              ...(event.sourceCardId ? { sourceCard: event.sourceCardId } : {}),
            },
          }])
        }
        return presentationRows(event, [
          actionDetailLog(ctx, event.actorPlayerId, event.sourceActionId ?? event.exchangeSource ?? 'exchange', {
            gains: positiveResources(event.gained),
            costs: positiveResources(event.paid),
          }),
        ])
      }

      if (event.type === 'resource.paid') {
        if (consumedEventSeqs.has(event.seq)) return []
        if (isNearestFollowingStablePayment(events, event)) return []
        if (isOwnedFencePayment(events, event) || isOwnedIrrigationPayment(events, event)) return []
        const cost = positiveResources(event.resources)
        if (event.paymentFor === 'feeding' || event.paymentFor === 'begging') {
          return presentationRows(event, [{
            key: 'log.harvestFeedDetail',
            playerId: event.actorPlayerId,
            params: {
              player: playerName(ctx, event.actorPlayerId),
              resources: event.resources,
            },
          }])
        }
        if (!event.sourceCardId) {
          return presentationRows(event, [
            actionDetailLog(ctx, event.actorPlayerId, event.sourceActionId ?? event.paymentFor, {
              costs: cost,
              ...(event.bonusSources?.length ? { bonusSources: event.bonusSources } : {}),
              ...(event.seasonalAdjustments?.length ? { seasonalAdjustments: event.seasonalAdjustments } : {}),
            }, {
              ...(event.bonusChoiceIndex ? { bonusChoiceIndex: event.bonusChoiceIndex } : {}),
            }),
          ])
        }

        return presentationRows(event, [
          {
            key: 'log.cardEffectPay',
            playerId: event.actorPlayerId,
            params: {
              player: playerName(ctx, event.actorPlayerId),
              cost,
              cardId: event.sourceCardId,
              ...(event.seasonalAdjustments?.length ? { seasonalAdjustments: event.seasonalAdjustments } : {}),
            },
          },
        ])
      }

      if (event.type === 'action.revealed') {
        return presentationRows(event, [{
          key: 'log.actionRevealed',
          params: {
            action: actionName(ctx, event.actionId),
            roundSlot: event.roundSlot,
          },
        }])
      }

      if (event.type === 'action.exclusiveUseSet') {
        return presentationRows(event, [{
          key: 'log.actionExclusiveUseSet',
          playerId: event.playerId,
          params: {
            player: playerName(ctx, event.playerId),
            action: actionName(ctx, event.actionId),
            cardId: event.sourceCardId,
          },
        }])
      }

      if (event.type === 'action.exclusiveUseCleared') {
        return presentationRows(event, [{
          key: 'log.actionExclusiveUseCleared',
          playerId: event.playerId,
          params: {
            player: playerName(ctx, event.playerId),
            action: actionName(ctx, event.actionId),
            cardId: event.sourceCardId,
          },
        }])
      }

      if (event.type === 'action.detailLogged') {
        return presentationRows(event, [mapActionDetailLogged(event, ctx)])
      }

      return []
    })

  return { rows, consumedEvents, suppressedEvents }
}

const readOwnField = (value: object, key: string): unknown =>
  Object.entries(value).find(([name]) => name === key)?.[1]

const readStringField = (value: object, key: string): string | undefined => {
  const field = readOwnField(value, key)
  return typeof field === 'string' ? field : undefined
}

const readLocationPlayerId = (event: GameEvent, key: 'from' | 'to'): string | undefined => {
  const location = readOwnField(event, key)
  return typeof location === 'object' && location !== null ? readStringField(location, 'playerId') : undefined
}

export const eventsToLogEntries = (events: readonly GameEvent[], ctx: EventLogMapperContext): LogEntry[] =>
  buildLogPresentationPlan(events, ctx).rows.map(row => {
    const event = events.find(event => event.id === row.sourceEventRef.id && event.seq === row.sourceEventRef.seq)
    if (event) {
      const playerId = readStringField(event, 'playerId')
      const ids = {
        player: playerId ?? ((event.type === 'resource.moved' || event.type === 'resource.accumulated') ? readLocationPlayerId(event, 'to') : event.type === 'card.resourcePairsStored' ? event.targetPlayerId : event.actorPlayerId ?? event.targetPlayerId),
        playerName: playerId ?? event.actorPlayerId ?? event.targetPlayerId,
        fromPlayer: readStringField(event, 'fromPlayerId') ?? readLocationPlayerId(event, 'from') ?? event.actorPlayerId,
        toPlayer: readStringField(event, 'toPlayerId') ?? readLocationPlayerId(event, 'to') ?? event.targetPlayerId,
      }
      const roles: Record<string, string> = {}
      for (const [key, playerId] of Object.entries(ids)) {
        if (playerId && typeof row.logEntry.params?.[key] === 'string' && row.logEntry.params[key] === ctx.playerNames[playerId]) roles[`params.${key}`] = playerId
      }
      registerHistoryParticipantRoles(row.logEntry, roles)
    }
    return row.logEntry
  })
