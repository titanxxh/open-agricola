import { parseAnytimeTurnAffiliation } from '../contract/anytime-activation'
import { readSeasonalGrant } from '../contract/seasonal-grant'
import { FUTURE_ACTION_KEYS, PAYMENT_RESOURCE_KEYS, REAL_RESOURCE_KEYS, isPaymentResourceKey } from '../contract/resource-keys'
import type { GameEvent } from '../contract/events'
import { readCardInfoboxParts } from '../projections/card-infobox'
import { seasonIds } from '../seasons/types'

export const assertPublicGameEvent = (event: unknown): void => {
  const visibility = (event as { visibility?: unknown } | null)?.visibility
  if (visibility !== 'public') {
    throw new Error('GameEvent must be public')
  }
}

const baseEventKeys = new Set([
  'schemaVersion',
  'id',
  'occurrenceId',
  'seq',
  'round',
  'phase',
  'type',
  'visibility',
  'actorPlayerId',
  'targetPlayerId',
  'sourceActionId',
  'sourceCardId',
  'trigger',
])

const eventKeysByType: Record<string, readonly string[]> = {
  'resource.moved': ['resources', 'from', 'to', 'reason', 'seasonalGrant', 'yieldSource'],
  'resource.exchanged': ['paid', 'gained', 'paidFrom', 'paidTo', 'gainedFrom', 'gainedTo', 'exchangeSource', 'times'],
  'resource.accumulated': ['resources', 'to', 'silent'],
  'resource.paid': ['paymentId', 'resources', 'to', 'paymentFor', 'paymentSources', 'bonusSources', 'bonusChoiceIndex', 'returnedCardId', 'seasonalAdjustments'],
  'farm.sown': ['sows', 'placementOnly'],
  'farm.cropAdded': ['crops', 'reason'],
  'farm.cropRemoved': ['crops', 'reason'],
  'farm.fieldPlowed': ['fields', 'newlyUsedTiles', 'payment'],
  'farm.spacesUsed': ['newlyUsedTiles'],
  'farm.tilesRemoved': ['removedTiles'],
  'farm.terrainChanged': ['playerId', 'operation', 'changes', 'newlyUsedTiles'],
  'farm.roomBuilt': ['rooms', 'newlyUsedTiles'],
  'farm.renovated': ['playerId', 'from', 'to', 'rooms'],
  'farm.stableBuilt': ['stables', 'newlyUsedTiles', 'seasonalGrant'],
  'farm.fenceBuilt': ['fences', 'paymentId', 'newFenceEdges', 'newPastures', 'newlyUsedTiles', 'newlyEnclosedPastureTiles'],
  'farm.canalsBuilt': ['edges', 'paymentId'],
  'farm.canalsRerouted': ['removed', 'placed'],
  'farm.fruitTreesChanged': ['change', 'trees', 'levels', 'paymentId'],
  'farm.fenceConsumed': ['count', 'reason'],
  'farm.animalMoved': ['animals', 'from', 'to', 'newlyPlacedOnFarmyard'],
  'farm.animalDiscarded': ['animals', 'reason'],
  'farm.animalBred': ['animals', 'source'],
  'worker.placed': ['workerId', 'spaceId', 'viaCardId'],
  'worker.useCompleted': ['workerId', 'placementOrdinal'],
  'actionSpace.useStarted': ['useId', 'spaceId', 'newPlacement', 'personUse', 'ciderWith', 'ciderDraws', 'accumulation', 'workPhase'],
  'anytime.completed': ['anytimeActionId', 'activationId', 'parentActivationId', 'turn'],
  'worker.returned': ['workers', 'to'],
  'worker.promoted': ['playerId', 'workerId', 'from', 'to'],
  'guest.granted': ['playerId', 'guestId', 'cardId', 'targetRound'],
  'guest.voided': ['playerId', 'guestId', 'cardId'],
  'action.revealed': ['actionId', 'roundSlot'],
  'action.accumulated': ['spaceId', 'resources', 'normalResources', 'seasonalAdjustments'],
  'action.exclusiveUseSet': ['actionId', 'playerId', 'sourceCardId', 'untilRound'],
  'action.exclusiveUseCleared': ['actionId', 'playerId', 'sourceCardId'],
  'action.detailLogged': ['playerId', 'actionId', 'detailParts'],
  'action.granted': ['playerId', 'actionId', 'cardId'],
  'turn.skipped': ['playerId', 'reason'],
  'startPlayer.changed': ['playerId'],
  'card.played': ['cardId', 'cardType', 'payment'],
  'card.triggered': ['cardId', 'triggerActionId', 'optional', 'accepted', 'replacement'],
  'card.stateChanged': ['cardId', 'key', 'targetPlayerId'],
  'card.infoboxChanged': ['cardId', 'text', 'targetPlayerId'],
  'card.stackChanged': ['cardId', 'targetPlayerId', 'resources', 'delta', 'reason'],
  'card.resourcePairsStored': ['cardId', 'targetPlayerId', 'pairs'],
  'card.swappedWithBoard': ['playerId', 'fromPlayerCardId', 'toPlayerCardId'],
  'card.returnedToBoard': ['playerId', 'cardId'],
  'card.pledged': ['playerId', 'cardId'],
  'card.destroyed': ['playerId', 'cardId', 'reason'],
  'card.passed': ['fromPlayerId', 'toPlayerId', 'cardId', 'intoPlay'],
  'card.revealed': ['playerId', 'cardId', 'kept'],
  'futureMeeple.queued': ['playerId', 'cardId', 'entries', 'sourceSummary'],
  'futureMeeple.removed': ['playerId', 'cardId', 'rounds'],
  'futureMeeple.resolved': ['playerId', 'cardId', 'round', 'resources', 'roomType'],
  'parent.motherScheduled': ['playerId', 'cardId', 'targetRound', 'reward'],
  'round.started': ['round'],
  'work.started': [],
  'work.ended': [],
  'snakeOpening.reversed': [],
  'returnHome.started': [],
  'harvest.started': [],
  'harvest.phaseStarted': ['harvestPhase'],
  'harvest.reapSkipped': ['playerId'],
  'harvest.reapNothing': ['playerId'],
  'harvest.feedConverted': ['playerId', 'source', 'cost', 'food'],
  'harvest.heated': ['playerId', 'required', 'fuelUsed', 'paymentSources', 'woodToFuel', 'sickWorkerIds', 'seasonalWaiver'],
  'game.started': [],
  'game.ended': [],
  'continuation.restored': ['reason'],
}

