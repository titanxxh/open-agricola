import type { ActionDefinition, ActionSpace, PlayerState, Resource } from '../../contract/types'
import { COLLECTABLE_RESOURCE_KEYS, type CollectableResource } from '../../contract/resource-keys'
import { trackWorkPhaseBuildingResources } from '../../session/work-phase-resources'
import { addResourcesFromBoard } from '../../session/stats'
import { findActionSpaceById, type ActionSpaceQueryState } from '../../domain/space'

export type CollectStepContext = {
  state: ActionSpaceQueryState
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

export const resolveCollection = (context: CollectStepContext) => {
  const source = getCollectSource(context)
  if (!source) return { type: 'fail' as const, errorKey: 'log.collectNoSpace' }
  const take = readCollection(context.actionContext)
  if (!take) return { type: 'fail' as const, errorKey: 'log.collectInvalidPartial' }
  const gained = take.kind === 'exact' ? take.amounts : availableGoods(source.resources, take.kind === 'types' ? take.types : undefined)
  if (!Object.keys(gained).length || COLLECTABLE_RESOURCE_KEYS.some(key => (gained[key] ?? 0) > (source.resources[key] ?? 0))) {
    return { type: 'fail' as const, errorKey: 'log.collectNotEnough' }
  }
  return { type: 'ok' as const, source, gained }
}

export const hasCollectableResources = (context: CollectStepContext): boolean => resolveCollection(context).type === 'ok'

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
  canBeExecutedByPlayer: (state, _player, context) => hasCollectableResources({
    state, space: context?.space, actionContext: context?.actionContext,
  }),
  originalActionCondition: hasCollectableResources,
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
    if (take.type === 'fail') return take
    const { state, player, eventSink } = context
    const { source, gained } = take
    transferCollection(player, source, gained)
    trackWorkPhaseBuildingResources(state, player.id, gained)
    addResourcesFromBoard(player, gained)
    eventSink?.emit<'resource.moved'>({
      type: 'resource.moved',
      resources: gained,
      from: { kind: 'actionSpace', spaceId: source.id },
      to: { kind: 'player', playerId: player.id },
      reason: 'collect',
    })
    return { type: 'ok', resourcesGained: gained }
  },
}
