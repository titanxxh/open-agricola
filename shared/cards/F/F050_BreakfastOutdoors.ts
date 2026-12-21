import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'F050_BreakfastOutdoors'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onStartHarvestFeedingPhase: () => gainLeaf(CARD_ID, { food: 1 }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F050_BreakfastOutdoors = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Breakfast Outdoors",
    deck: "F",
    number: 50,
    category: "FOOD_PROVIDER",
    desc: ["At the start of the Feeding Phase of each Harvest, you get 1 <FOOD>."],
    altCosts: [{ vegetable: 1 }, { grain: 2 }],
    vp: 1,
  },
  impl: cardImpl,
})

export const F050_BreakfastOutdoors_impl = F050_BreakfastOutdoors.impl