const resourceKeys = new Set<string>(REAL_RESOURCE_KEYS)

const paymentResourceKeys = new Set<string>(PAYMENT_RESOURCE_KEYS)

const futureMeepleResourceKeys = new Set([
  ...REAL_RESOURCE_KEYS,
  ...FUTURE_ACTION_KEYS,
])

const privatePayloadKeys = new Set([
  'hand',
  'minorHand',
  'occupationHand',
  'privateHand',
  'draft',
  'prompt',
  'promptKey',
  'pending',
  'interaction',
  'choice',
  'choices',
  'options',
])

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const assertRecord = (value: unknown, path: string): Record<string, unknown> => {
  if (!isRecord(value)) {
    throw new Error(`GameEvent ${path} must be an object`)
  }
  return value
}

const assertOnlyKeys = (
  value: Record<string, unknown>,
  keys: readonly string[],
  path: string,
): void => {
  const allowed = new Set(keys)
  Object.keys(value).forEach((key) => {
    if (!allowed.has(key)) {
      throw new Error(`GameEvent ${path} has unknown field ${key}`)
    }
  })
}

const assertStringField = (value: unknown, path: string): void => {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`GameEvent ${path} must be a non-empty string`)
  }
}

const assertStringValue = (value: unknown, path: string): void => {
  if (typeof value !== 'string') {
    throw new Error(`GameEvent ${path} must be a string`)
  }
}

const assertFiniteNumberField = (value: unknown, path: string): void => {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`GameEvent ${path} must be a finite number`)
  }
}

const assertOptionalStringField = (value: unknown, path: string): void => {
  if (value !== undefined) assertStringField(value, path)
}

const assertOptionalFiniteNumberField = (value: unknown, path: string): void => {
  if (value !== undefined) assertFiniteNumberField(value, path)
}

const assertNumberArray = (value: unknown, path: string): void => {
  if (!Array.isArray(value)) {
    throw new Error(`GameEvent ${path} must be an array`)
  }
  value.forEach((entry, index) => assertFiniteNumberField(entry, `${path}[${index}]`))
}

const assertStringArray = (value: unknown, path: string): void => {
  if (!Array.isArray(value)) {
    throw new Error(`GameEvent ${path} must be an array`)
  }
  value.forEach((entry, index) => assertStringField(entry, `${path}[${index}]`))
}

const assertFencePastures = (value: unknown, path: string): void => {
  if (!Array.isArray(value)) {
    throw new Error(`GameEvent ${path} must be an array`)
  }
  value.forEach((entry, index) => {
    const record = assertRecord(entry, `${path}[${index}]`)
    if (record.tiles !== undefined && !Array.isArray(record.tiles)) {
      throw new Error(`GameEvent ${path}[${index}].tiles must be an array`)
    }
  })
}

const assertBoardPositions = (
  value: unknown,
  path: string,
  keys: readonly string[],
): void => {
  if (!Array.isArray(value)) throw new Error(`GameEvent ${path} must be an array`)
  value.forEach((entry, index) => {
    const record = assertRecord(entry, `${path}[${index}]`)
    assertOnlyKeys(record, keys, `${path}[${index}]`)
    if (keys.includes('playerId')) assertStringField(record.playerId, `${path}[${index}].playerId`)
    assertFiniteNumberField(record.row, `${path}[${index}].row`)
    assertFiniteNumberField(record.col, `${path}[${index}].col`)
    if (keys.includes('type')) assertStringField(record.type, `${path}[${index}].type`)
  })
}

const assertStableBuiltPositions = (value: unknown, path: string): void => {
  if (!Array.isArray(value)) throw new Error(`GameEvent ${path} must be an array`)
  value.forEach((entry, index) => {
    const record = assertRecord(entry, `${path}[${index}]`)
    assertOnlyKeys(record, ['playerId', 'row', 'col', 'kind', 'sourceCardId'], `${path}[${index}]`)
    assertStringField(record.playerId, `${path}[${index}].playerId`)
    assertFiniteNumberField(record.row, `${path}[${index}].row`)
    assertFiniteNumberField(record.col, `${path}[${index}].col`)
    if (record.kind !== undefined && record.kind !== 'normal' && record.kind !== 'special') {
      throw new Error(`GameEvent ${path}[${index}].kind must be 'normal' or 'special'`)
    }
    assertOptionalStringField(record.sourceCardId, `${path}[${index}].sourceCardId`)
  })
}

