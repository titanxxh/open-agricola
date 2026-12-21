import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getStableCountForCards } from '../../domain/stables'

const CARD_ID = 'G063_PrivateOven'

const cardImpl = {
  prerequisiteCheck: (player) => getStableCountForCards(player) >= 1,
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

export const G063_PrivateOven = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Private Oven",
    deck: "G",
    number: 63,
    category: "FOOD_PROVIDER",
    desc: [
      "__Bake Bread__ action:",
      "<GRAIN> <ARROW-1X> 5 <FOOD>",
      "When you play this Improvement, you can immediately take a __Bake Bread__ action.",
    ],
    cost: { clay: 2, stone: 1 },
    vp: 2,
    prerequisite: "1 Stable",
    isBaking: true,
    ovenIdentity: true,
    exchanges: [
      { from: { grain: 1 }, to: { food: 5 }, max: 1, triggers: ['bake-bread'] },
    ],
  },
  impl: cardImpl,
})

export const G063_PrivateOven_impl = G063_PrivateOven.impl
