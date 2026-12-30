import type { ActionDefinition, ActionExecutionContext, ActionSpace, GameState, PlayerState, Resource } from '../../contract/types'
import type { GameEvent } from '../../contract/events'
import { COLLECTABLE_RESOURCE_KEYS, type CollectableResource } from '../../contract/resource-keys'
import { addResourcesFromBoard } from '../../session/stats'
import { readCurrentSpaceUse, type SpaceUseHistory } from '../../domain/action-space-use'
import { findActionSpaceById, type ActionSpaceQueryState } from '../../domain/space'

export type CollectStepContext = SpaceUseHistory & {
  state: ActionSpaceQueryState & Partial<Pick<GameState, 'enableIrrigation'>>
  space?: ActionSpace
  actionContext?: Record<string, unknown>
}

export const getCollectSource = ({ state, space, actionContext }: CollectStepContext): ActionSpace | undefined => {
  const id = actionContext?.targetSpaceId
  if (id === undefined) return space
  return typeof id === 'string' ? findActionSpaceById(state, id) : undefined
}

const isCollectableResource = (value: unknown): value is CollectableResource =>
  typeof value === 'string' && COLLECTABLE_RESOURCE_KEYS.includes(value as CollectableResource)

type Collection =
  | { kind: 'whole' }
  | { kind: 'types'; types: CollectableResource[] }
  | { kind: 'exact'; amounts: Partial<Resource> }

const readCollection = (hints: Record<string, unknown> = {}): Collection | undefined => {
  const { resource, amount, resources, resourceTypes } = hints
  if (hints.spaceId !== undefined) return
  if ('resource' in hints || 'amount' in hints) {
    if ('resources' in hints || 'resourceTypes' in hints) return
    if (!isCollectableResource(resource) || typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount <= 0) return
    return { kind: 'exact', amounts: { [resource]: amount } }
  }
  if ('resources' in hints) {
    if ('resourceTypes' in hints || !resources || typeof resources !== 'object' || Array.isArray(resources)) return
    const entries = Object.entries(resources)
    if (!entries.length || !entries.every(([key, n]) => isCollectableResource(key) && Number.isSafeInteger(n) && n > 0)) return
    return { kind: 'exact', amounts: Object.fromEntries(entries) }
  }
  if ('resourceTypes' in hints) {
    if (!Array.isArray(resourceTypes) || !resourceTypes.length || !resourceTypes.every(isCollectableResource)) return
    return { kind: 'types', types: [...new Set(resourceTypes)] }
  }
  return { kind: 'whole' }
}

export const isPartialTake = (hints?: Record<string, unknown>): boolean =>
  readCollection(hints)?.kind !== 'whole'

const availableGoods = (stock: Partial<Resource>, types: readonly CollectableResource[] = COLLECTABLE_RESOURCE_KEYS) => {
  const goods: Partial<Resource> = {}
  for (const key of types) {
    const amount = stock[key] ?? 0
    if (amount > 0) goods[key] = amount
  }
  return goods
}

const isUseOfSpace = (actionContext: Record<string, unknown> | undefined, spaceId: string): boolean => {
  const location = actionContext?.sourceLocation as { kind?: unknown; spaceId?: unknown } | undefined
  return location?.kind === 'actionSpace' && location.spaceId === spaceId
}

const isPrintedGoodsMove = (event: GameEvent): boolean =>
  event.type === 'resource.moved' && event.reason === 'collect' && event.from.kind === 'supply'

const printedGoodsForCider = (context: CollectStepContext, source: ActionSpace, types?: readonly CollectableResource[]): Partial<Resource> => {
  if (context.state.enableIrrigation !== true) return {}
  if (context.actionContext?.targetSpaceId !== undefined && !isUseOfSpace(context.actionContext, source.id)) return {}
  const current = readCurrentSpaceUse(context, source.id)
  if (!current?.use.ciderWith || current.since.some(isPrintedGoodsMove)) return {}
  return availableGoods(source.gainPerRound, types)
}

const addGoods = (left: Partial<Resource>, right: Partial<Resource>): Partial<Resource> => {
  const sum = { ...left }
  for (const key of COLLECTABLE_RESOURCE_KEYS) if (right[key]) sum[key] = (sum[key] ?? 0) + right[key]
  return sum
}

