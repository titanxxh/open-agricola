import { defineMinorCard } from '../card-source'
import { countUnusedFarmyardSpaces } from '../../domain/farmyard-usage'
import type { CardImpl } from '../registry'

const CARD_ID = 'W077_AnchoringPegs'

const CANALS_BY_UNUSED_SPACES: Readonly<Record<number, number>> = { 3: 3, 4: 2, 5: 1 }

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (_state, player) => {
      const max = CANALS_BY_UNUSED_SPACES[countUnusedFarmyardSpaces(player)]
      return max
        ? { type: 'leaf', actionId: 'build-canals', sourceCard: CARD_ID, optional: true, actionContext: { exactCost: { max } } }
        : undefined
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W077_AnchoringPegs = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Anchoring Pegs",
    deck: "W",
    number: 77,
    category: "FARM_PLANNER",
    desc: ["When you play this card, if you have exactly 3/4/5 unused Farmyard spaces, you can immediately build 3/2/1 Canals at no cost."],
    cost: {},
    prerequisite: "4 Improvements",
    improvementPrerequisites: { min: 4 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W077_AnchoringPegs_impl = W077_AnchoringPegs.impl
