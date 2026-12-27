import type { CardListenerRegistration } from '../card-listeners'
import { createEventQuery } from '../../events/query'

export const scheduledStoneRoomListener = (cardId: string, id = `${cardId}-room`): CardListenerRegistration => ({
  id, cardIds: [cardId], actions: ['receive'], phases: ['after'],
  handler: ({ player, actionEvents }) => {
    const received = createEventQuery(actionEvents ?? []).has('futureMeeple.resolved', event =>
      event.cardId === cardId && event.playerId === player.id && event.roomType === 'stone')
    if (!received || player.houseType !== 'stone') return
    return {
      sourceCard: cardId,
      flow: {
        type: 'leaf', actionId: 'construct', sourceCard: cardId, optional: true,
        actionContext: { maxRooms: 1, exactCost: {}, allowedRoomTypes: ['stone'], trueAction: false },
      },
    }
  },
})
