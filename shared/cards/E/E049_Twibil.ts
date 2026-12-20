import { defineMinorCard } from '../card-source'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { gainLeaf } from '../helpers/pay-gain-node'
import { getActionRoomConstructions } from '../helpers/construction-events'
import type { CardImpl } from '../registry'

const CARD_ID = 'E049_Twibil'

const listener: CardListenerRegistration = {
  id: 'E49-twibil-any-construct-wood-room',
  cardIds: [CARD_ID],
  actions: ['construct'],
  phases: ['after' as ActionHookPhase],
  scope: 'any',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (!getActionRoomConstructions(context).some(operation => operation.roomType === 'wood' && operation.positions.length > 0)) return
    return { flow: gainLeaf(CARD_ID, { food: 1 }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const E049_Twibil = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Twibil',
    deck: 'E',
    number: 49,
    category: 'FOOD_PROVIDER',
    desc: [
        'Each time after any player (including you) builds at least 1 <WOOD> room, you get 1 <FOOD>.',
      ],
    cost: { stone: 1 },
    vp: 1,
  },
  impl: cardImpl,
})

export const E049_Twibil_impl = E049_Twibil.impl