const assertNoPrivatePayload = (value: unknown, path: string): void => {
  if (Array.isArray(value)) {
    value.forEach((entry, index) => assertNoPrivatePayload(entry, `${path}[${index}]`))
    return
  }
  if (!isRecord(value)) return
  Object.entries(value).forEach(([key, entry]) => {
    if (privatePayloadKeys.has(key)) {
      throw new Error(`GameEvent public schema rejects private payload at ${path}.${key}`)
    }
    assertNoPrivatePayload(entry, `${path}.${key}`)
  })
}

const assertResourceMapForKeys = (
  value: unknown,
  path: string,
  allowedKeys: ReadonlySet<string>,
  extraAllowed?: (key: string) => boolean,
): void => {
  const record = assertRecord(value, path)
  Object.entries(record).forEach(([key, entry]) => {
    if (!allowedKeys.has(key) && !extraAllowed?.(key)) {
      throw new Error(`GameEvent ${path} has unknown resource ${key}`)
    }
    assertFiniteNumberField(entry, `${path}.${key}`)
  })
}

const assertResourceMap = (value: unknown, path: string): void =>
  assertResourceMapForKeys(value, path, resourceKeys)

const assertResourceMapArray = (value: unknown, path: string): void => {
  if (!Array.isArray(value)) {
    throw new Error(`GameEvent ${path} must be an array`)
  }
  value.forEach((entry, index) => assertResourceMap(entry, `${path}[${index}]`))
}

const assertPaymentResourceMap = (value: unknown, path: string): void => {
  assertResourceMapForKeys(value, path, paymentResourceKeys, isPaymentResourceKey)
}

const assertFutureMeepleResourceMap = (value: unknown, path: string): void =>
  assertResourceMapForKeys(value, path, futureMeepleResourceKeys)

const assertResourceLocation = (value: unknown, path: string): void => {
  const record = assertRecord(value, path)
  const kind = record.kind
  if (kind === 'supply') {
    assertOnlyKeys(record, ['kind'], path)
    return
  }
  if (kind === 'player') {
    assertOnlyKeys(record, ['kind', 'playerId'], path)
    assertStringField(record.playerId, `${path}.playerId`)
    return
  }
  if (kind === 'actionSpace') {
    assertOnlyKeys(record, ['kind', 'spaceId'], path)
    assertStringField(record.spaceId, `${path}.spaceId`)
    return
  }
  if (kind === 'field') {
    assertOnlyKeys(record, ['kind', 'playerId', 'row', 'col'], path)
    assertStringField(record.playerId, `${path}.playerId`)
    assertFiniteNumberField(record.row, `${path}.row`)
    assertFiniteNumberField(record.col, `${path}.col`)
    return
  }
  if (kind === 'card') {
    assertOnlyKeys(record, ['kind', 'playerId', 'cardId'], path)
    if (record.playerId !== undefined) assertStringField(record.playerId, `${path}.playerId`)
    assertStringField(record.cardId, `${path}.cardId`)
    return
  }
  if (kind === 'roundCard') {
    assertOnlyKeys(record, ['kind', 'round'], path)
    assertFiniteNumberField(record.round, `${path}.round`)
    return
  }
  throw new Error(`GameEvent ${path} has unknown ResourceLocation kind`)
}

const assertPaymentSources = (value: unknown): void => {
  if (value === undefined) return
  if (!Array.isArray(value)) {
    throw new Error('GameEvent paymentSources must be an array')
  }
  value.forEach((entry, index) => {
    const record = assertRecord(entry, `paymentSources[${index}]`)
    assertOnlyKeys(record, ['from', 'resources'], `paymentSources[${index}]`)
    assertResourceLocation(record.from, `paymentSources[${index}].from`)
    assertPaymentResourceMap(record.resources, `paymentSources[${index}].resources`)
  })
}

const assertFutureMeepleSourceSummary = (value: unknown): void => {
  if (value === undefined) return
  const summary = assertRecord(value, 'sourceSummary')
  assertOnlyKeys(summary, ['key', 'params'], 'sourceSummary')
  if (summary.key !== 'log.salterFutureFood') {
    throw new Error('GameEvent sourceSummary.key must be log.salterFutureFood')
  }
  const params = assertRecord(summary.params, 'sourceSummary.params')
  assertOnlyKeys(params, ['cardId', 'animals', 'sheep', 'boar', 'cattle', 'futureFood', 'schedule'], 'sourceSummary.params')
  assertStringField(params.cardId, 'sourceSummary.params.cardId')
  assertStringField(params.animals, 'sourceSummary.params.animals')
  assertFiniteNumberField(params.sheep, 'sourceSummary.params.sheep')
  assertFiniteNumberField(params.boar, 'sourceSummary.params.boar')
  assertFiniteNumberField(params.cattle, 'sourceSummary.params.cattle')
  assertFiniteNumberField(params.futureFood, 'sourceSummary.params.futureFood')
  assertStringField(params.schedule, 'sourceSummary.params.schedule')
}

