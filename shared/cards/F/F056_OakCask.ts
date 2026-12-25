import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { getStoredResource } from '../helpers/card-storage'
import type { CardImpl } from '../registry'

const CARD_ID = 'F056_OakCask'
const listener: CardListenerRegistration = {
  id: 'F056-oak-cask-take-all-food',
  cardIds: [CARD_ID],
  phases: ['anytime'],
  actions: ['anytime'],
  handler: ({ player }) => {
    const food = getStoredResource(player, CARD_ID, 'food')
    if (food === 0) return
    return {
      flow: { type: 'leaf', actionId: 'take-from-card', sourceCard: CARD_ID, params: { food } },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  effect: {
    id: CARD_ID,
    onBuy: () => ({ type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, params: { food: 1 } }),
    onHarvestFieldPhase: (_state, player) => {
      if (getStoredResource(player, CARD_ID, 'food') === 0) return
      return { type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, params: { food: 1 } }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F056_OakCask = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Oak Cask",
    deck: "F",
    number: 56,
    category: "FOOD_PROVIDER",
    desc: ["When you play this card and in each Field Phase, place 1 <FOOD> from the general supply on it. At any time, you can take all <FOOD> from it. If you do, this card loses its effect."],
    cost: { wood: 1 },
  },
  presentation: { counters: ['food'] },
  impl: cardImpl,
})

export const F056_OakCask_impl = F056_OakCask.impl
