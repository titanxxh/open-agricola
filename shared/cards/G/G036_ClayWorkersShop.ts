import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { createSingleHarvestExchange } from '../helpers/stage-effects'

const CARD_ID = 'G036_ClayWorkersShop'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onHarvest: createSingleHarvestExchange(CARD_ID),
    computeCostedBonus: (_, p) => [
      { cost: {}, score: 0 },
      ...[2, 4, 5].flatMap((n, i) => p.resources.wood >= n && p.resources.clay >= n
        ? [{ cost: { wood: n, clay: n }, score: i + 1 }] : []),
    ],
  },
} satisfies CardImpl

export const G036_ClayWorkersShop = defineMinorCard({
  meta: {
    id: "G036_ClayWorkersShop",
    name: "Clay Worker's Shop",
    deck: "G",
    number: 36,
    category: "POINTS_PROVIDER",
    desc: [
      "Harvest:",
      "1 <WOOD> & <CLAY> <ARROW-1X> 4 <FOOD>",
      "Scoring:",
      "2/4/5 <WOOD> & <CLAY> <ARROW-1X> 1/2/3 <SCORE>",
    ],
    cost: { wood: 1, clay: 1, stone: 2 },
    vp: 1,
    extraVp: true,
    exchanges: [{ from: { wood: 1, clay: 1 }, to: { food: 4 }, triggers: ['harvest'], max: 1 }],
    implemented: true,
  },
  impl: cardImpl,
})

export const G036_ClayWorkersShop_impl = G036_ClayWorkersShop.impl