const assertActionDetailEffects = (value: unknown): void => {
  if (value === undefined) return
  const effects = assertRecord(value, 'detailParts.effects')
  assertOnlyKeys(effects, [
    'buildRoom',
    'buildStables',
    'growFamily',
    'plow',
    'sowGrain',
    'sowVegetable',
    'renovate',
    'fencing',
    'palisading',
    'buildCanals',
    'plantFruitTrees',
    'growFruitTrees',
    'removeCanals',
    'moveCanals',
    'improvements',
    'minorImprovements',
    'startPlayer',
    'bakeBread',
  ], 'detailParts.effects')
  for (const key of ['buildRoom', 'buildStables', 'growFamily', 'plow', 'sowGrain', 'sowVegetable', 'fencing', 'palisading', 'buildCanals', 'plantFruitTrees', 'growFruitTrees', 'removeCanals', 'moveCanals']) {
    if (effects[key] !== undefined) assertFiniteNumberField(effects[key], `detailParts.effects.${key}`)
  }
  if (effects.startPlayer !== undefined && typeof effects.startPlayer !== 'boolean') {
    throw new Error('GameEvent detailParts.effects.startPlayer must be a boolean')
  }
  if (effects.improvements !== undefined) assertStringArray(effects.improvements, 'detailParts.effects.improvements')
  if (effects.minorImprovements !== undefined) assertStringArray(effects.minorImprovements, 'detailParts.effects.minorImprovements')
  if (effects.renovate !== undefined) {
    const renovate = assertRecord(effects.renovate, 'detailParts.effects.renovate')
    assertOnlyKeys(renovate, ['from', 'to'], 'detailParts.effects.renovate')
    assertStringField(renovate.from, 'detailParts.effects.renovate.from')
    assertStringField(renovate.to, 'detailParts.effects.renovate.to')
  }
  if (effects.bakeBread !== undefined) {
    const bakeBread = assertRecord(effects.bakeBread, 'detailParts.effects.bakeBread')
    assertOnlyKeys(bakeBread, ['count', 'food'], 'detailParts.effects.bakeBread')
    assertFiniteNumberField(bakeBread.count, 'detailParts.effects.bakeBread.count')
    assertFiniteNumberField(bakeBread.food, 'detailParts.effects.bakeBread.food')
  }
}

const assertSeasonalGrant = (value: unknown): void => {
  if (value === undefined) return
  const grant = assertRecord(value, 'seasonalGrant')
  assertOnlyKeys(grant, ['season'], 'seasonalGrant')
  if (!readSeasonalGrant(grant)) throw new Error('GameEvent seasonalGrant must name a season')
}

const assertActionDetailParts = (value: unknown): void => {
  const detailParts = assertRecord(value, 'detailParts')
  assertOnlyKeys(detailParts, ['gains', 'costs', 'effects', 'bonusSources', 'seasonalGrant', 'seasonalAdjustments'], 'detailParts')
  assertSeasonalGrant(detailParts.seasonalGrant)
  if (detailParts.gains !== undefined) assertResourceMap(detailParts.gains, 'detailParts.gains')
  if (detailParts.costs !== undefined) assertResourceMap(detailParts.costs, 'detailParts.costs')
  assertActionDetailEffects(detailParts.effects)
  if (detailParts.bonusSources !== undefined) assertStringArray(detailParts.bonusSources, 'detailParts.bonusSources')
  assertSeasonalAdjustments(detailParts.seasonalAdjustments, 'detailParts.seasonalAdjustments')
}

const assertSeasonalAdjustments = (value: unknown, path: string): void => {
  if (value === undefined) return
  if (!Array.isArray(value)) throw new Error(`GameEvent ${path} must be an array`)
  value.forEach((entry, index) => {
    const itemPath = `${path}[${index}]`
    const adjustment = assertRecord(entry, itemPath)
    assertOnlyKeys(adjustment, ['season', 'resources'], itemPath)
    if (!seasonIds.some(season => season === adjustment.season)) {
      throw new Error(`GameEvent ${itemPath}.season must be a season id`)
    }
    assertResourceMap(adjustment.resources, `${itemPath}.resources`)
  })
}

const assertInfoboxParts = (trigger: unknown): void => {
  const parts = isRecord(trigger) ? trigger.infoboxParts : undefined
  if (parts !== undefined && !readCardInfoboxParts(parts)) {
    throw new Error('GameEvent trigger.infoboxParts must be text or player parts')
  }
}

