import { canPlaceWorkerOnSpace } from '../../actions/helpers/placement-availability'
import type { PersonUseReceipt } from '../../contract/person-use'
import type { ActionExecutionContext, ActionFlow } from '../../contract/types'
import { findActionSpaceById, findActionSpaceByWorker, isSpaceOccupied } from '../../domain/space'

export type LinkedSpaceUse = {
  sourceCard: string
  targetSpaceId: string
  personUse: PersonUseReceipt
}

export const linkedUseActionContext = ({ sourceCard, targetSpaceId, personUse }: LinkedSpaceUse) => ({
  sourceCard, targetSpaceId, placedWorkerId: personUse.workerId,
})

export const canUseLinkedSpace = (
  { state, player, actionHooks }: Pick<ActionExecutionContext, 'state' | 'player' | 'actionHooks'>,
  use: LinkedSpaceUse,
): boolean => {
  const target = findActionSpaceById(state, use.targetSpaceId)
  if (!target || isSpaceOccupied(target) || !findActionSpaceByWorker(state, player.id, use.personUse.workerId)) return false
  return canPlaceWorkerOnSpace(state, player, target, {
    sourceCard: use.sourceCard, actionHooks, ignoreWorkerAvailability: true,
    actionContext: linkedUseActionContext(use), actionSpaceUse: { newPlacement: false, personUse: use.personUse },
  })
}

export const createLinkedSpaceUseLeaf = ({ sourceCard, targetSpaceId, personUse }: LinkedSpaceUse): ActionFlow => ({
  type: 'leaf', actionId: 'use-linked-space', sourceCard, params: { targetSpaceId, ...personUse },
})
