import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'W131_EelTraps'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => ({
      type: 'leaf', actionId: 'reroute-canals', sourceCard: CARD_ID, optional: true, actionContext: { gainPerCanal: { food: 3 } },
    }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W131_EelTraps = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Eel Traps",
    deck: "W",
    number: 131,
    category: "FOOD_PROVIDER",
    desc: ["Immediately return any number of Canals from your Farmyard to your supply. (The remaining Canals must be connected and your Mills must have access to water.) If you do, you immediately get 3 <FOOD> per removed Canal."],
    cost: {},
    passing: true,
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W131_EelTraps_impl = W131_EelTraps.impl
