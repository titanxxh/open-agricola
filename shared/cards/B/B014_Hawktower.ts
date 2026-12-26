import { defineMinorCard } from '../card-source'
import { queueFutureMeeplesFlow } from '../../actions/effects/internal/future-meeples'
import { createEventQuery } from '../../events/query'
import type { CardImpl } from '../registry'

const CARD_ID = 'B014_Hawktower'

const cardImpl = {
  listeners: [{
    id: 'B14-hawktower-after-receive',
    cardIds: [CARD_ID],
    phases: ['after'],
    actions: ['receive'],
    handler: ({ player, actionEvents }) => {
      const received = createEventQuery(actionEvents ?? []).has('futureMeeple.resolved', event =>
        event.cardId === CARD_ID && event.playerId === player.id && event.roomType !== undefined)
      if (!received || player.houseType !== 'stone') return
      return {
        sourceCard: CARD_ID,
        flow: {
          type: 'leaf', actionId: 'construct', sourceCard: CARD_ID, optional: true,
          actionContext: { maxRooms: 1, exactCost: {}, allowedRoomTypes: ['stone'], trueAction: false },
        },
      }
    },
  }],
  prerequisiteCheck: (_player, state) => {
    if (!state) return true
    return state.round <= 7
  },
  effect: {
  id: CARD_ID,
  onBuy: (state, player) => {
    return queueFutureMeeplesFlow(state, {
      cardId: CARD_ID,
      playerId: player.id,
      entries: [{ round: 12, roomType: 'stone' }],
    })
  },
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const B014_Hawktower = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Hawktower',
    deck: 'B',
    number: 14,
    category: 'FARM_PLANNER',
    desc: ['Place a <STONE> room on round space 12. If you live in a stone house at the start of the round, you can build the <STONE> room at no cost. Otherwise, discard the <STONE> room.'],
    cost: { clay: 2 },
    prerequisite: 'Play in Round 7 or Before',
  },
  impl: cardImpl,
})

export const B014_Hawktower_impl = B014_Hawktower.impl
