import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'G057_MasterOven'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => ({
      type: 'leaf' as const,
      actionId: 'bake-bread',
      sourceCard: CARD_ID,
      optional: true,
    }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G057_MasterOven = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Master Oven",
    deck: "G",
    number: 57,
    category: "FOOD_PROVIDER",
    desc: [
      "__Bake Bread__ action:",
      "<GRAIN> <ARROW-2X> 5 <FOOD>",
      "When you play this Improvement, you can immediately take a __Bake Bread__ action.",
    ],
    cost: { clay: 2, stone: 2 },
    vp: 3,
    prerequisite: "4 Occupations",
    occupationPrerequisites: { min: 4 },
    isBaking: true,
    ovenIdentity: true,
    exchanges: [
      { from: { grain: 1 }, to: { food: 5 }, max: 2, triggers: ['bake-bread'] },
    ],
  },
  impl: cardImpl,
})

export const G057_MasterOven_impl = G057_MasterOven.impl
