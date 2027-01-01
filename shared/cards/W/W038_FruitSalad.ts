import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'W038_FruitSalad'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onHarvestFeedingPhase: (_state, player) => (player.resources.fruit ?? 0) >= 2
      ? {
          type: 'leaf', actionId: 'exchange', sourceCard: CARD_ID, optional: true,
          actionContext: { directTrade: { from: { fruit: 1 }, to: { food: 3 }, sourceId: CARD_ID } },
        }
      : undefined,
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W038_FruitSalad = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Fruit Salad",
    deck: "W",
    number: 38,
    category: "FOOD_PROVIDER",
    desc: ["In the Feeding Phase of each Harvest, if you have at least 2 <FRUIT> in your supply, you can use this card to turn exactly 1 <FRUIT> into 3 <FOOD>."],
    cost: {},
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W038_FruitSalad_impl = W038_FruitSalad.impl
