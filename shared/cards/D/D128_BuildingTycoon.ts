import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { getRoomsBuiltThisAction } from '../helpers/construction-events'
import { canStartAfterFee } from '../helpers/granted-action'
import type { CardImpl } from '../registry'

const CARD_ID = 'D128_BuildingTycoon'
const CONSTRUCT_CONTEXT = { maxRooms: 1, trueAction: false }

const listener: CardListenerRegistration = {
  id: 'D128-building-tycoon-opponent-construct',
  cardIds: [CARD_ID],
  actions: ['construct'],
  phases: ['after' as ActionHookPhase],
  scope: 'opponent',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const triggerPlayer = context.triggerPlayer ?? context.player
    const roomsBuilt = getRoomsBuiltThisAction(context)
    if (roomsBuilt <= 0) return
    const owner = context.ownerPlayer ?? context.player
    if (!canStartAfterFee({ cardId: CARD_ID, fee: { food: 1 }, actionId: 'construct', actionContext: CONSTRUCT_CONTEXT }, context.state, owner, context.actionHooks)) return
    const triggerPlayerId = triggerPlayer.id
    return {
      flow: {
        type: 'seq',
        optional: true,
        children: [
          {
            type: 'leaf',
            actionId: 'pay',
            params: { food: 1 },
            sourceCard: CARD_ID,
          },
          {
            type: 'leaf',
            actionId: 'gain',
            params: { food: 1, recipientPlayerId: triggerPlayerId },
            sourceCard: CARD_ID,
          },
          {
            type: 'leaf',
            actionId: 'construct',
            sourceCard: CARD_ID,
            actionContext: { ...CONSTRUCT_CONTEXT },
          },
        ],
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const D128_BuildingTycoon = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Building Tycoon',
    deck: 'D',
    number: 128,
    category: 'FARM_PLANNER',
    desc: [
        'Each time after another player builds 1 or more rooms, you can give them 1 <FOOD> to build exactly 1 room yourself. (You must pay the building cost of the room.)',
      ],
    cost: {},
    players: '3+',
  },
  impl: cardImpl,
})

export const D128_BuildingTycoon_impl = D128_BuildingTycoon.impl
