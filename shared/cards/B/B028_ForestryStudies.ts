import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import type { CardImpl } from '../registry'
import { canStartAfterFee } from '../helpers/granted-action'
import { returnToSpaceLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'B028_ForestryStudies'
const listener: CardListenerRegistration = {
  id: 'B28-forestry-studies-after-place-farmer',
  cardIds: [CARD_ID],
  phases: ['after'],
  actionSpaces: 'all',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.space?.id !== 'forest') return
    if (!canStartAfterFee({ cardId: CARD_ID, fee: { wood: 2 }, actionId: 'occupation', params: { exactCost: {} } }, context.state, context.player, context.actionHooks)) return
    return {
      flow: {
        type: 'seq',
        optional: true,
        children: [
          returnToSpaceLeaf({ cardId: CARD_ID, targetSpaceId: context.space.id, cost: { wood: 2 } }),
          {
            type: 'leaf',
            actionId: 'occupation',
            sourceCard: CARD_ID,
            params: { exactCost: {} },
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

export const B028_ForestryStudies = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Forestry Studies',
    deck: 'B',
    number: 28,
    category: 'ACTIONS_BOOSTER',
    desc: ['Each time after you use the __Forest__ accumulation space, you can return 2 <WOOD> to that space to play 1 occupation without paying an occupation costs.'],
    cost: { food: 2 },
  },
  impl: cardImpl,
})

export const B028_ForestryStudies_impl = B028_ForestryStudies.impl