const assertKnownEventDetails = (type: string, event: Record<string, unknown>): void => {
  switch (type) {
    case 'resource.moved':
      assertSeasonalGrant(event.seasonalGrant)
      if (event.yieldSource !== undefined && event.yieldSource !== 'fruitTree') {
        throw new Error('GameEvent yieldSource must be a fruit tree')
      }
      assertResourceMap(event.resources, 'resources')
      assertResourceLocation(event.from, 'from')
      assertResourceLocation(event.to, 'to')
      assertStringField(event.reason, 'reason')
      return
    case 'resource.exchanged':
      assertResourceMap(event.paid, 'paid')
      assertResourceMap(event.gained, 'gained')
      assertResourceLocation(event.paidFrom, 'paidFrom')
      assertResourceLocation(event.paidTo, 'paidTo')
      assertResourceLocation(event.gainedFrom, 'gainedFrom')
      assertResourceLocation(event.gainedTo, 'gainedTo')
      return
    case 'resource.accumulated':
      assertResourceMap(event.resources, 'resources')
      assertResourceLocation(event.to, 'to')
      return
    case 'resource.paid':
      assertOptionalStringField(event.paymentId, 'paymentId')
      assertPaymentResourceMap(event.resources, 'resources')
      assertStringField(event.paymentFor, 'paymentFor')
      if (event.to !== undefined) assertResourceLocation(event.to, 'to')
      assertPaymentSources(event.paymentSources)
      assertSeasonalAdjustments(event.seasonalAdjustments, 'seasonalAdjustments')
      return
    case 'farm.sown':
      if (!Array.isArray(event.sows)) throw new Error('GameEvent sows must be an array')
      event.sows.forEach((entry, index) => {
        const record = assertRecord(entry, `sows[${index}]`)
        assertOnlyKeys(record, ['location', 'crop', 'added'], `sows[${index}]`)
        assertResourceLocation(record.location, `sows[${index}].location`)
        assertStringField(record.crop, `sows[${index}].crop`)
        assertFiniteNumberField(record.added, `sows[${index}].added`)
      })
      return
    case 'farm.cropAdded':
    case 'farm.cropRemoved':
      assertStringField(event.reason, 'reason')
      if (!Array.isArray(event.crops)) throw new Error('GameEvent crops must be an array')
      event.crops.forEach((entry, index) => {
        const record = assertRecord(entry, `crops[${index}]`)
        assertOnlyKeys(record, ['location', 'crop', 'amount'], `crops[${index}]`)
        assertResourceLocation(record.location, `crops[${index}].location`)
        assertStringField(record.crop, `crops[${index}].crop`)
        assertFiniteNumberField(record.amount, `crops[${index}].amount`)
      })
      return
    case 'farm.fieldPlowed':
      assertBoardPositions(event.newlyUsedTiles, 'newlyUsedTiles', ['playerId', 'row', 'col'])
      assertBoardPositions(event.fields, 'fields', ['playerId', 'row', 'col'])
      if (event.payment !== undefined) {
        const payment = assertRecord(event.payment, 'payment')
        assertOnlyKeys(payment, ['resources', 'seasonalAdjustments'], 'payment')
        assertPaymentResourceMap(payment.resources, 'payment.resources')
        assertSeasonalAdjustments(payment.seasonalAdjustments, 'payment.seasonalAdjustments')
      }
      return
    case 'farm.roomBuilt':
      assertBoardPositions(event.newlyUsedTiles, 'newlyUsedTiles', ['playerId', 'row', 'col'])
      assertBoardPositions(event.rooms, 'rooms', ['playerId', 'row', 'col', 'type'])
      return
    case 'farm.renovated':
      assertStringField(event.playerId, 'playerId')
      assertStringField(event.from, 'from')
      assertStringField(event.to, 'to')
      assertBoardPositions(event.rooms, 'rooms', ['row', 'col'])
      return
    case 'farm.spacesUsed':
      assertBoardPositions(event.newlyUsedTiles, 'newlyUsedTiles', ['playerId', 'row', 'col'])
      return
    case 'farm.tilesRemoved':
      assertBoardPositions(event.removedTiles, 'removedTiles', ['playerId', 'row', 'col', 'kind'])
      for (const raw of event.removedTiles as unknown[]) {
        const kind = (raw as { kind?: unknown }).kind
        if (kind !== 'room' && kind !== 'field') throw new Error('GameEvent removed tile kind is invalid')
      }
      return
    case 'farm.terrainChanged':
      assertStringField(event.playerId, 'playerId')
      if (!['place', 'remove', 'replace-kind', 'replace-with-field', 'cover'].includes(String(event.operation))) throw new Error('GameEvent terrain operation is invalid')
      assertBoardPositions(event.newlyUsedTiles, 'newlyUsedTiles', ['playerId', 'row', 'col'])
      assertBoardPositions(event.changes, 'changes', ['row', 'col', 'before', 'after', 'fieldCreated'])
      if (!Array.isArray(event.changes)) throw new Error('GameEvent terrain changes must be an array')
      for (const raw of event.changes) {
        const change = assertRecord(raw, 'terrain change')
        for (const layer of [change.before, change.after]) {
          if (layer === null) continue
          const record = assertRecord(layer, 'terrain layer')
          assertOnlyKeys(record, ['kind', 'covered'], 'terrain layer')
          if (record.kind !== 'forest' && record.kind !== 'moor') throw new Error('GameEvent terrain kind is invalid')
          if (record.covered !== undefined && record.covered !== 'forest' && record.covered !== 'moor') throw new Error('GameEvent covered terrain kind is invalid')
        }
        if (typeof change.fieldCreated !== 'boolean') throw new Error('GameEvent terrain fieldCreated must be boolean')
      }
      return
    case 'farm.stableBuilt':
      assertSeasonalGrant(event.seasonalGrant)
      assertBoardPositions(event.newlyUsedTiles, 'newlyUsedTiles', ['playerId', 'row', 'col'])
      assertStableBuiltPositions(event.stables, 'stables')
      return
    case 'farm.fenceBuilt':
      assertOptionalStringField(event.paymentId, 'paymentId')
      assertBoardPositions(event.newlyUsedTiles, 'newlyUsedTiles', ['playerId', 'row', 'col'])
      assertBoardPositions(event.newlyEnclosedPastureTiles, 'newlyEnclosedPastureTiles', ['playerId', 'row', 'col'])
      if (!Array.isArray(event.fences)) throw new Error('GameEvent fences must be an array')
      if (event.newFenceEdges !== undefined) assertStringArray(event.newFenceEdges, 'newFenceEdges')
      if (event.newPastures !== undefined) assertFencePastures(event.newPastures, 'newPastures')
      return
    case 'farm.canalsBuilt':
      assertOptionalStringField(event.paymentId, 'paymentId')
      assertStringArray(event.edges, 'edges')
      return
    case 'farm.canalsRerouted':
      assertStringArray(event.removed, 'removed')
      assertStringArray(event.placed, 'placed')
      return
    case 'farm.fruitTreesChanged':
      assertStringField(event.change, 'change')
      assertBoardPositions(event.trees, 'trees', ['row', 'col', 'wood'])
      if (event.levels !== undefined) assertFiniteNumberField(event.levels, 'levels')
      assertOptionalStringField(event.paymentId, 'paymentId')
      return
    case 'farm.fenceConsumed':
      assertFiniteNumberField(event.count, 'count')
      assertStringField(event.reason, 'reason')
      return
    case 'farm.animalMoved':
      assertResourceMap(event.animals, 'animals')
      if (event.newlyPlacedOnFarmyard !== undefined) assertResourceMap(event.newlyPlacedOnFarmyard, 'newlyPlacedOnFarmyard')
      if (event.from !== undefined) assertResourceLocation(event.from, 'from')
      if (event.to !== undefined) assertResourceLocation(event.to, 'to')
      return
    case 'farm.animalDiscarded':
      assertStringField(event.reason, 'reason')
      assertResourceMap(event.animals, 'animals')
      return
    case 'farm.animalBred':
      assertResourceMap(event.animals, 'animals')
      return
    case 'worker.returned':
      if (!Array.isArray(event.workers)) throw new Error('GameEvent workers must be an array')
      event.workers.forEach((entry, index) => {
        const record = assertRecord(entry, `workers[${index}]`)
        assertOnlyKeys(record, ['playerId', 'workerId'], `workers[${index}]`)
        assertStringField(record.playerId, `workers[${index}].playerId`)
        assertStringField(record.workerId, `workers[${index}].workerId`)
      })
      assertStringField(event.to, 'to')
      if (isRecord(event.trigger) && event.trigger.recallFromSpaceId !== undefined) {
        assertStringField(event.trigger.recallFromSpaceId, 'trigger.recallFromSpaceId')
        if (event.to !== 'home' || event.workers.length !== 1) {
          throw new Error('GameEvent trigger.recallFromSpaceId requires one worker returning home')
        }
      }
      return
    case 'worker.placed':
      assertStringField(event.workerId, 'workerId')
      assertStringField(event.spaceId, 'spaceId')
      assertOptionalStringField(event.viaCardId, 'viaCardId')
      return
    case 'worker.useCompleted':
      assertStringField(event.workerId, 'workerId')
      if (!Number.isSafeInteger(event.placementOrdinal) || Number(event.placementOrdinal) < 1) {
        throw new Error('Invalid placementOrdinal')
      }
      return
    case 'actionSpace.useStarted': {
      assertStringField(event.useId, 'useId')
      assertStringField(event.spaceId, 'spaceId')
      if (typeof event.newPlacement !== 'boolean' || typeof event.workPhase !== 'boolean') throw new Error('Invalid space-use qualification')
      assertResourceMap(event.accumulation, 'accumulation')
      assertOptionalStringField(event.ciderWith, 'ciderWith')
      assertOptionalFiniteNumberField(event.ciderDraws, 'ciderDraws')
      if (event.personUse !== undefined) {
        const receipt = assertRecord(event.personUse, 'personUse')
        assertOnlyKeys(receipt, ['workerId', 'placementOrdinal'], 'personUse')
        assertStringField(receipt.workerId, 'personUse.workerId')
        if (!Number.isSafeInteger(receipt.placementOrdinal) || Number(receipt.placementOrdinal) < 1) throw new Error('Invalid person-use receipt')
      }
      return
    }
    case 'anytime.completed':
      assertStringField(event.anytimeActionId, 'anytimeActionId')
      assertStringField(event.activationId, 'activationId')
      assertOptionalStringField(event.parentActivationId, 'parentActivationId')
      parseAnytimeTurnAffiliation(event.turn)
      return
    case 'worker.promoted':
      assertStringField(event.playerId, 'playerId')
      assertStringField(event.workerId, 'workerId')
      assertStringField(event.from, 'from')
      assertStringField(event.to, 'to')
      return
    case 'guest.granted':
      assertStringField(event.playerId, 'playerId')
      assertStringField(event.guestId, 'guestId')
      assertStringField(event.cardId, 'cardId')
      assertFiniteNumberField(event.targetRound, 'targetRound')
      return
    case 'guest.voided':
      assertStringField(event.playerId, 'playerId')
      assertStringField(event.guestId, 'guestId')
      assertStringField(event.cardId, 'cardId')
      return
    case 'action.revealed':
      assertStringField(event.actionId, 'actionId')
      assertFiniteNumberField(event.roundSlot, 'roundSlot')
      return
    case 'action.accumulated':
      assertStringField(event.spaceId, 'spaceId')
      assertResourceMap(event.resources, 'resources')
      if (event.normalResources !== undefined) assertResourceMap(event.normalResources, 'normalResources')
      assertSeasonalAdjustments(event.seasonalAdjustments, 'seasonalAdjustments')
      return
    case 'action.exclusiveUseSet':
      assertStringField(event.actionId, 'actionId')
      assertStringField(event.playerId, 'playerId')
      assertStringField(event.sourceCardId, 'sourceCardId')
      assertFiniteNumberField(event.untilRound, 'untilRound')
      return
    case 'action.exclusiveUseCleared':
      assertStringField(event.actionId, 'actionId')
      assertStringField(event.playerId, 'playerId')
      assertStringField(event.sourceCardId, 'sourceCardId')
      return
    case 'action.detailLogged': {
      assertStringField(event.playerId, 'playerId')
      assertStringField(event.actionId, 'actionId')
      assertActionDetailParts(event.detailParts)
      if (isRecord(event.trigger) && event.trigger.workerMoveToCard !== undefined) {
        const move = assertRecord(event.trigger.workerMoveToCard, 'trigger.workerMoveToCard')
        assertOnlyKeys(move, ['workerId', 'fromSpaceId', 'cardId'], 'trigger.workerMoveToCard')
        for (const key of ['workerId', 'fromSpaceId', 'cardId']) assertStringField(move[key], `trigger.workerMoveToCard.${key}`)
      }
      return
    }
    case 'action.granted':
      assertStringField(event.playerId, 'playerId')
      assertStringField(event.actionId, 'actionId')
      assertStringField(event.cardId, 'cardId')
      return
    case 'turn.skipped':
      assertStringField(event.playerId, 'playerId')
      assertStringField(event.reason, 'reason')
      return
    case 'startPlayer.changed':
      assertStringField(event.playerId, 'playerId')
      return
    case 'card.played':
      assertStringField(event.cardId, 'cardId')
      assertStringField(event.cardType, 'cardType')
      {
        const payment = assertRecord(event.payment, 'payment')
        assertOnlyKeys(payment, ['resources', 'paymentId', 'bonusSources', 'returnedCardId', 'seasonalAdjustments'], 'payment')
        assertPaymentResourceMap(payment.resources, 'payment.resources')
        assertOptionalStringField(payment.paymentId, 'payment.paymentId')
        assertOptionalStringField(payment.returnedCardId, 'payment.returnedCardId')
        if (payment.bonusSources !== undefined) assertStringArray(payment.bonusSources, 'payment.bonusSources')
        assertSeasonalAdjustments(payment.seasonalAdjustments, 'payment.seasonalAdjustments')
      }
      return
    case 'card.triggered':
      assertStringField(event.cardId, 'cardId')
      assertOptionalStringField(event.triggerActionId, 'triggerActionId')
      return
    case 'card.stateChanged':
      assertStringField(event.cardId, 'cardId')
      assertStringField(event.key, 'key')
      assertStringField(event.targetPlayerId, 'targetPlayerId')
      return
    case 'card.infoboxChanged':
      assertStringField(event.cardId, 'cardId')
      assertStringValue(event.text, 'text')
      assertInfoboxParts(event.trigger)
      assertStringField(event.targetPlayerId, 'targetPlayerId')
      return
    case 'card.stackChanged':
      assertStringField(event.cardId, 'cardId')
      assertStringField(event.reason, 'reason')
      assertOptionalStringField(event.targetPlayerId, 'targetPlayerId')
      if (event.resources !== undefined) assertResourceMap(event.resources, 'resources')
      assertOptionalFiniteNumberField(event.delta, 'delta')
      return
    case 'card.resourcePairsStored':
      assertStringField(event.cardId, 'cardId')
      assertStringField(event.targetPlayerId, 'targetPlayerId')
      assertResourceMapArray(event.pairs, 'pairs')
      return
    case 'card.swappedWithBoard':
      assertStringField(event.playerId, 'playerId')
      assertStringField(event.fromPlayerCardId, 'fromPlayerCardId')
      assertStringField(event.toPlayerCardId, 'toPlayerCardId')
      return
    case 'card.returnedToBoard':
    case 'card.pledged':
      assertStringField(event.playerId, 'playerId')
      assertStringField(event.cardId, 'cardId')
      return
    case 'card.destroyed':
      assertOptionalStringField(event.playerId, 'playerId')
      assertStringField(event.cardId, 'cardId')
      assertStringField(event.reason, 'reason')
      return
    case 'card.passed':
      assertStringField(event.fromPlayerId, 'fromPlayerId')
      assertStringField(event.toPlayerId, 'toPlayerId')
      assertStringField(event.cardId, 'cardId')
      if (event.intoPlay !== undefined && event.intoPlay !== true) throw new Error('GameEvent intoPlay must be true when present')
      return
    case 'card.revealed':
      assertStringField(event.playerId, 'playerId')
      assertStringField(event.cardId, 'cardId')
      if (typeof event.kept !== 'boolean') throw new Error('GameEvent kept must be a boolean')
      return
    case 'futureMeeple.queued':
      assertStringField(event.playerId, 'playerId')
      assertStringField(event.cardId, 'cardId')
      if (!Array.isArray(event.entries)) throw new Error('GameEvent entries must be an array')
      event.entries.forEach((entry, index) => {
        const record = assertRecord(entry, `entries[${index}]`)
        assertFiniteNumberField(record.round, `entries[${index}].round`)
        if (record.resources !== undefined) assertFutureMeepleResourceMap(record.resources, `entries[${index}].resources`)
        assertOptionalStringField(record.roomType, `entries[${index}].roomType`)
      })
      assertFutureMeepleSourceSummary(event.sourceSummary)
      return
    case 'futureMeeple.removed':
      assertStringField(event.playerId, 'playerId')
      assertStringField(event.cardId, 'cardId')
      if (event.rounds !== undefined) assertNumberArray(event.rounds, 'rounds')
      return
    case 'futureMeeple.resolved':
      assertStringField(event.playerId, 'playerId')
      assertStringField(event.cardId, 'cardId')
      assertFiniteNumberField(event.round, 'round')
      if (event.resources !== undefined) assertFutureMeepleResourceMap(event.resources, 'resources')
      assertOptionalStringField(event.roomType, 'roomType')
      return
    case 'parent.motherScheduled':
      assertStringField(event.playerId, 'playerId')
      assertStringField(event.cardId, 'cardId')
      assertFiniteNumberField(event.targetRound, 'targetRound')
      assertStringField(event.reward, 'reward')
      return
    case 'round.started':
      assertFiniteNumberField(event.round, 'round')
      return
    case 'harvest.phaseStarted':
      assertStringField(event.harvestPhase, 'harvestPhase')
      return
    case 'harvest.reapSkipped':
    case 'harvest.reapNothing':
      assertStringField(event.playerId, 'playerId')
      return
    case 'harvest.feedConverted':
      assertStringField(event.playerId, 'playerId')
      assertStringField(event.source, 'source')
      assertResourceMap(event.cost, 'cost')
      assertResourceMap(event.food, 'food')
      return
    case 'harvest.heated':
      if (event.seasonalWaiver !== undefined) {
        const waiver = assertRecord(event.seasonalWaiver, 'seasonalWaiver')
        assertOnlyKeys(waiver, ['season', 'normalRequired', 'waived'], 'seasonalWaiver')
        if (typeof waiver.season !== 'string' || !['winter', 'spring', 'summer', 'autumn'].includes(waiver.season)) {
          throw new Error('GameEvent seasonalWaiver.season must be a season')
        }
        if (typeof waiver.normalRequired !== 'number' || !Number.isFinite(waiver.normalRequired) ||
          typeof waiver.waived !== 'number' || !Number.isFinite(waiver.waived) ||
          waiver.waived <= 0 || waiver.normalRequired - waiver.waived !== event.required) {
          throw new Error('GameEvent seasonalWaiver must match the actual heating reduction')
        }
      }
      assertStringField(event.playerId, 'playerId')
      assertFiniteNumberField(event.required, 'required')
      assertFiniteNumberField(event.fuelUsed, 'fuelUsed')
      assertPaymentSources(event.paymentSources)
      assertFiniteNumberField(event.woodToFuel, 'woodToFuel')
      assertStringArray(event.sickWorkerIds, 'sickWorkerIds')
      return
    case 'continuation.restored':
      if (
        event.reason !== 'commandRejected' &&
        event.reason !== 'protectedObservationRejected' &&
        event.reason !== 'scopeRollback'
      ) {
        throw new Error('GameEvent reason must be a known continuation restore reason')
      }
      return
    default:
      assertNoPrivatePayload(event, '$')
  }
}

