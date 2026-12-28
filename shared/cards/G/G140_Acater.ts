import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'G140_Acater'

const cardImpl = {
  effect: {
    id: CARD_ID,
    getRuleContributions: () => ({ futureRoundFoodBonus: 1 }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G140_Acater = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Acater",
    deck: "G",
    number: 140,
    category: "FOOD_PROVIDER",
    desc: ["Each time you place <FOOD> from the general supply on a future Round space, you can place 1 additional <FOOD> on that space."],
    cost: {},
    players: "3+",
    implemented: true,
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const G140_Acater_impl = G140_Acater.impl
