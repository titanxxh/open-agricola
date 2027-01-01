import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'W044_SpringBlossom'

const cardImpl = {
  effect: { id: CARD_ID, getRuleContributions: () => ({ harvestFruitPerFullTree: 2 }) },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W044_SpringBlossom = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Spring Blossom",
    deck: "W",
    number: 44,
    category: "CROP_PROVIDER",
    desc: ["In the Field Phase of each Harvest, you get 2 <FRUIT> from each level-4 Fruit Tree (instead of 1)."],
    cost: {},
    prerequisite: "4 Occupations",
    occupationPrerequisites: { min: 4 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W044_SpringBlossom_impl = W044_SpringBlossom.impl