export const assertKnownGameEventShape = (event: unknown): void => {
  if (typeof event !== 'object' || event === null) {
    throw new Error('GameEvent must be an object')
  }
  const entry = event as { type?: unknown }
  if (typeof entry.type !== 'string') {
    throw new Error('GameEvent type must be a string')
  }
  const eventKeys = eventKeysByType[entry.type]
  if (!eventKeys) {
    throw new Error(`Unknown GameEvent type: ${entry.type}`)
  }
  const allowedKeys = new Set([...baseEventKeys, ...eventKeys])
  Object.keys(event).forEach((key) => {
    if (!allowedKeys.has(key)) {
      throw new Error(`Unknown GameEvent field ${key} for ${entry.type}`)
    }
  })
  assertNoPrivatePayload(event, '$')
  assertKnownEventDetails(entry.type, event as Record<string, unknown>)
}

export const assertGameEventEnvelope = (event: unknown): void => {
  if (typeof event !== 'object' || event === null) {
    throw new Error('GameEvent must be an object')
  }
  const entry = event as {
    schemaVersion?: unknown
    id?: unknown
    occurrenceId?: unknown
    seq?: unknown
    round?: unknown
    phase?: unknown
    type?: unknown
  }
  if (entry.schemaVersion !== 1) {
    throw new Error('GameEvent schemaVersion must be 1')
  }
  if (typeof entry.id !== 'string' || entry.id.length === 0) {
    throw new Error('GameEvent id must be a non-empty string')
  }
  assertOptionalStringField(entry.occurrenceId, 'occurrenceId')
  if (typeof entry.seq !== 'number' || !Number.isSafeInteger(entry.seq) || entry.seq <= 0) {
    throw new Error('GameEvent seq must be a positive safe integer')
  }
  if (typeof entry.round !== 'number' || !Number.isSafeInteger(entry.round) || entry.round <= 0) {
    throw new Error('GameEvent round must be a positive safe integer')
  }
  if (typeof entry.phase !== 'string' || entry.phase.length === 0) {
    throw new Error('GameEvent phase must be a non-empty string')
  }
  if (typeof entry.type !== 'string' || entry.type.length === 0) {
    throw new Error('GameEvent type must be a non-empty string')
  }
}

