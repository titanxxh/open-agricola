import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { getStoredResource } from '../helpers/card-storage'
import type { CardImpl } from '../registry'

const CARD_ID = 'F058_Chocolate'
const costListener: CardListenerRegistration = {
  id: 'F058-chocolate-occupation-cost',
  cardIds: [CARD_ID],
  phases: ['computeCosts'],
  actions: ['occupation'],
  handler: ({ player }) => {
    const available = getStoredResource(player, CARD_ID, 'food')
    if (available === 0) return
    return {
      paymentResourceProviders: [{
        key: `${CARD_ID}:food`,
        sourceCard: CARD_ID,
        available,
        covers: [{ resource: 'food', costAmount: 1, paymentAmount: 1 }],
        consume: { type: 'cardCounter', playerId: player.id, cardId: CARD_ID, resource: 'food' },
      }],
    }
  },
}

const cardImpl = {
  listeners: [costListener],
  effect: {
    id: CARD_ID,
    onBuy: () => ({ type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, params: { food: 4 } }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F058_Chocolate = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Chocolate",
    deck: "F",
    number: 58,
    category: "FOOD_PROVIDER",
    desc: ["Place 4 <FOOD> from the general supply on this card. This <FOOD> can be used only to pay Occupation costs."],
    cost: {},
    prerequisite: "1 Major Improvement",
  },
  presentation: { counters: ['food'] },
  impl: cardImpl,
})

export const F058_Chocolate_impl = F058_Chocolate.impl