export const resolveCollection = (context: CollectStepContext) => {
  const source = getCollectSource(context)
  if (!source) return { type: 'fail' as const, errorKey: 'log.collectNoSpace' }
  const take = readCollection(context.actionContext)
  if (!take) return { type: 'fail' as const, errorKey: 'log.collectInvalidPartial' }
  const types = take.kind === 'types' ? take.types : undefined
  const taken = take.kind === 'exact' ? take.amounts : availableGoods(source.resources, types)
  const printed = take.kind === 'exact' ? {} : printedGoodsForCider(context, source, types)
  const gained = addGoods(taken, printed)
  if (!Object.keys(gained).length || COLLECTABLE_RESOURCE_KEYS.some(key => (taken[key] ?? 0) > (source.resources[key] ?? 0))) {
    return { type: 'fail' as const, errorKey: 'log.collectNotEnough' }
  }
  return { type: 'ok' as const, source, taken, printed, gained }
}

export const hasCollectableResources = (context: CollectStepContext): boolean => resolveCollection(context).type === 'ok'

const emptiedDuringUse = (context: CollectStepContext): boolean => {
  if (isPartialTake(context.actionContext)) return false
  const source = getCollectSource(context)
  if (!source || !isUseOfSpace(context.actionContext, source.id) || Object.keys(availableGoods(source.resources)).length > 0) return false
  return readCurrentSpaceUse(context, source.id)?.since.some(event => event.type === 'resource.moved'
    && (event.from.kind === 'actionSpace' && event.from.spaceId === source.id || isPrintedGoodsMove(event))) === true
}

export const transferCollection = (player: PlayerState, space: ActionSpace, goods: Partial<Resource>) => {
  for (const key of COLLECTABLE_RESOURCE_KEYS) {
    const amount = goods[key]
    if (amount === undefined) continue
    space.resources[key] -= amount
    player.resources[key] = (player.resources[key] ?? 0) + amount
  }
}

export const collectAccumulatedResources = (player: PlayerState, space: ActionSpace) =>
  transferCollection(player, space, availableGoods(space.resources))

export const collectAction: ActionDefinition = {
  id: 'collect',
  nameKey: 'actions.collect.name',
  descriptionKey: 'actions.collect.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (state, player, context) => {
    const step = { state, player, space: context?.space, actionContext: context?.actionContext,
      completedTransactionEvents: context?.completedTransactionEvents }
    return hasCollectableResources(step) || emptiedDuringUse(step)
  },
  originalActionCondition: (context: ActionExecutionContext & SpaceUseHistory) =>
    hasCollectableResources(context) || emptiedDuringUse(context),
  previewEffect: context => {
    if (context.previewMode === 'base') {
      const source = getCollectSource(context)
      const take = readCollection(context.actionContext)
      if (!source || !take) return
      if (take.kind !== 'exact') return {
        kind: 'collection', spaceId: source.id, spaceNameKey: source.nameKey,
        resourceTypes: take.kind === 'types' ? take.types : Object.keys(availableGoods(source.gainPerRound)) as CollectableResource[],
      }
    }
    const take = resolveCollection(context)
    return take.type === 'ok' ? { kind: 'resourceExchange', resourcesGained: take.gained } : undefined
  },
  execute: context => {
    const take = resolveCollection(context)
    if (take.type === 'fail') return emptiedDuringUse(context) ? { type: 'ok', resourcesGained: {} } : take
    const { player, eventSink } = context
    const { source, taken, printed, gained } = take
    transferCollection(player, source, taken)
    for (const key of COLLECTABLE_RESOURCE_KEYS) {
      if (printed[key]) player.resources[key] = (player.resources[key] ?? 0) + printed[key]
    }
    addResourcesFromBoard(player, gained)
    for (const [resources, from] of [
      [taken, { kind: 'actionSpace', spaceId: source.id }],
      [printed, { kind: 'supply' }],
    ] as const) {
      if (Object.keys(resources).length) eventSink?.emit<'resource.moved'>({
        type: 'resource.moved', resources, from, to: { kind: 'player', playerId: player.id }, reason: 'collect',
        ...(from.kind === 'supply' ? { sourceActionId: source.id } : {}),
      })
    }
    return { type: 'ok', resourcesGained: gained }
  },
}