const assertJsonSafeValue = (value: unknown, path: string): void => {
  if (value === undefined) {
    throw new Error(`GameEvent must be JSON-safe at ${path}`)
  }
  if (value === null) return

  const valueType = typeof value
  if (valueType === 'string' || valueType === 'boolean') return
  if (valueType === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error(`GameEvent must be JSON-safe at ${path}`)
    }
    return
  }

  if (Array.isArray(value)) {
    value.forEach((entry, index) => assertJsonSafeValue(entry, `${path}[${index}]`))
    return
  }

  if (valueType === 'object') {
    if (Object.getPrototypeOf(value) !== Object.prototype) {
      throw new Error(`GameEvent must be JSON-safe at ${path}`)
    }
    Object.entries(value as Record<string, unknown>).forEach(([key, entry]) => {
      assertJsonSafeValue(entry, `${path}.${key}`)
    })
    return
  }

  throw new Error(`GameEvent must be JSON-safe at ${path}`)
}

export const assertJsonSafeEvent = (event: unknown): void => {
  assertJsonSafeValue(event, '$')
}

export const assertEventSizeUnderLimit = (event: unknown, limit: number): void => {
  const serialized = JSON.stringify(event)
  const size = serialized === undefined ? 0 : serialized.length
  if (size > limit) {
    throw new Error(`GameEvent exceeds ${limit} bytes`)
  }
}

export const isPersistedGameEvent = (event: unknown): event is GameEvent => {
  if (typeof event !== 'object' || event === null) return false
  try {
    assertGameEventEnvelope(event)
    assertKnownGameEventShape(event)
    assertPublicGameEvent(event)
    assertJsonSafeEvent(event)
    assertEventSizeUnderLimit(event, 4096)
  } catch {
    return false
  }
  return true
}
