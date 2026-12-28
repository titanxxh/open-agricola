import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'G061_PaperOven'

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

export const G061_PaperOven = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Paper Oven",
    deck: "G",
    number: 61,
    category: "FOOD_PROVIDER",
    desc: [
      "__Bake Bread__ action:",
      "<REED> & <GRAIN> <ARROW-1X> 6 <FOOD>",
      "When you play this Improvement, you can immediately take a __Bake Bread__ action.",
    ],
    cost: { clay: 2 },
    vp: 1,
    isBaking: true,
    ovenIdentity: true,
    exchanges: [
      { from: { reed: 1, grain: 1 }, to: { food: 6 }, max: 1, triggers: ['bake-bread'] },
    ],
    implemented: true,
  },
  impl: cardImpl,
})

export const G061_PaperOven_impl = G061_PaperOven.impl
