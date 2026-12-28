import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { payLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'
import { canStartAfterFee } from '../helpers/granted-action'

const CARD_ID = 'C149_ResourceRecycler'
const ROOM_CONTEXT = { maxRooms: 1, exactCost: {}, trueAction: false }
const listener: CardListenerRegistration = {
  id: 'C149-resource-recycler-opponent-renovate-stone',
  cardIds: [CARD_ID],
  actions: ['renovate-house'],
  phases: ['after' as ActionHookPhase],
  scope: 'opponent',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const triggerPlayer = context.triggerPlayer ?? context.player
    if (triggerPlayer.houseType !== 'stone') return
    const owner = context.ownerPlayer
    if (!owner || owner.houseType !== 'clay') return
    if (!canStartAfterFee({ cardId: CARD_ID, fee: { food: 2 }, actionId: 'construct', actionContext: ROOM_CONTEXT }, context.state, owner, context.actionHooks)) return
    return {
      flow: {
        type: 'seq',
        optional: true,
        children: [
          payLeaf({ cardId: CARD_ID, cost: { food: 2 } }),
          {
            type: 'leaf',
            actionId: 'construct',
            sourceCard: CARD_ID,
            actionContext: ROOM_CONTEXT,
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

export const C149_ResourceRecycler = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Resource Recycler',
    deck: 'C',
    number: 149,
    category: 'FARM_PLANNER',
    desc: [
        'Each time another player renovates to <STONE>, if you live in a clay house, you can pay 2 <FOOD> to build a <CLAY> room at no additional cost.',
      ],
    cost: {},
    players: '4+',
    evenMoreSet: true,
  },
  impl: cardImpl,
})

export const C149_ResourceRecycler_impl = C149_ResourceRecycler.impl
