import type { CollectableResource } from '../../contract/resource-keys'
import type { CardListenerRegistration } from '../card-listeners'
import { isAccumulationSpace } from './action-space-categories'

export const nextUserCollects = (cardId: string, resource: CollectableResource): CardListenerRegistration => ({
  id: cardId + '-next-user-collects',
  cardIds: [cardId],
  actionSpaces: 'all',
  phases: ['before'],
  beforeAdmission: 'afterCollect',
  scope: 'any',
  mandatory: true,
  handler: ({ player, triggerPlayer, space }) => {
    if (isAccumulationSpace(space) || !(space.resources[resource] > 0)) return
    return {
      sourceCard: cardId,
      flow: {
        type: 'leaf', actionId: 'collect', sourceCard: cardId, targetPlayerId: (triggerPlayer ?? player).id,
        actionContext: { targetSpaceId: space.id, resourceTypes: [resource] },
      },
    }
  },
})
