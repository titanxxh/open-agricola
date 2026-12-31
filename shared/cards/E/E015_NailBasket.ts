import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import { canStartAfterFee } from '../helpers/granted-action'
import type { CardImpl } from '../registry'
import { returnToSpaceLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'E015_NailBasket'
const listener: CardListenerRegistration = {
  id: 'E15-nail-basket-after-collect',
  cardIds: [CARD_ID],
  phases: ['after'],
  actionSpaces: 'all',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const gainPerRound = context.space?.gainPerRound ?? {}
    if ((gainPerRound.wood ?? 0) <= 0) return
    if (!canStartAfterFee({ cardId: CARD_ID, fee: { stone: 1 }, actionId: 'fence' }, context.state, context.player, context.actionHooks)) return
    return {
      flow: {
        type: 'seq',
        optional: true,
        children: [
          returnToSpaceLeaf({ cardId: CARD_ID, targetSpaceId: context.space.id, cost: { stone: 1 } }),
          {
            type: 'leaf',
            actionId: 'fence',
            sourceCard: CARD_ID,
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

export const E015_NailBasket = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Nail Basket',
    deck: 'E',
    number: 15,
    category: 'FARM_PLANNER',
    desc: [
        'Each time after you use a <WOOD> accumulation space, you can place 1 <STONE> from your supply on that space (for the next visitor) to take a __Build Fences__ action.',
      ],
    cost: { reed: 1 },
    vp: 1,
  },
  impl: cardImpl,
})

export const E015_NailBasket_impl = E015_NailBasket.impl
