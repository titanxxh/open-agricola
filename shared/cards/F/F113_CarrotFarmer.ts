import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { getStoredResource } from '../helpers/card-storage'
import { payLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'F113_CarrotFarmer'
const listener: CardListenerRegistration = {
  id: 'F113-carrot-farmer-before-farmland',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: ['farmland'],
  handler: ({ player }) => {
    if (player.resources.food < 1 || getStoredResource(player, CARD_ID, 'vegetable') === 0) return
    return {
      flow: {
        type: 'seq',
        optional: true,
        children: [
          payLeaf({ cardId: CARD_ID, cost: { food: 1 } }),
          { type: 'leaf', actionId: 'take-from-card', sourceCard: CARD_ID, params: { vegetable: 1 } },
        ],
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  effect: {
    id: CARD_ID,
    onBuy: () => ({ type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, params: { vegetable: 3 } }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F113_CarrotFarmer = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Carrot Farmer",
    deck: "F",
    number: 113,
    category: "CROP_PROVIDER",
    desc: ["Place 3 <VEGETABLE> on this card. Each time you use the __Farmland__ action space, you can buy one of these <VEGETABLE> for 1 <FOOD>."],
    cost: {},
    players: "1+",
  },
  presentation: { counters: ['vegetable'] },
  impl: cardImpl,
})

export const F113_CarrotFarmer_impl = F113_CarrotFarmer.impl
