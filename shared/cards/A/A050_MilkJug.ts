import { defineMinorCard } from '../card-source'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'A050_MilkJug'
const listener: CardListenerRegistration = {
  id: 'A50-milk-jug-any-cattle-market',
  cardIds: [CARD_ID],
  actionSpaces: 'all',
  phases: ['before'],
  scope: 'any',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.space?.id !== 'cattle-market') return
    return {
      flow: {
        type: 'seq',
        targetPlayerId: context.ownerPlayer?.id ?? context.player.id,
        children: [
          gainLeaf(CARD_ID, { food: 3 }),
          {
            type: 'leaf',
            actionId: 'gain',
            params: { recipientMode: 'others', food: 1 },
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

export const A050_MilkJug = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Milk Jug",
    deck: "A",
    number: 50,
    category: "FOOD_PROVIDER",
    desc: [
        "Each time any player (including you) uses the __Cattle Market__ accumulation space, you get 3 <FOOD>, and each other player gets 1 <FOOD>.",
      ],
    cost: { clay: 1 },
  },
  impl: cardImpl,
})

export const A050_MilkJug_impl = A050_MilkJug.impl
