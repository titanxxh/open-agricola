import type { ActionDefinition, ActionExecutionContext, ActionSpace, PlayerState, Resource } from '../../contract/types'
import { COLLECTABLE_RESOURCE_KEYS, type CollectableResource } from '../../contract/resource-keys'
import type { EventSink } from '../../contract/events'
import { trackWorkPhaseBuildingResources } from '../../session/work-phase-resources'
import { addResourcesFromBoard } from '../../session/stats'
import { findActionSpaceById } from '../../domain/space'

const isCollectableResource = (value: unknown): value is CollectableResource =>
  typeof value === 'string' && COLLECTABLE_RESOURCE_KEYS.includes(value as CollectableResource)

const readResourceTypes = (value: unknown): CollectableResource[] | null => {
  if (!Array.isArray(value) || value.length === 0 || !value.every(isCollectableResource)) return null
  return [...new Set(value)]
}

const readExactAmounts = (hints: Record<string, unknown>): Partial<Resource> | null => {
  const { resource, amount, resources } = hints
  if (resources === undefined) {
    return isCollectableResource(resource) && typeof amount === 'number' && Number.isFinite(amount) && amount > 0
      ? { [resource]: amount } : null
  }
  if (typeof hints.spaceId !== 'string' || !hints.spaceId) return null
  if (resource !== undefined || amount !== undefined || hints.resourceTypes !== undefined) return null
  if (!resources || typeof resources !== 'object' || Array.isArray(resources)) return null
  const entries = Object.entries(resources)
  if (!entries.length || !entries.every(([key, n]) => isCollectableResource(key) && Number.isSafeInteger(n) && n > 0)) return null
  return Object.fromEntries(entries)
}

const hasExactAmounts = (space: ActionSpace, amounts: Partial<Resource>): boolean =>
  COLLECTABLE_RESOURCE_KEYS.every(key => amounts[key] === undefined || (space.resources[key] ?? 0) >= amounts[key])

const positiveResources = (resources: Partial<Resource>): Partial<Resource> => {
  const out: Partial<Resource> = {}
  Object.entries(resources).forEach(([key, value]) => {
    if (typeof value !== 'number' || value <= 0) return
    out[key as keyof Resource] = value
  })
  return out
}

const emitCollectedResources = (
  eventSink: EventSink | undefined,
  playerId: string,
  spaceId: string,
  resources: Partial<Resource>,
) => {
  if (Object.keys(resources).length === 0) return
  eventSink?.emit<'resource.moved'>({
    type: 'resource.moved',
    resources,
    from: { kind: 'actionSpace', spaceId },
    to: { kind: 'player', playerId },
    reason: 'collect',
  })
}

export const collectAccumulatedResources = (
  player: PlayerState,
  space: ActionSpace,
) => {
  Object.keys(space.resources).forEach((key) => {
    const resourceKey = key as keyof Resource
    const amount = space.resources[resourceKey] ?? 0
    if (amount > 0) {
      player.resources[resourceKey] = (player.resources[resourceKey] ?? 0) + amount
      space.resources[resourceKey] = 0
    }
  })
}

const collectionTarget = ({ state, space, actionContext }: Pick<ActionExecutionContext, 'state' | 'space' | 'actionContext'>): ActionSpace | undefined => {
  const hint = actionContext?.spaceId
  return typeof hint === 'string' ? hint === space.id ? space : findActionSpaceById(state, hint) : space
}

export const hasCollectableResources = (context: ActionExecutionContext): boolean => {
  const target = collectionTarget(context)
  if (!target) return false
  const { actionContext } = context
  if (actionContext?.resourceTypes !== undefined && actionContext.resources === undefined) {
    const types = readResourceTypes(actionContext.resourceTypes)
    return types !== null && types.some(resource => (target.resources[resource] ?? 0) > 0)
  }
  if (actionContext?.spaceId || actionContext?.resources !== undefined) {
    const amounts = readExactAmounts(actionContext)
    return amounts !== null && hasExactAmounts(target, amounts)
  }
  return COLLECTABLE_RESOURCE_KEYS.some(resource => (target.resources[resource] ?? 0) > 0)
}

export const transferPartialCollection = (
  targetSpace: ActionSpace,
  player: PlayerState,
  actionContext: Record<string, unknown>,
) => {
  let gained: Partial<Resource>
  if (actionContext.resourceTypes !== undefined && actionContext.resources === undefined) {
    const types = readResourceTypes(actionContext.resourceTypes)
    if (!types) return { type: 'fail' as const, errorKey: 'log.collectInvalidPartial' }
    gained = positiveResources(Object.fromEntries(types.map(key => [key, targetSpace.resources[key]])))
  } else {
    const amounts = readExactAmounts(actionContext)
    if (!amounts) return { type: 'fail' as const, errorKey: 'log.collectInvalidPartial' }
    if (!hasExactAmounts(targetSpace, amounts)) return { type: 'fail' as const, errorKey: 'log.collectNotEnough' }
    gained = amounts
  }
  for (const key of COLLECTABLE_RESOURCE_KEYS) {
    const count = gained[key]
    if (count === undefined) continue
    targetSpace.resources[key] -= count
    player.resources[key] = (player.resources[key] ?? 0) + count
  }
  return { type: 'ok' as const, gained }
}

export const collectAction: ActionDefinition = {
  id: 'collect',
  nameKey: 'actions.collect.name',
  descriptionKey: 'actions.collect.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (state, player, context) => !!context?.space && hasCollectableResources({
    actionHooks: context.actionHooks, state, player, space: context.space, actionContext: context.actionContext,
  }),
  originalActionCondition: hasCollectableResources,
  previewEffect: context => {
    const target = collectionTarget(context)
    if (!target) return undefined
    const { actionContext, previewMode } = context
    const types = actionContext?.resourceTypes !== undefined ? readResourceTypes(actionContext.resourceTypes) : null
    if (actionContext?.resources !== undefined || (actionContext?.spaceId && !types)) {
      const amounts = readExactAmounts(actionContext)
      return amounts ? { kind: 'resourceExchange', resourcesGained: amounts } : undefined
    }
    if (previewMode === 'base') return { kind: 'collection', spaceId: target.id, spaceNameKey: target.nameKey, resourceTypes: types ?? Object.keys(positiveResources(target.gainPerRound)) as (keyof Resource)[] }
    const resources = types ? Object.fromEntries(types.map(resourceType => [resourceType, target.resources[resourceType] ?? 0])) : target.resources
    return { kind: 'resourceExchange', resourcesGained: positiveResources(resources) }
  },
  execute: ({ state, player, space, actionContext, eventSink }) => {
    const targetSpace = collectionTarget({ state, space, actionContext })
    if (!targetSpace) return { type: 'fail', errorKey: 'log.collectNoSpace' }

    let gained: Partial<Resource>
    if (actionContext?.spaceId || actionContext?.resources !== undefined) {
      const transfer = transferPartialCollection(targetSpace, player, actionContext)
      if (transfer.type === 'fail') return transfer
      gained = transfer.gained
    } else {
      gained = positiveResources(Object.fromEntries(COLLECTABLE_RESOURCE_KEYS.map(key => [key, targetSpace.resources[key]])))
      collectAccumulatedResources(player, targetSpace)
    }
    trackWorkPhaseBuildingResources(state, player.id, gained)
    addResourcesFromBoard(player, gained)
    emitCollectedResources(eventSink, player.id, targetSpace.id, gained)
    return { type: 'ok', resourcesGained: gained }
  },
}
