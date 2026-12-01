import type { ActionDefinition, ActionFlow } from '../../../contract/types'
import { recordActionSpaceUse } from '../../../domain/action-space-use'
import { addLinkedSpaceBlocks, addSyntheticLinkedOccupancyRef, findActionSpaceById } from '../../../domain/space'
import { collectBeforeActionSpaceUseFlows } from '../../../cards/card-listeners'
import { canUseLinkedSpace, linkedUseActionContext, type LinkedSpaceUse } from '../../../cards/helpers/linked-space-use'

const readUse = (sourceCard?: string, params?: Record<string, unknown>): LinkedSpaceUse | undefined => {
  const { targetSpaceId, workerId, placementOrdinal } = params ?? {}
  if (!sourceCard || typeof targetSpaceId !== 'string' || typeof workerId !== 'string'
    || typeof placementOrdinal !== 'number' || !Number.isSafeInteger(placementOrdinal) || placementOrdinal < 1) return
  return { sourceCard, targetSpaceId, personUse: { workerId, placementOrdinal } }
}

export const useLinkedSpaceAction: ActionDefinition = {
  id: 'use-linked-space',
  nameKey: 'actions.special-effect.name',
  descriptionKey: 'actions.special-effect.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (state, player, context) => {
    const use = readUse(context?.sourceCard, context?.params)
    return !!use && canUseLinkedSpace({ state, player, actionHooks: context?.actionHooks }, use)
  },
  previewEffect: ({ state, params }) => {
    const space = typeof params?.targetSpaceId === 'string' && findActionSpaceById(state, params.targetSpaceId)
    return space ? { kind: 'actionSpace', spaceId: space.id, nameKey: space.nameKey } : undefined
  },
  execute: context => {
    const { state, player, sourceCard, params, actionHooks } = context
    const use = readUse(sourceCard, params)
    if (!use || !canUseLinkedSpace(context, use)) return { type: 'fail', errorKey: 'log.placeFarmerFail' }
    const space = findActionSpaceById(state, use.targetSpaceId)!
    const actionContext = linkedUseActionContext(use)
    addSyntheticLinkedOccupancyRef(space, player.id, use.personUse.workerId, use.sourceCard)
    addLinkedSpaceBlocks(state, space, player.id, use.personUse.workerId)
    const spaceUse = recordActionSpaceUse({ ...context, space }, { newPlacement: false, personUse: use.personUse })
    const before = collectBeforeActionSpaceUseFlows(actionHooks, state, player, space, spaceUse, actionContext)
    const body: ActionFlow = { type: 'leaf', actionId: space.id, spaceUse, actionContext, sourceCard, expandFlow: true }
    return { type: 'flow', flow: { type: 'seq', children: [...before, body] } }
  },
}
