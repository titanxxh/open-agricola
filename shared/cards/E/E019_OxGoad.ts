import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import { payLeaf } from '../helpers/pay-gain-node'
import { canStartAfterFee } from '../helpers/granted-action'
import type { CardImpl } from '../registry'

const CARD_ID = 'E019_OxGoad'
const listener: CardListenerRegistration = {
  id: 'E19-ox-goad-after-place-farmer',
  cardIds: [CARD_ID],
  phases: ['after'],
  actionSpaces: 'all',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.space?.id !== 'cattle-market') return
    if (!canStartAfterFee({ cardId: CARD_ID, fee: { food: 2 }, actionId: 'plow' }, context.state, context.player, context.actionHooks)) return
    return {
      flow: {
        type: 'seq',
        optional: true,
        children: [
          payLeaf({ cardId: CARD_ID, cost: { food: 2 } }),
          { type: 'leaf', actionId: 'plow', sourceCard: CARD_ID },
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

export const E019_OxGoad = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Ox Goad',
    deck: 'E',
    number: 19,
    category: 'FARM_PLANNER',
    desc: ['Each time after you use the __Cattle Market__ accumulation space, you can pay 2 <FOOD> to plow 1 <FIELD>.'],
    cost: { wood: 1 },
    vp: 1,
    prerequisite: '3 Occupations',
    occupationPrerequisites: { min: 3 },
  },
  impl: cardImpl,
})

export const E019_OxGoad_impl = E019_OxGoad.impl
