import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'W116_PlumOrchard'

const cardImpl = {
  effect: { id: CARD_ID, getRuleContributions: () => ({ fullTreeWood: 3 }) },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W116_PlumOrchard = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Plum Orchard",
    deck: "W",
    number: 116,
    category: "FARM_PLANNER",
    desc: ["From now on, your Fruit Trees only grow to level 3. For card effects and the Harvest, your level-3 Fruit Trees are considered to be level 4."],
    cost: { food: 1 },
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W116_PlumOrchard_impl = W116_PlumOrchard.impl
