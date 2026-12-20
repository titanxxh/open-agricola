import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { getActionRoomConstructions } from '../helpers/construction-events'
import { createEventQuery } from '../../events/query'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'A110_Roughcaster'
const constructListener: CardListenerRegistration = {
  id: 'A110-roughcaster-after-construct',
  cardIds: [CARD_ID],
  phases: ['after' as ActionHookPhase],
  actions: ['construct'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (!getActionRoomConstructions(context).some(operation => operation.roomType === 'clay' && operation.positions.length > 0)) return
    return { flow: gainLeaf(CARD_ID, { food: 3 }), sourceCard: CARD_ID }
  },
}

const renovateListener: CardListenerRegistration = {
  id: 'A110-roughcaster-after-renovate',
  cardIds: [CARD_ID],
  phases: ['after' as ActionHookPhase],
  actions: ['renovate-house'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (!createEventQuery(context.actionEvents ?? context.transactionEvents).has('farm.renovated', (event) =>
      event.playerId === context.player.id && event.from === 'clay' && event.to === 'stone',
    )) return
    return { flow: gainLeaf(CARD_ID, { food: 3 }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [constructListener, renovateListener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const A110_Roughcaster = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Roughcaster",
    deck: "A",
    number: 110,
    category: "FOOD_PROVIDER",
    desc: ["Each time you build at least 1 <CLAY> room or renovate your house from <CLAY> to <STONE>, you also get 3 <FOOD>."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const A110_Roughcaster_impl = A110_Roughcaster.impl
