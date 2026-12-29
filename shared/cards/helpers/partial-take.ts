import type { ActionFlow, Resource, ResourceKey } from '../../contract/types'
import type { ResourceLocation } from '../../contract/events'
import type { CollectableResource } from '../../contract/resource-keys'
import { isPartialTake, resolveCollection, type CollectStepContext } from '../../actions/effects/collect'

export { getCollectSource } from '../../actions/effects/collect'
export { isPartialTake }

type Leaf = Extract<ActionFlow, { type: 'leaf' }>

type PartialTakeFromSpaceOptions = {
  sourceCard: string
  targetSpaceId: string
  spaceName?: string
  includeEffectPreview?: boolean
} & (
  | { resource: ResourceKey; amount?: number; resources?: never }
  | { resources: Partial<Pick<Resource, CollectableResource>>; resource?: never; amount?: never }
)

export const createPartialTakeFromSpaceLeaf = ({
  sourceCard,
  targetSpaceId,
  spaceName,
  resource,
  amount = 1,
  resources,
  includeEffectPreview,
}: PartialTakeFromSpaceOptions): Leaf => {
  const leaf: Leaf = {
    type: 'leaf',
    actionId: 'collect',
    sourceCard,
    actionContext: {
      targetSpaceId,
      ...(resource === undefined ? { resources } : { resource, amount }),
    },
    choiceLabelKey: spaceName ?? 'actions.collect.name',
  }
  if (resource !== undefined) {
    leaf.choiceLabelKey = 'ui.interactionTakeFromSpace'
    leaf.choiceLabelParams = { resource, spaceId: targetSpaceId, spaceName: spaceName ?? targetSpaceId }
  }
  if (includeEffectPreview) {
    leaf.effectPreview = {
      kind: 'resourceExchange',
      resourcesGained: resource === undefined ? resources : { [resource]: amount },
    }
  }
  return leaf
}

export const createRepeatedCollectionLeaf = (sourceCard: string, targetSpaceId: string, resources: Partial<Resource>): Leaf => ({
  type: 'leaf', actionId: 'collect', sourceCard,
  actionContext: {
    targetSpaceId, resources,
    sourceLocation: { kind: 'actionSpace', spaceId: targetSpaceId },
    repeatedCollection: true,
    checkedReplaceAction: true,
  },
})

export const collectTakeAmount = (context: CollectStepContext, resource: ResourceKey): number => {
  const take = resolveCollection(context)
  return take.type === 'ok' ? take.gained[resource] ?? 0 : 0
}

export const isSpaceUseCollection = (
  actionContext?: Record<string, unknown>, includePartial = false,
): boolean => {
  const partial = isPartialTake(actionContext)
  if (partial && !includePartial && actionContext?.repeatedCollection !== true) return false
  if (actionContext?.targetSpaceId === undefined) return !partial
  const source = actionContext.sourceLocation as ResourceLocation | undefined
  return source?.kind === 'actionSpace' && source.spaceId === actionContext.targetSpaceId
}
